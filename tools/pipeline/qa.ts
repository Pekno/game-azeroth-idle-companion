/*
 * `node tools/pipeline/qa.ts`: QA's two stages on a hosted runner (docs/commands/pipeline.md), its inputs in PIPE_STAGE (`qa` or `refine`),
 * PIPE_ISSUE, PIPE_ROUND, PIPE_QA_ROUND and PIPE_FEEDBACK. Run from the runner's checkout of the repository, which starts from nothing:
 * the issue's worktree and its branches are restored from origin (what the build pushed) before the gates.
 *
 * `qa`, a built change:
 *   1. the gates, with no model: `npm run integrate -- work/pipe-<n> --into feat/<topic>` in the issue's worktree (the rebase on the
 *      feature, the type check, every unit test, the e2e specs and the balance blocks the change calls for, under the gate lock).
 *      Red: their output's end is the report, and the builder gets a fix round. No model is called.
 *   2. green: QA (`claude -p --agent qa`) reads their output and the screenshots against the spec and the plan, and writes its report;
 *   3. the screenshots it shows are uploaded to the `qa-screens` branch and linked in the report;
 *   4. `stage.ts finish`: the report on the issue, the ledger's row, then the owner's turn, or a fix round.
 * A rebase that stops on a conflict is handed to the merge agent (`resolveRebase`), then the gates run again.
 *
 * `refine`, a bug: QA reads the code from the main checkout, reproduces it when it can and proposes the fix; it changes no file.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { flakyOfGate } from '../workflow/fanout.ts';
import { postComment } from './comment.ts';
import { answerOf, gatedMark, handoffSteps, composeBrief, composeQaBrief, featureBranch, flakySection, flakyTitle, latestMarked, personaOf, shotsOf, tail, verdictOf, withShots, workName } from './lib.ts';
import { at, begin, settle, stopped } from './progress.ts';
import { claudeAgent, homeDir, hosted, inputs, loadIssue, type MergeResult, mergeSection, mergeSide, must, npmLive, openWork, rebaseStopped, recordedWorktree, resolveRebase, run, stageFinish, worktreeOf } from './pc.ts';

const home = homeDir();
const stage = process.env.PIPE_STAGE === 'refine' ? 'refine' : process.env.PIPE_STAGE === 'plan' ? 'plan' : 'qa';
const { issue, round, qaRound, feedback } = inputs();
const { text, labels } = loadIssue(issue, home);
const persona = personaOf(stage, labels);
if (!persona) {
  console.error(`No persona runs \`${stage}\` on this issue on the runner.`);
  process.exit(1);
}
const rounds = ['--round', round, '--qa-round', qaRound];
// PowerShell goes with the shell on the owner's Windows PC only (`claudeAgent` drops it elsewhere).
const READ_AND_RUN = 'Read,Grep,Glob,Write,Bash,PowerShell,Skill';

/** What git sees changed in a checkout, the pipeline's own folder aside. */
const dirt = (cwd: string): string => must('git status', run('git', ['status', '--porcelain'], cwd));

if (stage !== 'qa') {
  // A hand-off written on the runner from the pipeline's own checkout, read-only: a bug's refine (QA, who reads the code and runs
  // what reproduces it). A feature's refine and plan are the hosted workflow's, text only (an issue labelled `needs: local` stops at the router's effect, whatever the stage).
  const isQa = persona.agent === 'qa';
  const dir = join(home, '.pipeline');
  const handoff = join(dir, `handoff-${issue}.md`);
  const execution = join(dir, `execution-${issue}.json`);
  mkdirSync(dir, { recursive: true });
  rmSync(handoff, { force: true });
  rmSync(execution, { force: true });
  const owner = process.env.GITHUB_REPOSITORY_OWNER ?? '';
  const lead = isQa ? 'This run is your job 2: refine a bug. Change no tracked file.\n\n' : '';
  writeFileSync(join(dir, 'brief.md'), lead + composeBrief(stage, persona, text, owner, feedback, handoff));
  begin(issue, stage, handoffSteps(persona.title));
  at(issue, 1);
  const before = dirt(home);
  const ran = claudeAgent(home, home, persona, isQa ? READ_AND_RUN : 'Read,Grep,Glob,Write', isQa ? [] : ['Bash', 'PowerShell', 'Edit'], false, 40);
  writeFileSync(execution, ran.out);
  const problem = ran.error ?? (dirt(home) !== before ? `the ${persona.title} changed files in the checkout, which this stage must not: look at \`git status\` there.` : null);
  const args = ['--issue', String(issue), '--stage', stage, '--out', handoff, '--execution', execution, ...rounds];
  at(issue, 2);
  if (problem) {
    stopped(issue, problem);
    writeFileSync(handoff, `${existsSync(handoff) ? readFileSync(handoff, 'utf8').trim() : ''}\n\n**Stopped by the pipeline:** ${problem}\n`.trimStart());
    stageFinish(home, [...args, '--outcome', 'blocked']);
  }
  settle(issue);
  stageFinish(home, args);
}

