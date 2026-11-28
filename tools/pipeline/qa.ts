/*
 * `node tools/pipeline/qa.ts`: QA's two stages on the PC (docs/commands/pipeline.md), its inputs in PIPE_STAGE (`qa` or `refine`),
 * PIPE_ISSUE, PIPE_ROUND, PIPE_QA_ROUND and PIPE_FEEDBACK. Run by the PC's runner from the main checkout.
 *
 * `qa`, a built change:
 *   1. the gates, with no model: `npm run integrate -- work/pipe-<n> --into feat/<topic>` in the issue's worktree (the rebase on the
 *      feature, the type check, every unit test, the e2e specs and the balance blocks the change calls for, under the gate lock).
 *      Red: their output's end is the report, and the builder gets a fix round. No model is called.
 *   2. green: QA (`claude -p --agent qa`) reads their output and the screenshots against the spec and the plan, and writes its report;
 *   3. the screenshots it shows are uploaded to the `qa-screens` branch and linked in the report;
 *   4. `stage.ts finish`: the report on the issue, the ledger's row, then the owner's turn, or a fix round.
 * A rebase that stops on a conflict is handed to the merge agent (`resolveRebase`), then the gates run again. A batched issue's gates
 * run no balance block (`--blocks none`): its batch measures the balance once, at the batch gate (`gate.ts`), which is this stage on
 * the batch's tracking issue.
 *
 * `refine`, a bug: QA reads the code from the main checkout, reproduces it when it can and proposes the fix; it changes no file.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { runBatchGate } from './gate.ts';
import { answerOf, batchOf, handoffSteps, composeBrief, composeQaBrief, featureBranch, isTracker, latestMarked, personaOf, shotsOf, tail, verdictOf, withShots, workName } from './lib.ts';
import { at, begin, settle, stopped } from './progress.ts';
import { batchMembers, batchWhere, claudeAgent, inputs, loadIssue, type MergeResult, mergeSection, mergeSide, must, npm, rebaseStopped, resolveRebase, run, stageFinish, worktreeOf } from './pc.ts';

const home = process.cwd();
const stage = process.env.PIPE_STAGE === 'refine' ? 'refine' : process.env.PIPE_STAGE === 'plan' ? 'plan' : 'qa';
const { issue, round, qaRound, feedback } = inputs();
const { text, labels } = loadIssue(issue, home);
const persona = personaOf(stage, labels);
if (!persona) {
  console.error(`No persona runs \`${stage}\` on this issue on the PC.`);
  process.exit(1);
}
const rounds = ['--round', round, '--qa-round', qaRound];
const READ_AND_RUN = 'Read,Grep,Glob,Write,Bash,PowerShell,Skill';

/** What git sees changed in a checkout, the pipeline's own folder aside. */
const dirt = (cwd: string): string => must('git status', run('git', ['status', '--porcelain'], cwd));

