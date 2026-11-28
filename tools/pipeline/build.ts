/*
 * `node tools/pipeline/build.ts --issue n [--round n] [--qa-round n] [--feedback review|qa|<comment id>]`: the pipeline's build stage,
 * (each also read from PIPE_ISSUE, PIPE_ROUND, PIPE_QA_ROUND, PIPE_FEEDBACK: the workflow passes them so)
 * one run of it (docs/commands/pipeline.md). Run by a GitHub-hosted runner from its checkout of the repository, which starts from
 * nothing each run: what the runs before pushed (the feature, the work branch) is the only memory.
 *   1. the feature branch the plan names and the issue's worktree (`openWork`): made on the first run, restored from origin after;
 *   2. the brief: the first unticked step of the plan, or the fixes a review, QA or the owner asked for;
 *   3. the builder (`claude -p --agent builder`), which may edit and commit in that worktree, and has no way to GitHub;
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
import { batchWhere, claudeAgent, homeDir, hosted, openWork, ownEnv, readableRef, SHELL_TOOLS } from './pc.ts';
import { at, begin, settle, stopped } from './progress.ts';
import { batchLabel, batchOf, branchOf, buildFrame, foreignIssue, fragmentMessage, trustedComments, composeBuildBrief, featureBranch, type IssueText, mark, mergeTreeConflicts, personaOf, pipelineTracked, planSteps, tickStep, TRACKER, workName } from './lib.ts';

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

/** npm is a `.cmd` on Windows, which only a shell runs; its arguments here are fixed words, never text from an issue. */
function npm(args: readonly string[], cwd: string, timeoutMin: number): Ran {
  const r = spawnSync(`npm ${args.join(' ')}`, { cwd, shell: true, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: timeoutMin * 60_000 });
  return { code: r.status ?? 1, out: r.stdout ?? '', err: r.stderr ?? '' };
}

