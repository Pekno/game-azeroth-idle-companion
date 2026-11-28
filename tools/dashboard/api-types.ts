/*
 * The dashboard's API as types: shared by the server plugin (api.ts, jobs.ts) and the page. Type-only, so the page
 * can import it without pulling any Node code.
 */
import type { GitInfo, Snapshot } from '../balance/report.ts';

export type JobKind = 'balance' | 'sandbox' | 'test' | 'check' | 'e2e';
export const JOB_KINDS: readonly JobKind[] = ['balance', 'sandbox', 'test', 'check', 'e2e'];
export type JobState = 'running' | 'done' | 'failed' | 'cancelled';

/** What `node tools/balance.ts --list` prints. */
export interface BalanceList {
  blocks: { id: string; title: string; flags: string[] }[];
  options: { name: string; default: string; help: string }[];
}

/** What `node tools/balance/sandbox.ts --index` prints. */
export interface ContentIndex {
  classes: { id: string; roles: string[]; races: string[] }[];
  races: { id: string; name: string; faction?: string }[];
  zones: { id: string; name: string; minLevel: number; maxLevel: number }[];
  /** `zone` is the entrance zone's id (`zone:12`), when the index gives it. */
  dungeons: { id: string; name: string; minLevel: number; maxLevel: number; zone?: string }[];
  raids?: { id: string; name: string; minLevel?: number; maxLevel?: number; zone?: string }[];
  defaults: { cls: string; race: string };
}

export interface MetaResponse {
  git: GitInfo;
  version: string;
  cores: number;
  balance: BalanceList | { error: string };
  /** Block id → compute ms in the latest balance snapshot. */
  lastBlockMs: Record<string, number>;
}

export interface BalanceParams {
  blocks: string[];
  flags: Record<string, string>;
  jobs: number;
  label?: string;
}
export interface SandboxParams {
  flags: Record<string, string>;
  label?: string;
}
export interface TestParams {
  filter?: string;
}
export type JobParams = BalanceParams | SandboxParams | TestParams | Record<string, never>;

export interface JobRequest {
  kind: JobKind;
  params: JobParams;
}

export interface JobProgress {
  /** Total units (balance/sandbox), 0 when unknown. */
  units: number;
  done: number;
  /** Blocks rendered so far. */
  blocks: string[];
}

export interface JobInfo {
  id: string;
  kind: JobKind;
  state: JobState;
  started: number;
  ended?: number;
  progress: JobProgress;
  /** The stored run's id once the job is done. */
  snapshot?: string;
}

/** SSE events of /api/jobs/:id/stream. */
export type StreamEvent =
  | { type: 'log'; line: string }
  | { type: 'progress'; progress: JobProgress }
  | { type: 'end'; state: JobState; runId?: string };

export interface RunSummary {
  id: string;
  kind: JobKind;
  /** ISO. */
  date: string;
  sha: string;
  dirty: boolean;
  version: string;
  label?: string;
  /** Wall ms. */
  duration: number;
  /** balance/sandbox: the block ids. */
  blocks?: string[];
  /** test/e2e: counts. check: passed = tsc invocations that exited 0. */
  passed?: number;
  failed?: number;
  total?: number;
  /** Refs only: the file name in balance/refs. */
  file?: string;
}

export interface RunMeta {
  date: string;
  git: GitInfo;
  version: string;
  wallMs: number;
  label?: string;
  args?: Record<string, unknown>;
}

export interface TestFileResult {
  name: string;
  tests: number;
  passed: number;
  failed: number;
  skipped: number;
  duration: number;
}
export interface TestFailure {
  file: string;
  name: string;
  message: string;
}
export interface TestRun {
  kind: 'test';
  id: string;
  meta: RunMeta;
  filter?: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  files: TestFileResult[];
  failures: TestFailure[];
}

export interface CheckInvocation {
  project: string;
  exitCode: number;
  errors: string[];
}
export interface CheckRun {
  kind: 'check';
  id: string;
  meta: RunMeta;
  invocations: CheckInvocation[];
}

export interface E2eTest {
  name: string;
  status: 'passed' | 'failed' | 'skipped';
  ms?: number;
}
export interface E2eRun {
  kind: 'e2e';
  id: string;
  meta: RunMeta;
  exitCode: number;
  tests: E2eTest[];
  passed: number;
  failed: number;
  screens: string[];
}

export type StoredRun = Snapshot | TestRun | CheckRun | E2eRun;

export interface ScreensResponse {
  run: string;
  files: string[];
}
