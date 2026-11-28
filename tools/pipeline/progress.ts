/*
 * What a running stage tells its issue (#287, docs/commands/pipeline.md): the status comment's « Now » line and a step list, rewritten
 * as each step starts, with an ETA from the median of what that step took before. The pure parts (the lines, the ETA) are in `lib.ts`;
 * this is the side effect: read the issue's one status comment, rewrite it, PATCH it. A failure is logged and never stops the stage.
 *
 * The durations and each issue's current state live in `local/workflow/pipeline-progress.json` of the main checkout (shared by every
 * worktree, gitignored), so the gate lock's own process (`lock` below) can restore the line when the wait ends.
 * Self-contained (no import outside tools/pipeline): the router checks out this folder alone.
 *
 * As a command: `node tools/pipeline/progress.ts lock <issue> <cmd> <sinceMs>` says the stage waits for the gate lock held by <cmd>;
 * `lock <issue> -` says the wait is over. Called by `tools/workflow/lock.ts` through PIPE_PROGRESS_ISSUE.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  activityLines,
  agentActivity,
  APPROVED,
  batchLine,
  batchOf,
  type DurationHistory,
  LEDGER_MARK,
  endWait,
  ledgerMirror,
  ledgerProgress,
  ledgerWaiting,
  lockLine,
  type PcRun,
  type ProgressState,
  type ProgressStep,
  progressNow,
  progressSteps,
  queueLine,
  recordDuration,
  type Stage,
} from './lib.ts';

interface Saved extends ProgressState {
  /** When the stage began (ms). */
  began: number;
  /** An agent at work on the current step: who, and the file its `stream-json` output goes to (`agentStarted`). */
  agent?: { who: string; file: string };
  /** A hosted runner's stage (#308): its heartbeat has no parent process to watch. */
  hosted?: boolean;
  /** A batch's tracking issue: its steps are mirrored to the approved members. */
  mirror?: boolean;
  /** The gate lock's wait (`lockLine`), while the stage waits for it: said in the « Now » line and under the current step. */
  wait?: string;
}

interface Store {
  history: DurationHistory;
  current: Record<string, Saved>;
}

/** The file the history and the current states are kept in, or null outside a checkout. */
function storePath(cwd = process.cwd()): string | null {
  const r = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd, encoding: 'utf8' });
  return r.status === 0 ? join(dirname(r.stdout.trim()), 'local', 'workflow', 'pipeline-progress.json') : null;
}

function load(): Store {
  const path = storePath();
  try {
    if (path && existsSync(path)) {
      const o = JSON.parse(readFileSync(path, 'utf8')) as Partial<Store>;
      return { history: o.history ?? {}, current: o.current ?? {} };
    }
  } catch {
    // An unreadable file starts over: the history is only an ETA.
  }
  return { history: {}, current: {} };
}

function save(s: Store): void {
  const path = storePath();
  if (!path) return;
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(s)}\n`);
  } catch (e) {
    console.log(`The progress file was not written: ${String(e)}`);
  }
}

/** The past durations the ETA is read from (empty outside a checkout). */
export const history = (): DurationHistory => load().history;

function gh(args: readonly string[]): string {
  const r = spawnSync('gh', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`gh ${args.join(' ')} failed: ${r.stderr || r.stdout}`);
  return r.stdout;
}

/** Rewrites the issue's status comment through `make` (its body, or null, to the new body); logs and swallows any failure. */
export function editLedger(issue: number, make: (existing: string | null) => string): void {
  try {
    const comments = (JSON.parse(gh(['issue', 'view', String(issue), '--json', 'comments', '--jq', '{comments: [.comments[] | {url, body}]}'])) as { comments: { url: string; body: string }[] }).comments;
    const existing = comments.find((c) => c.body.trimStart().startsWith(LEDGER_MARK));
    const body = join(mkdtempSync(join(tmpdir(), 'ga-prog-')), 'ledger.md');
    writeFileSync(body, make(existing?.body ?? null));
    const id = /(\d+)$/.exec(existing?.url ?? '')?.[1];
    if (id) gh(['api', '-X', 'PATCH', `repos/{owner}/{repo}/issues/comments/${id}`, '-F', `body=@${body}`, '--silent']);
    // No status comment yet: the stage's own move makes it (status()), never a second one from here.
  } catch (e) {
    console.log(`The status comment was not updated: ${String(e)}`);
  }
}

/** The tracking issue's steps reach the batch's approved members, one edit each; every failure is logged and swallowed. */
export function mirrorToMembers(tracker: number, steps: readonly string[]): void {
  try {
    const labels = (JSON.parse(gh(['issue', 'view', String(tracker), '--json', 'labels'])) as { labels: { name: string }[] }).labels.map((l) => l.name);
    const topic = batchOf(labels);
    if (!topic) return;
    const members = (JSON.parse(gh(['issue', 'list', '--state', 'open', '--label', `batch:${topic}`, '--label', APPROVED, '--json', 'number'])) as { number: number }[]).map((m) => m.number).filter((n) => n !== tracker);
    for (const m of members) editLedger(m, (ex) => ledgerMirror(ex, tracker, topic, steps));
  } catch (e) {
    console.log(`The batch's members were not updated: ${String(e)}`);
  }
}

