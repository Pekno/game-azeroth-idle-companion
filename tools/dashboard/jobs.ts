/*
 * The dashboard's jobs: one child `node` process per balance, sandbox, test, check or e2e run, spawned without a
 * shell (so it can be killed), its output kept in a ring buffer and fanned out as server-sent events, and its result
 * stored as a run when it ends. The jobs live in memory: the page reattaches through GET /api/jobs.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { relative } from 'node:path';
import { snapshotId, type Snapshot } from '../balance/report.ts';
import type {
  BalanceParams,
  CheckInvocation,
  CheckRun,
  E2eRun,
  E2eTest,
  JobInfo,
  JobKind,
  JobParams,
  JobProgress,
  JobState,
  RunMeta,
  SandboxParams,
  StreamEvent,
  TestFailure,
  TestFileResult,
  TestParams,
  TestRun,
} from './api-types.ts';
import type { Store } from './store.ts';

const RING = 5000;
const KEEP_JOBS = 50;
/** The CLIs' run options, which a job sets itself and a request may not. */
const RUN_FLAGS = ['json', 'jobs', 'blocks', 'label', 'list', 'index'];
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

type Listener = (ev: StreamEvent) => void;

interface Job {
  info: JobInfo;
  log: string[];
  listeners: Set<Listener>;
  child?: ChildProcess;
  cancelled: boolean;
  label?: string;
}

export class JobError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class Jobs {
  private jobs = new Map<string, Job>();
  private seq = 0;
  private store: Store;

  constructor(store: Store) {
    this.store = store;
  }

