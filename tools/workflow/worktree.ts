import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { currentBranch, ensureFragment, fetchAssets, fragmentFolderFor, freePort, git, gitOk, isLink, junction, mainCheckout, npm, pruneEmptyDirs, readWorktreeInfo, sameText, unlinkJunction, upperDrive, worktreePath, worktrees, type WorktreeInfo } from './lib.ts';

/*
 * npm run worktree:new -- <name> [--base <branch>]
 *   A sibling worktree ..\<repo>-<name> on a new branch work/<name> off --base (default: the current branch, never main),
 *   with `local/` (and `node_modules/` while the lockfiles are byte-equal; otherwise `npm ci`) as junctions to the main
 *   checkout's, a .worktree.json holding its own e2e and dashboard ports, a copy of the main checkout's
 *   .claude/settings.local.json (git-ignored, per folder) and an empty release/next/<name>/changelog.md (release/next/<topic>-<name>/
 *   when origin/main already holds release/next/<name>/: a landed fragment not yet cut belongs to its issue).
 *   --resume checks out an existing work/<name> as it is (the pipeline's hosted runners restore it from origin each run).
 * npm run worktree:remove -- <name>
 *   Unlinks the junctions (never a recursive delete through them), removes the worktree, and deletes work/<name> when it
 *   is merged into the branch it was cut from (or into the current branch).
 */

const USAGE = `Usage:
  npm run worktree:new -- <name> [--base <branch>] [--resume]
  npm run worktree:remove -- <name>`;

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

function validName(name: string | undefined): string {
  if (!name || !/^[a-z0-9][a-z0-9-]*$/i.test(name)) fail(`A worktree name is letters, digits and dashes (got ${JSON.stringify(name)}).\n${USAGE}`);
  return name;
}

async function newWorktree(name: string, baseArg: string | undefined, resume = false): Promise<void> {
  const cwd = process.cwd();
  const main = mainCheckout(cwd);
  const base = baseArg ?? currentBranch(cwd);
  if (base === 'main' || base === 'master' || base === 'HEAD') fail(`Refusing to cut a worktree off ${base}: work happens on a feat/<topic> branch (--base feat/<topic>).`);
  if (!gitOk(['rev-parse', '--verify', '--quiet', `refs/heads/${base}`], main)) fail(`The base branch ${base} does not exist.`);
  const branch = `work/${name}`;
  // --resume: the branch exists already (a hosted runner restored it from origin) and is checked out again as it is, not cut anew.
  const exists = gitOk(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], main);
  if (exists && !resume) fail(`The branch ${branch} already exists.`);
  if (resume && !exists) fail(`--resume: the branch ${branch} does not exist.`);
  const path = worktreePath(main, name);
  if (existsSync(path)) fail(`${path} already exists.`);
  const mainLocal = join(main, 'local');
  if (!existsSync(mainLocal)) fail(`The main checkout has no local/ (${mainLocal}): nothing to share with the worktree.`);

  // Ports no other worktree holds.
  const others = worktrees(main).map((w) => readWorktreeInfo(w.path)).filter((i): i is WorktreeInfo => i !== null);
  const e2ePort = await freePort(4174, others.map((i) => i.e2ePort));
  const dashboardPort = await freePort(5181, others.map((i) => i.dashboardPort));

  git(['worktree', 'add', ...(exists ? [path, branch] : ['-b', branch, path, base])], main);
  console.log(`worktree ${path} on ${branch} (${exists ? 'resumed' : `off ${base}`})`);

  junction(mainLocal, join(path, 'local'));
  console.log('local/ -> the main checkout\'s local/ (junction)');
  if (!fetchAssets(path)) fail('The client\'s pictures could not be fetched into the worktree (npm run assets:fetch there).');

  const mainModules = join(main, 'node_modules');
  if (existsSync(mainModules) && sameText(join(main, 'package-lock.json'), join(path, 'package-lock.json'))) {
    junction(mainModules, join(path, 'node_modules'));
    console.log('node_modules/ -> the main checkout\'s node_modules/ (junction: the lockfiles match)');
  } else {
    console.log('The lockfiles differ (or the main checkout has no node_modules): npm ci in the worktree...');
    if (npm(['ci'], path) !== 0) fail('npm ci failed in the worktree.');
  }

  // The local Claude settings are per folder and git-ignored: a session opened in the worktree would start without the
  // main checkout's permissions and plugins. A copy, not a link: a session may add permissions to its own.
  const settings = join(main, '.claude', 'settings.local.json');
  if (existsSync(settings)) {
    mkdirSync(join(path, '.claude'), { recursive: true });
    copyFileSync(settings, join(path, '.claude', 'settings.local.json'));
    console.log('.claude/settings.local.json copied from the main checkout (a copy: edit it here freely)');
  }

  // A landed fragment not yet cut still sits on main under that name: the new work writes its own folder beside it.
  const mainHolds = gitOk(['rev-parse', '--verify', '--quiet', `origin/main:release/next/${name}`], main);
  const folder = fragmentFolderFor(name, base, mainHolds);
  const info: WorktreeInfo = { name, e2ePort, dashboardPort, main, base, fragment: folder };
  writeFileSync(join(path, '.worktree.json'), `${JSON.stringify(info, null, 2)}\n`);
  const fragment = ensureFragment(path, folder);
  console.log(`.worktree.json: e2e port ${e2ePort}, dashboard port ${dashboardPort}`);
  if (mainHolds) console.log(`origin/main already holds release/next/${name}/ (a landed fragment, not yet cut): this worktree's fragment is release/next/${folder}/ instead.`);
  if (fragment === 'created') console.log(`release/next/${folder}/changelog.md created (empty: players see nothing; write the player's lines there)`);
  else console.log(`release/next/${folder}/changelog.md kept as ${base} holds it (resuming a feature: read it before you write more)`);
  console.log(`\nDone. Work in ${upperDrive(path)}`);
}