/** Marks the stages the child processes of this one report for: they inherit it (the gate lock reads it). */
export function track(issue: number): void {
  process.env.PIPE_PROGRESS_ISSUE = String(issue);
}

/** What the agent at work has done so far, as lines under the current step; none when no agent runs or its file is unreadable. */
function activityOf(s: Saved, now: number): string[] {
  if (!s.agent || !existsSync(s.agent.file)) return [];
  try {
    return activityLines(s.agent.who, agentActivity(readFileSync(s.agent.file, 'utf8')), statSync(s.agent.file).mtimeMs, now);
  } catch {
    return [];
  }
}

function post(issue: number, s: Saved, history: DurationHistory, mirror = false): void {
  const now = Date.now();
  const line = s.wait ?? progressNow(s, now, history);
  const steps = progressSteps(s, activityOf(s, now), s.wait?.replace(/^⏸\s*(?:🔒\s*)?/u, ''));
  editLedger(issue, (existing) => ledgerProgress(existing, `${line} · ${new Date(now).toISOString().slice(0, 16).replace('T', ' ')} UTC`, steps));
  // One edit per step, never per heartbeat: only a step's own move passes `mirror`.
  if (mirror && s.mirror) mirrorToMembers(issue, steps);
}

/** How often the heartbeat rewrites a running stage's status comment (an edit: no notification). */
export const BEAT_MS = 60_000;
/** How long a hosted stage's heartbeat lives at most. */
export const HOSTED_BEAT_MAX_MS = 30 * 60_000;

/**
 * The heartbeat of a running stage (the owner, 2026-11-28: « building for ages now, with no updates »): a child process that rewrites
 * the status comment every `BEAT_MS`, so the time spent stays true, the agent's last actions show, and a hang shows before `stuck`.
 * The stage's own steps run synchronously, so the beat cannot live in its process. It ends with the stage (`settle`, `stopped`,
 * a new stage on the issue) or when the stage's process is gone.
 */
function startBeat(issue: number, began: number, hosted = false): void {
  try {
    const c = spawn(process.execPath, [fileURLToPath(import.meta.url), 'beat', String(issue), String(began), String(hosted ? 0 : process.pid)], { stdio: 'ignore', detached: false, env: process.env });
    c.unref();
  } catch (e) {
    console.log(`The heartbeat did not start: ${String(e)}`);
  }
}

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** The heartbeat's loop: one rewrite a minute while the stage it was started for runs. */
async function beat(issue: number, began: number, parent: number): Promise<void> {
  // A hosted job's heartbeat (parent 0) has no process to watch: it ends after HOSTED_BEAT_MAX_MS (the job's timeout is 20 min).
  const limit = Date.now() + HOSTED_BEAT_MAX_MS;
  for (;;) {
    await new Promise((r) => setTimeout(r, BEAT_MS));
    const store = load();
    const s = store.current[issue];
    if (!s || s.began !== began || (parent === 0 ? Date.now() > limit : !alive(parent))) return;
    post(issue, s, store.history);
  }
}

/** An agent starts on the current step: its `stream-json` output file, which the heartbeat reads. */
export function agentStarted(issue: number, who: string, file: string): void {
  const store = load();
  const s = store.current[issue];
  if (!s) return;
  s.agent = { who, file };
  save(store);
}

/** The agent ended: its activity leaves the status comment at the next rewrite. */
export function agentEnded(issue: number): void {
  const store = load();
  const s = store.current[issue];
  if (!s?.agent) return;
  delete s.agent;
  save(store);
}

/** A stage begins its steps: the first is current. `batch` is the batch line, when the issue is in one. */
export function begin(issue: number, stage: Stage, steps: ProgressStep[], batch?: string, opts: { frame?: ProgressState['frame']; mirror?: boolean; hosted?: boolean } = {}): void {
  track(issue);
  const store = load();
  const now = Date.now();
  // RUNNER_NAME is set by GitHub on every runner: the « Now » line says which one runs the stage (one PC today, more tomorrow).
  const runner = process.env.RUNNER_NAME;
  const s: Saved = { stage, steps, at: 0, since: now, began: now, ...(batch ? { batch } : {}), ...(runner ? { runner } : {}), ...(opts.frame ? { frame: opts.frame } : {}), ...(opts.mirror ? { mirror: true } : {}), ...(opts.hosted ? { hosted: true } : {}) };
  store.current[issue] = s;
  save(store);
  post(issue, s, store.history, true);
  startBeat(issue, now, opts.hosted);
}

/** The stage moves to step `i` (0-based; the steps before it are done), with its label made precise when it is known only now (« CI on #285 »). */
export function at(issue: number, i: number, label?: string): void {
  const store = load();
  const found = store.current[issue];
  if (!found) return;
  // A lock wait ends with the step that waited, even when its `lock <issue> -` call never came.
  const s = endWait(found);
  store.current[issue] = s;
  const now = Date.now();
  // Only the step that was running is timed: one skipped on a rerun took no time.
  if (i > s.at) store.history = recordDuration(store.history, `${s.stage}:${s.steps[s.at].key}`, now - s.since);
  s.at = Math.min(i, s.steps.length - 1);
  s.since = now;
  if (label) s.steps[s.at] = { ...s.steps[s.at], label };
  delete s.stopped;
  delete s.agent;
  save(store);
  post(issue, s, store.history, true);
}

