/*
 * The workflow tools' shared parts (worktree.ts, integrate.ts, release.ts): running git and node without a shell,
 * the worktrees, the free ports, the next version number, the release fragments and the changelog draft.
 * The pure functions are unit-tested in tests/unit/workflow.test.ts; nothing under src/ imports this module.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, dirname, join, resolve } from 'node:path';
import { scopeOf } from './scope.ts';
import { bumpVersion, compareSemver, compareVersions, formatVersion, highestVersion, normalizeVersion, parseVersion, type Bump } from '../../src/version.ts';

export type { Bump };

/* ---------- running things ---------- */

/** `git <args>` in `cwd`; its trimmed stdout. Throws with git's own message when it fails. */
export function git(args: readonly string[], cwd?: string): string {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }).trim();
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message: string };
    throw new Error(`git ${args.join(' ')}: ${(err.stderr || err.stdout || err.message).toString().trim()}`);
  }
}

/** Whether `git <args>` exits 0. */
export function gitOk(args: readonly string[], cwd?: string): boolean {
  return spawnSync('git', args, { cwd, stdio: 'ignore' }).status === 0;
}

/**
 * Where a branch's own changes start: its merge-base with the feature, or with `upstream` when the branch was caught up with a newer
 * main than its feature holds (a pipeline build rerun after main moved, #613), so main's new commits are not scoped as the branch's.
 * A feature ahead of main, or sides that diverged, keep the feature's merge-base. A feature that already holds the whole branch (an
 * earlier integrate fast-forwarded it, then QA ran again, #622) scopes from where the branch left `upstream`, not from its own head.
 */
export function scopeBase(feature: string, branch: string, cwd: string, upstream = 'refs/remotes/origin/main'): string {
  const own = git(['merge-base', feature, branch], cwd);
  if (!gitOk(['rev-parse', '--verify', '--quiet', upstream], cwd)) return own;
  const up = spawnSync('git', ['merge-base', upstream, branch], { cwd, encoding: 'utf8' });
  const upBase = up.status === 0 ? up.stdout.trim() : '';
  if (upBase && own === git(['rev-parse', branch], cwd)) return upBase;
  return upBase && upBase !== own && gitOk(['merge-base', '--is-ancestor', own, upBase], cwd) ? upBase : own;
}

export interface RunOptions {
  cwd?: string;
  env?: Record<string, string | undefined>;
}

/** Runs `cmd` (no shell: a node script goes through `process.execPath`) with its output shown; its exit code. */
export function run(cmd: string, args: readonly string[], opts: RunOptions = {}): number {
  const r = spawnSync(cmd, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env }, stdio: 'inherit' });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

/** Same, with the output returned instead of shown. */
export function capture(cmd: string, args: readonly string[], opts: RunOptions = {}): { code: number; out: string } {
  const r = spawnSync(cmd, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env }, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw r.error;
  return { code: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}

/** A check of a pull request, as `gh pr checks --json name,bucket,link` gives it: the bucket is pass, fail, pending, skipping or cancel. */
export interface PrCheck {
  name: string;
  bucket: string;
  link?: string;
}

/**
 * Whether a pull request may be merged on its checks (#44): every one passed or was skipped, and at least one ran. A failed, a
 * cancelled (a job past its time limit) or a still pending check refuses, each named with its link; so does a pull request
 * with no check at all (CI did not start).
 */
export function checksVerdict(checks: readonly PrCheck[]): { ok: boolean; lines: string[] } {
  if (checks.length === 0) return { ok: false, lines: ['No check ran on the PR (CI did not start).'] };
  const bad = checks.filter((c) => c.bucket !== 'pass' && c.bucket !== 'skipping');
  if (bad.length) return { ok: false, lines: bad.map((c) => `The check « ${c.name} » is ${c.bucket === 'cancel' ? 'cancelled' : c.bucket === 'fail' ? 'red' : c.bucket || 'unknown'}${c.link ? `: ${c.link}` : ''}`) };
  if (!checks.some((c) => c.bucket === 'pass')) return { ok: false, lines: ['Every check of the PR was skipped: none ran.'] };
  return { ok: true, lines: [`Checks: ${checks.map((c) => `${c.name} ${c.bucket === 'pass' ? 'passed' : 'skipped'}`).join(', ')}.`] };
}

/** The line said when the main checkout could not follow the merged main (null when it did): the merge stands, the checkout is the user's to fix. */
export function followNote(main: string, failure: string | null): string | null {
  return failure === null ? null : `The merge is done, but ${main} could not follow main (${failure}): commit or stash its changes there, then git pull --ff-only.`;
}

/** Runs `fn`; null when it worked, else the reason it threw (said by the caller, never fatal). */
export function attempt(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return (e instanceof Error ? e.message : String(e)).trim().slice(0, 400) || 'unknown error';
  }
}

/** `npm <args>`: npm is a .cmd on Windows, so it goes through the shell (fixed arguments only). */
export function npm(args: readonly string[], cwd: string): number {
  const r = spawnSync(`npm ${args.join(' ')}`, { cwd, stdio: 'inherit', shell: true });
  return r.status ?? 1;
}

/** The three checks as node scripts of the repo at `cwd` (what tools/dashboard/jobs.ts runs), without npm. */
export const NODE_STEPS = {
  checkApp: ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'],
  checkSim: ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.sim.json'],
  test: (files: readonly string[] = []) => ['node_modules/vitest/vitest.mjs', 'run', ...files],
  e2e: ['node_modules/@playwright/test/cli.js', 'test'],
} as const;

/** What `npm run integrate` runs: its modules (tools/workflow/) and the report model the comparison reads. */
export const INTEGRATE_CODE = ['tools/workflow/', 'tools/balance/report.ts'] as const;

/** The paths among `paths` (repo-relative, `/`) that are integrate's own code, INTEGRATE_CODE. */
export function ownCodeChanged(paths: readonly string[]): string[] {
  return paths.filter((p) => INTEGRATE_CODE.some((c) => (c.endsWith('/') ? p.startsWith(c) : p === c)));
}

/** The drive letter in upper case (Vitest and the bakes fail from a lower-case `c:\…`; tools/dashboard/store.ts does the same). */
export function upperDrive(path: string): string {
  return path.replace(/^[a-z]:/, (m) => m.toUpperCase());
}

