/*
 * `node tools/pipeline/build.ts --issue n [--round n] [--qa-round n] [--feedback review|qa|<comment id>]`: the pipeline's build stage,
 * (each also read from PIPE_ISSUE, PIPE_ROUND, PIPE_QA_ROUND, PIPE_FEEDBACK: the workflow passes them so)
 * one run of it (docs/commands/pipeline.md). Run by a GitHub-hosted runner from its checkout of the repository, which starts from
 * nothing each run: what the runs before pushed (the feature, the work branch) is the only memory.
 *   1. the feature branch the plan names and the issue's worktree (`openWork`): made on the first run, restored from origin after;
 *   2. the brief: the first unticked step of the plan, or the fixes a review, QA or the owner asked for;
 *   3. the builder (`claude -p --agent builder`), which may edit and commit in that worktree, and has no way to GitHub; when it
 *      asks for balance blocks to be measured (`measure.ts`), the measure on GitHub's runners, then the builder again with it;
 *   4. the checks no model makes: a commit was made, nothing is left uncommitted, `npm run check` passes;
 *   5. the work branch pushed after every run (the next run is another machine), then the step ticked in the plan's comment and,
 *      once none is left, a draft pull request opened;
 *   6. `stage.ts finish`: the builder's report on the issue, the ledger's row, and the next step or the review dispatched.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fanOut } from '../workflow/fanout.ts';
import { fragmentLevel } from '../workflow/lib.ts';
import { knownBlocks, MEASURE_FILE, MEASURE_ROUNDS, MEASURED_FILE, parseMeasure, runMeasure } from './measure.ts';
import { claudeAgent, homeDir, hosted, npmLive, openWork, ownEnv, SHELL_TOOLS } from './pc.ts';
import { editComment } from './comment.ts';
import { at, begin, settle, stopped } from './progress.ts';
import { branchOf, buildFrame, foreignIssue, fragmentMessage, trustedComments, composeBuildBrief, alreadyDone, stepPaths, stepBlock, featureBranch, isLocalStep, levelInForce, levelStop, localLeft, nextStep, type IssueText, mark, mergeTreeConflicts, personaOf, pipelineTracked, planSteps, sumRuns, tickStep, workName } from './lib.ts';

const { values } = parseArgs({
  options: {
    issue: { type: 'string', default: process.env.PIPE_ISSUE ?? '' },
    round: { type: 'string', default: process.env.PIPE_ROUND || '0' },
    'qa-round': { type: 'string', default: process.env.PIPE_QA_ROUND || '0' },
    feedback: { type: 'string', default: process.env.PIPE_FEEDBACK ?? '' },
  },
});
const issue = Number(values.issue);
if (!Number.isInteger(issue) || issue <= 0) {
  console.error('build: --issue <n> is required.');
  process.exit(2);
}
const home = homeDir();
const feedback = values.feedback;

interface Ran {
  code: number;
  out: string;
  err: string;
}

/** Runs a program with its arguments as a list (no shell, so nothing in an issue's text is ever parsed as a command). */
function run(cmd: string, args: readonly string[], cwd = home, env: NodeJS.ProcessEnv = process.env, timeoutMin = 10): Ran {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: timeoutMin * 60_000 });
  return { code: r.status ?? 1, out: r.stdout ?? '', err: (r.stderr ?? '') + (r.error ? String(r.error) : '') };
}

/**
 * Where the run stands when a command fails: before the status comment exists the job fails bare (the workflow's last step blocks the
 * issue); during the set-up the issue is told what failed (#54: a worktree that could not fetch its pictures died without a word,
 * and was rerun as a flake); after the builder, the reason ends its report.
 */
let phase: 'start' | 'setup' | 'built' = 'start';

function must(what: string, r: Ran): string {
  if (r.code !== 0) {
    const detail = `${r.out}\n${r.err}`.trim();
    console.error(`${what} failed:\n${detail}`);
    if (phase === 'setup') setupFailed(`\`${what}\` failed`, detail);
    if (phase === 'built') stop(`\`${what}\` failed after the builder's run:\n\n~~~~~\n${detail.slice(-1500)}\n~~~~~`);
    process.exit(1);
  }
  return r.out.trim();
}