/** The stage ended well: its last step and the whole stage are timed, for the next ETA and the queue line. */
export function settle(issue: number): void {
  const store = load();
  const s = store.current[issue];
  if (!s) return;
  const now = Date.now();
  store.history = recordDuration(recordDuration(store.history, `${s.stage}:${s.steps[s.at].key}`, now - s.since), s.stage, now - s.began);
  delete store.current[issue];
  save(store);
}

/** The stage stopped at its current step: the ledger names the step and why, and `status()` keeps that while the issue is blocked. */
export function stopped(issue: number, why: string): void {
  const store = load();
  const s = store.current[issue];
  if (!s) return;
  s.stopped = why.replace(/\s+/g, ' ').slice(0, 200);
  delete s.wait;
  delete store.current[issue];
  save(store);
  post(issue, s, store.history, true);
}

/** Sets the « Now » line alone (a wait), the steps and the bar staying. */
export function waiting(issue: number, line: string): void {
  const now = `${line} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  // No stage runs: the wait is a step of the list of its own, « waiting for the PC (3rd in line): … ». A running stage keeps its « Now » line alone.
  const idle = load().current[issue] === undefined;
  editLedger(issue, (existing) => ledgerWaiting(existing, now, idle ? line.replace(/^⏸\s*/u, '') : undefined));
}

/** The runner that took a run in progress, and when (its first job's: the run's own times are its dispatch's); {} when unread. */
export function runnerOf(runId: number | string): { runner?: string; startedAt?: string } {
  try {
    const job = JSON.parse(gh(['api', `repos/{owner}/{repo}/actions/runs/${runId}/jobs`, '--jq', '.jobs[0] // {}'])) as { runner_name?: string | null; started_at?: string | null };
    const runner = job.runner_name ?? undefined;
    const startedAt = job.started_at ?? undefined;
    return { ...(runner ? { runner } : {}), ...(startedAt ? { startedAt } : {}) };
  } catch {
    return {};
  }
}

export type ListedRun = PcRun & { status: string; databaseId: number };

/** A workflow's runs in progress and waiting for a runner, oldest first, each in progress with its runner when `runners` is set. */
export function runsOf(workflow: string, runners = true): ListedRun[] {
  // One listing, the finished runs left out: what is in progress, and what waits for a runner (queued, waiting, pending, requested).
  const open = (JSON.parse(gh(['run', 'list', '--workflow', workflow, '--limit', '60', '--json', 'displayTitle,createdAt,status,databaseId'])) as ListedRun[]).filter((r) => r.status !== 'completed');
  // A run in progress is timed from when its runner took it, and named with that runner.
  const took = (r: ListedRun): ListedRun => {
    const j = runnerOf(r.databaseId);
    return { ...r, ...(j.runner ? { runner: j.runner } : {}), ...(j.startedAt ? { createdAt: j.startedAt } : {}) };
  };
  return open.map((r) => (runners && r.status === 'in_progress' ? took(r) : r)).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** A queued PC run's « Now » line: what every busy runner runs, and its place in the queue; null when nothing holds the PC. */
export function queuedLineOf(issue: number, runs: readonly ListedRun[]): string | null {
  const running = runs.filter((r) => r.status === 'in_progress' && !r.displayTitle.endsWith(` #${issue}`));
  const queue = runs.filter((r) => r.status !== 'in_progress');
  const place = queue.findIndex((r) => r.displayTitle.endsWith(` #${issue}`)) + 1;
  return queueLine(running, history(), place > 0 ? place : undefined);
}

/** A PC stage is dispatched: when the runner already has a run in progress, the issue says it waits behind it, and where in line. */
export function queuedOnPc(issue: number, workflow: string): void {
  try {
    const line = queuedLineOf(issue, runsOf(workflow));
    if (line) waiting(issue, line);
  } catch (e) {
    console.log(`The PC's queue was not read: ${String(e)}`);
  }
}

export { batchLine };

// `beat <issue> <began> <pid>`: the heartbeat of a running stage (`startBeat`).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === 'beat') {
  void beat(Number(process.argv[3]), Number(process.argv[4]), Number(process.argv[5]));
}

// `lock <issue> <cmd> <since>`: the gate lock's wait, from tools/workflow/lock.ts.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === 'lock') {
  const issue = Number(process.argv[3]);
  if (Number.isInteger(issue) && issue > 0) {
    const store = load();
    const s = store.current[issue];
    if (process.argv[4] && process.argv[4] !== '-') {
      const line = lockLine({ cmd: process.argv[4], since: Number(process.argv[5]) });
      if (s) {
        s.wait = line;
        save(store);
        post(issue, s, store.history);
      } else waiting(issue, line);
    } else if (s) {
      delete s.wait;
      save(store);
      post(issue, s, store.history);
    }
  }
}