/** Seconds, one decimal, for the step timings. */
export function secs(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

/* ---------- worktrees ---------- */

export interface Worktree {
  path: string;
  head: string;
  /** `work/foo`, without refs/heads/; null when detached. */
  branch: string | null;
}

/** The output of `git worktree list --porcelain`. Paths are normalised to the platform's separators and an upper-case drive. */
export function parseWorktrees(porcelain: string): Worktree[] {
  const out: Worktree[] = [];
  for (const block of porcelain.split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/).filter(Boolean);
    const wt = lines.find((l) => l.startsWith('worktree '));
    if (!wt) continue;
    const head = lines.find((l) => l.startsWith('HEAD '))?.slice(5) ?? '';
    const br = lines.find((l) => l.startsWith('branch '))?.slice(7);
    out.push({ path: upperDrive(resolve(wt.slice(9))), head, branch: br ? br.replace(/^refs\/heads\//, '') : null });
  }
  return out;
}

export function worktrees(cwd?: string): Worktree[] {
  return parseWorktrees(git(['worktree', 'list', '--porcelain'], cwd));
}

/** The main checkout: `git worktree list`'s first entry, whichever worktree the command runs from. */
export function mainCheckout(cwd?: string): string {
  return worktrees(cwd)[0].path;
}

/** The branch a rebase stopped in `cwd` is rewriting (git leaves the worktree on a detached HEAD meanwhile), or null. */
export function rebasingBranch(cwd: string): string | null {
  for (const d of ['rebase-merge', 'rebase-apply']) {
    try {
      const f = resolve(cwd, git(['rev-parse', '--git-path', `${d}/head-name`], cwd));
      if (existsSync(f)) return readFileSync(f, 'utf8').trim().replace(/^refs\/heads\//, '') || null;
    } catch {
      /* no such state */
    }
  }
  return null;
}

/** The worktree that has `branch` checked out, or that is in the middle of rebasing it (a conflict not yet resolved). */
export function worktreeOf(branch: string, cwd?: string): Worktree | undefined {
  const all = worktrees(cwd);
  return all.find((w) => w.branch === branch) ?? all.find((w) => w.branch === null && rebasingBranch(w.path) === branch);
}

/** The files a stopped rebase or merge in `cwd` left in conflict, one per line, indented. */
export function conflicted(cwd: string): string {
  const files = git(['diff', '--name-only', '--diff-filter=U'], cwd).split(/\r?\n/).filter(Boolean);
  return files.length ? files.map((f) => `  ${f}`).join('\n') : '  (none left: `git rebase --continue`)';
}

export function currentBranch(cwd?: string): string {
  return git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
}

export function isClean(cwd: string): boolean {
  return git(['status', '--porcelain'], cwd) === '';
}

/** Whether a rebase is stopped in `cwd` (a conflict waiting for its resolution): its state folder is in the worktree's git dir. */
export function rebaseInProgress(cwd: string): boolean {
  return ['rebase-merge', 'rebase-apply'].some((d) => existsSync(resolve(cwd, git(['rev-parse', '--git-path', d], cwd))));
}

/** A worktree's `.worktree.json`. */
export interface WorktreeInfo {
  name: string;
  e2ePort: number;
  dashboardPort: number;
  main: string;
  /** The branch the worktree's was cut from (worktree:remove deletes `work/<name>` once merged into it). */
  base?: string;
  /** The `release/next/<folder>/` the worktree started with (its name, or `<topic>-<name>` when main held that name: `fragmentFolderFor`). */
  fragment?: string;
}

export function readWorktreeInfo(dir: string): WorktreeInfo | null {
  try {
    return JSON.parse(readFileSync(join(dir, '.worktree.json'), 'utf8')) as WorktreeInfo;
  } catch {
    return null;
  }
}

/** The first port from `from` that is not in `taken` and can be bound right now. */
export async function freePort(from: number, taken: Iterable<number> = []): Promise<number> {
  const skip = new Set(taken);
  for (let port = from; port < from + 500; port++) {
    if (skip.has(port)) continue;
    const free = await new Promise<boolean>((done) => {
      const srv = createServer();
      srv.once('error', () => done(false));
      srv.listen(port, () => srv.close(() => done(true)));
    });
    if (free) return port;
  }
  throw new Error(`No free port from ${from}.`);
}

/** Whether the file is a symlink or a junction, without following it. */
export function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * The client's pictures of a fresh worktree, from the private store (tools/assets): git checks none of them out, so a
 * worktree has none until this runs. Needs the worktree's `local/` junction (the store's clone is shared through it).
 * A checkout that predates the store (no assets.lock.json: the pictures are its tracked files) is left alone.
 */
export function fetchAssets(path: string): boolean {
  if (!existsSync(join(path, 'assets.lock.json'))) return true;
  // A hosted runner has no credential for the private store: its home checkout already holds the pictures (the assets action
  // put them there), so a worktree that names the same pictures copies them from it, with no network. Anything else (or a copy
  // that does not end on the lock's tree) goes the usual way, through the store's clone.
  const from = assetsSource(path);
  if (from && spawnSync(process.execPath, ['tools/assets/cli.ts', 'fetch', '--from', from], { cwd: path, stdio: 'inherit' }).status === 0) return true;
  return spawnSync(process.execPath, ['tools/assets/cli.ts', 'fetch'], { cwd: path, stdio: 'inherit' }).status === 0;
}

/**
 * The checkout a worktree may copy the pictures from instead of the store: only on a hosted runner (`GITHUB_ACTIONS`, where the
 * store cannot be reached from a worktree), and only the main checkout, only when both name the same pictures (the lock's tree).
 */
export function assetsSource(path: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!env.GITHUB_ACTIONS) return null;
  let main: string;
  try {
    main = mainCheckout(path);
  } catch {
    return null;
  }
  return copyFromMain(path, main, lockTree(path), lockTree(main));
}

/** The lock's tree id of a checkout, or null when it has no lock or an unreadable one. */
function lockTree(dir: string): string | null {
  try {
    return (JSON.parse(readFileSync(join(dir, 'assets.lock.json'), 'utf8')) as { tree?: string }).tree ?? null;
  } catch {
    return null;
  }
}

/** The main checkout when a worktree can take the pictures from it: another folder, naming the same tree. */
export function copyFromMain(path: string, main: string, tree: string | null, mainTree: string | null): string | null {
  return tree !== null && tree === mainTree && resolve(path) !== resolve(main) ? main : null;
}

/** A junction at `path` to the directory `target` (local/ and node_modules/ of a worktree). */
export function junction(target: string, path: string): void {
  symlinkSync(target, path, 'junction');
  if (process.platform !== 'win32') excludeLink(path);
}

/** The lines `.git/info/exclude` needs so that the links `names` at a checkout's root are ignored; none when it has them all. */
export function excludeLines(current: string, names: readonly string[]): string[] {
  const have = new Set(current.split(/\r?\n/).map((l) => l.trim()));
  return names.map((n) => `/${n}`).filter((l) => !have.has(l));
}

/**
 * Off Windows a junction is a symlink, which the repository's « local/ » and « node_modules/ » ignore rules (directories
 * only) do not match: git would list the link as untracked and a clean worktree would read as dirty. The link's name goes
 * in the repository's own exclude file, shared by every worktree and tracked by none, so it holds on a branch cut before
 * the rules were widened too.
 */
function excludeLink(path: string): void {
  const dir = dirname(path);
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: dir, encoding: 'utf8' }).trim();
  const file = join(common, 'info', 'exclude');
  const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const add = excludeLines(current, [basename(path)]);
  if (!add.length) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${current.replace(/\s*$/, '')}\n${add.join('\n')}\n`.replace(/^\n/, ''));
}

/** Removes a junction itself, never what it points to. Refuses when `path` is not a link. */
export function unlinkJunction(path: string): void {
  if (!isLink(path)) throw new Error(`${path} is not a junction: refusing to delete it.`);
  try {
    rmdirSync(path);
  } catch {
    unlinkSync(path);
  }
  if (existsSync(path) || isLink(path)) throw new Error(`${path} is still there after unlinking it.`);
}

/** Whether two files have the same text, CRLF and LF alike (line endings are the checkout's, autocrlf, not the content's). */
export function sameText(a: string, b: string): boolean {
  try {
    const text = (p: string) => readFileSync(p, 'utf8').split('\r\n').join('\n');
    return text(a) === text(b);
  } catch {
    return false;
  }
}

/* ---------- the next version ---------- */

/**
 * The bump a release takes (src/version.ts): `major` only when the owner asked for it (`--major`, never inferred); else `fix`
 * when every player line sits under « Corrections » (bug fixes only), `minor` for anything else (« Changements », or no heading,
 * which parseFragment files under « Changements »).
 */
export function bumpOf(sections: readonly Section[], major = false): Bump {
  if (major) return 'major';
  return sectionsLevel(sections) === 'fix' ? 'fix' : 'minor';
}

/** What a set of fragments says to a player: nothing, a repair, or something new or changed. */
export type FragmentLevel = 'none' | 'fix' | 'minor';

/**
 * The level of some folded sections, the one rule (bumpOf and a landing's check read it): `none` with no player line, `fix` when
 * every player line sits under « Corrections », `minor` otherwise (« Changements », or no heading).
 */
export function sectionsLevel(sections: readonly Section[]): FragmentLevel {
  const lines = sections.filter((s) => s.items.length > 0);
  if (lines.length === 0) return 'none';
  return lines.every((s) => s.head === 'Corrections') ? 'fix' : 'minor';
}

/** The level of a set of parsed fragments (their changelog.md lines folded). */
export function fragmentLevel(fragments: readonly { name: string; changelog: string }[]): FragmentLevel {
  return sectionsLevel(foldFragments(fragments));
}

/** The tags that are versions: `vX.Y.Z` and the legacy `vNN` (read as 0.NN.0), as canonical `X.Y.Z`. */
export function versionTags(tags: readonly string[]): string[] {
  return tags.map((t) => (/^v\d+(\.\d+\.\d+)?$/.test(t.trim()) ? normalizeVersion(t.trim()) : null)).filter((v): v is string => v !== null);
}

/**
 * The version a release takes: `bump` applied to the highest of the version tags (`vX.Y.Z`, or the legacy `vNN`) and the
 * changelog's top entry. All versions are canonical `X.Y.Z`.
 */
export function nextVersion(src: { tags: readonly string[]; changelogTop: string | number; bump: Bump }): { next: string; highest: string; tags: string; changelog: string; bump: Bump } {
  const tags = highestVersion(versionTags(src.tags)) ?? { major: 0, minor: 0, patch: 0 };
  const changelog = parseVersion(src.changelogTop) ?? { major: 0, minor: 0, patch: 0 };
  const highest = compareSemver(tags, changelog) >= 0 ? tags : changelog;
  return { next: formatVersion(bumpVersion(highest, src.bump)), highest: formatVersion(highest), tags: formatVersion(tags), changelog: formatVersion(changelog), bump: src.bump };
}

/**
 * The bump a version took, read from the version itself (a release in another checkout has no state file): `X.Y.Z` with Z >= 1 is a
 * fix, with Z = 0 and Y >= 1 a minor, with Y = Z = 0 a major (the cut's guard reads the bump its version took).
 */
export function bumpFromVersion(version: string): Bump {
  const v = parseVersion(version);
  if (!v) throw new Error(`« ${version} » is not a version.`);
  return v.patch >= 1 ? 'fix' : v.minor >= 1 ? 'minor' : 'major';
}

/** The changelog a cut writes: its commit moves no code, so it never makes a landing rerun its e2e. */
const CHANGELOG_FILE = 'src/ui/changelog.ts';

/**
 * Whether what `origin/main` gained since a branch's base is game code its e2e has not seen (so the landing, or the cut, rebases and
 * reruns its e2e): the paths touch what the game runs (`touchesGame`), `src/ui/changelog.ts` apart, which a cut edits and nothing
 * else of `src/`. Each of those commits was e2e-gated already. `null`: the paths are unknown, so yes.
 */
export function mainGainedGame(gained: readonly string[] | null, touchesGame: (paths: readonly string[]) => boolean): boolean {
  return gained === null || touchesGame(gained.filter((p) => p !== CHANGELOG_FILE));
}

/**
 * Whether `ours` and `theirs` cannot be merged as they are (`git merge-tree`, which touches no file: exit 1 is a conflict). GitHub
 * refuses such a pull request, and starts no CI on it, whatever the paths: a landing then catches up even though `main` gained no
 * game code (#174). Any other failure reads as no conflict, and the merge itself says what is wrong.
 */
export function mergeConflicts(ours: string, theirs: string, cwd?: string): boolean {
  return spawnSync('git', ['merge-tree', '--write-tree', ours, theirs], { cwd, stdio: 'ignore' }).status === 1;
}

/**
 * A version commit's subject (or a pull request's title): `vX.Y.Z: <English title>`, or the legacy `vNN: <English title>` of the
 * versions up to v176. `version` is the canonical `X.Y.Z`, `tag` the tag the commit takes (as written: vNN stays vNN).
 */
export function parseVersionSubject(subject: string): { version: string; tag: string; title: string } | null {
  const m = /^v(\d+\.\d+\.\d+|\d+): (.+)$/.exec(subject);
  return m ? { version: normalizeVersion(m[1])!, tag: `v${m[1]}`, title: m[2] } : null;
}

/* ---------- the lanes ---------- */

export type Lane = 'world' | 'sim' | 'ui' | 'tooling';
export const LANES: readonly Lane[] = ['world', 'sim', 'ui', 'tooling'];

/** The lane a changed path belongs to; null for the release text (the changelog and the fragments), which belongs to no lane. */
export function laneOf(path: string): Lane | null {
  const p = path.replace(/\\/g, '/');
  if (p === 'src/ui/changelog.ts' || p.startsWith('release/next/')) return null;
  if (p.startsWith('tools/import-cmangos/') || p === 'src/content/world.json' || p === 'src/assets/client.json' || p.startsWith('src/assets/sheets/')) return 'world';
  if (p.startsWith('src/sim/') || p.startsWith('src/save/') || p.startsWith('tools/balance') || p.startsWith('balance/') || (p.startsWith('src/content/') && p !== 'src/content/world.json')) return 'sim';
  if (p.startsWith('src/ui/') || p.startsWith('src/render/') || p.startsWith('src/styles/') || p.startsWith('src/fx/') || p.startsWith('src/assets/') || p.startsWith('src/main.ts') || p.startsWith('src/workshop')) return 'ui';
  return 'tooling';
}

export function lanesOf(paths: readonly string[]): Lane[] {
  const set = new Set(paths.filter(Boolean).map(laneOf));
  return LANES.filter((l) => set.has(l));
}

/* ---------- the release fragments ---------- */

export const FRAGMENT_ROOT = 'release/next';

/**
 * Removes each folder of `dirs` (deepest first) that is empty, and stops at the first that is not or is gone: git does not
 * track an empty folder, so `release/next/` taken out of the tree would otherwise leave an empty `release/` behind (seen at v123).
 */
export function pruneEmptyDirs(dirs: readonly string[]): string[] {
  const removed: string[] = [];
  for (const d of dirs) {
    try {
      if (readdirSync(d).length !== 0) break;
      rmdirSync(d);
      removed.push(d);
    } catch {
      break;
    }
  }
  return removed;
}
export const FRAGMENT_HEADS = ['Changements', 'Corrections'] as const;
/** The headings of a fragment's notes.md, in the order the pull request prints them. */
export const NOTE_HEADS = ['Summary', 'Decisions', 'Rejected', 'Open', 'Measured'] as const;

export interface Section {
  head: string;
  items: string[];
}

export interface ParsedFragment {
  sections: Section[];
  errors: string[];
}

/**
 * A changelog fragment: French lines for the players, `- ` items, optionally under `## Changements` / `## Corrections`
 * (items before any heading are « Changements »). An indented line continues the previous item. Empty: players see nothing.
 */
export function parseFragment(text: string): ParsedFragment {
  const errors: string[] = [];
  const by = new Map<string, string[]>();
  let head: string = 'Changements';
  let last: string[] | null = null;
  let lastIdx = -1;
  for (const [i, raw] of text.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
    const line = raw.trimEnd();
    if (line.trim() === '') continue;
    const h = /^##\s+(.*)$/.exec(line);
    if (h) {
      const name = h[1].trim();
      if (!(FRAGMENT_HEADS as readonly string[]).includes(name)) errors.push(`line ${i + 1}: the heading « ${name} » is not one of ${FRAGMENT_HEADS.join(', ')}`);
      head = name;
      last = null;
      continue;
    }
    const item = /^-\s+(.*)$/.exec(line);
    if (item) {
      if (item[1].trim() === '') {
        errors.push(`line ${i + 1}: an empty item`);
        continue;
      }
      const list = by.get(head) ?? [];
      by.set(head, list);
      list.push(item[1].trim());
      last = list;
      lastIdx = list.length - 1;
      continue;
    }
    if (/^\s/.test(line) && last) {
      last[lastIdx] += ` ${line.trim()}`;
      continue;
    }
    errors.push(`line ${i + 1}: expected a « - » item or a « ## » heading, got « ${line.trim()} »`);
  }
  const sections: Section[] = [];
  for (const h of FRAGMENT_HEADS) if (by.get(h)?.length) sections.push({ head: h, items: by.get(h)! });
  return { sections, errors };
}

export interface Fragment {
  name: string;
  /** The changelog fragment's text. */
  changelog: string;
  /** The version's design notes for the pull request (notes.md), '' when absent. */
  notes: string;
  /** Whether a `vault/` folder is there (the vault notes are gone: the notes go to notes.md). */
  hasVault: boolean;
}

/** Every folder of `release/next/` under `root` (the repo's top), in folder-name order. */
export function readFragments(root: string): Fragment[] {
  const dir = join(root, FRAGMENT_ROOT);
  if (!existsSync(dir)) return [];
  const out: Fragment[] = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (!statSync(p).isDirectory()) continue;
    const cl = join(p, 'changelog.md');
    const nt = join(p, 'notes.md');
    out.push({ name, changelog: existsSync(cl) ? readFileSync(cl, 'utf8') : '', notes: existsSync(nt) ? readFileSync(nt, 'utf8') : '', hasVault: existsSync(join(p, 'vault')) });
  }
  return out;
}

