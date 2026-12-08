/*
 * The client's pictures live outside this repository, in a private store (a git repository of their own), and are
 * fetched into the same paths they always had. This repository commits only `assets.lock.json`: which store, which of
 * its commits, and the git tree id of the pictures, so a checkout names exactly the pictures it goes with by their
 * content. The store's history is a convenience: reset it and the lock still holds (the tree id is looked for on its head).
 *
 * This file is the part with no network and no git: what is managed, the lock, and the tree id of what is on disk,
 * computed as git computes it (so it equals the store commit's `^{tree}`, and git itself checks our arithmetic at a push).
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What the store holds, as paths of this repository: a file, or a folder (trailing slash) with everything under it. */
export const MANAGED: readonly string[] = [
  'src/assets/client.json',
  'src/assets/ui-atlas.png',
  'src/assets/sheets/',
  'src/assets/zone-maps/',
  'src/assets/dungeon-maps/',
  'src/assets/walk-grids.bin.gz',
  'tools/dungeon-maps/overrides/',
];

/** The committed lock, at the repository's root. */
export const LOCK = 'assets.lock.json';
/** A checkout's own note of the pictures it holds (gitignored): lets the check before each command be a few stats. */
export const STAMP = '.assets-stamp.json';

export interface Lock {
  /** The store's repository name, under the same owner as this one. */
  repo: string;
  /** The store's commit that holds this tree: where to look first, not what is trusted. */
  commit: string;
  /** The git tree id of the managed paths: the pictures' identity. */
  tree: string;
  files: number;
  bytes: number;
}

export interface Stamp {
  tree: string;
  files: number;
  bytes: number;
  /** The newest modification time among the files, in ms. */
  mtime: number;
}

export function readLock(root: string): Lock | null {
  const p = join(root, LOCK);
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as Lock) : null;
}

export function writeLock(root: string, lock: Lock): void {
  writeFileSync(join(root, LOCK), `${JSON.stringify(lock, null, 2)}\n`);
}

export function readStamp(root: string): Stamp | null {
  try {
    return JSON.parse(readFileSync(join(root, STAMP), 'utf8')) as Stamp;
  } catch {
    return null;
  }
}

/** Whether a repository path is one of the managed ones. */
export const isManaged = (path: string): boolean => MANAGED.some((m) => (m.endsWith('/') ? path.startsWith(m) : path === m));

/** Every managed file on disk, as sorted repository paths (forward slashes). */
export function managedFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (rel: string): void => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const p = `${rel}${e.name}`;
      if (e.isDirectory()) walk(`${p}/`);
      else if (e.isFile()) out.push(p);
    }
  };
  for (const m of MANAGED) {
    if (!existsSync(join(root, m))) continue;
    if (m.endsWith('/')) walk(m);
    else out.push(m);
  }
  return out.sort();
}

const sha1 = (...parts: Buffer[]): Buffer => {
  const h = createHash('sha1');
  for (const p of parts) h.update(p);
  return h.digest();
};

/** A file's git blob id (no filter: the bytes as they are). */
export const blobId = (bytes: Buffer): string => sha1(Buffer.from(`blob ${bytes.length}\0`), bytes).toString('hex');

interface Dir {
  files: Map<string, string>;
  dirs: Map<string, Dir>;
}

/** The git tree id of a set of files given by path and blob id: what `git write-tree` answers for the same index. */
export function treeId(entries: Iterable<readonly [path: string, blob: string]>): string {
  const top: Dir = { files: new Map(), dirs: new Map() };
  for (const [path, blob] of entries) {
    const parts = path.split('/');
    let d = top;
    for (const name of parts.slice(0, -1)) {
      let next = d.dirs.get(name);
      if (!next) d.dirs.set(name, (next = { files: new Map(), dirs: new Map() }));
      d = next;
    }
    d.files.set(parts[parts.length - 1], blob);
  }
  const hash = (d: Dir): Buffer => {
    // Git sorts a tree's entries by name, a folder's as if it ended with a slash.
    const rows: Array<{ key: Buffer; mode: string; name: string; id: Buffer }> = [];
    for (const [name, blob] of d.files) rows.push({ key: Buffer.from(name), mode: '100644', name, id: Buffer.from(blob, 'hex') });
    for (const [name, sub] of d.dirs) rows.push({ key: Buffer.from(`${name}/`), mode: '40000', name, id: hash(sub) });
    rows.sort((a, b) => Buffer.compare(a.key, b.key));
    const body = Buffer.concat(rows.flatMap((r) => [Buffer.from(`${r.mode} ${r.name}\0`), r.id]));
    return sha1(Buffer.from(`tree ${body.length}\0`), body);
  };
  return hash(top).toString('hex');
}

export interface DiskState extends Stamp {
  /** Each file's blob id, by path. */
  ids: Map<string, string>;
}

/** What is on disk, read in full: every managed file's blob id and the tree they make. */
export function diskState(root: string): DiskState {
  const ids = new Map<string, string>();
  let bytes = 0;
  let mtime = 0;
  for (const p of managedFiles(root)) {
    const abs = join(root, p);
    const buf = readFileSync(abs);
    ids.set(p, blobId(buf));
    bytes += buf.length;
    mtime = Math.max(mtime, statSync(abs).mtimeMs);
  }
  return { tree: treeId(ids), files: ids.size, bytes, mtime, ids };
}

/** Whether the stamp still describes the disk, from the files' count, sizes and dates alone (no file is read). */
export function stampHolds(root: string, stamp: Stamp | null): boolean {
  if (!stamp) return false;
  let files = 0;
  let bytes = 0;
  let mtime = 0;
  for (const p of managedFiles(root)) {
    const s = statSync(join(root, p));
    files++;
    bytes += s.size;
    mtime = Math.max(mtime, s.mtimeMs);
  }
  return files === stamp.files && bytes === stamp.bytes && mtime === stamp.mtime;
}

export function writeStamp(root: string, s: Stamp): void {
  writeFileSync(join(root, STAMP), `${JSON.stringify({ tree: s.tree, files: s.files, bytes: s.bytes, mtime: s.mtime })}\n`);
}

/** What differs between the disk and a store commit's files: for a message a person can act on. */
export function differences(disk: ReadonlyMap<string, string>, store: ReadonlyMap<string, string>): { changed: string[]; missing: string[]; extra: string[] } {
  const changed: string[] = [];
  const missing: string[] = [];
  const extra: string[] = [];
  for (const [p, id] of store) {
    const mine = disk.get(p);
    if (mine === undefined) missing.push(p);
    else if (mine !== id) changed.push(p);
  }
  for (const p of disk.keys()) if (!store.has(p)) extra.push(p);
  return { changed, missing, extra };
}
