import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conflicted, pruneEmptyDirs, rebaseInProgress, rebasingBranch, worktreeOf } from '../../tools/workflow/lib.ts';

/*
 * The conflict path of `npm run integrate` (#93): a worktree stopped in a rebase sits on a detached HEAD, so `git worktree list`
 * gives it no branch; the tools must still find it, say which files conflict, and tell a stopped rebase from a dirty tree.
 * A real repository with two worktrees in a temp folder (git only; nothing of this repo is touched).
 */

const g = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

let root = '';
let main = '';
let wt = '';

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'ga-rebase-'));
  main = join(root, 'main');
  wt = join(root, 'wt');
  mkdirSync(main);
  g(main, 'init', '-q', '-b', 'feat/x');
  writeFileSync(join(main, 'a.txt'), 'one\n');
  g(main, 'add', '-A');
  g(main, 'commit', '-qm', 'base');
  g(main, 'worktree', 'add', '-q', '-b', 'work/w', wt);
  // The worktree edits the line, the feature edits it differently: a rebase of work/w on feat/x conflicts.
  writeFileSync(join(wt, 'a.txt'), 'from the worktree\n');
  g(wt, 'commit', '-qam', 'work');
  writeFileSync(join(main, 'a.txt'), 'from the feature\n');
  g(main, 'commit', '-qam', 'feature');
});

afterAll(() => {
  try {
    g(wt, 'rebase', '--abort');
  } catch {
    /* not rebasing */
  }
  rmSync(root, { recursive: true, force: true });
});

describe('workflow: a rebase stopped on a conflict', () => {
  it('is not seen before it starts', () => {
    expect(rebaseInProgress(wt)).toBe(false);
    expect(rebasingBranch(wt)).toBeNull();
    expect(worktreeOf('work/w', main)).toBeDefined();
  });

  it('is found by its branch although the worktree is detached, and names the conflicting files', () => {
    expect(() => g(wt, 'rebase', 'feat/x')).toThrow();
    expect(rebaseInProgress(wt)).toBe(true);
    expect(rebasingBranch(wt)).toBe('work/w');
    expect(worktreeOf('work/w', main)).toBeDefined();
    expect(conflicted(wt)).toBe('  a.txt');
  });

  it('is over once resolved: no stopped rebase, the branch is found again', () => {
    writeFileSync(join(wt, 'a.txt'), 'resolved\n');
    g(wt, 'add', 'a.txt');
    expect(conflicted(wt)).toContain('none left');
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'rebase', '--continue'], { cwd: wt, env: { ...process.env, GIT_EDITOR: 'true' }, stdio: 'ignore' });
    expect(rebaseInProgress(wt)).toBe(false);
    expect(worktreeOf('work/w', main)).toBeDefined();
  });
});

describe('workflow: the empty folders a release leaves', () => {
  it('removes release/next and then release when both are empty, nothing above', () => {
    const top = mkdtempSync(join(tmpdir(), 'ga-prune-'));
    try {
      mkdirSync(join(top, 'release', 'next'), { recursive: true });
      const removed = pruneEmptyDirs([join(top, 'release', 'next'), join(top, 'release')]);
      expect(removed).toHaveLength(2);
      expect(existsSync(join(top, 'release'))).toBe(false);
      expect(existsSync(top)).toBe(true);
    } finally {
      rmSync(top, { recursive: true, force: true });
    }
  });

  it('stops at a folder that holds something, and at one that is gone', () => {
    const top = mkdtempSync(join(tmpdir(), 'ga-prune-'));
    try {
      mkdirSync(join(top, 'release', 'next'), { recursive: true });
      writeFileSync(join(top, 'release', 'keep.txt'), 'x');
      expect(pruneEmptyDirs([join(top, 'release', 'next'), join(top, 'release')])).toHaveLength(1);
      expect(existsSync(join(top, 'release', 'keep.txt'))).toBe(true);
      expect(pruneEmptyDirs([join(top, 'nope')])).toEqual([]);
    } finally {
      rmSync(top, { recursive: true, force: true });
    }
  });
});