export interface NoteSection {
  head: string;
  body: string;
}

/**
 * A notes.md: free English Markdown under the headings `## Summary`, `## Decisions`, `## Rejected`, `## Open`, `## Measured` only (all optional).
 * Text before the first heading, an unknown heading or a repeated one is an error. A fenced block is left alone.
 */
export function parseNotes(text: string): { sections: NoteSection[]; errors: string[] } {
  const errors: string[] = [];
  const by = new Map<string, string[]>();
  let head: string | null = null;
  let fence = false;
  let stray = false;
  for (const [i, raw] of text.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
    const line = raw.trimEnd();
    const fenced = fence;
    if (/^(```|~~~)/.test(line.trim())) fence = !fence;
    const h = fenced || fence ? null : /^##\s+(.*)$/.exec(line);
    if (h) {
      const name = h[1].trim();
      stray = false;
      if (!(NOTE_HEADS as readonly string[]).includes(name)) {
        errors.push(`line ${i + 1}: the heading « ${name} » is not one of ${NOTE_HEADS.join(', ')}`);
        head = null;
        stray = true;
      } else if (by.has(name)) {
        errors.push(`line ${i + 1}: the heading « ${name} » appears twice`);
        head = null;
        stray = true;
      } else {
        head = name;
        by.set(name, []);
      }
      continue;
    }
    if (head === null) {
      if (line.trim() !== '' && !stray) errors.push(`line ${i + 1}: text outside a « ## » heading (${NOTE_HEADS.join(', ')}): « ${line.trim().slice(0, 40)} »`);
      if (line.trim() !== '') stray = true;
      continue;
    }
    by.get(head)!.push(line);
  }
  const sections: NoteSection[] = [];
  for (const h of NOTE_HEADS) {
    const body = (by.get(h) ?? []).join('\n').trim();
    if (body) sections.push({ head: h, body });
  }
  return { sections, errors };
}

/** Every fragment's notes in one list of sections (headings in NOTE_HEADS order, bodies in folder-name order), a heading with nothing left out. */
export function foldNotes(fragments: readonly { name: string; notes: string }[]): NoteSection[] {
  const by = new Map<string, string[]>(NOTE_HEADS.map((h) => [h, []]));
  for (const f of [...fragments].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    for (const s of parseNotes(f.notes).sections) by.get(s.head)!.push(s.body);
  }
  return NOTE_HEADS.filter((h) => by.get(h)!.length > 0).map((h) => ({ head: h, body: by.get(h)!.join('\n\n') }));
}

/** All the fragments' lines in one list of sections (« Changements » then « Corrections »), in folder-name order. */
export function foldFragments(fragments: readonly { name: string; changelog: string }[]): Section[] {
  const by = new Map<string, string[]>(FRAGMENT_HEADS.map((h) => [h, []]));
  for (const f of [...fragments].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    for (const s of parseFragment(f.changelog).sections) by.get(s.head)!.push(...s.items);
  }
  return FRAGMENT_HEADS.filter((h) => by.get(h)!.length > 0).map((h) => ({ head: h, items: by.get(h)! }));
}

/** Why a fragment may not hold a `vault/` folder any more. */
export const VAULT_REFUSAL =
  "the Obsidian vault notes were ported into docs/ and deleted on 2026-11-13, there is no vault to write to: the version's design notes go in notes.md (## Summary, ## Decisions, ## Rejected, ## Open, ## Measured), and the topic's page in docs/ (decisions in docs/design/decisions/<topic>.md)";

/** What is wrong with the fragments (empty when well-formed): the changelog's lines, the notes' headings, a `vault/` folder. */
export function fragmentProblems(fragments: readonly Fragment[]): string[] {
  return fragments.flatMap((f) => [
    ...parseFragment(f.changelog).errors.map((e) => `${FRAGMENT_ROOT}/${f.name}/changelog.md: ${e}`),
    ...parseNotes(f.notes).errors.map((e) => `${FRAGMENT_ROOT}/${f.name}/notes.md: ${e}`),
    ...(f.hasVault ? [`${FRAGMENT_ROOT}/${f.name}/vault/: ${VAULT_REFUSAL}`] : []),
  ]);
}

/** The words GitHub reads as « this closes the issue »: the one pattern closedIssues, carriedIssues and stripCloses share. */
const CLOSING_WORDS = 'close[sd]?|fix(?:e[sd])?|resolve[sd]?';

/** The issue numbers some texts name after one of `words` (a regex alternation), once each, ascending. */
function issuesNamed(texts: readonly string[], words: string): number[] {
  const set = new Set<number>();
  for (const t of texts) for (const m of t.matchAll(new RegExp(`\\b(?:${words})\\s+#(\\d+)`, 'gi'))) set.add(Number(m[1]));
  return [...set].sort((a, b) => a - b);
}

/** The `Closes #n` / `Fixes #n` / `Resolves #n` of some texts, once each, ascending. */
export function closedIssues(texts: readonly string[]): number[] {
  return issuesNamed(texts, CLOSING_WORDS);
}

/**
 * The issues a set of fragments carries, from their notes: `Closes|Fixes|Resolves|Refs #n`, once each, ascending. A cut names
 * them as carried (never `Closes`: the landing's pull request closed them already, and a tooling issue only has a `Refs`).
 */
export function carriedIssues(fragments: readonly { notes: string }[]): number[] {
  return issuesNamed(
    fragments.map((f) => f.notes),
    `${CLOSING_WORDS}|refs?`,
  );
}

/* ---------- the gate lock (lock.ts) ---------- */

/** Who holds the machine's gate lock: the process, what it runs, from which folder, since when (ms). */
export interface GateLock {
  pid: number;
  cmd: string;
  dir: string;
  since: number;
}

/** A lock file's text as a lock, or null when it is not one (torn, empty, foreign). */
export function parseLock(text: string): GateLock | null {
  try {
    const o = JSON.parse(text) as Partial<GateLock> | null;
    if (!o || !Number.isInteger(o.pid) || (o.pid as number) <= 0 || typeof o.cmd !== 'string' || typeof o.dir !== 'string' || typeof o.since !== 'number') return null;
    return { pid: o.pid as number, cmd: o.cmd, dir: o.dir, since: o.since };
  } catch {
    return null;
  }
}

/** What a waiter does with the lock it read: `held` (wait its turn) or `stale` (its process is dead: drop it). */
export function lockVerdict(lock: GateLock, alive: (pid: number) => boolean): 'held' | 'stale' {
  return alive(lock.pid) ? 'held' : 'stale';
}

/** The line a waiting job prints: who holds the lock and for how long. */
export function lockWaitLine(lock: GateLock, now: number): string {
  const min = Math.max(0, Math.round((now - lock.since) / 60_000));
  return `gate lock: waiting for « ${lock.cmd} » (pid ${lock.pid}, in ${lock.dir}, running for ${min} min). One heavy job at a time; --no-lock runs anyway.`;
}

/** A note section's body without the lines that only close issues (`Closes #12`, `- Closes #12, closes #13`): the pull request lists them once, at its end. */
export function stripCloses(body: string): string {
  return body
    .split(/\r?\n/)
    .filter((l) => !new RegExp(`^\\s*(?:[-*]\\s+)?(?:(?:${CLOSING_WORDS})\\s+#\\d+\\s*(?:,|;|and)?\\s*)+\\.?\\s*$`, 'i').test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * A text with every closing keyword before an issue number turned into `see` (`closes #12` becomes `see #12`): a cut's pull request
 * merges what the landings already closed, and a keyword anywhere in its body would close an issue a second time, or one it only mentions.
 */
export function neutralizeCloses(text: string): string {
  return text.replace(new RegExp(`\\b(?:${CLOSING_WORDS})\\s+#(\\d+)`, 'gi'), 'see #$1');
}

/* ---------- the decided issues (decisions.ts) ---------- */

/** An open issue as the audit reads it: its labels' names and its comments' bodies. */
export interface IssueInfo {
  number: number;
  title: string;
  labels: readonly string[];
  comments: readonly string[];
}

/** How an answer of the owner's is written on an issue: « **Decided (the owner, 2026-11-13)…** ». */
/** Whoever is named: the answers written before the owner's name left the repository still count. */
export const DECIDED_MARK = /\*\*Decided \([^,)]+,/;

/** The issues a decisions page records: an entry's dated line, « 13 Nov 2026 (issue #70, closed). ». */
export function recordedIssues(pages: readonly string[]): Set<number> {
  const set = new Set<number>();
  for (const p of pages) for (const m of p.matchAll(/\b\d{4} \(issue #(\d+),/g)) set.add(Number(m[1]));
  return set;
}

export type DecisionProblemKind = 'unlabelled' | 'still-decision' | 'still-decided' | 'unrecorded';

export interface DecisionProblem {
  number: number;
  title: string;
  kind: DecisionProblemKind;
}

/** What a problem asks for, in one line. */
export const DECISION_FIX: Record<DecisionProblemKind, string> = {
  unlabelled: 'answered on the issue but labelled neither `decided` nor `task`',
  'still-decision': 'answered but still labelled `decision` (waiting for the owner)',
  'still-decided': 'a `task` still labelled `decided` (an issue carries one of decision, decided, task)',
  unrecorded: 'decided but recorded on no page of docs/design/decisions/ (« <date> (issue #n, <status>). »)',
};

/**
 * The open issues whose bookkeeping lags behind the owner's answer (CLAUDE.md, « Starting work »):
 * an answer (`DECIDED_MARK`) labelled neither `decided` nor `task`, or still labelled `decision`;
 * a `task` still labelled `decided` (the flow is decision → decided → task, one label at a time);
 * an answered or `decided` issue that no decisions page records. By issue, then in that order.
 */
export function decisionProblems(issues: readonly IssueInfo[], recorded: ReadonlySet<number>): DecisionProblem[] {
  const out: DecisionProblem[] = [];
  for (const i of [...issues].sort((a, b) => a.number - b.number)) {
    const answered = i.comments.some((c) => DECIDED_MARK.test(c));
    const decided = i.labels.includes('decided');
    const task = i.labels.includes('task');
    const add = (kind: DecisionProblemKind) => out.push({ number: i.number, title: i.title, kind });
    if (answered && !decided && !task) add('unlabelled');
    if (answered && i.labels.includes('decision')) add('still-decision');
    if (decided && task) add('still-decided');
    if ((answered || decided) && !recorded.has(i.number)) add('unrecorded');
  }
  return out;
}

/* ---------- the changelog draft ---------- */

export const TITLE_MARKER = '<<TITLE>>';

const q = (s: string): string => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const unq = (s: string): string => s.replace(/\\(['\\])/g, '$1');

/** One entry of `CHANGELOG`, formatted like the existing ones. */
export function changelogEntry(e: { version: string; date: string; title: string; sections: readonly Section[] }): string {
  const lines = ['  {', `    version: ${q(e.version)},`, `    date: ${q(e.date)},`, `    title: ${q(e.title)},`];
  if (e.sections.length === 0) lines.push('    sections: [],');
  else {
    lines.push('    sections: [');
    for (const s of e.sections) {
      lines.push('      {', `        head: ${q(s.head)},`, '        items: [');
      for (const it of s.items) lines.push(`          ${q(it)},`);
      lines.push('        ],', '      },');
    }
    lines.push('    ],');
  }
  lines.push('  },');
  return lines.join('\n');
}

const CHANGELOG_OPEN = /export const CHANGELOG: readonly Release\[\] = \[\r?\n/;

/** `src/ui/changelog.ts` with `entry` on top of `CHANGELOG`. */
export function insertChangelogDraft(source: string, entry: string): string {
  const m = CHANGELOG_OPEN.exec(source);
  if (!m) throw new Error('src/ui/changelog.ts: `export const CHANGELOG: readonly Release[] = [` not found.');
  const eol = m[0].endsWith('\r\n') ? '\r\n' : '\n';
  const at = m.index + m[0].length;
  return `${source.slice(0, at)}${entry.replace(/\n/g, eol)}${eol}${source.slice(at)}`;
}

/** The top entry of `CHANGELOG` read from the file's text (version as `X.Y.Z`, date, title, sections); an old file's `version: 176` is read as 0.176.0. */
export function changelogTop(source: string): { version: string; date: string; title: string; sections: Section[] } {
  const m = CHANGELOG_OPEN.exec(source);
  if (!m) throw new Error('src/ui/changelog.ts: `export const CHANGELOG` not found.');
  const rest = source.slice(m.index + m[0].length);
  const end = rest.search(/\r?\n {2}\},/);
  const block = end < 0 ? rest : rest.slice(0, end);
  const version = /version:\s*'?(\d+\.\d+\.\d+|\d+)'?\s*,/.exec(block);
  const date = /date:\s*'([^']*)'/.exec(block);
  const title = /title:\s*'((?:[^'\\]|\\.)*)'/.exec(block);
  if (!version || !date || !title) throw new Error('src/ui/changelog.ts: the top entry is not in the usual shape.');
  const sections: Section[] = [];
  for (const part of block.split(/\bhead:\s*/).slice(1)) {
    const head = /^'((?:[^'\\]|\\.)*)'/.exec(part);
    if (!head) continue;
    const items = [...part.matchAll(/^\s+'((?:[^'\\]|\\.)*)',?\s*$/gm)].map((x) => unq(x[1]));
    sections.push({ head: unq(head[1]), items });
  }
  return { version: normalizeVersion(version[1])!, date: date[1], title: unq(title[1]), sections };
}

