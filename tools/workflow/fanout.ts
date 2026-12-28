/*
 * The gates on several GitHub runners at once (issue #46). A gate's long parts (the unit tests, the e2e, the balance blocks) ran one
 * after the other on one four-core runner: 36 minutes for a change that calls for all three. Here each part is a job of
 * `.github/workflows/pipeline-gate.yml`, on its own runner:
 *
 *   1. the tree under test is pushed to a throwaway branch `gate/<id>` (a commit, so a release's pending changelog is `git stash create`d);
 *   2. the gate workflow is dispatched with the parts as its matrix; each job checks that branch out and runs `gate-part.ts`;
 *   3. this process waits for the run, downloads each part's artifact (its log, its result, a balance snapshot, the e2e's
 *      screenshots) and deletes the branch.
 *
 * It is used when the gates run in a GitHub job (`fanOut`), where the minutes are free and the cores few, and by hand from a PC with
 * GATE_FANOUT=1. A PC's own gates stay local: its cores beat the round trip.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Snapshot } from '../balance/report.ts';
import { NODE_STEPS, secs } from './lib.ts';

/** The workflow that runs the parts; the dispatch names it. */
export const GATE_WORKFLOW = 'pipeline-gate.yml';
/** Where a part leaves what it hands back, in its checkout: the job uploads this folder. */
export const PART_OUT = 'gate-out';

export interface Part {
  /** `unit-1of4`, `e2e-2of3`, `balance-climb`: the job's name and its artifact's (`gate-<id>`). */
  id: string;
  kind: 'unit' | 'e2e' | 'balance';
  /** `1/3`: the shard of the unit tests or of the e2e, or of a balance block cut across runners (it then leaves its units' raws, not a snapshot). */
  shard?: string;
  /** e2e: the specs' patterns (none: every spec). balance: the blocks. unit: none (every file). */
  args: string[];
  /** A balance run's label in its snapshot. */
  label?: string;
  /** The branch whose tree this part tests, when a run tests several trees side by side (`runSides`): `gate/<id>-<side>`. None: the run's own branch. */
  ref?: string;
}

/** One tree of a run that measures several side by side (a branch and its base, a candidate value): its name, its commit, its parts. */
export interface Side {
  /** `base`, `head`, `v1`: lower-case letters, digits and dashes; it prefixes its parts' ids. */
  name: string;
  sha: string;
  parts: readonly Part[];
}

export interface PartResult {
  part: Part;
  ok: boolean;
  /** The part's own run, without its runner's set-up. */
  seconds: number;
  /** Its output; when the job died before writing one, what GitHub says of the job. */
  log: string;
  /** The artifact's folder, or null when the job left none. */
  dir: string | null;
  /** The part was stopped by a time limit (its job's, or the run's), not by a failure of its own. */
  timedOut?: boolean;
}

/** Whether a gate's parts go to GitHub's runners: in a GitHub job, unless GATE_FANOUT says otherwise (`1` forces it from a PC, `0` keeps a job's gates in the job). */
export const fanOut = (env: NodeJS.ProcessEnv = process.env): boolean => (env.GATE_FANOUT === '1' || env.GATE_FANOUT === '0' ? env.GATE_FANOUT === '1' : env.GITHUB_ACTIONS === 'true');

const shards = (kind: 'unit' | 'e2e', n: number, args: string[]): Part[] => Array.from({ length: n }, (_, i) => ({ id: n === 1 ? kind : `${kind}-${i + 1}of${n}`, kind, ...(n === 1 ? {} : { shard: `${i + 1}/${n}` }), args }));

/**
 * Every unit test, in four shards (≈ 9 min on one runner; of three, one took 233 s against 150 s for the others, 2026-11-29). A
 * docs-only change's few guard files are not worth a runner: none, the caller runs them.
 */
export function unitParts(unit: 'all' | readonly string[]): Part[] {
  return unit === 'all' ? shards('unit', 4, []) : [];
}

/** The e2e: the full playthrough in three shards (≈ 10 min on one runner), a list of specs on one runner up to two, two up to five, then three. */
export function e2eParts(e2e: 'none' | 'all' | readonly string[]): Part[] {
  if (e2e === 'none') return [];
  if (e2e === 'all') return shards('e2e', 3, []);
  return shards('e2e', e2e.length <= 2 ? 1 : e2e.length <= 5 ? 2 : 3, e2e.map((s) => `tests/e2e/${s}\\.spec\\.ts$`));
}

