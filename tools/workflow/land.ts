import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  capture,
  closedIssues,
  currentBranch,
  type Fragment,
  type FragmentLevel,
  fetchAssets,
  foldFragments,
  foldNotes,
  fragmentCollisions,
  fragmentLevel,
  fragmentProblems,
  git,
  gitOk,
  IMPORT_PATHS,
  isClean,
  landProblems,
  lanesOf,
  mainCheckout,
  mainGainedGame,
  MAIN_BEFORE_BLOCKS,
  mergeConflicts,
  NODE_STEPS,
  ownFragmentNames,
  prBody,
  readFragments,
  rebaseInProgress,
  run,
  secs,
  upperDrive,
} from './lib.ts';
import { runGate } from './gate-run.ts';
import { createLanding, fail, type Pr, readLockRef } from './landing.ts';
import { freeArgs, IMPORT_LOCK_REF } from './land-lock.ts';
import { type Plan, planFor, planLines } from './scope.ts';
import { RELEASE_REBASE_EXIT, touchesGame } from '../pipeline/lib.ts';

/*
 * A landing puts a finished branch on main with NO version (the owner, 2026-12-01): one pull request, squash-merged as its English
 * title, its fragments left in release/next/ for the next cut (release.ts). It makes no commit: the branch goes up as it is.
 *
 *   npm run land -- feat/<topic> --title "<English title>" [--level none|fix|minor] [--gated <sha>] [--e2e all|none|a,b]
 *                   [--blocks none|a,b] [--workers n] [--no-lock] [--no-balance-main] [--dry-run]
 *       everything in one process, for a session: the checks, the gate, the push and pull request, CI, the lock, the merge.
 *   The halves, for the pipeline's token split (the job's token runs the code, the owner's token writes where it must start CI):
 *     --gate-only         the checks and the gate; writes nothing to GitHub                                  (job token)
 *     --push              the checks, the branch pushed and the pull request opened (a pushed one updated)    (owner's token)
 *     --merge [--moved-exit]
 *                         CI, the land lock, the moved-main rule, the squash-merge, the main checkout follows (owner's token);
 *                         with --moved-exit a main to catch up with exits MOVED_EXIT, the lock kept
 *     --catch-up          rebase on origin/main and rerun the scoped e2e here; pushes nothing                  (job token)
 *     --unlock            frees the land lock when this branch holds it
 *   A moved main (game code gained, or a conflict), in halves: `--merge --moved-exit` exits 10, then `--catch-up`, `--push`, `--merge --moved-exit` again.
 *   The title is kept in .git/ga-land.json (as release.ts keeps its own), so `--push` and `--merge` reruns need not repeat it.
 *   --dry-run prints every write (push, gh, lock, merge) and runs no gate.
 */

const USAGE = `Usage:
  npm run land -- feat/<topic> --title "<English title>" [--level none|fix|minor] [--gated <sha>] [--e2e all|none|a,b]
                  [--blocks none|a,b] [--workers n] [--no-lock] [--no-balance-main] [--dry-run]
  npm run land -- feat/<topic> --gate-only | --push | --merge [--moved-exit] | --catch-up | --unlock   (the halves)`;

/** `--merge --moved-exit` exits with this when main gained game code or conflicts with the branch: the caller then runs `--catch-up`, `--push` and `--merge` again. The land lock is kept. */
const MOVED_EXIT = 10;
/** A rebase that stops on a conflict exits with this (left in progress: resolve it, then rerun), as release.ts does. */
const REBASE_EXIT = RELEASE_REBASE_EXIT;
/** How many times main may move under a landing before it gives up. */
const MOVED_ROUNDS = 3;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    title: { type: 'string' },
    level: { type: 'string' },
    gated: { type: 'string' },
    e2e: { type: 'string' },
    blocks: { type: 'string' },
    workers: { type: 'string' },
    'no-lock': { type: 'boolean' },
    'no-balance-main': { type: 'boolean' },
    'gate-only': { type: 'boolean' },
    push: { type: 'boolean' },
    merge: { type: 'boolean' },
    'moved-exit': { type: 'boolean' },
    'catch-up': { type: 'boolean' },
    unlock: { type: 'boolean' },
    'dry-run': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
