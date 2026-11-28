/*
 * The dashboard's files: git info, atomic JSON writes, the stored runs (local/dashboard/runs/<kind>/<id>.json, gitignored),
 * the committed references (balance/refs) and the e2e screenshots. Node only; used by the API plugin.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { GitInfo, Snapshot } from '../balance/report.ts';
import type { CheckRun, E2eRun, JobKind, RunSummary, StoredRun, TestRun } from './api-types.ts';

/** The repo root with an upper-case drive letter (Vitest fails from `c:\`). */
export function repoRoot(fromViteRoot: string): string {
  const r = resolve(fromViteRoot, '..', '..');
  return r.replace(/^[a-z]:/, (m) => m.toUpperCase());
}

export class Store {
  readonly root: string;
  readonly base: string;
  readonly refsDir: string;
  private cache = new Map<string, { mtime: number; summary: RunSummary }>();

  constructor(root: string) {
    this.root = root;
    this.base = join(root, 'local', 'dashboard');
    this.refsDir = join(root, 'balance', 'refs');
  }

  runsDir(kind: string): string {
    return join(this.base, 'runs', kind);
  }
  screensDir(run: string): string {
    return join(this.base, 'screens', run);
  }
  tmpFile(name: string): string {
    return join(this.base, 'tmp', name);
  }

  async ensure(dir: string): Promise<void> {
    await mkdir(dir, { recursive: true });
  }

