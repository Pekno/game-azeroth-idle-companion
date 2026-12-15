/*
 * `node tools/pipeline/land.ts`: the pipeline's land stage (docs/commands/pipeline.md), its inputs in PIPE_ISSUE, PIPE_ROUND and
 * PIPE_QA_ROUND. Run by a hosted runner from its checkout of the repository, started by a green QA with no stop. It lands ONE issue's
 * feature branch on main with no version, through the halves of `npm run land` (docs/commands/workflow.md): its fragment stays in
 * `release/next/` for the next cut. The job's token does every write but two: the pull request's push and the merge run as the
 * owner's `PIPELINE_TOKEN` (a pull request or a merge made by the job's token starts no workflow: not CI), which the stage takes out
 * of its environment at once and gives only to those calls:
 *   1. a worktree on the feature branch, caught up with `origin/main` (a conflict goes to the merge agent);
 *   2. `land --gate-only` with the job's token: the checks, and the gate when QA's does not cover the rebased branch (`--gated <sha>`,
 *      the commit QA's gates passed at, which QA records at the end of its report);
 *   3. `land --push` as the owner's token: the pull request, whose title is the issue's own (no model writes it); the pull request's
 *      body then closes the issue (`Refs` while hand steps are due) and lists the autopilot's decisions;
 *   4. `land --merge --moved-exit` as the owner's token: CI, the land lock, the squash-merge. A main that gained game code meanwhile, or
 *      conflicts with the branch, exits 10 with the lock kept: `land --catch-up` (the job's token: it runs the branch's code), `--push`, `--merge` again, at most
 *      three rounds; a stop frees the lock (`--unlock`);
 *   5. the clean-up (the worktrees, the work and feature branches, the draft pull request) and the base run (`balance:main`) when the
 *      landing's plan held a block it measures;
 *   6. `stage.ts finish`: the note on the issue, the ledger's row, the slot freed.
 * What landed is read from GitHub, not from an exit code. A failure at any step stops the stage with what failed and where it was left.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { mainGainedGame, unlinkJunction } from '../workflow/lib.ts';
import { at, begin, settle, stopped } from './progress.ts';
import { answerOf, baseRunDue, closingBody, commentBody, featureBranch, gatedOf, gatedSha, landOutcome, landStopped, landTitle, latestMarked, levelInForce, localLeft, unbuiltFault, mergedPr, personaOf, readRetrying, rerunOutcome, tail, touchesGame, workName } from './lib.ts';
import { decisionsSection, withDecisions } from './autopilot.ts';
import { homeDir, hosted, inputs, landWorktree, loadIssue, type MergeResult, mergeSection, mergeSide, must, npm, npmLive, ownEnv, type Ran, rebaseStopped, recordedWorktree, releaseEnv, resolveRebase, restoreBranch, run, runLive, stageFinish, takeReleaseToken, worktreeOf } from './pc.ts';

// First thing: the owner's token leaves the environment, so nothing started below (the checks, the tests, an agent) inherits it.
const ownerToken = takeReleaseToken();
const home = homeDir();
const { issue, round, qaRound, feedback } = inputs();
const { text, labels } = loadIssue(issue, home);
if (!personaOf('land', labels)) throw new Error('land: no persona');
const work = workName(issue);
// The branch the work was cut from (its worktree records it), not one a later plan names.
// A hosted runner has no worktree of the issue: the work branch's opening commit says it (`recordedWorktree`).
const recorded = join(worktreeOf(issue, home), '.worktree.json');
const planOf = latestMarked(text.comments.map((c) => c.body), 'plan');
const branch = featureBranch(existsSync(recorded) ? readFileSync(recorded, 'utf8') : recordedWorktree(home, issue), planOf, issue);
const main = dirname(must('git rev-parse', run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], home)));
// Where `landWorktree` puts it, beside the main checkout.
const rel = resolve(main, '..', `${basename(main)}-land-${work}`);
const handoff = join(home, '.pipeline', `land-${issue}.md`);
const execution = join(home, '.pipeline', `land-${issue}.json`);
mkdirSync(join(home, '.pipeline'), { recursive: true });
rmSync(handoff, { force: true });
rmSync(execution, { force: true });
const steps: string[] = [];
// The status comment shows these as they go (#287); the labels are made precise when a step knows more (the pull request's number).
begin(issue, 'land', [
  { key: 'catch-up', label: 'caught up with `origin/main`' },
  { key: 'check', label: "check, and the gate when QA's does not cover the branch" },
  { key: 'pull-request', label: 'pull request opened' },
  { key: 'merge', label: 'CI and squash-merge' },
  { key: 'clean-up', label: 'clean-up of the worktrees and branches' },
  { key: 'base-run', label: 'base run (`balance:main`)' },
]);
// The job's own token does the reads, the comments and the clean-up (the PC's gh login on a PC).
const own = ownEnv();
// What the job's token may not do: the pull request's push and the merge must start CI, which only the owner's token can. Null: no
// `PIPELINE_TOKEN` on a hosted runner, and the stage stops below before it has done anything.
const pushEnv = releaseEnv(ownerToken);

const finish: (outcome: 'pass' | 'blocked') => never = (outcome) =>
  stageFinish(home, ['--issue', String(issue), '--stage', 'land', '--out', handoff, '--execution', execution, '--outcome', outcome, '--round', round, '--qa-round', qaRound]);

let merged: MergeResult | null = null;
// Set once `--merge` has run: from its first call on, the landing may hold the land lock (tools/workflow/land-lock.ts), which a stop frees.
let merging = false;
const title = landTitle(text.title);
// The level the owner approved with the plan (`levelInForce`): `land` refuses a fragment whose headings give another. None stated: no flag.
const level = levelInForce(text.comments.map((c) => c.body));
/** The land tool on the branch, its arguments as a list: nothing of an issue's text ever meets a shell. */
const tool = (args: readonly string[], timeoutMin: number, env: NodeJS.ProcessEnv = own): Ran => runLive(`land ${args.filter((x) => x.startsWith('--')).join(' ')}`, process.execPath, ['tools/workflow/land.ts', branch, ...(title ? ['--title', title] : []), ...(level ? ['--level', level] : []), ...args], rel, env, timeoutMin);
const git = (args: readonly string[], cwd = rel): Ran => run('git', args, cwd);

