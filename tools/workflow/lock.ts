/*
 * The machine's gate lock: one heavy job at a time (integrate's gates, release --finish's gate, a balance run), whatever
 * worktree or session starts it. Several sessions running their gates together load the CPU until timing tests and the
 * e2e time out (2026-11-15: five features in flight, every session lost its time there).
 *
 * The lock is a file in the main checkout's gitignored local/ (every worktree's local/ is a junction to it), created with
 * the exclusive flag, holding who has it. A job waits its turn, saying who holds the lock; a lock whose process is dead is
 * dropped. A job started by a lock holder (integrate's own balance run) inherits GA_GATE_LOCK and takes nothing.
 * `--no-lock` on each command is the deliberate way around it.
 */
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lockVerdict, lockWaitLine, mainCheckout, parseLock, type GateLock } from './lib.ts';

const POLL_MS = 5_000;
const SAY_EVERY_MS = 60_000;
/** Rounds of 200 ms a lock file may stay unreadable before it is dropped. */
const UNREADABLE_ROUNDS = 15;

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function read(path: string): GateLock | null {
  try {
    return parseLock(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/** Where the lock lives for the repo holding `cwd`, or null outside a checkout (then nothing is locked). */
export function gateLockPath(cwd: string): string | null {
  try {
    return join(mainCheckout(cwd), 'local', 'workflow', 'gate.lock');
  } catch {
    return null;
  }
}

/**
 * What a pipeline stage does while it waits (#287): its issue's status comment says who holds the lock, then goes back to its step.
 * The stage sets PIPE_PROGRESS_ISSUE (tools/pipeline/progress.ts); a failure here never stops the wait.
 */
function pipelineNote(held: GateLock | null): void {
  const issue = process.env.PIPE_PROGRESS_ISSUE;
  if (!issue) return;
  try {
    const script = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'pipeline', 'progress.ts');
    spawnSync(process.execPath, [script, 'lock', issue, ...(held ? [held.cmd, String(held.since)] : ['-'])], { stdio: 'ignore', timeout: 60_000 });
  } catch {
    /* the note is a courtesy */
  }
}

/**
 * Takes the gate lock for `cmd`, waiting for its turn, and holds it until this process exits.
 * Returns at once when `skip` is set, when a parent process already holds it, or outside a checkout.
 * `onWait` is called with the holder when the wait begins and with null once the lock is taken after one
 * (a pipeline stage's progress note by default, when PIPE_PROGRESS_ISSUE is set).
 */
export function takeGateLock(cmd: string, opts: { cwd?: string; skip?: boolean; onWait?: (held: GateLock | null) => void } = {}): void {
  if (opts.skip) {
    console.log('gate lock: not taken (--no-lock).');
    return;
  }
  if (process.env.GA_GATE_LOCK) return;
  const cwd = opts.cwd ?? process.cwd();
  const path = gateLockPath(cwd);
  if (!path) return;
  mkdirSync(dirname(path), { recursive: true });
  const mine: GateLock = { pid: process.pid, cmd, dir: cwd, since: Date.now() };
  const onWait = opts.onWait ?? pipelineNote;
  let said = 0;
  let waited = false;
  let unreadable = 0;
  for (;;) {
    try {
      writeFileSync(path, `${JSON.stringify(mine)}\n`, { flag: 'wx' });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    const held = read(path);
    if (!held) {
      // Not a lock yet: a holder between creating the file and writing it, so it is read again; one that stays unreadable is dropped.
      unreadable++;
      if (unreadable >= UNREADABLE_ROUNDS) {
        try {
          unlinkSync(path);
        } catch {
          /* another waiter dropped it first */
        }
        unreadable = 0;
      }
      sleep(200);
      continue;
    }
    unreadable = 0;
    if (lockVerdict(held, alive) === 'stale') {
      // Its process is dead (a killed job): dropped, and tried again.
      try {
        unlinkSync(path);
      } catch {
        /* another waiter dropped it first */
      }
      continue;
    }
    if (Date.now() - said >= SAY_EVERY_MS) {
      console.log(lockWaitLine(held, Date.now()));
      if (!waited) onWait(held);
      waited = true;
      said = Date.now();
    }
    sleep(POLL_MS);
  }
  if (waited) onWait(null);
  process.env.GA_GATE_LOCK = String(process.pid);
  const drop = (): void => {
    if (read(path)?.pid === process.pid) {
      try {
        unlinkSync(path);
      } catch {
        /* already gone */
      }
    }
  };
  process.on('exit', drop);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.on(sig, () => process.exit(130));
}