/** The blocks that take a runner of their own: the climb is 35 CPU-minutes, more than every light block together. */
const OWN_RUNNER: readonly string[] = ['climb', 'routes'];

/**
 * The blocks cut across several runners, and in how many shards (`balance.ts --shard i/n`, then `--fromRaws`: the same numbers as
 * one run). #13's first measure (2026-11-29) ran the `raid` block whole on one runner: 38 minutes for the branch, 65 for its base,
 * against a limit of 75.
 */
export const SHARDED: Readonly<Record<string, number>> = { raid: 4 };

/**
 * From this many other blocks up (the cut's full report, 33 of them), each of their two halves is cut into `REST_SHARDS` shards:
 * whole, a half did not fit in a job's limit (#637, v0.200.0: both halves of both sides cancelled, 33 blocks lost).
 */
const REST_SHARD_FROM = 12;
export const REST_SHARDS = 5;

/** A part's job limit, in minutes: `timeout-minutes` of `pipeline-gate.yml` (a test holds them together), and a run's default limit. */
export const PART_LIMIT_MIN = 90;
/** A cut's limit for its whole run: a part's own, plus the wait for a runner (its two sides hold more parts than GitHub runs at once). */
export const CUT_LIMIT_MIN = PART_LIMIT_MIN + 60;

/**
 * The balance blocks: the climb and the routes each on their own runner, a sharded block on several, the others together (in two
 * halves from four up, each half itself cut across runners from `REST_SHARD_FROM` blocks up). `cut`: whether the tree the parts run knows `--shard` (a measure's base may be a commit from before it);
 * without it a sharded block runs whole, on a runner of its own.
 */
export function balanceParts(blocks: readonly string[], label: string, cut = false): Part[] {
  const whole = blocks.filter((b) => (SHARDED[b] ?? 1) > 1 && !cut);
  return [...parts(blocks.filter((b) => !whole.includes(b)), label, cut), ...whole.map((b): Part => ({ id: `balance-${b}`, kind: 'balance', args: [b], label }))];
}

function parts(blocks: readonly string[], label: string, shardable: boolean): Part[] {
  const cut = blocks.filter((b) => (SHARDED[b] ?? 1) > 1);
  const own = blocks.filter((b) => OWN_RUNNER.includes(b) && !cut.includes(b));
  const rest = blocks.filter((b) => !OWN_RUNNER.includes(b) && !cut.includes(b));
  const groups = rest.length >= 4 ? [rest.filter((_, i) => i % 2 === 0), rest.filter((_, i) => i % 2 === 1)] : rest.length ? [rest] : [];
  const restShards = shardable && rest.length >= REST_SHARD_FROM ? REST_SHARDS : 1;
  return [
    ...own.map((b): Part => ({ id: `balance-${b}`, kind: 'balance', args: [b], label })),
    ...cut.flatMap((b) => Array.from({ length: SHARDED[b] }, (_, i): Part => ({ id: `balance-${b}-${i + 1}of${SHARDED[b]}`, kind: 'balance', shard: `${i + 1}/${SHARDED[b]}`, args: [b], label }))),
    ...groups.flatMap((g, i): Part[] => {
      const id = groups.length === 1 ? 'balance' : `balance-${i + 1}of${groups.length}`;
      if (restShards === 1) return [{ id, kind: 'balance', args: g, label }];
      return Array.from({ length: restShards }, (_, k): Part => ({ id: `${id}-${k + 1}of${restShards}`, kind: 'balance', shard: `${k + 1}/${restShards}`, args: g, label }));
    }),
  ];
}

/** A part read back from the gate job's environment (GATE_PART, the matrix entry as JSON): only what a part may hold, or null. */
export function parsePart(json: string | undefined): Part | null {
  try {
    const p = JSON.parse(json ?? '') as Partial<Part>;
    if (typeof p.id !== 'string' || !/^[a-z0-9-]+$/.test(p.id)) return null;
    if (p.kind !== 'unit' && p.kind !== 'e2e' && p.kind !== 'balance') return null;
    if (p.shard !== undefined && !/^[1-9]\d*\/[1-9]\d*$/.test(p.shard)) return null;
    if (!Array.isArray(p.args) || p.args.some((a) => typeof a !== 'string' || a.startsWith('-'))) return null;
    if (p.ref !== undefined && (typeof p.ref !== 'string' || !/^gate\/[A-Za-z0-9-]+$/.test(p.ref))) return null;
    return { id: p.id, kind: p.kind, ...(p.shard ? { shard: p.shard } : {}), args: p.args, ...(typeof p.label === 'string' ? { label: p.label } : {}), ...(p.ref ? { ref: p.ref } : {}) };
  } catch {
    return null;
  }
}

