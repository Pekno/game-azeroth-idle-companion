import { existsSync, readdirSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { baseCommits } from './compare.ts';
import { runGate } from './gate-run.ts';
import { ancestorsFor, changelogTop, conflicted, fetchAssets, git, gitOk, isClean, isLink, mainBeforeNotes, mainCheckout, npm, ownCodeChanged, rebaseInProgress, run, sameText, scopeBase, secs, upperDrive, worktreeOf } from './lib.ts';
import { planFor, planLines } from './scope.ts';

/*
 * npm run integrate -- <branch> --into <feature> [--full] [--e2e all|none|a,b] [--blocks none|a,b] [--workers n] [--no-lock] [--plan [--paths a,b]]
 *
 * Takes a worktree's branch (work/<name>, or the bare <name>) into its feature branch: rebases it on the feature in its
 * worktree (a conflict stops there: resolve, `git rebase --continue`, rerun), refreshes node_modules when the lockfile
 * moved, runs check and ALL the unit tests (only the docs guards for a docs-only change), then only the e2e specs and the balance blocks the change touches
 * (tools/workflow/scope.ts), from the worktree (the e2e on its own port), and on green fast-forwards the feature. The first
 * failing step stops it with its output shown. A balance difference is information, never a failure.
 * The gates wait for the machine's gate lock (lock.ts): one heavy job at a time, whichever worktree starts it.
 *
 * The three levels: while working, check + the related unit tests; here, the scope; at a cut (`release --finish`), the full e2e once.
 */

const USAGE = `Usage: npm run integrate -- <work/name | name> --into <feat/topic> [options]
  --full                    the full e2e (and no balance unless --blocks)
  --e2e all|none|a,b        the e2e specs to run, instead of the scope's (--no-e2e = --e2e none)
  --blocks none|a,b         the balance blocks to run, instead of the scope's (heavy ones allowed)
  --workers n               the e2e's workers (Playwright's default otherwise): fewer on a loaded machine
  --no-lock                 run the gates without waiting for the machine's gate lock (one heavy job at a time)
  --plan                    print what would run and exit: nothing is rebased or run
  --paths a,b               with --plan: the changed paths to plan for, instead of the branch's diff`;

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    into: { type: 'string' },
    'no-e2e': { type: 'boolean' },
    e2e: { type: 'string' },
    blocks: { type: 'string' },
    full: { type: 'boolean' },
    plan: { type: 'boolean' },
    paths: { type: 'string' },
    workers: { type: 'string' },
    'no-lock': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
if (values.paths && !values.plan) fail('--paths only goes with --plan.');
if (values.workers !== undefined && !/^[1-9]\d*$/.test(values.workers)) fail('--workers takes a whole number, 1 or more.');
const planOnly = values.plan === true;
const fakePaths = values.paths ? values.paths.split(',').map((p) => p.trim()).filter(Boolean) : null;
if (!planOnly || !fakePaths) {
  if (positionals.length !== 1 || !values.into) fail(USAGE);
}

const name = (positionals[0] ?? 'plan').replace(/^work\//, '');
const branch = `work/${name}`;
const feature = values.into ?? '';
const cwd0 = process.cwd();
const main = mainCheckout(cwd0);

const e2eFlag = values.e2e ?? (values['no-e2e'] ? 'none' : undefined);

/**
 * What to say before anything long runs about the base runs of the blocks the plan runs: a default block with no run for the
 * checkout's merge-base with origin/main (local/workflow/main-v<X.Y.Z>@<sha>-climb.json, `npm run balance:main`, issue #178), and
 * a run that is only the nearest older one (stale) or has no commit in its name (legacy). None when every base is exact.
 */
function baseRunLines(checkout: string, blocks: readonly string[]): string[] {
  try {
    const version = changelogTop(readFileSync(join(checkout, 'src', 'ui', 'changelog.ts'), 'utf8')).version;
    const dir = join(main, 'local', 'workflow');
    const { base, commits } = baseCommits(checkout);
    return mainBeforeNotes(existsSync(dir) ? readdirSync(dir) : [], (b) => ancestorsFor(commits, b), version, base, blocks);
  } catch {
    return [];
  }
}

/** The changed paths of the branch against the feature (a rebase doesn't change them), main's newer commits left out (#613). */
function changedPaths(): string[] {
  if (fakePaths) return fakePaths;
  return git(['diff', '--name-only', scopeBase(feature, branch, main), branch], main).split(/\r?\n/).filter(Boolean);
}

if (planOnly) {
  if (!fakePaths) {
    if (!gitOk(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], main)) fail(`The branch ${branch} does not exist.`);
    if (!gitOk(['rev-parse', '--verify', '--quiet', `refs/heads/${feature}`], main)) fail(`The feature branch ${feature} does not exist.`);
  }
  const base = worktreeOf(branch, main)?.path ?? cwd0;
  const changed = changedPaths();
  const plan = planFor(changed, { full: values.full, e2e: e2eFlag, blocks: values.blocks }, (s) => existsSync(join(upperDrive(base), 'tests', 'e2e', `${s}.spec.ts`)));
  console.log([...planLines(plan, changed.length), ...baseRunLines(upperDrive(base), plan.blocks)].join('\n'));
  process.exit(0);
}

if (!gitOk(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], main)) fail(`The branch ${branch} does not exist.`);
if (!gitOk(['rev-parse', '--verify', '--quiet', `refs/heads/${feature}`], main)) fail(`The feature branch ${feature} does not exist.`);
const wt = worktreeOf(branch, main);
if (!wt) fail(`${branch} has no worktree (npm run worktree:new makes one).`);
const dir = upperDrive(wt.path);
if (rebaseInProgress(dir)) {
  fail(
    `A rebase is stopped in ${dir} (a conflict from an earlier run), on:\n${conflicted(dir)}\n` +
      'Edit them, `git add` them, `git rebase --continue`; or `git rebase --abort` to give it up.\n' +
      'Then rerun this command: it skips the rebase once the branch holds the feature.',
  );
}
if (!isClean(dir)) fail(`The worktree ${dir} has uncommitted changes: commit or stash them first.`);

