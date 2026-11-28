import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { normalizeVersion } from '../../src/version.ts';
import { compareToRefs, loadMainBefores, readSnapshot } from './compare.ts';
import { fanOut, type Part, resultLines, runParts } from './fanout.ts';
import { changelogTop, fetchAssets, git, isLink, junction, mainCheckout, MAIN_BEFORE_BLOCKS, mainBeforeFile, mainBeforeName, npm, run, sameText, staleMainBefores, unlinkJunction, upperDrive, worktreePath } from './lib.ts';

/*
 * npm run balance:main [-- --blocks climb] [--force] [--no-lock]
 * npm run balance:main -- --compare local/workflow/<name>-after.json   (a branch's run against the base's, and stop)
 *   The balance « before » of every branch cut from `main` at one version (issue #170): the climb blocks run once on
 *   `origin/main`'s head and kept as local/workflow/main-v<X.Y.Z>-<blocks>.json (the shared, git-ignored local/; the legacy
 *   main-vNN-<blocks>.json of the versions up to v176 is read as main-v0.NN.0-…), so a feature's
 *   A/B costs one run (its « after »), not two. `npm run integrate` compares its balance blocks with it before the refs.
 *   By default each block of MAIN_BEFORE_BLOCKS gets its own file: main-v<X.Y.Z>-climb.json, and main-v<X.Y.Z>-routes.json (every
 *   route played, which the workshop's « Simulate » shows beside its own runs); `--blocks a,b` makes one file of those.
 *   It runs in a detached scratch worktree ..\<repo>-main-v<X.Y.Z> (local/ and node_modules/ as junctions), removed at the end;
 *   the run takes the machine's gate lock like any balance run. Nothing is done for a file already there for that version.
 *   In a GitHub job each file's blocks run on a runner of their own (fanout.ts, #46).
 * npm run balance:main -- --prune   (delete the bases of every version but the two newest, and stop: a job's cache of local/workflow/)
 */

const { values } = parseArgs({ options: { blocks: { type: 'string' }, force: { type: 'boolean' }, 'no-lock': { type: 'boolean' }, compare: { type: 'string' }, prune: { type: 'boolean' } } });

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

const main = mainCheckout(process.cwd());

// --compare <after.json>: a branch's run against the base's of its version, by integrate's rule (compare.ts), and stop.
if (values.compare) {
  const after = readSnapshot(values.compare);
  // A snapshot's version is `X.Y.Z`; one run before v0.177.0 holds the number of its `vNN` (read as 0.NN.0).
  const v = normalizeVersion(after.meta.version);
  if (!v) fail(`${values.compare}: its version « ${after.meta.version} » is not a version.`);
  const befores = loadMainBefores(join(main, 'local', 'workflow'), v);
  if (!befores.length) fail(`No main-v${v}-*.json in local/workflow: npm run balance:main makes it (on origin/main, which must be v${v}).`);
  console.log(compareToRefs(after, befores).join('\n'));
  process.exit(0);
}
// --prune: only the two newest versions' bases stay.
if (values.prune) {
  const held = join(main, 'local', 'workflow');
  const stale = existsSync(held) ? staleMainBefores(readdirSync(held)) : [];
  for (const f of stale) rmSync(join(held, f));
  console.log(stale.length ? `balance:main --prune: removed ${stale.join(', ')}.` : 'balance:main --prune: nothing to remove.');
  process.exit(0);
}
// --blocks a,b: one file of those blocks; by default, one file per default block (MAIN_BEFORE_BLOCKS), each made only when missing.
const sets = values.blocks ? [values.blocks.split(',').map((b) => b.trim()).filter(Boolean)] : MAIN_BEFORE_BLOCKS.map((b) => [b]);
git(['fetch', '--quiet', 'origin'], main);
const sha = git(['rev-parse', 'origin/main'], main);
const version = changelogTop(git(['show', `${sha}:src/ui/changelog.ts`], main)).version;
const dir = join(main, 'local', 'workflow');