// A built change.
const work = workName(issue);
const worktree = worktreeOf(issue, home);
// The branch the work was cut from (its worktree records it), else the plan's: the runner starts with no worktree, so the work branch
// and the feature come back from origin (`openWork`); nothing pushed by the build means nothing was built.
const recorded = join(worktree, '.worktree.json');
const branch = featureBranch(existsSync(recorded) ? readFileSync(recorded, 'utf8') : recordedWorktree(home, issue), latestMarked(text.comments.map((c) => c.body), 'plan'), issue);
must('git fetch', run('git', ['fetch', 'origin'], home));
const opened = openWork(home, issue, branch, false);
if (opened.error) {
  console.error(opened.error);
  process.exit(1);
}
const dir = join(worktree, '.pipeline');
const handoff = join(dir, 'handoff.md');
const execution = join(dir, 'execution.json');
const gatesLog = join(dir, 'gates.log');
mkdirSync(dir, { recursive: true });
rmSync(handoff, { force: true });
rmSync(execution, { force: true });
const finish = (outcome: 'pass' | 'changes' | 'fail' | 'blocked'): never => stageFinish(home, ['--issue', String(issue), '--stage', 'qa', '--out', handoff, '--execution', execution, '--outcome', outcome, ...rounds]);

// The status comment shows these as they go (#287).
begin(issue, 'qa', [
  { key: 'gates', label: 'gates: rebase on the feature, `npm run check`, unit tests, e2e specs and balance blocks the change calls for' },
  { key: 'push', label: 'work and feature pushed' },
  { key: 'report', label: 'QA reads the gates and the screenshots' },
  { key: 'shots', label: 'screenshots uploaded, report posted' },
]);

// 1. The gates.
const integrate = ['run', 'integrate', '--', `work/${work}`, '--into', branch];
console.log(`The gates: integrate work/${work} into ${branch}.`);
let gates = npmLive('The gates (integrate)', integrate, worktree, 75);
let merged: MergeResult | null = null;
// The rebase on the feature stopped on a conflict: the merge agent resolves it, then the gates run again (they skip the rebase).
if (gates.code !== 0 && rebaseStopped(worktree)) {
  console.log('The rebase stopped on a conflict: the merge agent.');
  const answer = answerOf(text.comments, feedback);
  merged = resolveRebase(home, worktree, { branch: `work/${work}`, onto: branch, ours: [mergeSide(text)], theirs: [], answer });
  if (merged.outcome !== 'pass') {
    const ask = merged.outcome === 'question';
    const how = ask
      ? '`/redo <your answer>` reruns QA, whose merge agent reads it.'
      : '`/go` reruns QA (its merge agent starts over), or resolve the rebase by hand in the worktree (the catch-up skill), then `/go`.';
    stopped(issue, `the rebase on \`${branch}\` stopped on a conflict the merge agent did not resolve`);
    writeFileSync(handoff, `VERDICT: ${ask ? 'question' : 'changes'}\nSUMMARY: The rebase of the work on \`${branch}\` stopped on a conflict the merge agent did not resolve${ask ? ': it asks the owner first' : ''}.${mergeSection(merged)}\n${how}\n`);
    finish('blocked');
  }
  gates = npmLive('The gates again, after the merge agent', integrate, worktree, 75);
}
writeFileSync(gatesLog, `${gates.out}\n${gates.err}`);
console.log(tail(gates.out, 3000));

/** A `bug` issue for a flaky test, or a comment on the open one. Its failure never stops the stage: the report names the test anyway. */
function fileFlaky(test: string): number | null {
  if (!hosted()) return null;
  const title = flakyTitle(test);
  const seen = `Failed, then passed on a retry, in QA's gates of #${issue}.`;
  const list = run('gh', ['issue', 'list', '--state', 'open', '--label', 'bug', '--limit', '500', '--json', 'number,title'], home);
  if (list.code !== 0) return null;
  const open = (JSON.parse(list.out) as { number: number; title: string }[]).find((i) => i.title === title);
  if (open) {
    postComment(open.number, seen, { cwd: home });
    return open.number;
  }
  const made = run('gh', ['issue', 'create', '--title', title, '--label', 'bug', '--body', `${seen}\n\nFind why it is not stable: the test, or what it plays.`], home);
  if (made.code !== 0) console.log(`No issue was filed for a flaky test: ${made.err.trim().slice(0, 200)}`);
  const n = /\/issues\/(\d+)/.exec(made.out);
  return n ? Number(n[1]) : null;
}
const flaky = flakyOfGate(gates.out);
const flakyReport = flakySection(flaky, flaky.map(fileFlaky));
if (gates.code !== 0) {
  writeFileSync(handoff, `VERDICT: changes\nSUMMARY: The gates went red (\`integrate\` exit ${gates.code}), so nothing was looked at on screen.\n\n## The gates failed\n\`npm run integrate -- work/${work} --into ${branch}\` ended red (exit ${gates.code}). The end of its output:\n\n~~~~~\n${tail(`${gates.out}\n${gates.err}`, 6000)}\n~~~~~\n${merged ? mergeSection(merged) : ''}${flakyReport}`);
  finish('fail');
}
at(issue, 1);
// integrate rebased the work on the feature and fast-forwarded the feature: both go up. The draft pull request then has no commit
// ahead of the feature and GitHub closes it: a later review reads its diff from the work's opening commit (`workBase`, #305), not
// from it. A feature that does not push is said and stops nothing.
const pushed = run('git', ['push', 'origin', `${branch}:${branch}`], worktree);
if (pushed.code !== 0) {
  console.log(`The feature ${branch} was not pushed: ${pushed.err.trim().slice(0, 300)}`);
  // On a runner the local feature dies with the job: an integration that is not on origin is lost (the usual cause is another issue's
  // QA that pushed the feature first). Stopped, so a `/go` runs the gates again on the feature as it is now.
  if (hosted()) {
    const why = `the feature \`${branch}\` could not be pushed (another issue's QA moved it first, or the push was refused): \`/go\` runs the gates again on it as it is now.`;
    stopped(issue, why);
    writeFileSync(handoff, `SUMMARY: The gates passed but the feature could not be pushed.\n\n**Stopped by the pipeline:** ${why}\n\n~~~~~\n${pushed.err.trim().slice(0, 1500)}\n~~~~~\n`);
    finish('blocked');
  }
}
must('git push', run('git', ['push', '--force-with-lease', 'origin', `work/${work}`], worktree));