const git = (args: readonly string[], cwd = home): Ran => run('git', args, cwd);
const gh = (args: readonly string[]): Ran => run('gh', args);

interface GhComment {
  url: string;
  author: { login: string };
  body: string;
}
const raw = JSON.parse(must('gh issue view', gh(['issue', 'view', String(issue), '--json', 'title,body,labels,comments,author']))) as { title: string; body: string; labels: { name: string }[]; author?: { login: string }; comments: GhComment[] };
// The owner's text and the pipeline's own, nobody else's (lib.ts trustedAuthor).
const askedOwner = process.env.GITHUB_REPOSITORY_OWNER ? null : gh(['repo', 'view', '--json', 'owner', '-q', '.owner.login']);
const repoOwner = process.env.GITHUB_REPOSITORY_OWNER || (askedOwner && askedOwner.code === 0 ? askedOwner.out.trim() : '');
const foreign = foreignIssue(raw.author?.login, repoOwner);
if (foreign) {
  console.error(`#${issue}: ${foreign}`);
  process.exit(1);
}
const labels = raw.labels.map((l) => l.name);
const text: IssueText = {
  number: issue,
  title: raw.title,
  body: raw.body,
  labels,
  comments: trustedComments(raw.comments.map((c) => ({ id: /(\d+)$/.exec(c.url)?.[1] ?? '', author: c.author.login, body: c.body })), repoOwner),
};
const persona = personaOf('build', labels);
if (!persona) throw new Error('build: no persona');

// The plan's comment is the state: the first unticked step is this run's, unless this is a fix round.
const planComment = text.comments.findLast((c) => c.body.trimStart().startsWith(mark('plan')));
const steps = planComment ? planSteps(planComment.body) : [];
const step = feedback ? null : nextStep(steps);
const work = workName(issue);
// Worktrees sit beside the main checkout and carry its name, wherever this runs from (a worktree of a branch under test, too).
const mainCheckout = dirname(must('git rev-parse', git(['rev-parse', '--path-format=absolute', '--git-common-dir'])));
const worktree = resolve(mainCheckout, '..', `${basename(mainCheckout)}-${work}`);
const handoff = join(worktree, '.pipeline', 'handoff.md');
const execution = join(worktree, '.pipeline', 'execution.json');

function localSection(list: readonly { n: number; title: string }[]): string {
  return list.length === 0 ? '' : `\n## Left for the owner's machine\n\n${list.map((s) => `- ${s.n}. ${s.title}`).join('\n')}\n`;
}

function finish(outcome: 'pass' | 'blocked', left: number, out = handoff): never {
  const r = spawnSync(
    process.execPath,
    ['tools/pipeline/stage.ts', 'finish', '--issue', String(issue), '--stage', 'build', '--out', out, '--execution', execution, '--outcome', outcome, '--left', String(left), '--round', values.round, '--qa-round', values['qa-round']],
    { cwd: home, stdio: 'inherit' },
  );
  process.exit(r.status ?? 1);
}

/** Stops the stage with its reason at the end of the builder's report, so the issue says why. */
function stop(reason: string): never {
  console.log(`Stopped: ${reason}`);
  stopped(issue, reason);
  mkdirSync(join(worktree, '.pipeline'), { recursive: true });
  const report = existsSync(handoff) ? readFileSync(handoff, 'utf8').trim() : '';
  writeFileSync(handoff, `${report}\n\n**Stopped by the pipeline:** ${reason}\n`.trimStart());
  finish('blocked', steps.filter((s) => !s.done && !isLocalStep(s)).length);
}

/**
 * Stops the stage before the builder started (the fetch, the branch, the worktree and its pictures), with what failed on the issue:
 * the report is the pipeline's own, kept in the home checkout since the worktree may not exist.
 */
