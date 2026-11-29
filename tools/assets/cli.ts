/*
 * The client's pictures and their private store (lib.ts says what and why).
 *
 *   npm run assets:fetch              the pictures this checkout's assets.lock.json names, into their paths
 *     -- --from <folder>              from a checkout of the store (CI: actions/checkout with the deploy key), no network
 *     -- --quiet                      say nothing when they are already there (the check before dev, check, test, e2e)
 *   npm run assets:push               what is on disk becomes a commit of the store, and the lock is rewritten to name it
 *     -- --message "<what changed>"
 *   npm run assets:status             whether the disk is the lock's tree, and what differs
 *   node tools/assets/cli.ts seed <ref prefix>…   the store's clone takes the pictures the locks of those refs name (a runner's
 *                                     set-up, with the deploy key: a worktree of such a branch then needs no network)
 *
 * ASSETS_SKIP=1 skips the fetch and its check: for someone who built the pictures from their own client
 * (npm run client:pixelize, the bakes) and has no access to the store.
 * ASSETS_URL overrides the store's address (default: the repository `lock.repo` of this repository's owner).
 *
 * The store is kept as a bare clone in local/assets/store.git, which every worktree shares through its junction.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { differences, diskState, isManaged, LOCK, MANAGED, managedFiles, readLock, readStamp, stampHolds, writeLock, writeStamp, type DiskState, type Lock } from './lib.ts';

const root = process.cwd();
const store = join(root, 'local', 'assets', 'store.git');
/** The first lock names the store; afterwards the lock does. */
const DEFAULT_REPO = 'assets-azeroth-idle-companion';

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

function git(args: readonly string[], o: { cwd?: string; input?: string | Buffer; env?: NodeJS.ProcessEnv; ok?: boolean } = {}): { code: number; out: Buffer; err: string } {
  // No line-ending conversion anywhere: the store holds the bytes as they are on disk.
  const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', ...args], { cwd: o.cwd ?? root, input: o.input, env: { ...process.env, ...o.env }, maxBuffer: 1024 * 1024 * 1024 });
  const code = r.status ?? 1;
  const err = r.stderr?.toString() ?? String(r.error ?? '');
  if (code !== 0 && !o.ok) fail(`git ${args.join(' ')} failed:\n${err}`);
  return { code, out: r.stdout ?? Buffer.alloc(0), err };
}
const inStore = (args: readonly string[], o: Parameters<typeof git>[1] = {}) => git(['--git-dir', store, ...args], o);

function storeUrl(lock: Pick<Lock, 'repo'>): string {
  if (process.env.ASSETS_URL) return process.env.ASSETS_URL;
  const origin = git(['remote', 'get-url', 'origin']).out.toString().trim();
  const m = /github\.com[:/]([^/]+)\/[^/]+?(?:\.git)?$/.exec(origin);
  if (!m) fail(`Cannot tell the store's owner from origin (${origin}): set ASSETS_URL.`);
  return origin.startsWith('git@') ? `git@github.com:${m[1]}/${lock.repo}.git` : `https://github.com/${m[1]}/${lock.repo}.git`;
}

function ensureStore(): void {
  if (existsSync(join(store, 'HEAD'))) return;
  mkdirSync(dirname(store), { recursive: true });
  git(['init', '--bare', '--quiet', store]);
}

const mb = (n: number): string => `${(n / 1024 / 1024).toFixed(0)} MB`;

/** A store commit's files: blob id by path. */
function storeFiles(commit: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of inStore(['ls-tree', '-r', '-z', commit]).out.toString().split('\0')) {
    if (!row) continue;
    const [meta, path] = row.split('\t');
    out.set(path, meta.split(' ')[2]);
  }
  return out;
}

/** The store commit that holds the lock's tree, fetched if the local clone lacks it; null when the store has it nowhere we can find. */
function commitOf(lock: Lock): string | null {
  ensureStore();
  const treeOf = (c: string): string | null => {
    const r = inStore(['rev-parse', '--verify', '--quiet', `${c}^{tree}`], { ok: true });
    return r.code === 0 ? r.out.toString().trim() : null;
  };
  if (treeOf(lock.commit) === lock.tree) return lock.commit;
  const url = storeUrl(lock);
  // The named commit first; then the store's head, in case its history was reset since (the tree is what counts).
  for (const ref of [lock.commit, 'main']) {
    const f = inStore(['fetch', '--quiet', '--depth', '1', url, ref], { ok: true });
    if (f.code !== 0) {
      if (ref === 'main') fail(`Cannot fetch the pictures' store (${url}):\n${f.err}\nWithout access to it, build the pictures from your own client and set ASSETS_SKIP=1.`);
      continue;
    }
    const got = inStore(['rev-parse', 'FETCH_HEAD']).out.toString().trim();
    if (treeOf(got) === lock.tree) {
      // Kept reachable, so a gc of the clone never drops it.
      inStore(['update-ref', `refs/pins/${got}`, got]);
      return got;
    }
  }
  return null;
}