/** What the generated Summary line says when no fragment wrote a `## Summary`. */
export function generatedSummary(sections: readonly Section[]): string {
  return sections.flatMap((s) => s.items).length === 0
    ? 'No player-visible change.'
    : 'Player-visible changes: see the in-game changelog entry in `src/ui/changelog.ts` (French, shown to players).';
}

/**
 * The pull request's body, all English: `## Summary` (the fragments', else one generated line), then the design notes
 * (Decisions, Rejected, Open, Measured), then the issues it closes. The player's French lines are in the diff, not here.
 */
export function prBody(o: { sections: readonly Section[]; notes: readonly NoteSection[]; closes: readonly number[] }): string {
  const parts: string[] = [];
  // A fragment may write its `Closes #n` in its notes: they are read from there (closedIssues) and printed once, below.
  const notes = o.notes.map((n) => ({ head: n.head, body: stripCloses(n.body) })).filter((n) => n.body);
  const summary = notes.find((n) => n.head === 'Summary');
  parts.push(`## Summary\n\n${summary ? summary.body : generatedSummary(o.sections)}`);
  for (const n of notes) if (n.head !== 'Summary') parts.push(`## ${n.head}\n\n${n.body}`);
  if (o.closes.length) parts.push(o.closes.map((n) => `Closes #${n}`).join('\n'));
  return `${parts.join('\n\n')}\n`;
}