  list(): JobInfo[] {
    return [...this.jobs.values()].map((j) => j.info).reverse();
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  start(kind: JobKind, params: JobParams): JobInfo {
    for (const j of this.jobs.values()) if (j.info.kind === kind && j.info.state === 'running') throw new JobError(409, `A ${kind} job is already running (${j.info.id}).`);
    // The report's own options only: where the snapshot goes, the threads and the blocks are the job's to set.
    if (kind === 'balance' || kind === 'sandbox') {
      for (const [k, v] of Object.entries((params as BalanceParams | SandboxParams).flags ?? {})) {
        if (!/^[A-Za-z]+$/.test(k) || RUN_FLAGS.includes(k) || String(v).startsWith('-')) throw new JobError(400, `Bad flag --${k} ${v}`);
      }
    }
    const id = `${kind}-${Date.now().toString(36)}-${++this.seq}`;
    const job: Job = {
      info: { id, kind, state: 'running', started: Date.now(), progress: { units: 0, done: 0, blocks: [] } },
      log: [],
      listeners: new Set(),
      cancelled: false,
    };
    this.jobs.set(id, job);
    while (this.jobs.size > KEEP_JOBS) {
      const old = [...this.jobs.values()].find((j) => j.info.state !== 'running');
      if (!old) break;
      this.jobs.delete(old.info.id);
    }
    void this.run(job, params).catch((e: unknown) => {
      this.line(job, `dashboard error: ${e instanceof Error ? e.message : String(e)}`);
      this.finish(job, 'failed');
    });
    return job.info;
  }

  cancel(id: string): boolean {
    const job = this.jobs.get(id);
    if (!job || job.info.state !== 'running') return false;
    job.cancelled = true;
    killTree(job.child);
    return true;
  }

  /** Cancels every running job: the server is closing (a Vite restart), and nobody would read their output. */
  cancelAll(): void {
    for (const j of this.jobs.values()) if (j.info.state === 'running') this.cancel(j.info.id);
  }

  /** Buffered log, then live events until the job ends; returns the unsubscribe. */
  subscribe(job: Job, send: Listener): () => void {
    for (const line of job.log) send({ type: 'log', line });
    send({ type: 'progress', progress: job.info.progress });
    if (job.info.state !== 'running') {
      send({ type: 'end', state: job.info.state, runId: job.info.snapshot });
      return () => {};
    }
    job.listeners.add(send);
    return () => job.listeners.delete(send);
  }

  /* ---------- plumbing ---------- */

  private emit(job: Job, ev: StreamEvent): void {
    for (const l of job.listeners) l(ev);
  }

  private line(job: Job, line: string): void {
    job.log.push(line);
    if (job.log.length > RING) job.log.splice(0, job.log.length - RING);
    this.emit(job, { type: 'log', line });
  }

  private progress(job: Job, line: string): boolean {
    const p: JobProgress = job.info.progress;
    const m = line.split(' ');
    if (m[0] === '::units') p.units = Number(m[1]) || 0;
    else if (m[0] === '::unit') p.done++;
    else if (m[0] === '::block') p.blocks.push(m[1]);
    else return false;
    this.emit(job, { type: 'progress', progress: p });
    return true;
  }

  private finish(job: Job, state: JobState, runId?: string): void {
    if (job.info.state !== 'running') return;
    job.info.state = job.cancelled ? 'cancelled' : state;
    job.info.ended = Date.now();
    job.info.snapshot = runId;
    this.emit(job, { type: 'end', state: job.info.state, runId });
    job.listeners.clear();
  }

  /** Spawns node on a script, feeding stdout (and stderr) lines to the log; resolves with the exit code. */
  private exec(job: Job, args: string[], protocol: boolean, env?: Record<string, string>): Promise<number> {
    return new Promise((ok) => {
      this.line(job, `$ node ${args.join(' ')}`);
      const child = spawn(process.execPath, args, {
        cwd: this.store.root,
        env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      job.child = child;
      const feed = (isErr: boolean) => {
        let rest = '';
        return (chunk: Buffer) => {
          rest += chunk.toString('utf8');
          const parts = rest.split(/\r?\n/);
          rest = parts.pop() ?? '';
          for (const raw of parts) {
            const l = raw.replace(ANSI, '');
            if (protocol && isErr && l.startsWith('::') && this.progress(job, l)) continue;
            this.line(job, l);
          }
        };
      };
      child.stdout.on('data', feed(false));
      child.stderr.on('data', feed(true));
      child.on('error', (e) => {
        this.line(job, `spawn error: ${e.message}`);
        ok(-1);
      });
      child.on('close', (code) => ok(code ?? -1));
    });
  }

  private async meta(job: Job): Promise<RunMeta> {
    const [git, version] = await Promise.all([this.store.gitInfo(), this.store.version()]);
    return { date: new Date(job.info.started).toISOString(), git, version, wallMs: Date.now() - job.info.started, label: job.label };
  }

  private async run(job: Job, params: JobParams): Promise<void> {
    const kind = job.info.kind;
    if (kind === 'balance' || kind === 'sandbox') return this.runSnapshot(job, kind, params);
    if (kind === 'test') return this.runTest(job, params as TestParams);
    if (kind === 'check') return this.runCheck(job);
    return this.runE2e(job);
  }

  private async runSnapshot(job: Job, kind: 'balance' | 'sandbox', params: JobParams): Promise<void> {
    await this.store.ensure(this.store.tmpFile('.'));
    const tmp = this.store.tmpFile(`${job.info.id}.json`);
    const flags = (params as BalanceParams | SandboxParams).flags ?? {};
    const label = (params as BalanceParams | SandboxParams).label?.trim() || undefined;
    job.label = label;
    const args = [kind === 'balance' ? 'tools/balance.ts' : 'tools/balance/sandbox.ts'];
    for (const [k, v] of Object.entries(flags)) args.push(`--${k}`, String(v));
    if (kind === 'balance') {
      const p = params as BalanceParams;
      if (p.jobs > 0) args.push('--jobs', String(Math.floor(p.jobs)));
      if (p.blocks?.length) args.push('--blocks', p.blocks.join(','));
    }
    args.push('--json', tmp);
    if (label) args.push('--label', label);
    const code = await this.exec(job, args, true);
    if (code !== 0) {
      await rm(tmp, { force: true });
      return this.finish(job, 'failed');
    }
    try {
      const snap = JSON.parse(await readFile(tmp, 'utf8')) as Snapshot;
      if (label && !snap.meta.label) snap.meta.label = label;
      await this.store.saveRun(kind, snap);
      this.finish(job, 'done', snap.id);
    } catch (e) {
      this.line(job, `Could not read the snapshot: ${e instanceof Error ? e.message : String(e)}`);
      this.finish(job, 'failed');
    } finally {
      await rm(tmp, { force: true });
    }
  }

  private async runTest(job: Job, params: TestParams): Promise<void> {
    await this.store.ensure(this.store.tmpFile('.'));
    const tmp = this.store.tmpFile(`${job.info.id}.json`);
    const filter = params.filter?.trim();
    const args = ['node_modules/vitest/vitest.mjs', 'run', '--reporter=default', '--reporter=json', `--outputFile.json=${tmp}`];
    if (filter) args.push(...filter.split(/\s+/));
    const code = await this.exec(job, args, false);
    try {
      const raw = JSON.parse(await readFile(tmp, 'utf8')) as VitestJson;
      const run = parseVitest(raw, await this.meta(job), this.store.root, filter);
      run.id = snapshotId(new Date(job.info.started), run.meta.git.sha);
      await this.store.saveRun('test', run);
      this.finish(job, code === 0 && run.failed === 0 ? 'done' : 'failed', run.id);
    } catch (e) {
      this.line(job, `No Vitest result: ${e instanceof Error ? e.message : String(e)}`);
      this.finish(job, 'failed');
    } finally {
      await rm(tmp, { force: true });
    }
  }

  private async runCheck(job: Job): Promise<void> {
    const invocations: CheckInvocation[] = [];
    for (const project of ['tsconfig.json', 'tsconfig.sim.json']) {
      if (job.cancelled) return this.finish(job, 'cancelled');
      const before = job.log.length;
      const code = await this.exec(job, ['node_modules/typescript/bin/tsc', '-p', project], false);
      const errors = job.log.slice(before).filter((l) => /error TS\d+/.test(l));
      invocations.push({ project, exitCode: code, errors });
      if (job.cancelled) return this.finish(job, 'cancelled');
    }
    const meta = await this.meta(job);
    const run: CheckRun = { kind: 'check', id: snapshotId(new Date(job.info.started), meta.git.sha), meta, invocations };
    await this.store.saveRun('check', run);
    this.finish(job, invocations.every((i) => i.exitCode === 0) ? 'done' : 'failed', run.id);
  }

  private async runE2e(job: Job): Promise<void> {
    await this.store.ensure(this.store.tmpFile('.'));
    const tmp = this.store.tmpFile(`${job.info.id}.json`);
    const args = ['node_modules/@playwright/test/cli.js', 'test', '--reporter=list,json'];
    const code = await this.exec(job, args, false, { PLAYWRIGHT_JSON_OUTPUT_NAME: tmp });
    if (job.cancelled) return this.finish(job, 'cancelled');
    try {
      const meta = await this.meta(job);
      const id = snapshotId(new Date(job.info.started), meta.git.sha);
      let tests: E2eTest[] = [];
      try {
        tests = parsePlaywright(JSON.parse(await readFile(tmp, 'utf8')) as PwReport);
      } catch {
        this.line(job, 'No Playwright JSON report (the run was interrupted before it).');
      }
      const screens = await this.store.copyScreens(id);
      const run: E2eRun = {
        kind: 'e2e',
        id,
        meta,
        exitCode: code,
        tests,
        passed: tests.filter((t) => t.status === 'passed').length,
        failed: tests.filter((t) => t.status === 'failed').length,
        screens,
      };
      await this.store.saveRun('e2e', run);
      this.finish(job, code === 0 ? 'done' : 'failed', id);
    } finally {
      await rm(tmp, { force: true });
    }
  }
}

/** Kills a process and its children (Windows: taskkill /T, as child.kill() leaves the grandchildren). */
function killTree(child?: ChildProcess): void {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => child.kill());
  } else child.kill();
}

/* ---------- Vitest's JSON (the Jest-shaped reporter) ---------- */

interface VitestJson {
  testResults?: {
    name: string;
    startTime?: number;
    endTime?: number;
    assertionResults?: { fullName?: string; title?: string; status: string; duration?: number | null; failureMessages?: string[] }[];
    message?: string;
    status?: string;
  }[];
}

function parseVitest(raw: VitestJson, meta: RunMeta, root: string, filter?: string): TestRun {
  const files: TestFileResult[] = [];
  const failures: TestFailure[] = [];
  for (const f of raw.testResults ?? []) {
    const name = relative(root, f.name).replace(/\\/g, '/');
    const a = f.assertionResults ?? [];
    const r: TestFileResult = {
      name,
      tests: a.length,
      passed: a.filter((t) => t.status === 'passed').length,
      failed: a.filter((t) => t.status === 'failed').length,
      skipped: a.filter((t) => t.status !== 'passed' && t.status !== 'failed').length,
      duration: Math.round((f.endTime ?? 0) - (f.startTime ?? 0)),
    };
    files.push(r);
    for (const t of a) if (t.status === 'failed') failures.push({ file: name, name: t.fullName ?? t.title ?? '?', message: (t.failureMessages ?? []).join('\n').replace(ANSI, '') });
    // A file that failed to load has no assertions, only a message.
    if (!a.length && f.status === 'failed') {
      r.failed = 1;
      r.tests = 1;
      failures.push({ file: name, name: '(file failed to run)', message: (f.message ?? '').replace(ANSI, '') });
    }
  }
  const sum = (k: 'tests' | 'passed' | 'failed' | 'skipped') => files.reduce((s, f) => s + f[k], 0);
  return { kind: 'test', id: '', meta, filter, total: sum('tests'), passed: sum('passed'), failed: sum('failed'), skipped: sum('skipped'), files, failures };
}

/* ---------- Playwright's JSON ---------- */

interface PwSuite {
  title?: string;
  suites?: PwSuite[];
  specs?: { title: string; tests?: { status?: string; results?: { status?: string; duration?: number }[] }[] }[];
}
interface PwReport {
  suites?: PwSuite[];
}

function parsePlaywright(rep: PwReport): E2eTest[] {
  const out: E2eTest[] = [];
  const walk = (s: PwSuite, path: string[]) => {
    const here = s.title && !/\.spec\.ts$/.test(s.title) ? [...path, s.title] : path;
    for (const sp of s.specs ?? [])
      for (const t of sp.tests ?? []) {
        const last = t.results?.[t.results.length - 1];
        const st = t.status === 'skipped' ? 'skipped' : t.status === 'expected' || last?.status === 'passed' ? 'passed' : 'failed';
        out.push({ name: [...here, sp.title].join(' > '), status: st, ms: last?.duration });
      }
    for (const c of s.suites ?? []) walk(c, here);
  };
  for (const s of rep.suites ?? []) walk(s, []);
  return out;
}