if (stage !== 'qa') {
  // A hand-off written on the PC from the pipeline's own checkout, read-only: a bug's refine (QA), or a feature's refine or plan
  // that needs `local/` (the designer and the planner, who get no shell here either).
  const isQa = persona.agent === 'qa';
  const dir = join(home, '.pipeline');
  const handoff = join(dir, `handoff-${issue}.md`);
  const execution = join(dir, `execution-${issue}.json`);
  mkdirSync(dir, { recursive: true });
  rmSync(handoff, { force: true });
  rmSync(execution, { force: true });
  const owner = process.env.GITHUB_REPOSITORY_OWNER ?? '';
  const lead = isQa ? 'This run is your job 2: refine a bug. Change no tracked file.\n\n' : 'You are on the PC for this run: `local/` (the CMaNGOS dump, the client\'s export) is there to read.\n\n';
  writeFileSync(join(dir, 'brief.md'), lead + composeBrief(stage, persona, text, owner, feedback, handoff));
  const where = batchOf(labels);
  begin(issue, stage, handoffSteps(persona.title), where ? batchWhere(where, issue, home) : undefined);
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

// A batch's tracking issue: its gate, on the whole batch.
if (isTracker(labels)) runBatchGate(home, issue, text, labels, persona, rounds, feedback);

// A built change.
const work = workName(issue);
const worktree = worktreeOf(issue, home);
if (!existsSync(worktree)) {
  console.error(`${worktree} does not exist: nothing was built for #${issue}.`);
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
const batched = batchOf(labels);
begin(
  issue,
  'qa',
  [
    { key: 'gates', label: 'gates: rebase on the feature, `npm run check`, unit tests, e2e specs and balance blocks the change calls for' },
    { key: 'push', label: 'work and feature pushed' },
    { key: 'report', label: 'QA reads the gates and the screenshots' },
    { key: 'shots', label: 'screenshots uploaded, report posted' },
  ],
  batched ? batchWhere(batched, issue, home) : undefined,
);

// 1. The gates.
const recorded = join(worktree, '.worktree.json');
const branch = featureBranch(existsSync(recorded) ? readFileSync(recorded, 'utf8') : null, latestMarked(text.comments.map((c) => c.body), 'plan'), issue, labels);
const topic = batchOf(labels);
// A batched issue's balance is measured once for the whole batch, at its gate.
const integrate = ['run', 'integrate', '--', `work/${work}`, '--into', branch, ...(topic ? ['--blocks', 'none'] : [])];
console.log(`The gates: integrate work/${work} into ${branch}${topic ? ' (no balance block: the batch gate runs them)' : ''}.`);
let gates = npm(integrate, worktree, 75);
let merged: MergeResult | null = null;
// The rebase on the feature stopped on a conflict: the merge agent resolves it, then the gates run again (they skip the rebase).
if (gates.code !== 0 && rebaseStopped(worktree)) {
  console.log('The rebase stopped on a conflict: the merge agent.');
  const others = topic ? batchMembers(topic, home).filter((m) => m.number !== issue) : [];
  const answer = answerOf(text.comments, feedback);
  merged = resolveRebase(home, worktree, { branch: `work/${work}`, onto: branch, ours: [mergeSide(text)], theirs: others.map((m) => mergeSide(loadIssue(m.number, home).text)), answer });
  if (merged.outcome !== 'pass') {
    const ask = merged.outcome === 'question';
    const how = ask
      ? '`/redo <your answer>` reruns QA, whose merge agent reads it.'
      : '`/go` reruns QA (its merge agent starts over), or resolve the rebase by hand in the worktree (the catch-up skill), then `/go`.';
    stopped(issue, `the rebase on \`${branch}\` stopped on a conflict the merge agent did not resolve`);
    writeFileSync(handoff, `VERDICT: ${ask ? 'question' : 'changes'}\nSUMMARY: The rebase of the work on \`${branch}\` stopped on a conflict the merge agent did not resolve${ask ? ': it asks the owner first' : ''}.${mergeSection(merged)}\n${how}\n`);
    finish('blocked');
  }
  gates = npm(integrate, worktree, 75);
}
writeFileSync(gatesLog, `${gates.out}\n${gates.err}`);
console.log(tail(gates.out, 3000));
if (gates.code !== 0) {
  writeFileSync(handoff, `VERDICT: changes\nSUMMARY: The gates went red (\`integrate\` exit ${gates.code}), so nothing was looked at on screen.\n\n## The gates failed\n\`npm run integrate -- work/${work} --into ${branch}\` ended red (exit ${gates.code}). The end of its output:\n\n~~~~~\n${tail(`${gates.out}\n${gates.err}`, 6000)}\n~~~~~\n${merged ? mergeSection(merged) : ''}`);
  finish('fail');
}
at(issue, 1);
// integrate rebased the work on the feature and fast-forwarded the feature: both go up. The draft pull request then has no commit
// ahead of the feature and GitHub closes it: a later review reads its diff from the work's opening commit (`workBase`, #305), not
// from it. A feature that does not push is said and stops nothing.
const pushed = run('git', ['push', 'origin', `${branch}:${branch}`], worktree);
if (pushed.code !== 0) console.log(`The feature ${branch} was not pushed: ${pushed.err.trim().slice(0, 300)}`);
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

// 4. The report, the ledger, and whose turn it is.
const verdict = verdictOf(report);
settle(issue);
finish(verdict === 'changes' || verdict === 'question' ? 'fail' : verdict);