/** The node arguments of a part, run from the checkout's root. */
export function partCommand(part: Part): string[] {
  const shard = part.shard ? [`--shard=${part.shard}`] : [];
  if (part.kind === 'unit') return [...NODE_STEPS.test(), ...shard];
  if (part.kind === 'e2e') return [...NODE_STEPS.e2e, ...part.args, ...shard];
  if (part.shard) return ['tools/balance.ts', '--blocks', part.args.join(','), '--shard', part.shard, '--raws', `${PART_OUT}/raws.bin`, '--no-lock'];
  return ['tools/balance.ts', '--blocks', part.args.join(','), '--json', `${PART_OUT}/snapshot.json`, '--label', part.label ?? 'gate', '--no-lock'];
}

/**
 * Several runs' snapshots as one, their blocks in the order asked for: what one run of all the blocks would have written, but for
 * its clock (the longest part's) and its id (the first part's). The parts ran the same tree, so config and content are any one's.
 */
export function mergeSnapshots(snaps: readonly Snapshot[], order: readonly string[]): Snapshot {
  if (snaps.length === 0) throw new Error('No snapshot to merge.');
  const blocks = snaps.flatMap((s) => s.blocks);
  const rank = (id: string): number => (order.indexOf(id) < 0 ? order.length : order.indexOf(id));
  return {
    ...snaps[0],
    meta: { ...snaps[0].meta, wallMs: Math.max(...snaps.map((s) => s.meta.wallMs)), unitMs: Object.assign({}, ...snaps.map((s) => s.meta.unitMs)) },
    args: { ...snaps[0].args, blocks: order.join(',') },
    blocks: [...blocks].sort((a, b) => rank(a.id) - rank(b.id)),
  };
}

/** A job of the gate run, as `gh run view --json jobs` gives it. */
export interface GateJob {
  name: string;
  status: string;
  conclusion: string | null;
  url?: string;
  startedAt?: string;
  completedAt?: string;
}

/**
 * Whether a job was stopped by a time limit: GitHub calls a job past its `timeout-minutes` « cancelled », as it does one cancelled
 * by hand, so the time it ran tells them apart. `runCut`: this process cancelled the run at its own limit.
 */
function outOfTime(job: GateJob, runCut: boolean): boolean {
  if (job.conclusion === 'timed_out') return true;
  if (job.conclusion !== 'cancelled' && job.status === 'completed') return false;
  if (runCut) return true;
  const ran = Date.parse(job.completedAt ?? '') - Date.parse(job.startedAt ?? '');
  return ran >= (PART_LIMIT_MIN - 1) * 60_000;
}

/**
 * Each part's result from what came back: its artifact's `result.json` and log when the job wrote them; otherwise the job died on
 * the way (its set-up, a time limit, the runner), which is a failure that says what GitHub says of the job; one stopped by a time
 * limit is marked `timedOut`.
 */
export function readResults(parts: readonly Part[], jobs: readonly GateJob[], read: (id: string) => { dir: string; result: string | null; log: string | null } | null, runCut = false): PartResult[] {
  return parts.map((part) => {
    const job = jobs.find((j) => j.name === part.id);
    const got = read(part.id);
    let result: { code?: number; seconds?: number } | null = null;
    try {
      result = got?.result ? (JSON.parse(got.result) as { code?: number; seconds?: number }) : null;
    } catch {
      result = null;
    }
    const late = job && job.conclusion !== 'success' && outOfTime(job, runCut) ? { timedOut: true } : {};
    if (!result || typeof result.code !== 'number') {
      const said = job ? `its job ended « ${job.conclusion ?? job.status} » before the part reported${job.url ? `: ${job.url}` : ''}` : 'no job of the gate run carries its name';
      return { part, ok: false, seconds: 0, log: `${got?.log ?? ''}\n(${part.id}: ${said})`.trim(), dir: got?.dir ?? null, ...late };
    }
    return { part, ok: result.code === 0 && job?.conclusion === 'success', seconds: result.seconds ?? 0, log: got?.log ?? '', dir: got?.dir ?? null, ...late };
  });
}