function stop(reason: string, r?: Ran): never {
  if (merging) tool(['--unlock'], 2);
  console.log(`Stopped: ${reason}`);
  stopped(issue, reason);
  const log = r ? `\n\n~~~~~\n${tail(`${r.out}\n${r.err}`, 4000)}\n~~~~~` : '';
  writeFileSync(handoff, `SUMMARY: The landing stopped: ${reason}\n\n**The landing stopped:** ${reason}${log}\n\nDone before it: ${steps.join('; ') || 'nothing'}.\nThe landing's worktree is \`${rel}\` on \`${branch}\`: finish by hand from there (\`npm run land -- ${branch} --merge\`, the catch-up skill), or remove it and \`/go\` again.\n${merged ? mergeSection(merged) : ''}`);
  return finish('blocked');
}

if (!pushEnv) {
  const why = "the repository secret `PIPELINE_TOKEN` is not set (a fine-grained personal token of the owner: contents, pull requests, issues and actions, read and write). A pull request or a merge made by the job's own token starts no CI, so the landing does not start without it: set it (Settings > Secrets and variables > Actions), then `/go`.";
  console.log(`Stopped: ${why}`);
  stopped(issue, 'PIPELINE_TOKEN is not set');
  writeFileSync(handoff, `SUMMARY: The landing did not start: PIPELINE_TOKEN is not set.\n\n**Stopped by the pipeline:** ${why}\n\nNothing was done.\n`);
  finish('blocked');
}

/**
 * `/stop` while the landing runs (#85): the labels are read again. Without `pipe:land` the stage ends here: the pull request it
 * opened is closed, the feature branch stays, no report is posted.
 */