function setupFailed(reason: string, detail = ''): never {
  console.log(`Stopped before the builder: ${reason}`);
  stopped(issue, reason);
  const out = join(home, '.pipeline', `build-${issue}.md`);
  mkdirSync(dirname(out), { recursive: true });
  const shown = detail.trim() ? `\n\n~~~~~\n${detail.trim().slice(-1500)}\n~~~~~` : '';
  writeFileSync(
    out,
    `SUMMARY: The build stopped before the builder started: ${reason.replace(/\s+/g, ' ').slice(0, 160)}. Nothing was built.\n\n**Stopped by the pipeline, before the builder:** ${reason}.${shown}\n\nThis is the pipeline's set-up, not the plan or the change: a rerun as it is fails the same way, unless the output above shows a passing fault (the network, GitHub).\n`,
  );
  finish('blocked', steps.filter((s) => !s.done && !isLocalStep(s)).length, out);
}

// A plan with no step is the planner's questions, never something to build (#83: a /go on them started a builder with nothing to do,
// and its worktree was cut off a branch the real plan did not name). Stopped before any worktree is made.
if (planComment && steps.length === 0 && !feedback) {
  const out = join(home, '.pipeline', `build-${issue}.md`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, 'SUMMARY: Nothing built: the plan has no steps, only questions.\n\n**Stopped by the pipeline:** the plan has no checklist of steps. Answer its questions and have it written again: `/stop`, then the `pipe:plan` label.\n');
  rmSync(execution, { force: true });
  finish('blocked', 0, out);
}

// The status comment shows these as they go (#287).
const building = step ? `builder on plan step ${step.n}/${steps.length}: ${step.title.slice(0, 80)}` : feedback ? `builder on a fix round (${feedback})` : 'builder on the issue (no plan)';
// The plan's steps are the list, the build's own steps nested under the current one (#308); with no plan the steps stand alone.
const frame = buildFrame(steps, step?.n ?? null, Number(values.round), Number(values['qa-round']), feedback);
begin(
  issue,
  'build',
  [
    { key: 'worktree', label: 'branch and worktree' },
    { key: 'builder', label: frame ? 'builder at work' : building },
    { key: 'checks', label: 'checks: a commit (or a step already done), a clean tree, `npm run check`' },
    { key: 'push', label: 'plan step ticked, branch pushed' },
  ],
  { frame },
);

// 1. The branch and the worktree.
phase = 'setup';
must('git fetch', git(['fetch', 'origin']));
// The first run of the issue makes the feature and the work branch; every later run is another machine, which restores both from
// origin (what the runs before pushed).
const branch = branchOf(planComment?.body ?? null, issue);
if (!existsSync(worktree)) {
  const opened = openWork(home, issue, branch, true);
  if (opened.error) {
    console.error(opened.error);
    const [first, ...rest] = opened.error.split('\n');
    setupFailed(`the worktree of \`work/${work}\` could not be made (${first.replace(/:$/, '')})`, rest.join('\n'));
  }
  // worktree:new leaves the work's empty fragment untracked; committed now, the tree starts clean and stays the builder's alone.
  if (existsSync(join(worktree, 'release', 'next', work))) {
    must('git add', git(['add', `release/next/${work}`], worktree));
    if (git(['diff', '--cached', '--quiet'], worktree).code !== 0) must('git commit', git(['commit', '-m', fragmentMessage(issue, branch)], worktree));
  }
  console.log(`Worktree ${worktree} on work/${work}, ${opened.state === 'resumed' ? `restored from origin, on ${branch}` : `off ${branch}`}.`);
}
if (git(['rev-parse', '--abbrev-ref', 'HEAD'], worktree).out.trim() !== `work/${work}`) {
  setupFailed(`the worktree \`${worktree}\` is not on \`work/${work}\``);
}

// Every step of the plan is ticked and nothing is asked: the build is over, the review is next.
if (!feedback && steps.length > 0 && !step) {
  console.log('Every step is ticked: nothing to build.');
  mkdirSync(join(worktree, '.pipeline'), { recursive: true });
  const localSteps = localLeft(planComment?.body ?? null);
  writeFileSync(handoff, `SUMMARY: Every step of the plan was already built${localSteps.length > 0 ? '; the local steps were skipped' : ''}; nothing was run.\n${localSection(localSteps)}`);
  rmSync(execution, { force: true });
  finish('pass', 0);
}