/** The sibling path of a worktree: `..\<main's folder>-<name>`. */
export function worktreePath(main: string, name: string): string {
  return resolve(dirname(main), `${basename(main)}-${name}`);
}

/* ---------- the base's « before », one per version (#170) ---------- */

/**
 * The blocks `npm run balance:main` runs by default, each into its own file: the climb, the long block nearly every sim
 * change maps to (scope.ts), and the routes, every dungeon's and raid's route played (the workshop's « Simulate » compares
 * with it).
 */
export const MAIN_BEFORE_BLOCKS: readonly string[] = ['climb', 'routes'];

/**
 * `main-v0.177.0@1a2b3c4d5e-climb.json`: the snapshot of `blocks` run once on `main` at commit `sha` (the first 10 hex), whose
 * changelog top is `version` (`X.Y.Z`), in the shared `local/workflow/`. `main` gains commits between versions, so a base names
 * the commit it measured, not only the version.
 */
export function mainBeforeName(version: string, sha: string, blocks: readonly string[]): string {
  return `main-v${version}@${sha.slice(0, 10)}-${blocks.join('+')}.json`;
}

/**
 * The version (as `X.Y.Z`), the commit (its hex prefix, null for a legacy name) and the blocks a `main-v<X.Y.Z>@<sha>-<blocks>.json`
 * holds; null for any other file. The legacy `main-v<X.Y.Z>-<blocks>.json` and `main-vNN-<blocks>.json` (up to v176, the version
 * 0.NN.0) have no commit.
 */
export function parseMainBefore(file: string): { version: string; sha: string | null; blocks: string[] } | null {
  const m = /^main-v(\d+\.\d+\.\d+|\d+)(?:@([0-9a-f]{7,40}))?-([a-z0-9+-]+)\.json$/i.exec(file);
  return m ? { version: normalizeVersion(m[1])!, sha: m[2]?.toLowerCase() ?? null, blocks: m[3].split('+').filter(Boolean) } : null;
}

/** One first-parent commit of `main` before a branch's merge-base, with the paths it changed (`git log --name-only`). */
export interface BaseCommit {
  sha: string;
  paths: string[];
}

/** A commit of `main`, newest first in a list, and whether its changed paths call for the block being looked up (scopeOf). */
export interface BaseAncestor {
  sha: string;
  touches: boolean;
}

/** `commits` as the ancestors of `block`: a commit touches it when scopeOf maps its paths to it (a heavy block too: it is still moved). */
export function ancestorsFor(commits: readonly BaseCommit[], block: string): BaseAncestor[] {
  return commits.map((c) => {
    const s = scopeOf(c.paths);
    return { sha: c.sha, touches: s.blocks.includes(block) || s.heavySkipped.includes(block) };
  });
}

/**
 * How good a base run is for a branch: `exact` (measured on the first ancestor that has a file, no commit touching the block
 * between it and the merge-base), `stale` (a commit touching the block lies between: the run is still the closest, and said so),
 * `legacy` (a file of the current version named without a commit: nothing says what it measured).
 */
export type BaseGrade = 'exact' | 'stale' | 'legacy';

export interface BasePick {
  file: string;
  grade: BaseGrade;
  /** The commit the file measured (null for a legacy name). */
  sha: string | null;
  /** How many commits touching the block lie between the merge-base and the file's commit (0 unless `stale`). */
  touching: number;
}

/**
 * The base file of `files` to compare `block` with, for a branch whose merge-base's first-parent ancestors are `ancestors`
 * (newest first, the merge-base itself first): the file of the first ancestor that holds the block, graded by whether a commit
 * touching the block lies before it; else a legacy file of `version`; else null (the committed refs then). A file holding more
 * blocks than asked for does serve, the one with the fewest first.
 */
export function mainBeforePick(files: readonly string[], ancestors: readonly BaseAncestor[], block: string, version: string): BasePick | null {
  const held = files.map((f) => ({ f, p: parseMainBefore(f) })).filter((x) => x.p?.blocks.includes(block));
  const fewest = (xs: typeof held) => xs.sort((a, b) => a.p!.blocks.length - b.p!.blocks.length || (a.f < b.f ? -1 : 1))[0];
  let touching = 0;
  for (const a of ancestors) {
    const hit = fewest(held.filter((x) => x.p!.sha !== null && a.sha.toLowerCase().startsWith(x.p!.sha)));
    if (hit) return { file: hit.f, grade: touching > 0 ? 'stale' : 'exact', sha: hit.p!.sha, touching };
    if (a.touches) touching++;
  }
  const legacy = fewest(held.filter((x) => x.p!.sha === null && x.p!.version === version));
  return legacy ? { file: legacy.f, grade: 'legacy', sha: null, touching: 0 } : null;
}

/** The base files `blocks` compare with, one pick a block (a file serving two blocks once): `ancestorsOf` gives each block's ancestors. */
export function mainBeforePicks(files: readonly string[], ancestorsOf: (block: string) => readonly BaseAncestor[], version: string, blocks: readonly string[]): { block: string; pick: BasePick | null }[] {
  return blocks.map((block) => ({ block, pick: mainBeforePick(files, ancestorsOf(block), block, version) }));
}

