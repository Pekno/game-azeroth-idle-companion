/*
 * Runs one program and shows what it prints as it prints it, while keeping it in two files for the caller (the owner, 2026-12-02: « we
 * see the step running for 16 min, yet nothing is showing where we are »). The stages run their tools with `spawnSync`, which hands the
 * output over only at the end; `pc.ts runLive` runs this wrapper with `stdio: 'inherit'` instead and reads the files back, so the job's
 * log moves while the tool works and the stage still gets the output apart (stdout, stderr) to parse.
 *
 *   node tools/pipeline/tee.ts <out file> <err file> [--shell] [--agent <stream file> <who>] -- <program> [arguments…]
 *
 * - `--shell`: the program and its arguments are one command line a shell runs (npm is a `.cmd` on Windows).
 * - `--agent`: the program is a persona's `claude -p … --output-format stream-json`; its stdout goes to the stream file (which the
 *   stage's heartbeat reads too) and is not echoed: the log gets a line a minute, the agent's turns and what it is doing.
 * - A program that prints nothing for two minutes gets a « still running » line, so a quiet step is told from a stuck log.
 * - The wrapper ends with the program's exit code, and ends the program when it is itself ended (a stage's timeout).
 * Self-contained but for `lib.ts` (the agent's activity).
 */
import { spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync, writeSync } from 'node:fs';
import { agentActivity } from './lib.ts';

/** How long a silent program waits for its « still running » line, and how often an agent's line is printed. */
export const QUIET_MS = 120_000;
export const AGENT_MS = 60_000;

/** The wrapper's own arguments, read off the front of the list; null when they make no command. */
export function teeArgs(argv: readonly string[]): { out: string; err: string; shell: boolean; agent: { stream: string; who: string } | null; cmd: string; args: string[] } | null {
  const sep = argv.indexOf('--');
  if (sep < 2 || sep === argv.length - 1) return null;
  const own = argv.slice(2, sep);
  let shell = false;
  let agent: { stream: string; who: string } | null = null;
  for (let i = 0; i < own.length; i++) {
    if (own[i] === '--shell') shell = true;
    else if (own[i] === '--agent' && own[i + 2] !== undefined) {
      agent = { stream: own[i + 1], who: own[i + 2] };
      i += 2;
    } else return null;
  }
  return { out: argv[0], err: argv[1], shell, agent, cmd: argv[sep + 1], args: argv.slice(sep + 2) };
}

const minutes = (ms: number): string => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min`);

/** The line a minute of an agent at work: its turns and its last action, read off its stream. */
export function agentLine(who: string, stream: string, elapsedMs: number): string {
  const a = agentActivity(stream);
  const last = a.actions[a.actions.length - 1];
  return `  … ${who}, ${minutes(elapsedMs)}: ${a.turns} turn${a.turns === 1 ? '' : 's'}${last ? `, now: ${last}` : ''}`;
}

function main(): void {
  const a = teeArgs(process.argv.slice(2));
  if (!a) {
    console.error('usage: tee.ts <out file> <err file> [--shell] [--agent <stream file> <who>] -- <program> [arguments…]');
    process.exit(2);
  }
  const outFd = openSync(a.out, 'w');
  const errFd = openSync(a.err, 'w');
  const streamFd = a.agent ? openSync(a.agent.stream, 'w') : null;
  const began = Date.now();
  let last = began;
  const child = a.shell ? spawn([a.cmd, ...a.args].join(' '), { shell: true, stdio: ['ignore', 'pipe', 'pipe'] }) : spawn(a.cmd, a.args, { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout!.on('data', (d: Buffer) => {
    last = Date.now();
    if (streamFd !== null) writeSync(streamFd, d);
    else {
      writeSync(outFd, d);
      process.stdout.write(d);
    }
  });
  // stderr goes to the log's stdout too: one stream keeps the lines in the order they were printed.
  child.stderr!.on('data', (d: Buffer) => {
    last = Date.now();
    writeSync(errFd, d);
    process.stdout.write(d);
  });
  const beat = setInterval(
    () => {
      const now = Date.now();
      if (a.agent) {
        let stream = '';
        try {
          stream = readFileSync(a.agent.stream, 'utf8');
        } catch {
          // not written yet
        }
        console.log(agentLine(a.agent.who, stream, now - began));
      } else if (now - last >= QUIET_MS) {
        console.log(`  … still running, ${minutes(now - began)} (nothing printed for ${minutes(now - last)})`);
        last = now;
      }
    },
    a.agent ? AGENT_MS : 15_000,
  );
  const end = (code: number): never => {
    clearInterval(beat);
    for (const fd of [outFd, errFd, streamFd]) if (fd !== null) closeSync(fd);
    return process.exit(code);
  };
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => child.kill(sig));
  child.on('error', (e) => {
    writeSync(errFd, String(e));
    console.log(String(e));
    end(1);
  });
  child.on('close', (code, signal) => end(code ?? (signal ? 1 : 0)));
}

if (process.argv[1] && /tee\.ts$/.test(process.argv[1])) main();
