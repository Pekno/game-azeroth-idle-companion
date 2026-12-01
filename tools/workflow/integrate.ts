import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { baseCommits, compareToRefs, loadMainBefores, loadRefs, readSnapshot } from './compare.ts';
import { balanceParts, e2eParts, fanOut, type PartResult, resultLines, runParts, takeScreens, takeSnapshot, unitParts } from './fanout.ts';
import { ancestorsFor, capture, changelogTop, conflicted, fetchAssets, freePort, git, gitOk, isClean, isLink, mainBeforeNotes, mainCheckout, NODE_STEPS, npm, ownCodeChanged, readWorktreeInfo, rebaseInProgress, run, sameText, secs, upperDrive, worktreeOf } from './lib.ts';
import { takeGateLock } from './lock.ts';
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
 * The three levels: while working, check + the related unit tests; here, the scope; `release --finish`, the full e2e once.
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

/** The changed paths of the branch against the feature (a rebase doesn't change them). */
function changedPaths(): string[] {
  if (fakePaths) return fakePaths;
  return git(['diff', '--name-only', `${feature}...${branch}`], main).split(/\r?\n/).filter(Boolean);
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
const node = (args: readonly string[], env?: Record<string, string>) => run(process.execPath, args, { cwd: dir, env });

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

// 4. The gates: check and every unit test, then the scope. On a PC, one heavy job at a time on the machine (lock.ts); in a GitHub
// job, the long parts each on a runner of their own (fanout.ts, issue #46), which no lock of this machine has to order.
const remote = fanOut();
if (!remote) takeGateLock(`integrate ${name} --into ${feature}`, { cwd: dir, skip: values['no-lock'] === true });
step('check (tsc, both configs)', () => node(NODE_STEPS.checkApp) || node(NODE_STEPS.checkSim));
const unitHere = (): void =>
  step(plan.unit === 'all' ? 'unit tests (vitest, all)' : `unit tests (vitest, ${plan.unit.length} files: docs-only change)`, () => {
    const code = node(NODE_STEPS.test(plan.unit === 'all' ? [] : plan.unit));
    if (code !== 0) console.error('Hint: a timeout while another worktree runs the e2e or a balance is a known cause (the machine is loaded): rerun on a quieter machine before looking for a bug.');
    return code;
  });
// A docs-only change's few guard files take seconds: never worth a runner.
if (!remote || plan.unit !== 'all') unitHere();

if (plan.e2e === 'none') {
  console.log(`\ne2e: none (${e2eFlag === 'none' ? 'asked for' : 'the change touches no spec'}).`);
  if (e2eFlag === 'none' && changed.some((p) => /^(src|tests\/e2e)\//.test(p))) {
    console.log('!!! e2e SKIPPED by flag: only for a branch that cannot change what the game does (docs, notes). !!!');
  }
}
if (!plan.blocks.length) console.log('\nbalance: no block to run.');

const snapshot = join(dir, 'local', 'workflow', `${name}-${git(['rev-parse', '--short=7', 'HEAD'], dir)}.json`);
/** The balance run against the base's and the refs. Information: nothing here can fail the integration. */
function compare(): void {
  try {
    // The base's own run first (npm run balance:main, once per version, issue #170), then the committed refs.
    const version = changelogTop(readFileSync(join(dir, 'src', 'ui', 'changelog.ts'), 'utf8')).version;
    const { base, commits } = baseCommits(dir);
    const { befores } = loadMainBefores(join(dir, 'local', 'workflow'), version, commits, plan.blocks);
    const text = compareToRefs(readSnapshot(snapshot), [...befores, ...loadRefs(join(dir, 'balance', 'refs'))]);
    console.log(`\nAgainst ${befores.length ? `the base's run (${befores.map((b) => b.name).join(', ')}), then ` : ''}the committed refs (snapshot: ${snapshot}):\n${text.join('\n')}`);
    // A base run that is missing, stale or legacy: the warning the plan printed, again under the comparison it weakens.
    const notes = mainBeforeNotes(existsSync(join(dir, 'local', 'workflow')) ? readdirSync(join(dir, 'local', 'workflow')) : [], (b) => ancestorsFor(commits, b), version, base, plan.blocks);
    if (notes.length) console.log(`\n${notes.join('\n')}`);
  } catch (e) {
    console.log(`\n(the comparison with the refs could not be made: ${(e as Error).message})`);
  }
}
if (plan.blocks.length) mkdirSync(join(dir, 'local', 'workflow'), { recursive: true });

if (remote) {
  const parts = [...unitParts(plan.unit), ...e2eParts(plan.e2e), ...balanceParts(plan.blocks, `integrate ${name}`)];
  if (parts.length) {
    let results: PartResult[] = [];
    step(`the gates on ${parts.length} of GitHub's runners`, () => {
      try {
        results = runParts(parts, { cwd: dir, keep: join(dir, '.pipeline', 'gate-parts') });
      } catch (e) {
        console.error((e as Error).message);
        return 1;
      }
      console.log(`\n${resultLines(results).join('\n')}`);
      const shots = takeScreens(results, dir);
      if (shots) console.log(`\n${shots} screenshots of the e2e are in test-results/screens/.`);
      return results.every((r) => r.ok) ? 0 : 1;
    });
    for (const r of results) timings.push([`  ${r.part.id}`, r.seconds * 1000]);
    if (plan.blocks.length) {
      if (takeSnapshot(results, plan.blocks, snapshot, dir)) compare();
      else console.log('\n(a balance part left no snapshot: nothing to compare)');
    }
  }
} else {
  if (plan.e2e !== 'none') {
    const info = readWorktreeInfo(dir);
    const port = info?.e2ePort ?? (await freePort(4174));
    const files = plan.e2e === 'all' ? [] : plan.e2e.map((s) => `tests/e2e/${s}\\.spec\\.ts$`);
    step(plan.e2e === 'all' ? `e2e, full (port ${port})` : `e2e: ${plan.e2e.join(', ')} (port ${port})`, () => node([...NODE_STEPS.e2e, ...(values.workers ? [`--workers=${values.workers}`] : []), ...files], { E2E_PORT: String(port) }));
  }
  if (plan.blocks.length) {
    step(`balance: ${plan.blocks.join(', ')}`, () => {
      // The report's own text and its progress lines stay out of the way: the comparison below is what a session reads.
      const r = capture(process.execPath, ['tools/balance.ts', '--blocks', plan.blocks.join(','), '--json', snapshot, '--label', `integrate ${name}`], { cwd: dir });
      if (r.code !== 0) {
        console.error(r.out.split(/\r?\n/).filter((l) => !l.startsWith('::')).join('\n'));
        return r.code;
      }
      compare();
      return 0;
    });
  }
}
if (plan.heavySkipped.length) console.log(`\nnot run (heavy): ${plan.heavySkipped.join(', ')} — at release, or \`--blocks ${plan.heavySkipped.join(',')}\``);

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