/** The warning lines of the picks that are not exact: a stale base (a commit touching the block came after it) or a legacy name. */
export function mainBeforeGradeLines(picks: readonly { block: string; pick: BasePick | null }[]): string[] {
  const out: string[] = [];
  for (const { block, pick } of picks) {
    if (pick?.grade === 'stale') out.push(`  !! the base run of ${block} (${pick.file}) predates ${pick.touching} commit${pick.touching === 1 ? '' : 's'} of main that touch${pick.touching === 1 ? 'es' : ''} it: the comparison includes their effect. \`npm run balance:main\` measures main's head.`);
    else if (pick?.grade === 'legacy') out.push(`  !! the base run of ${block} (${pick.file}) has no commit in its name: nothing says what it measured, read the comparison with care.`);
  }
  return out;
}

/** The file among `files` that holds exactly `blocks` of the commit `sha`; null when none. */
export function mainBeforeFile(files: readonly string[], sha: string, blocks: readonly string[]): string | null {
  const want = blocks.join('+');
  return files.find((f) => {
    const p = parseMainBefore(f);
    return p?.sha != null && sha.toLowerCase().startsWith(p.sha) && p.blocks.join('+') === want;
  }) ?? null;
}

/**
 * The base's snapshots among `files` (a name and its modification time, the order of the measures) that `balance:main --prune`
 * deletes: of each block set, all but the `keep` newest measured commits (by version, then time; a legacy name counts as a
 * commit of its version). A job's `local/workflow/` comes from a cache that would otherwise carry every commit's base for ever
 * (#46); the one before the newest stays for a feature not yet caught up with `main`. `full-v*.json` is no base: never listed.
 */
export function staleMainBefores(files: readonly { name: string; mtime: number }[], keep = 2): string[] {
  const sets = new Map<string, { name: string; version: string; mtime: number }[]>();
  for (const f of files) {
    const p = parseMainBefore(f.name);
    if (!p) continue;
    const key = p.blocks.join('+');
    sets.set(key, [...(sets.get(key) ?? []), { name: f.name, version: p.version, mtime: f.mtime }]);
  }
  return [...sets.values()].flatMap((set) => set.sort((a, b) => compareVersions(b.version, a.version) || b.mtime - a.mtime).slice(keep).map((x) => x.name));
}

/**
 * The blocks of `blocks` that `npm run balance:main` makes by default (MAIN_BEFORE_BLOCKS) and that no base run among `files`
 * serves (mainBeforePick finds none): integrate then has no true « before » for them (issue #178).
 */
export function missingMainBefores(files: readonly string[], ancestorsOf: (block: string) => readonly BaseAncestor[], version: string, blocks: readonly string[]): string[] {
  return blocks.filter((b) => MAIN_BEFORE_BLOCKS.includes(b) && mainBeforePick(files, ancestorsOf(b), b, version) === null);
}

/**
 * The base's files a gate makes itself for `blocks` (in a GitHub job, #54), as lists of blocks, one a file: the blocks no exact
 * base run serves (none, or a stale or legacy one: main's head is measured instead), each default block (MAIN_BEFORE_BLOCKS)
 * in the file of its own that `balance:main` and the workshop look for, the others together.
 */
export function mainBeforeSets(files: readonly string[], ancestorsOf: (block: string) => readonly BaseAncestor[], version: string, blocks: readonly string[]): string[][] {
  const want = blocks.filter((b) => mainBeforePick(files, ancestorsOf(b), b, version)?.grade !== 'exact');
  const rest = want.filter((b) => !MAIN_BEFORE_BLOCKS.includes(b));
  return [...want.filter((b) => MAIN_BEFORE_BLOCKS.includes(b)).map((b) => [b]), ...(rest.length ? [rest] : [])];
}

/**
 * Everything a gate says about the base runs of `blocks`: the picks that are stale or legacy, then the default blocks no base
 * run serves (named for the merge-base `sha`). Empty when every block has an exact base or is not one `balance:main` makes.
 */
export function mainBeforeNotes(files: readonly string[], ancestorsOf: (block: string) => readonly BaseAncestor[], version: string, sha: string, blocks: readonly string[]): string[] {
  return [...mainBeforeGradeLines(mainBeforePicks(files, ancestorsOf, version, blocks)), ...mainBeforeMissingLines(version, sha, missingMainBefores(files, ancestorsOf, version, blocks))];
}

/**
 * What integrate prints when no base run serves `missing`: which files (a default block is one file each, named for the
 * merge-base `sha`), and the command that makes them (a bare `balance:main` makes every default block's file that is missing).
 */
export function mainBeforeMissingLines(version: string, sha: string, missing: readonly string[]): string[] {
  if (!missing.length) return [];
  const files = missing.map((b) => `local/workflow/${mainBeforeName(version, sha || '<sha>', [b])}`).join(', ');
  const cmd = `npm run balance:main${missing.every((b) => MAIN_BEFORE_BLOCKS.includes(b)) ? '' : ` -- --blocks ${missing.join(',')}`}`;
  return [
    `  !! no base run for ${missing.join(', ')} at this branch's base (${sha.slice(0, 7)}, v${version}): ${files} ${missing.length === 1 ? 'is' : 'are'} missing, so ${missing.length === 1 ? 'it is' : 'they are'} compared with the committed refs only (several versions old: read it as noise).`,
    `  !! \`${cmd}\` makes ${missing.length === 1 ? 'it' : 'them'} once for every branch on that commit (about 7 min; it runs on origin/main, so catch up first if main is past it).`,
  ];
}

/**
 * The fragment folder a new worktree writes in. Its own name, unless `origin/main` already holds `release/next/<name>/` (an issue
 * landed with that fragment and no cut folded it yet): that one belongs to the landed issue, so the new work takes
 * `<topic>-<name>` (the base branch less `feat/`) and a landing never modifies another's. The base FEATURE's own fragment is not
 * main's: it is kept by `ensureFragment` (the resume case of #173).
 */