const sleep = (ms: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

function sh(cmd: string, args: readonly string[], cwd: string): { code: number; out: string; err: string } {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return { code: r.status ?? 1, out: (r.stdout ?? '').trim(), err: `${r.stderr ?? ''}${r.error ? r.error.message : ''}`.trim() };
}

/** A read of GitHub, tried again: one refused call in a twenty-minute wait must not lose the gate. */
function ghJson<T>(args: readonly string[], cwd: string): T | null {
  for (let tries = 0; tries < 4; tries++) {
    const r = sh('gh', args, cwd);
    if (r.code === 0) {
      try {
        return JSON.parse(r.out) as T;
      } catch {
        /* a cut answer: again */
      }
    }
    sleep(5000);
  }
  return null;
}

export interface FanOutOptions {
  /** The checkout whose tree is tested: its HEAD, with its pending tracked changes when it has some. */
  cwd: string;
  /** The longest the run may take before it is cancelled and every unfinished part fails. */
  timeoutMin?: number;
  /** Where the artifacts are kept (a temporary folder otherwise). */
  keep?: string;
  log?: (line: string) => void;
}

/**
 * Runs the parts on GitHub's runners and waits. Throws only when the run could not be started at all (the push, the dispatch): a
 * part that fails, or dies, is a result.
 */
export function runParts(parts: readonly Part[], o: FanOutOptions): PartResult[] {
  const { cwd } = o;
  const id = gateId();
  // The tree: HEAD, or a commit of HEAD with what is pending on tracked files (nothing is moved or staged in the checkout).
  const stash = sh('git', ['stash', 'create'], cwd);
  const head = sh('git', ['rev-parse', 'HEAD'], cwd).out;
  const sha = stash.code === 0 && stash.out !== '' ? stash.out : head;
  return dispatchParts(id, parts, [{ branch: `gate/${id}`, sha }], o);
}

const gateId = (): string => `${process.env.GITHUB_RUN_ID ?? 'pc'}-${Date.now().toString(36)}`;

/** The sides' parts as one run's: each part named after its side and sent to its side's branch, and the branches to push. */
export function sideParts(sides: readonly Side[], id: string): { parts: Part[]; trees: { branch: string; sha: string }[] } {
  const bad = sides.find((s) => !/^[a-z0-9-]+$/.test(s.name));
  if (bad) throw new Error(`A side's name is lower-case letters, digits and dashes: « ${bad.name} ».`);
  if (new Set(sides.map((s) => s.name)).size !== sides.length) throw new Error('Two sides carry the same name.');
  return {
    parts: sides.flatMap((s) => s.parts.map((p): Part => ({ ...p, id: `${s.name}-${p.id}`, ref: `gate/${id}-${s.name}` }))),
    trees: sides.map((s) => ({ branch: `gate/${id}-${s.name}`, sha: s.sha })),
  };
}

/** A side's own results out of `runSides`'s. */
export const resultsOf = (results: readonly PartResult[], side: string): PartResult[] => results.filter((r) => r.part.id.startsWith(`${side}-`) && r.part.ref?.endsWith(`-${side}`));

/**
 * Several trees measured side by side in one gate run (a branch and its base, candidate values): each side's parts run on their own
 * runners against that side's commit, all at once, so a before/after costs the time of its longest part, not the sum. The commits must
 * be in `o.cwd`'s repository; nothing of its working tree is read.
 */
export function runSides(sides: readonly Side[], o: FanOutOptions): PartResult[] {
  const id = gateId();
  const { parts, trees } = sideParts(sides, id);
  return dispatchParts(id, parts, trees, o);
}

function dispatchParts(id: string, parts: readonly Part[], trees: readonly { branch: string; sha: string }[], o: FanOutOptions): PartResult[] {
  const say = o.log ?? ((l: string) => console.log(l));
  const { cwd } = o;
  const branch = trees[0].branch;
  const sha = trees[0].sha;
  const drop = (): void => {
    for (const t of trees) sh('git', ['push', 'origin', '--delete', t.branch], cwd);
  };
  for (const t of trees) {
    const pushed = sh('git', ['push', 'origin', `${t.sha}:refs/heads/${t.branch}`], cwd);
    if (pushed.code !== 0) {
      drop();
      throw new Error(`The tree under test could not be pushed as ${t.branch}: ${pushed.err.slice(0, 500)}`);
    }
  }
  try {
    const ref = process.env.PIPELINE_REF || 'main';
    const since = Date.now() - 60_000;
    const sent = sh('gh', ['workflow', 'run', GATE_WORKFLOW, '--ref', ref, '-f', `id=${id}`, '-f', `branch=${branch}`, '-f', `parts=${JSON.stringify(parts)}`], cwd);
    if (sent.code !== 0) throw new Error(`The gate workflow could not be started (${GATE_WORKFLOW} at ${ref}): ${sent.err.slice(0, 500)}`);
    say(`${parts.length} parts on GitHub's runners (${parts.map((p) => p.id).join(', ')}), ${trees.length === 1 ? `the tree ${sha.slice(0, 7)} as ${branch}` : `${trees.length} trees (${trees.map((t) => `${t.sha.slice(0, 7)} as ${t.branch}`).join(', ')})`}.`);

    // The run GitHub made of the dispatch: the one titled with this id.
    let run: number | null = null;
    for (let i = 0; i < 40 && run === null; i++) {
      sleep(i < 5 ? 3000 : 6000);
      const list = ghJson<{ databaseId: number; displayTitle: string; createdAt: string }[]>(['run', 'list', '--workflow', GATE_WORKFLOW, '--event', 'workflow_dispatch', '--limit', '30', '--json', 'databaseId,displayTitle,createdAt'], cwd) ?? [];
      run = list.find((r) => r.displayTitle === `gate ${id}` && Date.parse(r.createdAt) >= since)?.databaseId ?? null;
    }
    if (run === null) throw new Error(`The gate run « gate ${id} » did not appear in GitHub's list of runs.`);
    say(`The gate run: ${sh('gh', ['run', 'view', String(run), '--json', 'url', '-q', '.url'], cwd).out}`);

    const t0 = Date.now();
    const limit = (o.timeoutMin ?? PART_LIMIT_MIN) * 60_000;
    let runCut = false;
    const done = new Set<string>();
    let jobs: GateJob[] = [];
    for (;;) {
      sleep(15_000);
      const view = ghJson<{ status: string; conclusion: string | null; jobs: GateJob[] }>(['run', 'view', String(run), '--json', 'status,conclusion,jobs'], cwd);
      if (view) {
        jobs = view.jobs;
        for (const j of jobs) {
          if (j.status === 'completed' && !done.has(j.name)) {
            done.add(j.name);
            say(`  ${j.conclusion === 'success' ? 'green' : `RED (${j.conclusion})`}  ${j.name}  after ${secs(Date.now() - t0)}`);
          }
        }
        if (view.status === 'completed') break;
      }
      if (Date.now() - t0 > limit) {
        say(`The gate run passed its ${o.timeoutMin ?? PART_LIMIT_MIN} minutes: cancelled.`);
        runCut = true;
        sh('gh', ['run', 'cancel', String(run)], cwd);
        sleep(20_000);
        jobs = ghJson<{ jobs: GateJob[] }>(['run', 'view', String(run), '--json', 'jobs'], cwd)?.jobs ?? jobs;
        break;
      }
    }

    const dir = o.keep ?? mkdtempSync(join(tmpdir(), 'ga-gate-'));
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const down = sh('gh', ['run', 'download', String(run), '--dir', dir], cwd);
    if (down.code !== 0) say(`The parts' artifacts could not all be downloaded: ${down.err.slice(0, 300)}`);
    const text = (f: string): string | null => (existsSync(f) ? readFileSync(f, 'utf8') : null);
    return readResults(parts, jobs, (pid) => {
      const d = join(dir, `gate-${pid}`);
      return existsSync(d) ? { dir: d, result: text(join(d, 'result.json')), log: text(join(d, 'part.log')) } : null;
    }, runCut);
  } finally {
    drop();
  }
}

/** The e2e parts' screenshots, put where a local run leaves them (`test-results/screens/`): QA reads them there. */
export function takeScreens(results: readonly PartResult[], cwd: string): number {
  let n = 0;
  for (const r of results) {
    const from = r.dir ? join(r.dir, 'screens') : '';
    if (r.part.kind !== 'e2e' || from === '' || !existsSync(from)) continue;
    const to = join(cwd, 'test-results', 'screens');
    mkdirSync(to, { recursive: true });
    cpSync(from, to, { recursive: true });
    n += readdirSync(from, { recursive: true }).length;
  }
  return n;
}

/** The shards of a cut block, grouped: the blocks they ran → their parts' results. */
export function shardGroups(results: readonly PartResult[]): Map<string, PartResult[]> {
  const groups = new Map<string, PartResult[]>();
  for (const r of results) {
    if (r.part.kind !== 'balance' || !r.part.shard) continue;
    const key = r.part.args.join(',');
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return groups;
}

/**
 * The balance parts' snapshots as the one file a single run would have written at `out`; false when a part left none. A block that
 * was cut across runners left raws, not a snapshot: they are rendered here, by the balance script of `tree` (a checkout of the
 * commit the parts ran: the blocks' code and the world are that tree's), which plays nothing and takes seconds.
 */
export function takeSnapshot(results: readonly PartResult[], order: readonly string[], out: string, tree?: string): boolean {
  const balance = results.filter((r) => r.part.kind === 'balance');
  const files = balance.filter((r) => !r.part.shard).map((r) => (r.dir ? join(r.dir, 'snapshot.json') : ''));
  for (const [blocks, shards] of shardGroups(balance)) {
    const raws = shards.map((r) => (r.dir ? join(r.dir, 'raws.bin') : ''));
    if (!tree || raws.some((f) => f === '' || !existsSync(f))) return false;
    // Named after a part, not the blocks: a group's ids together can pass a file name's 255 bytes.
    const merged = join(shards[0].dir!, `merged-${shards[0].part.id}.json`);
    const r = sh(process.execPath, ['tools/balance.ts', '--fromRaws', raws.join(','), '--json', merged, ...(shards[0].part.label ? ['--label', shards[0].part.label] : [])], tree);
    if (r.code !== 0 || !existsSync(merged)) {
      console.log(`The shards of ${blocks} could not be rendered as one run: ${r.err.slice(-600)}`);
      return false;
    }
    files.push(merged);
  }
  if (files.length === 0 || files.some((f) => f === '' || !existsSync(f))) return false;
  writeFileSync(out, `${JSON.stringify(mergeSnapshots(files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as Snapshot), order))}\n`);
  return true;
}

/** What opens the line a gate prints for a flaky test; QA reads those lines back (`flakyOfGate`). */
const FLAKY_MARK = '  FLAKY  ';

/**
 * The tests Playwright lists as flaky in a run's output (failed, then passed on its retry): the file and the title, without the
 * line and column, so a test keeps one name when its file moves around it.
 */
export function flakyTests(log: string): string[] {
  const found: string[] = [];
  let inside = false;
  for (const line of log.replace(/\u001b\[[0-9;]*m/g, '').split(/\r?\n/)) {
    if (/^\s*\d+ flaky\s*$/.test(line)) {
      inside = true;
      continue;
    }
    const test = inside ? /^\s+(?:\[[^\]]+\] › )?(\S+?):\d+:\d+ › (.+?)[\s─]*$/.exec(line) : null;
    if (test) found.push(`${test[1]} › ${test[2]}`);
    else inside = false;
  }
  return found;
}

/** The flaky tests a gate's output names (`resultLines`), each once. */
export const flakyOfGate = (out: string): string[] => [...new Set(out.split(/\r?\n/).filter((l) => l.startsWith(FLAKY_MARK)).map((l) => l.slice(FLAKY_MARK.length).trim()))];

/** What a gate prints of its parts: one line each, the flaky tests, then the end of every red one's output. */
export function resultLines(results: readonly PartResult[], tailChars = 5000): string[] {
  const lines = results.map((r) => `  ${r.ok ? 'green' : 'RED  '}  ${r.part.id.padEnd(18)} ${r.seconds ? secs(r.seconds * 1000) : '—'}${r.part.kind === 'balance' ? `  (${r.part.args.join(', ')})` : ''}`);
  for (const r of results.filter((x) => x.part.kind === 'e2e')) lines.push(...flakyTests(r.log).map((t) => `${FLAKY_MARK}${t}`));
  for (const r of results.filter((x) => !x.ok)) lines.push('', `--- ${r.part.id}: the end of its output ---`, r.log.slice(-tailChars));
  return lines;
}