/**
 * Makes the managed paths of this checkout the files of a store commit: the files that differ are written from the
 * store's blobs, read in one `git cat-file --batch` (no tar: Windows' tar mangles the accents of the heroes' file names).
 */
function extract(commit: string, disk: ReadonlyMap<string, string>): void {
  const files = storeFiles(commit);
  for (const p of disk.keys()) if (!files.has(p)) rmSync(join(root, p));
  const want = [...files].filter(([p, id]) => isManaged(p) && disk.get(p) !== id);
  if (!want.length) return;
  const out = inStore(['cat-file', '--batch'], { input: `${want.map(([, id]) => id).join('\n')}\n` }).out;
  let at = 0;
  for (const [path, id] of want) {
    const nl = out.indexOf(10, at);
    const [got, type, size] = out.subarray(at, nl).toString().split(' ');
    if (got !== id || type !== 'blob') fail(`The store's blob ${id} (${path}) could not be read: ${out.subarray(at, nl).toString()}`);
    const n = Number(size);
    const abs = join(root, path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, out.subarray(nl + 1, nl + 1 + n));
    at = nl + 1 + n + 1;
  }
}

/** Copies the managed paths from a checkout of the store. */
function copyFrom(from: string): void {
  const src = resolve(root, from);
  const theirs = new Set(managedFiles(src));
  if (!theirs.size) fail(`${src} holds none of the managed paths: is it a checkout of the store?`);
  for (const p of managedFiles(root)) if (!theirs.has(p)) rmSync(join(root, p));
  for (const m of MANAGED) if (existsSync(join(src, m))) cpSync(join(src, m), join(root, m), { recursive: true, force: true });
}

function fetch(from: string | undefined, quiet: boolean): void {
  if (process.env.ASSETS_SKIP) return;
  const lock = readLock(root);
  if (!lock) fail(`No ${LOCK} here: this checkout predates the pictures' store (they are tracked files in it).`);
  const stamp = readStamp(root);
  if (stamp?.tree === lock.tree && stampHolds(root, stamp)) {
    if (!quiet) console.log(`The pictures are the lock's (${lock.files} files, ${mb(lock.bytes)}).`);
    return;
  }
  let disk = diskState(root);
  if (disk.tree !== lock.tree) {
    const t = performance.now();
    if (from) copyFrom(from);
    else {
      const commit = commitOf(lock);
      if (!commit) fail(`The store holds no commit whose tree is ${lock.tree} (the lock's): was ${LOCK} committed without \`npm run assets:push\`?`);
      extract(commit, disk.ids);
    }
    disk = diskState(root);
    if (disk.tree !== lock.tree) fail(`After the fetch the pictures still differ from the lock (tree ${disk.tree}, the lock's ${lock.tree}).`);
    console.log(`Fetched the pictures: ${lock.files} files, ${mb(lock.bytes)}, in ${((performance.now() - t) / 1000).toFixed(1)} s.`);
  } else if (!quiet) console.log(`The pictures are the lock's (${lock.files} files, ${mb(lock.bytes)}).`);
  writeStamp(root, disk);
}