// 2. The brief.
mkdirSync(join(worktree, '.pipeline'), { recursive: true });
rmSync(handoff, { force: true });
rmSync(execution, { force: true });
const job = { step, feedback, worktree, outFile: handoff, owner: process.env.GITHUB_REPOSITORY_OWNER ?? '' };
writeFileSync(join(worktree, '.pipeline', 'brief.md'), composeBuildBrief(text, job));
const request = join(worktree, '.pipeline', MEASURE_FILE);
rmSync(request, { force: true });
rmSync(join(worktree, '.pipeline', MEASURED_FILE), { force: true });
const before = must('git rev-parse', git(['rev-parse', 'HEAD'], worktree));
console.log(step ? `Step ${step.n}: ${step.title.slice(0, 100)}` : feedback ? `A fix round (${feedback}).` : 'No plan: the issue is the one step.');

at(issue, 1);
// 3. The builder. It edits and commits in the worktree; the pipeline's token is kept from it, and pushing and `gh` are refused.
// The builder's definition is the pipeline's own (this checkout's), handed over as a file: the issue's worktree may be cut
// from a main that has an older one, or none (`claudeAgent`, which also streams its actions to the status comment).
// The draft pull request below is opened as the job's token on a hosted runner (the PC's own gh login on a PC).
const own = ownEnv();
// A builder that wants balance blocks measured asks for it and ends its run (`measure.ts`, #54: two `raid` runs inside a builder's
// run passed its time limit twice): the pipeline measures every side at once on runners of their own, then starts the builder again
// with the comparison, up to MEASURE_ROUNDS times. The ledger's row is the runs added up.
const ran: string[] = [];
const measures: string[] = [];
let refused = false;
for (let round = 0; ; round++) {
  // The first run has the builder's full time; a run that only finishes a step with a measure in hand has half (the job's own limit
  // holds the three runs and the two measures).
  const claude = claudeAgent(home, worktree, persona, SHELL_TOOLS, [], true, round === 0 ? 85 : 45);
  ran.push(claude.out);
  writeFileSync(execution, sumRuns(ran));
  phase = 'built';
  if (claude.error) stop(claude.error);
  if (!existsSync(request)) break;
  if (round >= MEASURE_ROUNDS) {
    // Told that no further measure could be asked for, it asked: not run, said in the report.
    rmSync(request, { force: true });
    refused = true;
    break;
  }
  const asked = readFileSync(request, 'utf8');
  rmSync(request, { force: true });
  const more = round + 1 < MEASURE_ROUNDS;
  const known = knownBlocks(worktree);
  const parsed = known ? parseMeasure(asked, known) : { request: null, error: 'the worktree\'s balance script could not list its blocks (`node tools/balance.ts --list`).' };
  let report: string;
  if (!parsed.request) {
    report = `# Not measured\n\nThe pipeline could not read the measure you asked for: ${parsed.error}\n`;
    writeFileSync(join(worktree, '.pipeline', MEASURED_FILE), report);
  } else if (!fanOut()) {
    report = '# Not measured\n\nMeasures run on GitHub\'s runners, and this build does not run there (GATE_FANOUT=1 sends them from a PC).\n';
    writeFileSync(join(worktree, '.pipeline', MEASURED_FILE), report);
  } else {
    at(issue, 1, `measuring ${parsed.request.blocks.join(', ')} on ${2 + parsed.request.variants.length} sides`);
    console.log(`Measure ${round + 1}: ${parsed.request.blocks.join(', ')}${parsed.request.variants.length ? `, ${parsed.request.variants.length} variant(s)` : ''}.`);
    // The default base: where the work left its feature (the plan's), as origin holds it.
    const feature = git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`], worktree).code === 0 ? `origin/${branch}` : 'origin/main';
    const fork = git(['merge-base', 'HEAD', feature], worktree).out.trim() || feature;
    report = runMeasure(worktree, parsed.request, fork, round + 1, more).report;
  }
  measures.push(report);
  writeFileSync(join(worktree, '.pipeline', 'brief.md'), composeBuildBrief(text, { ...job, measured: { report, more } }));
  at(issue, 1, `builder again, with measure ${round + 1}`);
}

at(issue, 2);
// 4. What no model checks for itself.
const notes: string[] = [];
const after = must('git rev-parse', git(['rev-parse', 'HEAD'], worktree));
// A builder that made no commit: stop, unless its report says the step is already on the branch and the branch bears it out (#174).
const noCommit = after === before;
let doneNote = '';
if (noCommit) {
  const report = existsSync(handoff) ? readFileSync(handoff, 'utf8') : null;
  const fork = git(['merge-base', 'HEAD', 'origin/main'], worktree);
  const mergeBase = fork.code === 0 ? fork.out.trim() : '';
  const changed = mergeBase ? git(['diff', '--name-only', mergeBase, 'HEAD'], worktree).out.split('\n').map((f) => f.trim()).filter(Boolean) : [];
  const verdict = alreadyDone({
    feedback,
    report,
    paths: step ? stepPaths(planComment ? stepBlock(planComment.body, step.n) || step.title : step.title) : [],
    present: (p) => git(['cat-file', '-e', `HEAD:${p}`], worktree).code === 0,
    changed,
    clean: must('git status', git(['status', '--porcelain'], worktree)) === '',
    mergeBaseKnown: mergeBase !== '',
  });
  if (!verdict.ok) stop(verdict.why);
  else doneNote = `it reports the step already on the branch (${verdict.reason.slice(0, 300)}). Verified: ${verdict.verified.join(', ')}, a clean tree, \`npm run check\`.`;
}
// `.pipeline/` is the pipeline's and gitignored: a force-added file there (the report) would leave every later gate on a dirty tree. Taken out of the index in a commit of the pipeline's own.
const strayed = pipelineTracked(must('git ls-files', git(['ls-files', '.pipeline'], worktree)));
if (strayed.length > 0) {
  must('git rm --cached', git(['rm', '-r', '--cached', '--quiet', '--', '.pipeline'], worktree));
  must('git commit', git(['commit', '-m', `Take .pipeline/ out of the branch\n\nThe builder committed ${strayed.join(', ')}; the folder is the pipeline's and is never committed.`], worktree));
  console.log(`Took out of the branch: ${strayed.join(', ')}.`);
  notes.push(`The builder committed ${strayed.map((f) => `\`${f}\``).join(', ')}, which belongs to the pipeline: taken out in a commit of the pipeline's own (\`git rm --cached\`).`);
}
if (doneNote) {
  // HEAD moved after the decision only by the stage's own cleanup commit: then it is not « no commit ».
  const moved = must('git rev-parse', git(['rev-parse', 'HEAD'], worktree)) !== after;
  notes.push(`Step ${step?.n} was ticked ${moved ? "on the builder's report, with only the stage's cleanup commit" : "with no commit of the builder's"}: ${doneNote}`);
}
if (must('git status', git(['status', '--porcelain'], worktree)) !== '') stop('the builder left changes uncommitted in its worktree.');
const check = npmLive('check (tsc, both configs)', ['run', 'check'], worktree, 15);
if (check.code !== 0) stop(`\`npm run check\` fails ${noCommit ? 'on a step reported already done' : "after the builder's commit"}:\n\n~~~~~\n${(check.out + check.err).trim().slice(-1500)}\n~~~~~`);
if (!existsSync(handoff)) writeFileSync(handoff, 'SUMMARY: The builder committed its work and wrote no report.\n');
if (refused) notes.push(`The builder asked for a measure after its ${MEASURE_ROUNDS} of this run: not run.`);
// What the pipeline measured, as the builder read it (the issue shows it under the builder's own report).
for (const m of measures) appendFileSync(handoff, `

---

${m.replace(/^# /m, '## 📊 ').trim().slice(0, 12_000)}
`);
if (notes.length > 0) appendFileSync(handoff, `\n## Pipeline\n\n${notes.map((n) => `- ${n}`).join('\n')}\n`);