const dry = values['dry-run'] === true;
const halves = (['gate-only', 'push', 'merge', 'catch-up', 'unlock'] as const).filter((h) => values[h]);
if (halves.length > 1) fail(`${halves.map((h) => `--${h}`).join(' and ')} are separate halves: run one at a time.\n${USAGE}`);
if (values['moved-exit'] && !values.merge) fail('--moved-exit goes with --merge.');
const half = halves[0] ?? null;
if (values.level !== undefined && !['none', 'fix', 'minor'].includes(values.level)) fail(`--level takes none, fix or minor (got « ${values.level} »).`);
if (values.workers !== undefined && !/^[1-9]\d*$/.test(values.workers)) fail('--workers takes a whole number, 1 or more.');
const levelAsked = (values.level as FragmentLevel | undefined) ?? null;

const top = upperDrive(git(['rev-parse', '--show-toplevel']));
const main = mainCheckout(top);
const branch = positionals[0] ?? currentBranch(top);
const stateFile = upperDrive(git(['rev-parse', '--path-format=absolute', '--git-path', 'ga-land.json'], top));

const { remote, waitChecks, guardStop, takeLandLock, unlock, mergePr, followMain, ensureLaneLabels } = createLanding({ top, main, dry, keepLockOnExit: MOVED_EXIT, rerun: 'rerun --merge' });

/* ---------- the title, kept between the halves ---------- */

function readTitle(): string {
  try {
    const s = JSON.parse(readFileSync(stateFile, 'utf8')) as { branch: string; title: string };
    return s.branch === branch ? s.title : '';
  } catch {
    return '';
  }
}

/** The title asked for, else the one an earlier half kept; kept when given (never in a dry run). */
function titleOf(): string {
  const given = values.title?.trim();
  if (given && !dry) writeFileSync(stateFile, `${JSON.stringify({ branch, title: given })}\n`);
  return given ?? readTitle();
}

/* ---------- the checks ---------- */

interface Facts {
  own: Fragment[];
  changed: string[];
  level: FragmentLevel;
}