function must(what: string, r: Ran): string {
  if (r.code !== 0) {
    console.error(`${what} failed:\n${r.out}\n${r.err}`);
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
const step = feedback ? null : (steps.find((s) => !s.done) ?? null);
const work = workName(issue);
// Worktrees sit beside the main checkout and carry its name, wherever this runs from (a worktree of a branch under test, too).
const mainCheckout = dirname(must('git rev-parse', git(['rev-parse', '--path-format=absolute', '--git-common-dir'])));
const worktree = resolve(mainCheckout, '..', `${basename(mainCheckout)}-${work}`);
const handoff = join(worktree, '.pipeline', 'handoff.md');
const execution = join(worktree, '.pipeline', 'execution.json');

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
  finish('blocked', steps.filter((s) => !s.done).length);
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
const batched = batchOf(labels);
// The plan's steps are the list, the build's own steps nested under the current one (#308); with no plan the steps stand alone.
const frame = buildFrame(steps, step?.n ?? null, Number(values.round), Number(values['qa-round']), feedback);
begin(
  issue,
  'build',
  [
    { key: 'worktree', label: 'branch and worktree' },
    { key: 'builder', label: frame ? 'builder at work' : building },
    { key: 'checks', label: 'checks: a commit, a clean tree, `npm run check`' },
    { key: 'push', label: 'plan step ticked, branch pushed' },
  ],
  batched ? batchWhere(batched, issue, home) : undefined,
  { frame },
);

// 1. The branch and the worktree.
must('git fetch', git(['fetch', 'origin']));
if (!existsSync(worktree)) {
  // A batched issue's branch is its batch's, whatever its plan names (#282). The first run of the issue makes the feature and the
  // work branch; every later run is another machine, which restores both from origin (what the runs before pushed).
  const branch = branchOf(planComment?.body ?? null, issue, labels);
  const opened = openWork(home, issue, branch, true);
  if (opened.error) {
    console.error(opened.error);
    process.exit(1);
  }
  // worktree:new leaves the work's empty fragment untracked; committed now, the tree starts clean and stays the builder's alone.
  if (existsSync(join(worktree, 'release', 'next', work))) {
    must('git add', git(['add', `release/next/${work}`], worktree));
    if (git(['diff', '--cached', '--quiet'], worktree).code !== 0) must('git commit', git(['commit', '-m', fragmentMessage(issue, branch)], worktree));
  }
  console.log(`Worktree ${worktree} on work/${work}, ${opened.state === 'resumed' ? `restored from origin, on ${branch}` : `off ${branch}`}.`);
}
if (git(['rev-parse', '--abbrev-ref', 'HEAD'], worktree).out.trim() !== `work/${work}`) {
  console.error(`${worktree} is not on work/${work}: look at it by hand.`);
  process.exit(1);
}

// Every step of the plan is ticked and nothing is asked: the build is over, the review is next.
if (!feedback && steps.length > 0 && !step) {
  console.log('Every step is ticked: nothing to build.');
  mkdirSync(join(worktree, '.pipeline'), { recursive: true });
  writeFileSync(handoff, 'SUMMARY: Every step of the plan was already built; nothing was run.\n');
  rmSync(execution, { force: true });
  finish('pass', 0);
}

// 2. The brief.
mkdirSync(join(worktree, '.pipeline'), { recursive: true });
rmSync(handoff, { force: true });
rmSync(execution, { force: true });
writeFileSync(join(worktree, '.pipeline', 'brief.md'), composeBuildBrief(text, { step, feedback, worktree, outFile: handoff, owner: process.env.GITHUB_REPOSITORY_OWNER ?? '' }));
const before = must('git rev-parse', git(['rev-parse', 'HEAD'], worktree));
console.log(step ? `Step ${step.n}: ${step.title.slice(0, 100)}` : feedback ? `A fix round (${feedback}).` : 'No plan: the issue is the one step.');

at(issue, 1);
// 3. The builder. It edits and commits in the worktree; the pipeline's token is kept from it, and pushing and `gh` are refused.
// The builder's definition is the pipeline's own (this checkout's), handed over as a file: the issue's worktree may be cut
// from a main that has an older one, or none (`claudeAgent`, which also streams its actions to the status comment).
// The draft pull request below is opened as the job's token on a hosted runner (the PC's own gh login on a PC).
const own = ownEnv();
const claude = claudeAgent(home, worktree, persona, SHELL_TOOLS, [], true, 85);
writeFileSync(execution, claude.out);
let result: { is_error?: boolean; subtype?: string; result?: string } = {};
try {
  result = JSON.parse(claude.out) as typeof result;
} catch {
  // Not JSON: the run died before its result; the exit code below says so.
}
console.log(`The builder ended: exit ${claude.code}, ${result.subtype ?? 'no result'}.`);
if (claude.error) stop(claude.error);

at(issue, 2);
// 4. What no model checks for itself.
const notes: string[] = [];
const after = must('git rev-parse', git(['rev-parse', 'HEAD'], worktree));
if (after === before) stop(feedback ? 'the builder changed nothing in this fix round: its report above says why, and it is the owner\'s to settle (`/redo <what to do>`, or `/go` to rerun).' : 'the builder made no commit.');
// `.pipeline/` is the pipeline's and gitignored: a force-added file there (the report) would leave every later gate on a dirty tree. Taken out of the index in a commit of the pipeline's own.
const strayed = pipelineTracked(must('git ls-files', git(['ls-files', '.pipeline'], worktree)));
if (strayed.length > 0) {
  must('git rm --cached', git(['rm', '-r', '--cached', '--quiet', '--', '.pipeline'], worktree));
  must('git commit', git(['commit', '-m', `Take .pipeline/ out of the branch\n\nThe builder committed ${strayed.join(', ')}; the folder is the pipeline's and is never committed.`], worktree));
  console.log(`Took out of the branch: ${strayed.join(', ')}.`);
  notes.push(`The builder committed ${strayed.map((f) => `\`${f}\``).join(', ')}, which belongs to the pipeline: taken out in a commit of the pipeline's own (\`git rm --cached\`).`);
}
if (must('git status', git(['status', '--porcelain'], worktree)) !== '') stop('the builder left changes uncommitted in its worktree.');
const check = npm(['run', 'check'], worktree, 15);
if (check.code !== 0) stop(`\`npm run check\` fails after the builder's commit:\n\n~~~~~\n${(check.out + check.err).trim().slice(-1500)}\n~~~~~`);
if (!existsSync(handoff)) writeFileSync(handoff, 'SUMMARY: The builder committed its work and wrote no report.\n');
if (notes.length > 0) appendFileSync(handoff, `\n## Pipeline\n\n${notes.map((n) => `- ${n}`).join('\n')}\n`);

at(issue, 3);
// 5. The work on GitHub after every run (the next run, a QA, a review are other machines: what is not pushed is lost), then the plan's
// step ticked (after the push, so a push that fails leaves the step to do again, not ticked and lost); with none left, the draft pull request.
must('git push', git(['push', '--force-with-lease', '-u', 'origin', `work/${work}`], worktree));
if (step && planComment) {
  const body = join(mkdtempSync(join(tmpdir(), 'ga-pipe-')), 'plan.md');
  writeFileSync(body, tickStep(planComment.body, step.n));
  must('ticking the step', gh(['api', '-X', 'PATCH', `repos/{owner}/{repo}/issues/comments/${planComment.id}`, '-F', `body=@${body}`, '--silent']));
}
const left = step ? steps.filter((s) => !s.done && s.n !== step.n).length : 0;
if (left === 0) {
  const recorded = join(worktree, '.worktree.json');
  const feature = featureBranch(existsSync(recorded) ? readFileSync(recorded, 'utf8') : null, planComment?.body ?? null, issue, labels);
  if (gh(['pr', 'view', `work/${work}`, '--json', 'number']).code !== 0) {
    const body = join(mkdtempSync(join(tmpdir(), 'ga-pipe-')), 'pr.md');
    writeFileSync(body, `Built by the pipeline for #${issue}, for its review and its tests.\n\nA draft, not for merging: the release makes the version's own pull request.\n`);
    // It targets the feature when the feature is on GitHub, so its diff (the review's) is this issue's work alone, not a batch's
    // other issues too (#282); else main, as before.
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
  // The early warning (#282), no model: would this work merge with the feature, and with each other work of its batch? A conflict
  // predicted here is resolved by the merge agent at QA's gates; it is said now so the owner sees it coming.
  const against = [feature];
  const topic = batchOf(labels);
  if (topic) {
    const others = gh(['issue', 'list', '--state', 'open', '--label', batchLabel(topic), '--limit', '200', '--json', 'number,labels']);
    const list = others.code === 0 ? (JSON.parse(others.out) as { number: number; labels: { name: string }[] }[]) : [];
    for (const o of list) {
      // Another issue's work is on this runner only as origin's copy.
      const w = readableRef(home, `work/${workName(o.number)}`);
      if (o.number !== issue && !o.labels.some((l) => l.name === TRACKER) && git(['rev-parse', '--verify', '--quiet', w]).code === 0) against.push(w);
    }
  }
  const predicted: string[] = [];
  for (const other of against) {
    const t = git(['merge-tree', '--write-tree', '--name-only', '--no-messages', other, `work/${work}`]);
    if (t.code === 1) predicted.push(`- with \`${other}\`: ${mergeTreeConflicts(t.out).map((f) => `\`${f}\``).join(', ') || '(files not listed)'}`);
  }
  if (predicted.length > 0) appendFileSync(handoff, `\n## A conflict ahead\n\n\`git merge-tree\` predicts a conflict, which the merge agent resolves at QA's gates:\n${predicted.join('\n')}\n`);
}

// 6. The report, the ledger, and what comes next.
settle(issue);
finish('pass', left);