const stoppedByOwner = (): boolean => {
  try {
    return readRetrying(() => landStopped(loadIssue(issue, home).labels));
  } catch (e) {
    // A failed read is neither a stop nor a go: the stage ends as a normal block that names the error.
    return stop(`the issue's labels could not be read to check for a \`/stop\`: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const halt = (opened: string | null): never => {
  if (merging) tool(['--unlock'], 2);
  console.log('The owner stopped the landing (`/stop`: `pipe:land` is gone): nothing more is pushed or merged.');
  if (opened) run('gh', ['pr', 'close', opened, '--comment', 'The owner stopped the landing (`/stop`): not merged.'], home, own);
  rmSync(handoff, { force: true });
  return process.exit(0);
};

// A rerun that finds the issue's pull request already merged (a first run stopped after the merge) goes straight to the clean-up.
// Matched by the pull request's number once the run knows it, else by its head branch and its `Closes #n` (`mergedPr`).
const mergedView = (number?: number): { number: number; title: string } | null => {
  const r = run('gh', ['pr', 'list', '--head', branch, '--state', 'merged', '--json', 'number,title,body'], home, own);
  return r.code === 0 ? mergedPr(r.out, issue, number) : null;
};
const alreadyMerged = mergedView();
const straightToCleanup = rerunOutcome(alreadyMerged) === 'cleanup';
if (alreadyMerged) steps.push(`pull request #${alreadyMerged.number} found merged: straight to the clean-up`);

let pr: string | null = null;
let mergeOut = '';
if (!straightToCleanup) {
  const unbuilt = unbuiltFault(planOf);
  if (unbuilt) stop(unbuilt);
  if (!title) stop('the issue has no title the landing can use (no accent, no version prefix).');
  // 1. The landing's worktree, on the feature, holding origin/main.
  must('git fetch', git(['fetch', 'origin'], home));
  if (restoreBranch(home, branch) === 'none') stop(`the feature branch \`${branch}\` does not exist (not local, not on origin): QA's gates never integrated the work.`);
  // Junctions to the main checkout's own folders, as worktree:new makes them: nothing is copied, nothing of local/ can be lost.
  const made = landWorktree(home, branch, issue);
  if (made.error) stop(made.error, made.detail);
  const headBefore = must('git rev-parse', git(['rev-parse', 'HEAD']));
  let gainedGame = false;
  if (git(['merge-base', '--is-ancestor', 'origin/main', 'HEAD']).code !== 0) {
    const base = must('git merge-base', git(['merge-base', 'HEAD', 'origin/main']));
    gainedGame = mainGainedGame(must('git diff', git(['diff', '--name-only', base, 'origin/main'])).split(/\r?\n/).filter(Boolean), touchesGame);
    const rebased = git(['rebase', 'origin/main']);
    if (rebased.code !== 0) {
      if (!rebaseStopped(rel)) stop('the rebase on `origin/main` failed before any conflict.', rebased);
      // `main` moved since the gates and a conflict stopped the rebase: the merge agent, with the issue's spec and plan.
      const answer = answerOf(text.comments, feedback);
      merged = resolveRebase(home, rel, { branch, onto: 'origin/main', ours: [mergeSide(text)], theirs: [], answer });
      if (merged.outcome !== 'pass') stop(merged.outcome === 'question' ? 'the rebase on `origin/main` stopped on a conflict, and the merge agent asks the owner first (below): `/redo <your answer>`.' : '`main` moved since the gates and the merge agent did not resolve the conflict (below): catch it up by hand (the catch-up skill), then `/go`.');
      steps.push('rebased on origin/main, a conflict resolved by the merge agent');
    } else steps.push('rebased on origin/main');
  }
  const headAfter = must('git rev-parse', git(['rev-parse', 'HEAD']));

  // A rerun after the pull request was opened goes straight to the merge: on a runner the worktree of the first attempt is gone, but its
  // work is on GitHub (the pushed branch, the open pull request).
  const openPr = (): string | null => {
    const r = run('gh', ['pr', 'view', branch, '--json', 'number,state', '-q', 'select(.state == "OPEN") | .number'], rel, own);
    return r.code === 0 && /^\d+$/.test(r.out.trim()) ? r.out.trim() : null;
  };
  let prNumber = openPr();
  // An open pull request whose branch the rebase above rewrote (a conflict the merge agent resolved) goes up again: without it GitHub
  // would be asked to merge the old, conflicting branch (#174).
  const onOrigin = git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`]);
  const stale = onOrigin.code !== 0 || onOrigin.out.trim() !== headAfter;

  // 2. The checks, and the gate when QA's does not cover what lands. QA records the commit its gates passed at in its report; without
  // a record (a QA from before it did), or when main gained game code, the whole gate runs here.
  at(issue, 1);
  if (!prNumber || stale) {
    const gated = gatedSha({ qa: gatedOf(text.comments.map((c) => c.body)), headBefore, headAfter, mainGainedGame: gainedGame });
    steps.push(gated ? `QA's gates cover ${gated.slice(0, 10)}: check only` : "QA's gates do not cover the branch: the whole gate runs");
    if (stoppedByOwner()) halt(null);
    const gate = tool(['--gate-only', '--no-balance-main', ...(gated ? ['--gated', gated] : [])], hosted() ? 180 : 60);
    if (gate.code !== 0) stop('`land --gate-only` failed: the checks or the gate went red.', gate);
    if (stoppedByOwner()) halt(null);
    // 3. The pull request, as the owner: its push and its opening start CI.
    at(issue, 2);
    const pushed = tool(['--push'], 10, pushEnv!);
    if (pushed.code !== 0) stop('`land --push` failed: the push or the pull request did.', pushed);
    prNumber ??= /https:\/\/github\.com\/\S+\/pull\/(\d+)/.exec(pushed.out)?.[1] ?? openPr();
  }
  pr = prNumber;
  steps.push(`pull request ${pr ? `#${pr}` : 'opened'}`);
  // The pull request always closes the issue it lands: the land tool reads `Closes #n` from the fragments' notes alone, which a
  // builder may leave out. Added before the merge, GitHub lists the pull request on the issue at once and closes the issue on the
  // merge (`--merge` squashes with the body as it is then). A failure here is said and stops nothing. An issue whose plan still has a
  // `(local)` step (an import, a bake…) is referred to, never closed: it waits at `pipe:local`.
  const local = localLeft(planOf).length > 0;
  if (local) steps.push(`#${issue} refs, not closes: hand steps due`);
  const closes = local ? `\`Refs #${issue}\`` : `\`Closes #${issue}\``;
  // On autopilot: every decision the Game Designer took for the owner, listed in the pull request to read after the fact.
  const decided = (() => {
    try {
      const repo = process.env.GH_REPO ?? process.env.GITHUB_REPOSITORY ?? '';
      return decisionsSection({ number: issue, comments: text.comments }, repo ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repo}` : '');
    } catch (e) {
      steps.push(`the autopilot's decisions NOT listed in the pull request (${String(e).slice(0, 120)})`);
      return null;
    }
  })();
  if (pr) {
    const view = run('gh', ['pr', 'view', pr, '--json', 'body', '-q', '.body'], rel, own);
    const body = view.code === 0 ? withDecisions(closingBody(view.out, issue, local), decided) : null;
    if (body === null) steps.push(`the pull request's body not read: ${closes} NOT checked`);
    else if (body !== view.out) {
      const file = join(home, '.pipeline', `land-${issue}-pr-body.md`);
      writeFileSync(file, body);
      const edited = run('gh', ['pr', 'edit', pr, '--body-file', file], rel, own);
      rmSync(file, { force: true });
      steps.push(edited.code === 0 ? `${closes}${decided ? " and the autopilot's decisions" : ''} in the pull request` : `${closes} NOT added to the pull request (\`gh pr edit\` failed)`);
    }
  }
  // CI takes a few seconds to report its check on a new pull request, and the merge reads « none ran » as a failure: wait for it.
  for (let i = 0; i < 30; i++) {
    const checks = run('gh', ['pr', 'checks', branch], rel, own);
    if (!/no checks reported/i.test(`${checks.out}${checks.err}`)) break;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10_000);
  }

  // 4. CI, the land lock, the merge: as the owner. The guard reads the issue's labels right before the merge.
  at(issue, 3, pr ? `CI on #${pr} and squash-merge` : undefined);
  if (stoppedByOwner()) halt(pr);
  const guard = `${JSON.stringify(process.execPath)} ${JSON.stringify(join(home, 'tools', 'pipeline', 'land-guard.ts'))} ${issue}`;
  merging = true;
  const mergeEnv = { ...pushEnv!, LAND_GUARD: guard };
  // CI (about 11 min) plus a wait for the land lock, which another landing may hold for up to its TTL (45 min) before it is taken over.
  const mergeMin = 75;
  // The base run is the stage's own (below), on a runner's time: the tool only says whether it is due.
  const MERGE = ['--merge', '--moved-exit', '--no-balance-main'];
  let landed = tool(MERGE, mergeMin, mergeEnv);
  mergeOut += landed.out;
  // Exit 10: main gained game code while CI ran, or conflicts with the branch (the lock, if taken, is kept). The branch catches up (the job's token: it runs the branch's code
  // and plays the scoped e2e again), goes up again as the owner, and the merge is asked again.
  for (let moved = 0; landed.code === 10 && moved < 3; moved++) {
    steps.push(`main moved under the branch (round ${moved + 1}): caught up and checked again`);
    let caught = tool(['--catch-up'], hosted() ? 180 : 60);
    if (caught.code === 11 && rebaseStopped(rel)) {
      merged = resolveRebase(home, rel, { branch, onto: 'origin/main', ours: [mergeSide(text)], theirs: [], answer: answerOf(text.comments, feedback) });
      if (merged.outcome !== 'pass') stop(merged.outcome === 'question' ? 'the catch-up with `origin/main` stopped on a conflict, and the merge agent asks the owner first (below): `/redo <your answer>`.' : 'the catch-up with `origin/main` stopped on a conflict the merge agent did not resolve (below).');
      caught = tool(['--catch-up'], hosted() ? 180 : 60);
    }
    if (caught.code !== 0) stop('`land --catch-up` failed: the rebase, or the scoped e2e after it.', caught);
    if (stoppedByOwner()) halt(pr);
    const again = tool(['--push'], 10, pushEnv!);
    if (again.code !== 0) stop('`land --push` failed after the catch-up.', again);
    landed = tool(MERGE, mergeMin, mergeEnv);
    mergeOut += landed.out;
  }
  if (landed.code === 10) stop('`main` kept moving under the branch: three catch-ups were not enough.', landed);
  // Stopped during CI: the guard refused the merge (`--merge` failed, nothing merged).
  if (landed.code !== 0 && stoppedByOwner() && mergedView(pr ? Number(pr) : undefined) === null) halt(pr);
  // `--merge` may fail after the merge (the main checkout, the import lock): GitHub says what landed, not the exit code (#43).
  if (landed.code !== 0) git(['fetch', 'origin'], home);
  const after = landed.code === 0 ? null : mergedView(pr ? Number(pr) : undefined);
  const outcome = landOutcome(landed.code, after !== null);
  if (outcome === 'stop') stop('`land --merge` failed: CI went red, or the guard refused.', landed);
  if (outcome === 'landed-after-error') steps.push(`\`land --merge\` exited ${landed.code} after the merge of #${after?.number} (the main checkout or the import lock: look at its log)`);
  // The main checkout may not have followed (a dirty tree): read origin/main itself.
  git(['fetch', 'origin', 'main'], home);
  steps.push(`#${pr ?? after?.number ?? '?'} squash-merged into main, with no version`);
}
if (alreadyMerged && straightToCleanup) {
  at(issue, 3, `#${alreadyMerged.number} already merged`);
  pr = String(alreadyMerged.number);
}

at(issue, 4);
// 5. The clean-up. Junctions are unlinked, never deleted through (`unlinkJunction`: a junction on Windows, a symlink on Linux).
for (const link of ['node_modules', 'local']) {
  if (!existsSync(join(rel, link))) continue; // a rerun on a fresh runner has no landing worktree
  try {
    unlinkJunction(join(rel, link));
  } catch (e) {
    stop(`#${pr} landed, but the junction \`${link}\` of the landing's worktree could not be unlinked (${String(e)}): remove that worktree by hand, never recursively.`);
  }
}
if (existsSync(rel)) git(['worktree', 'remove', '--force', rel], home);
git(['branch', '-D', branch], home);
// The issue's worktree, work branch and draft pull request.
{
  // A runner has no worktree of the issue (the build's was another job's): only the PC's, or a rerun's, has one to take away.
  if (existsSync(worktreeOf(issue, home))) {
    const removed = npm(['run', 'worktree:remove', '--', work], main, 10);
    if (removed.code !== 0) console.log(`worktree:remove ${work}: ${tail(removed.out + removed.err, 400)}`);
  }
  git(['branch', '-D', `work/${work}`], home);
  run('gh', ['pr', 'close', `work/${work}`, '--delete-branch', '--comment', commentBody(`Landed as pull request #${pr}, with no version.`, process.env)], home, own);
  // The draft pull request may never have been opened (a refused token), and closing it is what deletes the branch: said again here.
  git(['push', 'origin', '--delete', `work/${work}`], home);
}
// The base run main's next landing is compared with, when this landing's plan held a block it measures (the climb, the routes): under
// the gate lock, a failure here stops nothing. A rerun that found the pull request merged does not know the plan: no run.
if (baseRunDue(mergeOut)) {
  at(issue, 5, 'base run (`balance:main`, under the gate lock)');
  // On a hosted runner (4 cores) the climb takes about an hour; the file lands in `local/workflow/`, which the workflow caches for the next jobs.
  const base = npmLive('balance:main (the base run on main)', ['run', 'balance:main'], main, hosted() ? 150 : 30);
  steps.push(base.code === 0 ? 'base run measured' : 'base run NOT measured (run `npm run balance:main`)');
} else steps.push("no base run: the landing's plan held no block `balance:main` measures");

// 6. The note, the ledger, the slot.
writeFileSync(handoff, `SUMMARY: Landed with no version as pull request #${pr}: « ${title || alreadyMerged?.title || 'the change'} ». Its player lines, if any, wait for the next cut.\n\n${steps.map((s) => `- ${s}`).join('\n')}\n`);
settle(issue);
finish('pass');