export function fragmentFolderFor(name: string, base: string, mainHolds: boolean): string {
  if (!mainHolds) return name;
  const topic = base.replace(/^feat\//, '').replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '');
  return topic && topic !== name ? `${topic}-${name}` : `${name}-2`;
}

/**
 * A worktree's `release/next/<name>/changelog.md`: written empty only when it doesn't exist. A worktree recreated off a
 * branch that already holds the fragment (resuming a feature after `worktree:remove`) keeps its lines (#173).
 */
export function ensureFragment(worktree: string, name: string): 'created' | 'kept' {
  const frag = join(worktree, 'release', 'next', name);
  const file = join(frag, 'changelog.md');
  if (existsSync(file)) return 'kept';
  mkdirSync(frag, { recursive: true });
  writeFileSync(file, '');
  return 'created';
}

/* ---------- landing and cutting (land.ts, release.ts) ---------- */

/** What a landing's diff against the import lock is about: the world and the pictures' lock, which two branches must not both change. */
export const IMPORT_PATHS: readonly string[] = ['src/content/world.json', 'assets.lock.json'];

/** The fragment folder a path of `release/next/` belongs to, or null for a path elsewhere (or a file directly in the root). */
function fragmentFolderOf(path: string): string | null {
  const m = new RegExp(`^${FRAGMENT_ROOT}/([^/]+)/`).exec(path.replace(/\\/g, '/'));
  return m ? m[1] : null;
}

/** Each fragment folder's statuses in the text of `git diff --name-status` (a rename counts under both of its paths). */
function fragmentStatuses(nameStatus: string): Map<string, Set<string>> {
  const by = new Map<string, Set<string>>();
  for (const line of nameStatus.split(/\r?\n/)) {
    const [status, ...paths] = line.split('\t');
    if (!status || !paths.length) continue;
    for (const p of paths) {
      const folder = fragmentFolderOf(p);
      if (folder === null) continue;
      if (!by.has(folder)) by.set(folder, new Set());
      by.get(folder)!.add(status[0]);
    }
  }
  return by;
}

/**
 * The fragment folders this branch ADDED, from `git diff --name-status <merge-base>..HEAD -- release/next` (every path of the folder
 * is `A`). `main` holds other issues' fragments now, so a landing reads only its own, never every folder of the tree.
 */
export function ownFragmentNames(nameStatus: string): string[] {
  return [...fragmentStatuses(nameStatus)].filter(([, s]) => [...s].every((x) => x === 'A')).map(([n]) => n).sort();
}

/**
 * The fragment folders the branch touches in any other way than adding (modifies, deletes, renames): a fragment `main` already
 * holds, which belongs to another landing. A landing refuses them (`landProblems` says the `git mv`).
 */
export function fragmentCollisions(nameStatus: string): string[] {
  return [...fragmentStatuses(nameStatus)].filter(([, s]) => [...s].some((x) => x !== 'A')).map(([n]) => n).sort();
}

/**
 * Why `--major` or `--launch` is refused, or null. Before 1.0 nothing is major: `--major` while the highest version is `0.x` needs
 * `--launch`, the 1.0.0 launch, which is itself refused once a version is >= 1.0.0 and goes with `--major` only.
 */
export function majorRefused(highest: string, flags: { major?: boolean; launch?: boolean }): string | null {
  const v = parseVersion(highest);
  if (!v) throw new Error(`« ${highest} » is not a version.`);
  if (flags.launch && !flags.major) return '--launch is the 1.0.0 launch: it goes with --major.';
  if (flags.launch && v.major >= 1) return `--launch is the 1.0.0 launch, and the highest version is already v${highest}.`;
  if (flags.major && !flags.launch && v.major === 0) return `--major is refused while the highest version is v${highest}: nothing is major before 1.0. The launch is \`--major --launch\`.`;
  return null;
}

/** What a landing's checks are made from: plain data, so the refusals are tested without git. */
export interface LandInput {
  branch: string;
  clean: boolean;
  /** Whether the branch contains origin/main's head. */
  containsMain: boolean;
  /** Whether the branch's diff against origin/main touches src/ui/changelog.ts. */
  changelogTouched: boolean;
  title: string;
  /** The fragment folders this branch added (`ownFragmentNames`). */
  ownFragments: readonly string[];
  /** The folders it touches without adding (`fragmentCollisions`). */
  collisions: readonly string[];
  /** `fragmentProblems` of its own fragments. */
  fragmentProblems: readonly string[];
  /** The level `--level` asked, if any. */
  levelAsked: FragmentLevel | null;
  /** The level `fragmentLevel` found in the own fragments. */
  levelFound: FragmentLevel;
  /** Whether the diff touches `IMPORT_PATHS`. */
  touchesImport: boolean;
  /** Whether this branch holds the import lock. */
  importLockHeld: boolean;
}

/** The reasons a landing is refused (empty: it may go), in the order the checks are told. */
export function landProblems(i: LandInput): string[] {
  const out: string[] = [];
  const topic = i.branch.replace(/^feat\//, '');
  if (!/^feat\//.test(i.branch)) out.push(`${i.branch}: a landing is a feat/<topic> branch.`);
  if (!i.clean) out.push('The working tree is not clean: commit your work first.');
  if (!i.containsMain) out.push(`${i.branch} does not contain origin/main's head: rebase it (git rebase origin/main) or merge main first.`);
  if (i.changelogTouched) out.push('The branch changes src/ui/changelog.ts: only a cut writes it, a line for the player belongs in a fragment (release/next/<name>/changelog.md).');
  const title = i.title.trim();
  if (!title) out.push('A landing needs its English title: --title "<English title>".');
  else {
    if (/^v\d+(\.\d+\.\d+)?:/i.test(title)) out.push('A landing takes no version: its title cannot start with « vX.Y.Z: » (only a cut does).');
    if (/[À-ÿŒœ]/.test(title)) out.push(`The title « ${title} » has accented letters: the pull request and the squash commit are in English, so give an English title.`);
  }
  if (!i.ownFragments.length) out.push('The branch adds no fragment: write release/next/<name>/changelog.md (empty when a player sees nothing) and notes.md.');
  for (const name of i.collisions) {
    out.push(`${FRAGMENT_ROOT}/${name}/ is a fragment main already holds (or the branch changes one): a landing only adds its own. Rename it: git mv ${FRAGMENT_ROOT}/${name} ${FRAGMENT_ROOT}/${topic}-${name}`);
  }
  out.push(...i.fragmentProblems.map((p) => `The fragments are malformed: ${p}`));
  if (i.levelAsked && i.levelAsked !== i.levelFound) out.push(`--level ${i.levelAsked} but the branch's fragments say « ${i.levelFound} » (no player line: none; only « Corrections »: fix; else minor): fix the fragments or the level.`);
  if (i.touchesImport && !i.importLockHeld) out.push(`The branch changes ${IMPORT_PATHS.join(' or ')}: take the import lock first (npm run import:lock -- take), one import in flight at a time.`);
  return out;
}

/**
 * Whether a cut's commit is already made (a rerun of `--finish` then only pushes): HEAD's subject is the expected
 * `vX.Y.Z: <title>`, the tree is clean and none of the folders the cut folded is still under `release/next/`. A work commit that
 * happens to carry the title as its subject, with the fragments still there, is not it.
 */
export function cutCommitted(i: { head: string; expected: string; clean: boolean; folded: readonly string[]; present: readonly string[] }): boolean {
  return i.clean && i.head === i.expected && i.folded.every((f) => !i.present.includes(f));
}

/* ---------- the cut (release.ts) ---------- */

/** The `release/vX.Y.Z` branches of `git ls-remote --heads origin 'refs/heads/release/v*'`'s text: one cut at a time, so any of them is a cut in flight. */
export function releaseBranchesOf(lsRemote: string): string[] {
  return lsRemote
    .split(/\r?\n/)
    .map((l) => /\trefs\/heads\/(release\/v\S+)\s*$/.exec(l)?.[1])
    .filter((b): b is string => !!b)
    .sort();
}

/** What stage 1 of a cut is made from: plain data, so its refusals are tested without git. */
export interface CutInput {
  /** HEAD is origin/main's head. */
  atOriginMain: boolean;
  clean: boolean;
  /** The `release/v*` branches origin holds (`releaseBranchesOf`). */
  releaseBranches: readonly string[];
  /** Whether a changelog draft (`TITLE_MARKER`) is already in src/ui/changelog.ts. */
  draftPresent: boolean;
  /** The fragment folders main holds. */
  fragments: readonly string[];
  /** `fragmentProblems` of them. */
  fragmentProblems: readonly string[];
  /** `fragmentLevel` of all of them. */
  level: FragmentLevel;
  /** `majorRefused`'s answer. */
  majorRefusal: string | null;
  /** `localPending`'s answer: the fragments whose notes say a `(local)` step is still due. */
  localPending?: readonly string[];
}

/**
 * The fragments whose `notes.md` says a `(local)` step (an import, `client:pixelize`, `assets:push`) is still pending: a line that
 * holds « (local) » and « pending », « not done » or « still due ». A cut refuses them: the work is not finished (#183).
 */
export function localPending(fragments: readonly Fragment[]): string[] {
  const re = /\(local\)[^\n]*\b(?:pending|not done|still due)\b|\b(?:pending|not done|still due)\b[^\n]*\(local\)/i;
  const done = /\b(?:nothing|no\s+\w+)\s+(?:pending|still due)\b/gi;
  return fragments.filter((f) => re.test(f.notes.replace(done, ''))).map((f) => f.name);
}

/** The reasons a cut may not start (empty: it may), in the order they are told. */
export function cutProblems(i: CutInput): string[] {
  const out: string[] = [];
  if (!i.atOriginMain) out.push("HEAD is not origin/main's head: a cut folds what landed, so run it from a clean checkout of origin/main (git switch --detach origin/main).");
  if (!i.clean) out.push('The working tree is not clean: commit or stash your work first.');
  if (i.releaseBranches.length) {
    out.push(`A cut is already in flight: ${i.releaseBranches.join(', ')} on origin (one cut at a time). Finish it with \`npm run release -- --land\`, or drop a dead one: git push origin --delete ${i.releaseBranches[0]}.`);
  }
  if (i.draftPresent) out.push(`src/ui/changelog.ts already holds a draft (${TITLE_MARKER}).`);
  if (!i.fragments.length) out.push(`Nothing to cut: main holds no fragment (${FRAGMENT_ROOT}/ is empty): land something first (npm run land).`);
  else if (i.level === 'none') out.push(`Nothing to cut: no fragment on main has a line for the player (${i.fragments.length} held), and a version is a game change.`);
  out.push(...i.fragmentProblems.map((p) => `The fragments are malformed: ${p}`));
  for (const n of i.localPending ?? []) out.push(`${FRAGMENT_ROOT}/${n}/notes.md says a (local) step is still pending: do it on the owner's PC and commit it before the cut.`);
  if (i.majorRefusal) out.push(i.majorRefusal);
  return out;
}

/** The release's state (`.git/ga-release.json`) a cut keeps between its stages. */
export interface CutState {
  branch: string;
  version: string;
  bump: Bump;
  /** The fragment folders the cut took: its commit deletes these and no other. */
  folded: string[];
  /** The issues those fragments name (`carriedIssues`): the cut sets their milestone, it closes none. */
  carried: number[];
  /** The English title of the version, given to the first --finish. */
  title?: string;
  /** The full balance report's comparison, kept for the pull request's `## Measured`. */
  measured?: string;
}

/** The state stage 1 writes: the branch `release/vX.Y.Z`, what it folded and what that carries. */
export function newCutState(o: { version: string; bump: Bump; fragments: readonly { name: string; notes: string }[] }): CutState {
  return { branch: `release/v${o.version}`, version: o.version, bump: o.bump, folded: o.fragments.map((f) => f.name).sort(), carried: carriedIssues(o.fragments) };
}

/** The tag a version has among `tags` (`vX.Y.Z`, or the legacy `vNN`), or null. */
export function tagOfVersion(tags: readonly string[], version: string): string | null {
  return tags.find((t) => versionTags([t])[0] === version) ?? null;
}

/**
 * The previous version's full balance run among the files of local/workflow/, or null (then the previous tag is measured, or the
 * refs serve). It counts only when it holds every block the previous tag knows (`known`, null when the tag cannot say): a run that
 * lost blocks (#637) is no « before ». `blocksOf` reads a file's block ids, null when it cannot.
 */
export function previousFullRun(files: readonly string[], previous: string, known: readonly string[] | null, blocksOf: (name: string) => readonly string[] | null): string | null {
  const name = `full-v${previous}.json`;
  if (!files.includes(name) || !known?.length) return null;
  const held = new Set(blocksOf(name) ?? []);
  return known.every((b) => held.has(b)) ? name : null;
}

/** The blocks of this cut the previous tag is measured on: the ones it knows (its balance script refuses any other). */
export function previousBlocks(blocks: readonly string[], known: readonly string[] | null): string[] {
  return blocks.filter((b) => known?.includes(b));
}

/**
 * The parts that can be trusted: the ones that succeeded, minus every shard of a block when one of its shards failed (the raws of the
 * others would render a run with units missing). Structural, so it takes `PartResult`s without importing them.
 */
export function usableParts<T extends { ok: boolean; part: { shard?: string; args: readonly string[] } }>(results: readonly T[]): T[] {
  const broken = new Set(results.filter((r) => !r.ok && r.part.shard).map((r) => r.part.args.join(',')));
  return results.filter((r) => r.ok && !(r.part.shard && broken.has(r.part.args.join(','))));
}

/**
 * The blocks lost to a time limit: those of a balance part that ran out of time, unless another shard of the same blocks failed
 * on its own (that is a crash, and is called one).
 */
export function timedOutBlocks(results: readonly { ok: boolean; timedOut?: boolean; part: { kind: string; args: readonly string[] } }[]): string[] {
  const failed = results.filter((r) => r.part.kind === 'balance' && !r.ok);
  const crashed = new Set(failed.filter((r) => !r.timedOut).flatMap((r) => r.part.args));
  return [...new Set(failed.filter((r) => r.timedOut).flatMap((r) => r.part.args))].filter((b) => !crashed.has(b));
}

/** What a cut's pull request says of its balance report (information, read next to the fragments' own measures). */
export function cutMeasured(o: { skipped: boolean; baseline: string | null; lines: readonly string[]; crashed: readonly string[]; timedOut?: readonly string[] }): string {
  if (o.skipped) return '_The full balance report was skipped (`--no-balance`): this cut has no numbers of its own._';
  const parts: string[] = [];
  if (o.lines.length) parts.push(`The full balance report (every block, the heavy ones included) against ${o.baseline ?? 'the committed refs'}:\n\n${o.lines.map((l) => (l.startsWith(' ') ? l : `- ${l}`)).join('\n')}`);
  else parts.push('The full balance report ran, and could not be compared with anything.');
  const late = o.crashed.filter((b) => o.timedOut?.includes(b));
  const crashed = o.crashed.filter((b) => !late.includes(b));
  if (late.length) parts.push(`Cancelled at the time limit, so not in the comparison: ${late.join(', ')}.`);
  if (crashed.length) parts.push(`Crashed, so not in the comparison: ${crashed.join(', ')}.`);
  return parts.join('\n\n');
}

/**
 * The most characters a cut's pull request body is given: GitHub refuses a body past 65,536 (`gh pr create`: « Body is too long »,
 * the v0.197.0 cut's 101 fragments made 182,000, #466), less room for the « Landed during the cut » list `--land` adds later.
 */
export const CUT_BODY_MAX = 60_000;

/**
 * A cut's pull request body, all English: the folded fragments' notes as a landing's (`prBody`), with every closing keyword
 * neutralized (the landings closed their issues; the cut never writes a closing word), then `Carried: #a, #b`, then `## Measured`:
 * the fragments' own measures, then the cut's balance report.
 * Past `max` characters it gives up, in turn: the fragments' Decisions, Rejected, Open and own measures; their Summary, for a line
 * that says where the notes are (each landing's own pull request); the end of the balance report. `Carried:` is always kept: the
 * landing reads it back.
 */
export function cutBody(o: { sections: readonly Section[]; notes: readonly NoteSection[]; carried: readonly number[]; measured: string | null }, max = CUT_BODY_MAX): string {
  const notes = o.notes.map((n) => ({ head: n.head, body: neutralizeCloses(stripCloses(n.body)) })).filter((n) => n.body);
  const own = notes.find((n) => n.head === 'Measured');
  const carried = o.carried.length ? `Carried: ${o.carried.map((n) => `#${n}`).join(', ')}` : null;
  const body = (head: string, measured: readonly (string | undefined | null)[]): string => {
    const parts = [head];
    if (carried) parts.push(carried);
    const m = measured.filter((x): x is string => !!x);
    if (m.length) parts.push(`## Measured\n\n${m.join('\n\n')}`);
    return `${parts.join('\n\n')}\n`;
  };
  const full = body(prBody({ sections: o.sections, notes: notes.filter((n) => n.head !== 'Measured'), closes: [] }).trimEnd(), [own?.body, o.measured]);
  if (full.length <= max) return full;
  const why = `The folded fragments' notes (${full.length.toLocaleString('en-US')} characters with them) do not fit a pull request body: each carried issue's own landing pull request holds them.`;
  const summary = notes.find((n) => n.head === 'Summary');
  const lean = body(`${prBody({ sections: o.sections, notes: summary ? [summary] : [], closes: [] }).trimEnd()}\n\n_${why}_`, [o.measured]);
  if (lean.length <= max) return lean;
  const head = `## Summary\n\n${generatedSummary(o.sections)}\n\n_${why}_`;
  const bare = body(head, [o.measured]);
  if (bare.length <= max || !o.measured) return bare;
  const cut = '\n\n_The balance report is cut short here: the cut\'s run holds it in full._';
  const room = Math.max(0, o.measured.length - (bare.length - max) - cut.length);
  const kept = o.measured.slice(0, room);
  return body(head, [`${kept.slice(0, Math.max(0, kept.lastIndexOf('\n'))) || kept}${cut}`]);
}

/** The issues a cut's pull request body says it carried (its `Carried: #a, #b` line), ascending: read back so a fresh clone can finish the cut. */
export function parseCarried(body: string): number[] {
  const line = /^Carried:[ \t]*(.+)$/m.exec(body);
  if (!line) return [];
  return [...new Set([...line[1].matchAll(/#(\d+)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
}

/** One landing that reached main during a cut. */
export interface Landing {
  sha: string;
  subject: string;
  /** The pull request it merged (`gh api commits/<sha>/pulls`), when known. */
  pr: number | null;
}

/** The commits of a `git log --format=%H%x09%s` text, newest first as git prints them. */
export function parseLanded(log: string): { sha: string; subject: string }[] {
  return log
    .split(/\r?\n/)
    .map((l) => /^([0-9a-f]{7,40})\t(.+)$/.exec(l))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ sha: m[1], subject: m[2].trim() }));
}

const LANDED_HEAD = 'Landed during the cut:';

/** The body with its « Landed during the cut: » list holding `landings` and the ones it already listed (a second round adds, never forgets), oldest first. */
export function withLanded(body: string, landings: readonly Landing[]): string {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const at = lines.findIndex((l) => l.trim() === LANDED_HEAD);
  const before = at < 0 ? lines : lines.slice(0, at);
  const had = at < 0 ? [] : lines.slice(at + 1).filter((l) => /^- /.test(l));
  const added = [...landings].reverse().map((l) => `- ${l.subject}${l.pr ? ` (#${l.pr})` : ''}`);
  const all = [...new Set([...had, ...added])];
  if (!all.length) return body;
  return `${before.join('\n').trimEnd()}\n\n${LANDED_HEAD}\n${all.join('\n')}\n`;
}

/**
 * Why a cut's version cannot be tagged any more, or null: its tag exists already, or it is no longer the version its bump would take.
 * Cuts are serialized by their `release/v*` branch, so this is a guard, never a path: nothing is renumbered.
 */
export function staleCut(o: { version: string; tags: readonly string[]; next: string }): string | null {
  if (tagOfVersion(o.tags, o.version)) return `The tag v${o.version} exists already: this cut's version was taken by another. Nothing is renumbered: drop this cut (close its pull request, delete its branch) and start again.`;
  if (o.next !== o.version) return `v${o.version} is no longer the next version (v${o.next} is): another cut landed first. Nothing is renumbered: drop this cut (close its pull request, delete its branch) and start again.`;
  return null;
}

/** The comment a carried issue gets once its version is tagged. */
export function shippedComment(version: string, prUrl: string): string {
  return `Shipped in v${version}: ${prUrl}`;
}

/** Why `npm run release` refuses an argument: a cut takes no branch any more (a landing is `npm run land`), or null. */
export function cutPositionalRefusal(arg: string | undefined): string | null {
  if (arg === undefined) return null;
  if (/^(feat|work)\//.test(arg)) return `${arg}: a release no longer takes a branch. Land it with \`npm run land -- ${arg} --title "<English title>"\`; \`npm run release\` then cuts a version from what main holds.`;
  return `\`${arg}\`: a cut takes no argument (flags only: --major [--launch], --dry-run).`;
}