const todo = sets.filter((blocks) => {
  // The base's file of this version, under its semver name or the legacy main-vNN-… one.
  const have = existsSync(dir) ? mainBeforeFile(readdirSync(dir), version, blocks) : null;
  const out = join(dir, have ?? mainBeforeName(version, blocks));
  if (!have || values.force) return true;
  const meta = readSnapshot(out).meta;
  console.log(`${upperDrive(out)} is there already (v${version}, ${meta.git.sha.slice(0, 7)}, ${meta.date.slice(0, 16)}): nothing to do for it (--force runs it again).`);
  return false;
});
if (!todo.length) process.exit(0);

const path = worktreePath(main, `main-v${version}`);
if (existsSync(path)) fail(`${path} already exists: another balance:main may be running (or left it behind: git worktree remove --force it).`);
mkdirSync(dir, { recursive: true });
console.log(`balance:main: ${todo.map((b) => b.join('+')).join(', ')} on origin/main v${version} (${sha.slice(0, 7)}), in ${path}, into ${upperDrive(dir)}`);

git(['worktree', 'add', '--detach', path, sha], main);
let code = 1;
const kept: string[] = [];
try {
  junction(join(main, 'local'), join(path, 'local'));
  if (!fetchAssets(path)) throw new Error('The client\'s pictures could not be fetched into the scratch worktree.');
  if (sameText(join(main, 'package-lock.json'), join(path, 'package-lock.json'))) junction(join(main, 'node_modules'), join(path, 'node_modules'));
  else if (npm(['ci'], path) !== 0) throw new Error('npm ci failed in the scratch worktree.');
  if (fanOut()) {
    // Each file's blocks on a runner of their own, the scratch worktree's HEAD as the tree.
    const parts = todo.map((blocks): Part => ({ id: `balance-${blocks.join('-')}`, kind: 'balance', args: blocks, label: `main v${version}` }));
    const results = runParts(parts, { cwd: path, timeoutMin: 120 });
    console.log(resultLines(results).join('\n'));
    for (const [i, r] of results.entries()) {
      const snap = r.dir ? join(r.dir, 'snapshot.json') : '';
      if (!r.ok || !existsSync(snap)) continue;
      const out = join(dir, mainBeforeName(version, todo[i]));
      copyFileSync(snap, out);
      kept.push(upperDrive(out));
    }
    code = kept.length === todo.length ? 0 : 1;
  } else for (const blocks of todo) {
    const out = join(dir, mainBeforeName(version, blocks));
    const tmp = `${out}.part`;
    try {
      code = run(process.execPath, ['tools/balance.ts', '--blocks', blocks.join(','), '--json', tmp, '--label', `main v${version}`, ...(values['no-lock'] ? ['--no-lock'] : [])], { cwd: path });
      if (code !== 0) break;
      renameSync(tmp, out);
      kept.push(upperDrive(out));
    } finally {
      if (existsSync(tmp)) rmSync(tmp);
    }
  }
} finally {
  // The junctions go first, and the worktree only once none is left: a removal must never reach the main checkout's local/.
  for (const link of ['local', 'node_modules']) if (isLink(join(path, link))) unlinkJunction(join(path, link));
  if (isLink(join(path, 'local')) || isLink(join(path, 'node_modules'))) fail(`A junction is still in ${path}: remove the worktree by hand.`);
  git(['worktree', 'remove', '--force', path], main);
}
if (code !== 0) fail(`balance:main: the balance run failed (exit ${code})${kept.length ? `; kept ${kept.join(', ')}` : '; nothing kept'}.`);
console.log(`\nbalance:main: kept ${kept.join(', ')}. Every branch on v${version} compares with ${kept.length === 1 ? 'it' : 'them'} (npm run integrate, the balance-ab skill), and the workshop's « Simulate » reads the routes' run.`);