  /** Tmp file + rename, so a reader never sees half a file. */
  async writeJson(file: string, value: unknown, indent?: number): Promise<void> {
    await this.ensure(join(file, '..'));
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(value, null, indent));
    await rename(tmp, file);
  }

  async readJson<T>(file: string): Promise<T> {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  }

  git(...args: string[]): Promise<string> {
    return new Promise((ok) => {
      execFile('git', args, { cwd: this.root, maxBuffer: 16 << 20 }, (err, out) => ok(err ? '' : String(out).trimEnd()));
    });
  }

  async gitInfo(): Promise<GitInfo> {
    const [sha, branch, status, subject] = await Promise.all([
      this.git('rev-parse', 'HEAD'),
      this.git('rev-parse', '--abbrev-ref', 'HEAD'),
      this.git('status', '--porcelain'),
      this.git('log', '-1', '--format=%s'),
    ]);
    const changed = status ? status.split('\n').filter(Boolean).map((l) => l.slice(3)) : [];
    return { sha, branch, dirty: changed.length > 0, changed, subject };
  }

  /** The game's version: the top entry of src/ui/changelog.ts (its first `version: N`), read fresh like the git info. */
  async version(): Promise<string> {
    try {
      const src = await readFile(join(this.root, 'src', 'ui', 'changelog.ts'), 'utf8');
      return /\bversion:\s*(\d+)/.exec(src)?.[1] ?? '?';
    } catch {
      return '?';
    }
  }

  /* ---------- runs ---------- */

  async saveRun(kind: JobKind, run: StoredRun): Promise<void> {
    await this.writeJson(join(this.runsDir(kind), `${run.id}.json`), run);
  }

  async readRun(kind: string, id: string): Promise<StoredRun | null> {
    if (!safeName(id)) return null;
    try {
      return await this.readJson<StoredRun>(join(this.runsDir(kind), `${id}.json`));
    } catch {
      return null;
    }
  }

  async deleteRun(kind: string, id: string): Promise<boolean> {
    if (!safeName(id)) return false;
    const f = join(this.runsDir(kind), `${id}.json`);
    if (!existsSync(f)) return false;
    await rm(f);
    await rm(this.screensDir(id), { recursive: true, force: true });
    this.cache.delete(f);
    return true;
  }

  summarize(run: StoredRun, kind: JobKind): RunSummary {
    const meta = 'meta' in run ? run.meta : undefined;
    const s: RunSummary = {
      id: run.id,
      kind,
      date: meta?.date ?? '',
      sha: meta?.git?.sha ?? '',
      dirty: !!meta?.git?.dirty,
      version: meta && 'version' in meta ? String(meta.version) : '',
      label: meta?.label,
      duration: meta && 'wallMs' in meta ? Number(meta.wallMs) : 0,
    };
    if (kind === 'balance' || kind === 'sandbox') s.blocks = (run as Snapshot).blocks.map((b) => b.id);
    if (kind === 'test') {
      const t = run as TestRun;
      Object.assign(s, { passed: t.passed, failed: t.failed, total: t.total });
    }
    if (kind === 'check') {
      const c = run as CheckRun;
      Object.assign(s, { passed: c.invocations.filter((i) => i.exitCode === 0).length, failed: c.invocations.filter((i) => i.exitCode !== 0).length, total: c.invocations.length });
    }
    if (kind === 'e2e') {
      const e = run as E2eRun;
      Object.assign(s, { passed: e.passed, failed: e.failed, total: e.tests.length });
    }
    return s;
  }

  private async summariesIn(dir: string, kind: JobKind, withFile: boolean): Promise<RunSummary[]> {
    let names: string[];
    try {
      names = (await readdir(dir)).filter((n) => n.endsWith('.json'));
    } catch {
      return [];
    }
    const out: RunSummary[] = [];
    for (const n of names) {
      const f = join(dir, n);
      try {
        const mtime = (await stat(f)).mtimeMs;
        let hit = this.cache.get(f);
        if (!hit || hit.mtime !== mtime) {
          const run = await this.readJson<StoredRun>(f);
          hit = { mtime, summary: this.summarize(run, kind) };
          this.cache.set(f, hit);
        }
        out.push(withFile ? { ...hit.summary, file: n } : hit.summary);
      } catch {
        // A half-written or foreign file: skip it.
      }
    }
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  runs(kind: JobKind): Promise<RunSummary[]> {
    return this.summariesIn(this.runsDir(kind), kind, false);
  }

  refs(): Promise<RunSummary[]> {
    return this.summariesIn(this.refsDir, 'balance', true);
  }

  async readRef(file: string): Promise<Snapshot | null> {
    if (!/^[\w.-]+\.json$/.test(file) || file.includes('..')) return null;
    try {
      return await this.readJson<Snapshot>(join(this.refsDir, file));
    } catch {
      return null;
    }
  }

  /** Copies a balance run into balance/refs/<version>-<sha7>[-label].json (pretty, 1-space indent). */
  async pin(id: string, label?: string): Promise<string | null> {
    const run = (await this.readRun('balance', id)) as Snapshot | null;
    if (!run) return null;
    const slug = (label ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    if (label) run.meta.label = label;
    const name = `${run.meta.version}-${run.meta.git.sha.slice(0, 7) || 'nogit'}${slug ? `-${slug}` : ''}.json`;
    await this.writeJson(join(this.refsDir, name), run, 1);
    this.cache.clear();
    return `balance/refs/${name}`;
  }

  /** The latest balance snapshot's per-block compute ms. */
  async lastBlockMs(): Promise<Record<string, number>> {
    const [latest] = await this.runs('balance');
    if (!latest) return {};
    const run = (await this.readRun('balance', latest.id)) as Snapshot | null;
    const out: Record<string, number> = {};
    for (const b of run?.blocks ?? []) out[b.id] = b.ms;
    return out;
  }

  /* ---------- screenshots ---------- */

  async screens(run: string): Promise<string[]> {
    const dir = run === 'latest' ? join(this.root, 'test-results', 'screens') : safeName(run) ? this.screensDir(run) : '';
    if (!dir) return [];
    try {
      return (await readdir(dir)).filter((n) => n.endsWith('.png')).sort();
    } catch {
      return [];
    }
  }

  screenPath(run: string, file: string): string | null {
    if (!/^[\w.-]+\.png$/.test(file) || file.includes('..')) return null;
    if (run === 'latest') return join(this.root, 'test-results', 'screens', file);
    return safeName(run) ? join(this.screensDir(run), file) : null;
  }

  async copyScreens(run: string): Promise<string[]> {
    const names = await this.screens('latest');
    if (!names.length) return [];
    const dest = this.screensDir(run);
    await this.ensure(dest);
    for (const n of names) await copyFile(join(this.root, 'test-results', 'screens', n), join(dest, n));
    return names;
  }
}

export function safeName(s: string): boolean {
  return /^[\w.-]+$/.test(s) && !s.includes('..');
}