const timings: [string, number][] = [];
const t0 = Date.now();
function step(label: string, fn: () => number): void {
  console.log(`\n=== ${label} ===`);
  const t = Date.now();
  const code = fn();
  timings.push([label, Date.now() - t]);
  if (code !== 0) {
    console.error(`\n${label} failed (exit ${code}) after ${secs(Date.now() - t)}. ${branch} is not integrated.`);
    summary();
    process.exit(1);
  }
}
function summary(): void {
  console.log('\nTimings:');
  for (const [l, ms] of timings) console.log(`  ${l.padEnd(34)} ${secs(ms)}`);
  console.log(`  ${'total'.padEnd(34)} ${secs(Date.now() - t0)}`);
}

// 1. Rebase on the feature (skipped when the branch already contains the feature's head: the rerun after a resolved conflict).
if (gitOk(['merge-base', '--is-ancestor', feature, branch], main)) {
  console.log(`${branch} already contains ${feature}: no rebase.`);
} else {
  const before = git(['rev-parse', 'HEAD'], dir);
  step(`rebase on ${feature}`, () => {
    const code = run('git', ['rebase', feature], { cwd: dir });
    if (code !== 0) {
      console.error(
        rebaseInProgress(dir)
          ? `\nThe rebase of ${branch} on ${feature} stopped on a conflict, in ${dir}, on:\n${conflicted(dir)}\n` +
              'Resolve it there (generated files: world.json and client.json take the target\'s version, regenerate at the end),\n' +
              '`git add` the files, `git rebase --continue` (or `git rebase --abort`), then rerun this command: it will skip the rebase.'
          : `\nThe rebase of ${branch} on ${feature} failed before any conflict, in ${dir}: read git's message above.`,
      );
    }
    return code;
  });
  // This process loaded integrate's modules before the rebase: when the rebase changed them in the worktree it runs from,
  // the gates below still run the old code (a branch on an old base ran the comparison v139 had fixed, issue #162).
  const mine = ownCodeChanged(git(['diff', '--name-only', before, 'HEAD'], dir).split(/\r?\n/).filter(Boolean));
  const fromHere = relative(dir, import.meta.dirname);
  if (mine.length && !fromHere.startsWith('..') && !isAbsolute(fromHere)) {
    console.log(`\nintegrate's own code changed in this rebase (${mine.join(', ')}): this run goes on with the old one; rerun it to use the new one.`);
  }
}

// The pictures the rebased tree names (its assets.lock.json): git switches none of them, and the gates start node themselves, past npm's pre-scripts.
if (!fetchAssets(dir)) fail('The client\'s pictures could not be fetched (npm run assets:fetch in the worktree).');

// 2. What the change touches, shown before anything long runs.
const changed = changedPaths();
const plan = planFor(changed, { full: values.full, e2e: e2eFlag, blocks: values.blocks }, (s) => existsSync(join(dir, 'tests', 'e2e', `${s}.spec.ts`)));
console.log(`\n${[...planLines(plan, changed.length), ...baseRunLines(dir, plan.blocks)].join('\n')}`);

// 3. node_modules follows the lockfile.
const modules = join(dir, 'node_modules');
if (!sameText(join(main, 'package-lock.json'), join(dir, 'package-lock.json'))) {
  step('npm ci (the lockfile moved)', () => {
    if (isLink(modules)) {
      try {
        rmdirSync(modules);
      } catch {
        unlinkSync(modules);
      }
    }
    return npm(['ci'], dir);
  });
}

// 4. The gates (gate-run.ts, which a landing runs too): check and every unit test, then the scope.
await runGate({
  dir,
  plan,
  name,
  lockLabel: `integrate ${name} --into ${feature}`,
  noLock: values['no-lock'] === true,
  workers: values.workers,
  e2eFlag,
  changed,
  step,
  timing: (label, ms) => timings.push([label, ms]),
});

// 5. Fast-forward the feature.
step(`fast-forward ${feature}`, () => {
  const holder = worktreeOf(feature, main);
  if (holder) {
    const hdir = upperDrive(holder.path);
    if (!isClean(hdir)) {
      console.error(`${feature} is checked out in ${hdir} with uncommitted changes: clean it, then rerun (nothing else is left to do).`);
      return 1;
    }
    return run('git', ['merge', '--ff-only', branch], { cwd: hdir });
  }
  try {
    git(['fetch', '.', `${branch}:${feature}`], main);
    return 0;
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  }
});

console.log(`\n${branch} is in ${feature}.`);
summary();