// 2. QA.
at(issue, 2);
writeFileSync(join(dir, 'brief.md'), composeQaBrief(text, worktree, gatesLog, handoff));
const head = must('git rev-parse', run('git', ['rev-parse', 'HEAD'], worktree));
const ran = claudeAgent(home, worktree, persona, READ_AND_RUN, [], false, 40);
writeFileSync(execution, ran.out);
const moved = must('git rev-parse', run('git', ['rev-parse', 'HEAD'], worktree)) !== head || dirt(worktree) !== '';
const problem = ran.error ?? (moved ? 'QA changed the worktree, which it must not: look at it by hand.' : !existsSync(handoff) ? 'QA wrote no report.' : null);
if (problem) {
  stopped(issue, problem);
  writeFileSync(handoff, `${existsSync(handoff) ? readFileSync(handoff, 'utf8').trim() : ''}\n\n**Stopped by the pipeline:** ${problem}\n`.trimStart());
  finish('blocked');
}

at(issue, 3);
// 3. The screenshots the report shows, on the `qa-screens` branch (made off main the first time), and their addresses in the report.
let report = readFileSync(handoff, 'utf8');
const shots = shotsOf(report).slice(0, 6);
if (shots.length > 0) {
  const repo = process.env.GH_REPO ?? must('gh repo view', run('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'], home));
  if (run('gh', ['api', `repos/${repo}/git/ref/heads/qa-screens`, '--silent'], home).code !== 0) {
    const sha = must('main sha', run('gh', ['api', `repos/${repo}/git/ref/heads/main`, '-q', '.object.sha'], home));
    must('creating qa-screens', run('gh', ['api', '-X', 'POST', `repos/${repo}/git/refs`, '-f', 'ref=refs/heads/qa-screens', '-f', `sha=${sha}`, '--silent'], home));
  }
  const urls = new Map<string, string>();
  for (const shot of shots) {
    const file = join(worktree, shot);
    if (!existsSync(file)) continue;
    const path = `qa/${work}/${head.slice(0, 10)}/${basename(shot)}`;
    const payload = join(dir, 'shot.json');
    writeFileSync(payload, JSON.stringify({ message: `QA screenshot of #${issue}`, branch: 'qa-screens', content: readFileSync(file).toString('base64') }));
    const put = run('gh', ['api', '-X', 'PUT', `repos/${repo}/contents/${path}`, '--input', payload, '--silent'], home);
    rmSync(payload, { force: true });
    if (put.code === 0) urls.set(shot, `https://github.com/${repo}/blob/qa-screens/${path}?raw=true`);
    else console.log(`Screenshot ${shot} was not uploaded: ${put.err.trim().slice(0, 200)}`);
  }
  report = withShots(report, urls);
  writeFileSync(handoff, report);
}
// The merge agent's work is part of this stage's one report.
if (merged) {
  report += mergeSection(merged);
  writeFileSync(handoff, report);
}

if (flakyReport) {
  report = `${report.trimEnd()}\n${flakyReport}`;
  writeFileSync(handoff, report);
}

// 4. The report, the ledger, and whose turn it is.
const verdict = verdictOf(report);
// A pass records the commit the gates ran at, which the landing hands `npm run land -- --gated`: a fresh runner reads it from here.
if (verdict === 'pass') writeFileSync(handoff, [report.trimEnd(), '', gatedMark(head), ''].join('\n'));
settle(issue);
finish(verdict === 'changes' || verdict === 'question' ? 'fail' : verdict);