/** What the branch holds against origin/main, then `landProblems` on it (the one decision of what is refused). */
function checks(title: string, o: { containsMain: boolean | null; needTitle: boolean }): Facts {
  git(['fetch', 'origin'], top);
  const base = git(['merge-base', 'HEAD', 'origin/main'], top);
  const nameStatus = git(['diff', '--no-renames', '--name-status', `${base}..HEAD`, '--', 'release/next'], top);
  const names = ownFragmentNames(nameStatus);
  // main holds other branches' fragments too: only the ones this branch added are read, for the level, the body and the Closes lines.
  const own = readFragments(top).filter((f) => names.includes(f.name));
  const changed = git(['diff', '--name-only', 'origin/main...HEAD'], top).split(/\r?\n/).filter(Boolean);
  const touchesImport = changed.some((p) => IMPORT_PATHS.includes(p));
  const level = fragmentLevel(own);
  const problems = landProblems({
    branch,
    clean: isClean(top),
    containsMain: o.containsMain ?? gitOk(['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], top),
    changelogTouched: changed.includes('src/ui/changelog.ts'),
    // A half that never reads the title (the gate, the catch-up) is not refused for lacking one.
    title: title || (o.needTitle ? '' : 'untitled'),
    ownFragments: names,
    collisions: fragmentCollisions(nameStatus),
    fragmentProblems: fragmentProblems(own),
    levelAsked,
    levelFound: level,
    touchesImport,
    importLockHeld: touchesImport && readLockRef(IMPORT_LOCK_REF, top).holder?.branch === branch,
  });
  console.log(`Fragments of this landing: ${names.length ? names.join(', ') : 'none'}`);
  console.log(`Level found: ${level}${level === 'none' ? ' (no line for the player)' : level === 'fix' ? ' (only « Corrections »)' : ''}`);
  if (problems.length) fail(`Refused:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  return { own, changed, level };
}

/* ---------- the gate ---------- */

const timings: [string, number][] = [];
function step(label: string, fn: () => number): void {
  console.log(`\n=== ${label} ===`);
  const t = Date.now();
  const code = fn();
  timings.push([label, Date.now() - t]);
  if (code !== 0) fail(`\n${label} failed (exit ${code}) after ${secs(Date.now() - t)}. ${branch} is not landed.`);
}

function planOf(changed: readonly string[]): Plan {
  return planFor(changed, { e2e: values.e2e, blocks: values.blocks }, (s) => existsSync(join(top, 'tests', 'e2e', `${s}.spec.ts`)));
}

/** Why `--gated` is not enough (a reason to say), or null: the caller's gate ran at this very commit, and main gained no game code since its base. */
function gatedStale(): string | null {
  const sha = values.gated!;
  const head = git(['rev-parse', 'HEAD'], top);
  if (!head.startsWith(sha) && !sha.startsWith(head)) return `HEAD is ${head.slice(0, 10)}, not the gated ${sha.slice(0, 10)}`;
  const base = git(['merge-base', 'HEAD', 'origin/main'], top);
  const gained = git(['diff', '--name-only', base, 'origin/main'], top).split(/\r?\n/).filter(Boolean);
  return mainGainedGame(gained, touchesGame) ? `origin/main gained game code since the branch's base (${gained.length} paths)` : null;
}

async function gate(changed: readonly string[]): Promise<void> {
  const plan = planOf(changed);
  console.log(`\n${planLines(plan, changed.length).join('\n')}`);
  const stale = values.gated ? gatedStale() : null;
  if (values.gated && !stale) console.log(`\nThe gate already ran at ${values.gated.slice(0, 10)} (--gated): check only.`);
  else if (values.gated) console.log(`\n--gated ${values.gated.slice(0, 10)} no longer holds: ${stale}. The whole gate runs.`);
  if (dry) {
    console.log(`[dry-run] gate skipped (${values.gated && !stale ? 'check only' : `check, unit tests, e2e ${Array.isArray(plan.e2e) ? plan.e2e.join(',') : plan.e2e}, blocks ${plan.blocks.join(',') || 'none'}`})`);
    return;
  }
  if (!fetchAssets(top)) fail("The client's pictures could not be fetched (npm run assets:fetch).");
  if (values.gated && !stale) {
    step('check (tsc, both configs)', () => run(process.execPath, NODE_STEPS.checkApp, { cwd: top }) || run(process.execPath, NODE_STEPS.checkSim, { cwd: top }));
    return;
  }
  await runGate({
    dir: top,
    plan,
    name: branch.replace(/^feat\//, ''),
    lockLabel: `land ${branch}`,
    noLock: values['no-lock'] === true,
    workers: values.workers,
    e2eFlag: values.e2e,
    changed,
    step,
    timing: (label, ms) => timings.push([label, ms]),
  });
}

/* ---------- the push and the pull request ---------- */

/** The branch's pull request when it has an open one. */
function openPr(): Pr | null {
  const r = capture('gh', ['pr', 'view', branch, '--json', 'number,title,body,headRefName,state,url'], { cwd: top });
  if (r.code !== 0) return null;
  const pr = JSON.parse(r.out) as Pr;
  return pr.state === 'OPEN' ? pr : null;
}

/** Pushes the branch as it is (leased when the remote has it: a catch-up rebased it) and opens the pull request, with no milestone. */
function pushHalf(title: string, f: Facts): void {
  const onRemote = capture('git', ['ls-remote', '--heads', 'origin', branch], { cwd: top }).out !== '';
  remote('git', ['push', ...(onRemote ? ['--force-with-lease'] : ['-u']), 'origin', branch]);
  const existing = openPr();
  if (existing) return console.log(`\nPR #${existing.number} is open already: its branch is updated.\n${existing.url}`);
  const lanes = lanesOf(f.changed);
  ensureLaneLabels(lanes);
  const closes = closedIssues(f.own.flatMap((x) => [x.changelog, x.notes]));
  const body = prBody({ sections: foldFragments(f.own), notes: foldNotes(f.own), closes });
  const tmp = mkdtempSync(join(tmpdir(), 'ga-pr-'));
  const bodyFile = join(tmp, 'body.md');
  writeFileSync(bodyFile, body);
  console.log(`\nPR body:\n${body}`);
  const args = ['pr', 'create', '--base', 'main', '--head', branch, '--title', title, '--body-file', bodyFile];
  for (const lane of lanes) args.push('--label', `lane:${lane}`);
  const url = remote('gh', args);
  rmSync(tmp, { recursive: true, force: true });
  if (url) console.log(`\nPR: ${url}\nWhen CI is green: npm run land -- ${branch} --merge`);
}

/* ---------- the catch-up: main moved under the branch ---------- */

/** Rebases on origin/main (a conflict exits REBASE_EXIT, the rebase left in progress) and plays the scoped e2e again: no balance, nothing pushed. */
async function catchUp(): Promise<void> {
  if (rebaseInProgress(top)) fail('A rebase is already stopped here: resolve it (git rebase --continue), then rerun.');
  git(['fetch', 'origin'], top);
  if (gitOk(['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], top)) console.log('The branch already contains origin/main: no rebase.');
  else if (dry) console.log('[dry-run] git rebase origin/main');
  else {
    console.log('$ git rebase origin/main');
    const r = capture('git', ['rebase', 'origin/main'], { cwd: top });
    if (r.code !== 0) {
      console.error(r.out);
      if (rebaseInProgress(top)) {
        console.error('The rebase on origin/main stopped on a conflict: resolve it (git rebase --continue), then rerun --catch-up.');
        process.exit(REBASE_EXIT);
      }
      fail('The rebase on origin/main failed.');
    }
  }
  const changed = git(['diff', '--name-only', 'origin/main...HEAD'], top).split(/\r?\n/).filter(Boolean);
  // The scoped e2e again, and the check and unit tests runGate always plays with it; the balance blocks are not run again.
  const plan: Plan = { ...planOf(changed), blocks: [], heavySkipped: [] };
  console.log(`\nThe scoped e2e runs again on the rebased branch: ${Array.isArray(plan.e2e) ? plan.e2e.join(', ') || 'none' : plan.e2e}.`);
  if (dry) return console.log('[dry-run] gate skipped');
  if (!fetchAssets(top)) fail("The client's pictures could not be fetched (npm run assets:fetch).");
  await runGate({ dir: top, plan, name: branch.replace(/^feat\//, ''), lockLabel: `land ${branch} (catch-up)`, noLock: values['no-lock'] === true, workers: values.workers, e2eFlag: values.e2e, changed, step, timing: (label, ms) => timings.push([label, ms]) });
}

/* ---------- the merge ---------- */

async function mergeHalf(title: string, f: Facts): Promise<void> {
  // The plan is read before the merge: after it, origin/main holds the branch and its diff is empty.
  const planned = planOf(f.changed);
  let pr = openPr();
  if (!pr) {
    if (!dry) fail(`${branch} has no open pull request: run --push first.`);
    console.log('[dry-run] no open pull request yet: the one --push would open stands in.');
    pr = { number: 0, title, body: prBody({ sections: foldFragments(f.own), notes: foldNotes(f.own), closes: closedIssues(f.own.flatMap((x) => [x.changelog, x.notes])) }), headRefName: branch, state: 'OPEN', url: '<the pull request>' };
  }
  console.log(`PR #${pr.number} ${pr.title}\n${pr.url}`);

  // CI, then the land lock (every landing takes it), then « must the branch catch up? » up to the merge: it conflicts with main (any
  // path), or main gained game code since its base. A conflict is also read before CI, which GitHub does not start on such a branch.
  const conflict = (): string | null => (mergeConflicts('HEAD', 'origin/main', top) ? 'The branch conflicts with origin/main' : null);
  for (let round = 0; ; round++) {
    git(['fetch', 'origin'], top);
    let why = conflict();
    if (!why) {
      waitChecks(pr);
      await takeLandLock(branch);
      git(['fetch', 'origin'], top);
      const base = git(['merge-base', 'HEAD', 'origin/main'], top);
      const gained = git(['diff', '--name-only', base, 'origin/main'], top).split(/\r?\n/).filter(Boolean);
      why = conflict() ?? (mainGainedGame(gained, touchesGame) ? `origin/main gained game code since the branch's base (${gained.length} paths)` : null);
    }
    if (!why) break;
    console.log(`${why}: the branch must catch up before it lands.`);
    if (values['moved-exit'] && !dry) {
      console.log(`Catching up is left to \`--catch-up\`, \`--push\` and \`--merge\` again: exit ${MOVED_EXIT}, the land lock kept if taken.`);
      process.exit(MOVED_EXIT);
    }
    if (round >= MOVED_ROUNDS) fail(`main moved ${MOVED_ROUNDS} times under ${branch}: rerun --merge when it is quieter.`);
    await catchUp();
    remote('git', ['push', '--force-with-lease', 'origin', branch]);
    if (dry) break;
  }
  guardStop();
  mergePr(pr);
  followMain();

  // The import lock goes with the branch that held it.
  const lock = readLockRef(IMPORT_LOCK_REF, top);
  if (lock.sha && lock.holder?.branch === branch) {
    remote('git', freeArgs(lock.sha, IMPORT_LOCK_REF));
    console.log('Import lock freed.');
  }
  const heavy = planned.blocks.filter((b) => MAIN_BEFORE_BLOCKS.includes(b));
  if (heavy.length) {
    console.log(`\nThe landing's plan held ${heavy.join(', ')}: main's base run is due (\`npm run balance:main\`).`);
    if (dry) console.log('[dry-run] npm run balance:main');
    else if (values['no-balance-main']) console.log('--no-balance-main: not run.');
    else if (run(process.execPath, ['tools/workflow/main-before.ts'], { cwd: main }) !== 0) console.log('balance:main failed: run it by hand (`npm run balance:main`).');
  }
  console.log(`\nLanded with no version: the fragments stay in release/next/ for the next cut. The decisions are in the PR description and in the squash commit's body (git log).`);
}

/* ---------- main ---------- */

const t0 = Date.now();
if (values.unlock) {
  unlock(branch);
  process.exit(0);
}
if (!/^feat\//.test(branch)) fail(`${branch}: land a feat/<topic> branch (pass it, or switch to it).\n${USAGE}`);
if (currentBranch(top) !== branch) fail(`You are on ${currentBranch(top)}, not on ${branch}: switch to it first (a landing runs in the branch's own tree).`);

const title = titleOf();
if (half === 'catch-up') {
  // The rebase is the point: only the working tree is asked to be clean.
  if (!isClean(top)) fail('The working tree is not clean: commit your work first.');
  await catchUp();
} else if (half === 'gate-only') {
  const f = checks(title, { containsMain: null, needTitle: false });
  await gate(f.changed);
} else if (half === 'push') {
  pushHalf(title, checks(title, { containsMain: true, needTitle: true }));
} else if (half === 'merge') {
  // A main that moved is the merge's own rule (below), not a refusal.
  await mergeHalf(title, checks(title || readTitle(), { containsMain: true, needTitle: false }));
} else {
  const f = checks(title, { containsMain: null, needTitle: true });
  await gate(f.changed);
  pushHalf(title, f);
  await mergeHalf(title, f);
}
console.log(`\nDone in ${secs(Date.now() - t0)}.`);