at(issue, 3);
// 5. The work on GitHub after every run (the next run, a QA, a review are other machines: what is not pushed is lost), then the plan's
// step ticked (after the push, so a push that fails leaves the step to do again, not ticked and lost); with none left, the draft pull request.
must('git push', git(['push', '--force-with-lease', '-u', 'origin', `work/${work}`], worktree));
// The level (the owner's: his /go on the plan approved it): after the last step and after a fix round, the fragment's headings must give
// the level the plan states. After the push, so a stop leaves the work on GitHub for the fix round; before the tick, so a /go runs the step again.
// No level stated (a plan approved before levels existed): nothing to compare, and nothing blocks.
if (!step || steps.filter((s) => !s.done && !isLocalStep(s) && s.n !== step.n).length === 0) {
  const inForce = levelInForce(text.comments.map((c) => c.body));
  if (inForce === null) {
    appendFileSync(handoff, `
## Pipeline

- No level stated: the fragment's headings decide.
`);
  } else {
    const file = join(worktree, 'release', 'next', work, 'changelog.md');
    const found = fragmentLevel([{ name: work, changelog: existsSync(file) ? readFileSync(file, 'utf8') : '' }]);
    const wrong = levelStop(inForce, found);
    if (wrong) stop(wrong);
  }
}
if (step && planComment) {
  const edited = editComment(String(planComment.id), tickStep(planComment.body, step.n));
  must('ticking the step', { code: edited.ok ? 0 : 1, out: '', err: edited.error });
}
// A fix round (the owner's /redo on a blocked build, a review's or QA's) builds no step, but the plan's unticked steps are still due: the
// build goes on with them before the review (#266: a /redo mid-plan sent a branch with 4 of 12 steps to review and to the landing).
const left = steps.filter((s) => !s.done && !isLocalStep(s) && s.n !== step?.n).length;
if (left === 0) {
  const recorded = join(worktree, '.worktree.json');
  const feature = featureBranch(existsSync(recorded) ? readFileSync(recorded, 'utf8') : null, planComment?.body ?? null, issue);
  if (gh(['pr', 'view', `work/${work}`, '--json', 'number']).code !== 0) {
    const body = join(mkdtempSync(join(tmpdir(), 'ga-pipe-')), 'pr.md');
    writeFileSync(body, `Built by the pipeline for #${issue}, for its review and its tests.\n\nA draft, not for merging: the landing opens the pull request that merges it.\n`);
    // It targets the feature when the feature is on GitHub, so its diff (the review's) is this issue's work alone; else main.
    git(['fetch', 'origin', feature]);
    const base = git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${feature}`]).code === 0 ? feature : 'main';
    // The job's token on a hosted runner: a repository may refuse pull requests from it (Settings > Actions > « Allow GitHub Actions
    // to create and approve pull requests »), and one it opens starts no CI, which a draft needs none of. The review reads GitHub's
    // compare of the branches, never this pull request, so a refusal is said in the report and stops nothing there.
    const opened = run('gh', ['pr', 'create', '--draft', '--base', base, '--head', `work/${work}`, '--title', `${text.title} (#${issue})`, '--body-file', body], home, own);
    if (opened.code !== 0) {
      if (!hosted()) must('gh pr create', opened);
      console.log(`The draft pull request was not opened: ${opened.err.trim().slice(0, 300)}`);
      appendFileSync(handoff, `\n## Pipeline\n\n- The draft pull request of \`work/${work}\` was not opened (\`gh pr create\`: ${opened.err.trim().slice(0, 200)}). The branch is pushed; the review reads it from there.\n`);
    }
  }
  // The early warning (#282), no model: would this work merge with the feature? A conflict predicted here is resolved by the merge
  // agent at QA's gates; it is said now so the owner sees it coming.
  const against = [feature];
  const predicted: string[] = [];
  for (const other of against) {
    const t = git(['merge-tree', '--write-tree', '--name-only', '--no-messages', other, `work/${work}`]);
    if (t.code === 1) predicted.push(`- with \`${other}\`: ${mergeTreeConflicts(t.out).map((f) => `\`${f}\``).join(', ') || '(files not listed)'}`);
  }
  if (predicted.length > 0) appendFileSync(handoff, `\n## A conflict ahead\n\n\`git merge-tree\` predicts a conflict, which the merge agent resolves at QA's gates:\n${predicted.join('\n')}\n`);
}

// The local steps are the owner's: the report lists them (the landing parks the issue at pipe:local).
if (left === 0) {
  const localSteps = localLeft(planComment?.body ?? null).filter((s) => !step || s.n !== step.n);
  if (localSteps.length > 0) appendFileSync(handoff, localSection(localSteps));
}

// 6. The report, the ledger, and what comes next.
settle(issue);
finish('pass', left);