function push(message: string | undefined): void {
  const lock = readLock(root);
  const repo = lock?.repo ?? DEFAULT_REPO;
  const disk = diskState(root);
  if (!disk.files) fail('No picture on disk to push.');
  if (lock?.tree === disk.tree) {
    console.log('The pictures on disk are already the lock\'s: nothing to push.');
    writeStamp(root, disk);
    return;
  }
  ensureStore();
  const url = storeUrl({ repo });
  const head = inStore(['fetch', '--quiet', '--depth', '1', url, 'main'], { ok: true });
  const parent = head.code === 0 ? inStore(['rev-parse', 'FETCH_HEAD']).out.toString().trim() : null;

  // The blobs, written as they are; then a tree made from an index of our own, never from a working tree.
  const paths = [...disk.ids.keys()];
  const ids = inStore(['hash-object', '-w', '--no-filters', '--stdin-paths'], { input: `${paths.join('\n')}\n` }).out.toString().trim().split('\n');
  paths.forEach((p, i) => {
    if (ids[i] !== disk.ids.get(p)) fail(`git and this tool disagree on ${p}'s blob id (${ids[i]}, ${disk.ids.get(p)}).`);
  });
  const index = join(store, 'push.index');
  rmSync(index, { force: true });
  const env = { GIT_INDEX_FILE: index };
  inStore(['update-index', '--add', '--index-info'], { env, input: paths.map((p, i) => `100644 blob ${ids[i]}\t${p}\n`).join('') });
  const tree = inStore(['write-tree'], { env }).out.toString().trim();
  rmSync(index, { force: true });
  if (tree !== disk.tree) fail(`git's tree (${tree}) is not the one this tool computed (${disk.tree}).`);

  const owner = /github\.com[:/]([^/]+)\//.exec(url)?.[1] ?? 'owner';
  const who = { GIT_AUTHOR_NAME: owner, GIT_AUTHOR_EMAIL: `${owner}@users.noreply.github.com`, GIT_COMMITTER_NAME: owner, GIT_COMMITTER_EMAIL: `${owner}@users.noreply.github.com` };
  const subject = message ?? `The pictures: ${disk.files} files, ${mb(disk.bytes)}`;
  const commit = inStore(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', subject], { env: who }).out.toString().trim();
  inStore(['update-ref', `refs/pins/${commit}`, commit]);
  inStore(['push', '--quiet', url, `${commit}:refs/heads/main`]);

  writeLock(root, { repo, commit, tree, files: disk.files, bytes: disk.bytes });
  writeStamp(root, disk);
  console.log(`Pushed ${disk.files} files (${mb(disk.bytes)}) to ${repo} as ${commit.slice(0, 9)}; ${LOCK} names it: commit that file.`);
}

function status(): void {
  const lock = readLock(root);
  if (!lock) fail(`No ${LOCK} here.`);
  const disk: DiskState = diskState(root);
  console.log(`lock   ${lock.tree}  ${lock.files} files, ${mb(lock.bytes)}  (${lock.repo}@${lock.commit.slice(0, 9)})`);
  console.log(`disk   ${disk.tree}  ${disk.files} files, ${mb(disk.bytes)}`);
  if (disk.tree === lock.tree) {
    console.log('The same.');
    return;
  }
  const commit = commitOf(lock);
  if (commit) {
    const d = differences(disk.ids, new Map([...storeFiles(commit)].filter(([p]) => isManaged(p))));
    const show = (label: string, list: string[]): void => {
      if (list.length) console.log(`${label} (${list.length}):\n${list.slice(0, 20).map((p) => `  ${p}`).join('\n')}${list.length > 20 ? `\n  … ${list.length - 20} more` : ''}`);
    };
    show('changed on disk', d.changed);
    show('missing on disk', d.missing);
    show('on disk only', d.extra);
  }
  console.log('`npm run assets:fetch` takes the lock\'s pictures; `npm run assets:push` makes the disk\'s the lock.');
  process.exitCode = 1;
}

/**
 * The pictures other branches name, into the store's clone: each ref under the prefixes (`refs/remotes/origin/work/pipe-11`,
 * `refs/remotes/origin/feat`) whose lock names another tree than this checkout's has its store commit fetched and pinned. A hosted
 * job does this once at its set-up, where it holds the deploy key; the worktrees its scripts make later of a branch that changed the
 * pictures (an import, a bake) then read the clone, with no credential (#54: such a branch failed every build at its worktree).
 */
function seed(prefixes: readonly string[]): void {
  if (process.env.ASSETS_SKIP) return;
  if (!prefixes.length) fail('seed: name at least one ref prefix (refs/remotes/origin/feat).');
  const mine = readLock(root)?.tree;
  const seen = new Set<string>(mine ? [mine] : []);
  const refs = git(['for-each-ref', '--format=%(refname)', ...prefixes]).out.toString().split('\n').map((r) => r.trim()).filter(Boolean);
  let got = 0;
  for (const ref of refs) {
    const shown = git(['show', `${ref}:${LOCK}`], { ok: true });
    if (shown.code !== 0) continue;
    let lock: Lock;
    try {
      lock = JSON.parse(shown.out.toString()) as Lock;
    } catch {
      continue;
    }
    if (typeof lock.tree !== 'string' || typeof lock.commit !== 'string' || typeof lock.repo !== 'string' || seen.has(lock.tree)) continue;
    seen.add(lock.tree);
    const commit = commitOf(lock);
    if (commit) got++;
    console.log(commit ? `${ref} names other pictures (${lock.files} files, ${mb(lock.bytes)}): the store's ${commit.slice(0, 9)} is in the clone.` : `${ref} names pictures the store does not hold (tree ${lock.tree}): its worktree will fail to fetch them.`);
  }
  console.log(`Seeded the store's clone: ${refs.length} ref${refs.length === 1 ? '' : 's'} read, ${got} other set${got === 1 ? '' : 's'} of pictures.`);
}

const { positionals, values } = parseArgs({ allowPositionals: true, options: { from: { type: 'string' }, quiet: { type: 'boolean' }, message: { type: 'string' } } });
const cmd = positionals[0];
if (cmd === 'fetch') fetch(values.from, values.quiet ?? false);
else if (cmd === 'push') push(values.message);
else if (cmd === 'status') status();
else if (cmd === 'seed') seed(positionals.slice(1));
else fail('Usage: node tools/assets/cli.ts fetch [--from <folder>] [--quiet] | push [--message "…"] | status | seed <ref prefix>…');
