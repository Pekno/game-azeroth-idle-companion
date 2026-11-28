import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blobId, differences, diskState, isManaged, LOCK, MANAGED, readLock, STAMP, treeId } from '../../tools/assets/lib.ts';

const root = process.cwd();

describe('the pictures\' store: git\'s own ids', () => {
  it('a blob id is git\'s (the empty blob, and « hello »)', () => {
    expect(blobId(Buffer.alloc(0))).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
    expect(blobId(Buffer.from('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
  });

  it('a tree id is git\'s: the empty tree, and a tree whose folder sorts as if its name ended with a slash', () => {
    expect(treeId([])).toBe('4b825dc642cb6eb9a060e54bf8d69288fbee4904');
    const hello = blobId(Buffer.from('hello\n'));
    // The folder « a » sorts as « a/ »: after « a-b » and « a.txt » ('-' 45 < '.' 46 < '/' 47), not first as its bare name would.
    const files: Array<[string, string]> = [['a/x', hello], ['a-b', hello], ['a.txt', hello]];
    const index = files.map(([p, id]) => `100644 blob ${id}\t${p}\n`).join('');
    // Git computes the same tree from the same index, in a scratch index of its own (nothing of the repository changes).
    const env = { ...process.env, GIT_INDEX_FILE: `${root}/node_modules/.assets-store-test.index` };
    execFileSync('git', ['hash-object', '-w', '--stdin'], { input: 'hello\n', cwd: root });
    execFileSync('git', ['read-tree', '--empty'], { env, cwd: root });
    execFileSync('git', ['update-index', '--add', '--index-info'], { env, cwd: root, input: index });
    const gits = execFileSync('git', ['write-tree'], { env, cwd: root, encoding: 'utf8' }).trim();
    expect(treeId(files)).toBe(gits);
    expect(treeId([...files].reverse())).toBe(gits);
  });

  it('says what differs between the disk and a store commit', () => {
    const d = differences(new Map([['a', '1'], ['b', '2'], ['d', '4']]), new Map([['a', '1'], ['b', '9'], ['c', '3']]));
    expect(d).toEqual({ changed: ['b'], missing: ['c'], extra: ['d'] });
  });
});

describe('the pictures\' store: this checkout', () => {
  it('a managed path is a file itself or anything under a folder, and never the code beside it', () => {
    expect(isManaged('src/assets/client.json')).toBe(true);
    expect(isManaged('src/assets/sheets/monsters/1.png')).toBe(true);
    expect(isManaged('src/assets/zone-maps.ts')).toBe(false);
    expect(isManaged('src/assets/sheets.ts')).toBe(false);
    expect(isManaged('src/content/world.json')).toBe(false);
  });

  it('git ignores every managed path and the stamp, and tracks none of them', () => {
    const ignore = readFileSync(`${root}/.gitignore`, 'utf8').split(/\r?\n/);
    for (const m of [...MANAGED, STAMP]) expect(ignore, m).toContain(m);
    const tracked = execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '--', ...MANAGED.map((m) => m.replace(/\/$/, ''))], { cwd: root, encoding: 'utf8' }).trim();
    expect(tracked, 'a picture is tracked again: git rm --cached it, the store holds it (npm run assets:push)').toBe('');
  });

  it('the pictures on disk are the ones assets.lock.json names', () => {
    const lock = readLock(root);
    expect(lock, `${LOCK} is missing`).not.toBeNull();
    const disk = diskState(root);
    expect(
      { tree: disk.tree, files: disk.files, bytes: disk.bytes },
      'the pictures differ from the lock: `npm run assets:fetch` takes the lock\'s, `npm run assets:push` (after a pixelize or a bake) makes these the lock\'s; `npm run assets:status` lists what differs',
    ).toEqual({ tree: lock!.tree, files: lock!.files, bytes: lock!.bytes });
  });
});