function removeWorktree(name: string): void {
  const cwd = process.cwd();
  const all = worktrees(cwd);
  const main = all[0].path;
  const branch = `work/${name}`;
  const path = (all.find((w) => w.branch === branch) ?? all.find((w) => w.path === worktreePath(main, name)))?.path;
  if (!path) fail(`No worktree for ${branch}.`);
  if (path === main) fail('That is the main checkout.');
  if (!existsSync(path)) {
    git(['worktree', 'prune'], main);
    fail(`${path} is already gone (pruned).`);
  }
  const info = readWorktreeInfo(path);

  // local/ is always a junction to the main checkout's exports: anything else and we stop.
  const local = join(path, 'local');
  if (existsSync(local) && !isLink(local)) fail(`${local} is a real directory, not a junction: refusing to remove this worktree (the exports in local/ are irreplaceable). Look at it by hand.`);
  // No other link may sit at the top of the worktree (it would be followed by a recursive delete).
  for (const entry of readdirSync(path)) {
    const p = join(path, entry);
    if (isLink(p) && entry !== 'local' && entry !== 'node_modules') fail(`${p} is a link I did not make: remove it by hand first.`);
  }
  const modules = join(path, 'node_modules');
  const mainLocalBefore = readdirSync(join(main, 'local')).length;

  for (const [p, target] of [[local, join(main, 'local')], [modules, join(main, 'node_modules')]] as const) {
    if (isLink(p)) {
      if (realpathSync(p).toLowerCase() !== realpathSync(target).toLowerCase()) fail(`${p} points to ${realpathSync(p)}, not to the main checkout's ${target}: not touching it.`);
      unlinkJunction(p);
      console.log(`unlinked ${p}`);
    } else if (p === modules && existsSync(p)) {
      console.log('node_modules/ is a real directory (npm ci): git removes it with the worktree');
    }
  }
  if (readdirSync(join(main, 'local')).length !== mainLocalBefore || !existsSync(join(main, 'node_modules'))) fail('The main checkout\'s local/ or node_modules/ changed while unlinking: stopping.');

  // The empty fragment the worktree started with would count as untracked work.
  const folder = info?.fragment ?? name;
  const frag = join(path, 'release', 'next', folder);
  const fragFile = join(frag, 'changelog.md');
  if (existsSync(fragFile) && statSync(fragFile).size === 0 && !gitOk(['ls-files', '--error-unmatch', `release/next/${folder}/changelog.md`], path)) {
    rmSync(frag, { recursive: true });
    pruneEmptyDirs([join(path, 'release', 'next'), join(path, 'release')]);
  }
  try {
    git(['worktree', 'remove', path], main);
  } catch (e) {
    fail(`${(e as Error).message}\nThe junctions are unlinked but the worktree is kept (it has changes). Commit or discard them, then rerun; a fresh node_modules is one \`npm ci\` away.`);
  }
  console.log(`removed ${path}`);

  // The branch goes only when its work is in the branch it was cut from, or in the current one.
  const candidates = [...new Set([info?.base, currentBranch(main)].filter((b): b is string => !!b && b !== branch))];
  const into = candidates.find((b) => gitOk(['merge-base', '--is-ancestor', branch, b], main));
  if (into) {
    git(['branch', '-D', branch], main);
    console.log(`deleted ${branch} (merged into ${into})`);
  } else {
    console.log(`kept ${branch}: it is not merged into ${candidates.join(' or ') || 'any branch'} (git branch -D ${branch} when you are sure)`);
  }
  if (lstatSync(main).isDirectory()) console.log(`main checkout intact: local/ has ${readdirSync(join(main, 'local')).length} entries`);
}

const [cmd, ...rest] = process.argv.slice(2);
const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { base: { type: 'string' }, resume: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
if (cmd === 'new' && !values.help) await newWorktree(validName(positionals[0]), values.base, values.resume === true);
else if (cmd === 'remove' && !values.help) removeWorktree(validName(positionals[0]));
else {
  console.log(USAGE);
  process.exit(values.help ? 0 : 1);
}
