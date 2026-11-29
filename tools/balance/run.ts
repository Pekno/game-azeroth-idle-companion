/*
 * The balance runner: collects the measures the selected blocks need, enumerates their units (usually one per seed), plays
 * them on a pool of worker threads, the longest first (by the last run's ms, `local/dashboard/unit-ms.json`), or in process
 * when `jobs` is 1, and renders the blocks in order as soon as a block and the ones before it have what they need. A
 * unit that fails fails the run, naming the measure, the key and the stack. Also the snapshot a run is saved as.
 *
 * A run can be cut across machines (#54): a shard plays every n-th unit and hands back their raws without rendering anything
 * (`shard`, `writeRaws`), and a last run is given every shard's raws, plays nothing and renders the blocks (`given`, `readRaws`).
 * The units' list and its order depend only on the blocks and the report's options, so the shards of one tree agree on the cut.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { Worker } from 'node:worker_threads';
import { CONFIG } from '../../src/sim/config.ts';
import { GAME_VERSION } from '../../src/ui/changelog.ts';
import { loadContent } from '../lib/content.ts';
import { collector, type BlockDef } from './blocks.ts';
import { makeCtx, type Args } from './lib.ts';
import { resolveMeasure, runUnit, type Raws } from './measures.ts';
import { snapshotId, type BlockResult, type GitInfo, type Snapshot, type SnapshotKind } from './report.ts';
import type { UnitMessage, UnitReply } from './worker.ts';

export interface Progress {
  /** Once, before the first unit: how many there are. */
  units?(total: number): void;
  unit?(measure: string, key: string, ms: number): void;
  block?(id: string, ms: number): void;
}

export interface RunOptions {
  args: Args;
  /** Worker threads; 1 plays every unit in process, one after the other. */
  jobs: number;
  /** Called with each line of a block as it is written (blocks render in registry order). */
  onLine?: (text: string) => void;
  progress?: Progress;
  /** Where the last known ms of each unit is kept (`<measure> <key>` → ms); merged with this run's after it. Null for none. */
  hintsFile?: URL | null;
  /** Play only this shard's units (the `index`-th of every `of`, from 1) and render no block: the result's `raws` is what was played. */
  shard?: Shard;
  /** Every unit, already played by shards: nothing is played, the blocks are rendered from these. A unit missing is an error. */
  given?: GivenRaws;
}

export interface Shard {
  index: number;
  of: number;
}

/** Units played elsewhere: `<measure> <key>` → the unit's raw, and its ms. */
export interface GivenRaws {
  raws: ReadonlyMap<string, unknown>;
  unitMs: Record<string, number>;
}

/** « 2/3 » as a shard, or null. */
export function parseShard(text: string | undefined): Shard | null {
  const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(text ?? '');
  return m && Number(m[1]) <= Number(m[2]) ? { index: Number(m[1]), of: Number(m[2]) } : null;
}

/** Whether the unit at `i` of the run's list is the shard's. */
export const inShard = (i: number, s: Shard): boolean => i % s.of === s.index - 1;

/** What a shard leaves for the run that renders: its units' raws as the worker threads pass them (Maps, NaN and undefined survive), with the options it ran under. */
export interface RawsFile {
  schema: 1;
  shard: string;
  blocks: string[];
  args: Record<string, string>;
  raws: Map<string, unknown>;
  unitMs: Record<string, number>;
}

export function writeRaws(file: string, f: RawsFile): void {
  writeFileSync(file, serialize(f));
}

/**
 * The shards' files as one set of units. They must be the n shards of one cut, of the same blocks under the same options: anything
 * else would render numbers of two different runs as one.
 */
export function readRaws(files: readonly string[]): GivenRaws & { blocks: string[]; args: Record<string, string> } {
  const read = files.map((f) => deserialize(readFileSync(f)) as RawsFile);
  if (read.length === 0) throw new Error('no raws file to read');
  const of = parseShard(read[0].shard)?.of;
  const seen = new Set(read.map((r) => r.shard));
  if (!of || read.some((r) => parseShard(r.shard)?.of !== of) || seen.size !== read.length || read.length !== of) throw new Error(`the raws are not the ${of ?? '?'} shards of one run: ${read.map((r) => r.shard).join(', ')}`);
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  if (read.some((r) => !same(r.blocks, read[0].blocks) || !same(r.args, read[0].args))) throw new Error('the shards did not run the same blocks under the same options');
  return {
    raws: new Map(read.flatMap((r) => [...r.raws])),
    unitMs: Object.assign({}, ...read.map((r) => r.unitMs)),
    blocks: read[0].blocks,
    args: read[0].args,
  };
}

export interface RunResult {
  blocks: BlockResult[];
  /** `<measure> <key>` → ms. */
  unitMs: Record<string, number>;
  wallMs: number;
  /** A shard's run: the raws of the units it played (`blocks` is then empty). */
  raws?: Map<string, unknown>;
}

/** Where the dashboard keeps the units' last ms. */
export const HINTS_FILE = new URL('../../local/dashboard/unit-ms.json', import.meta.url);

const readHints = (file: URL | null | undefined): Record<string, number> => {
  if (!file) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>;
  } catch {
    return {};
  }
};

/** Which measures likely cost most, for the units without a known ms: they go first (the longest are unknown ones). */
const PRIOR: Record<string, number> = { climb: 100, set: 90, raid: 80, bosses: 85, rares: 70, rep: 60, offline: 50, dj: 40, zone: 30, offspec: 20, prof: 20, zoneAt: 10, traits: 5 };

interface Unit {
  measure: string;
  key: string;
  /** Position among its measure's keys. */
  at: number;
}

/** Plays the blocks' units and renders the blocks. */
export async function runBlocks(blocks: BlockDef[], o: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const ctx = makeCtx(loadContent(), o.args);
  // The measures the blocks need, in the order the blocks name them, and their units.
  const needs = blocks.map((b) => b.needs(ctx));
  const measures = [...new Set(needs.flat())];
  const keys = new Map(measures.map((m) => [m, resolveMeasure(ctx, m).keys]));
  const units: Unit[] = measures.flatMap((m) => keys.get(m)!.map((key, at) => ({ measure: m, key, at })));
  const hints = readHints(o.hintsFile === undefined ? HINTS_FILE : o.hintsFile);
  const weight = (u: Unit) => hints[`${u.measure} ${u.key}`] ?? 1e9 + (PRIOR[u.measure.split(':')[0]] ?? 0) * 1e6;
  const idOf = (u: Unit): string => `${u.measure} ${u.key}`;
  const { shard, given } = o;
  if (given) {
    const missing = units.filter((u) => !given.raws.has(idOf(u)));
    if (missing.length) throw new Error(`${missing.length} of ${units.length} units are in no shard's raws (the first: ${idOf(missing[0])})`);
  }
  // What this run plays: nothing when every unit is given, its share of the list when it is a shard, else everything.
  const play = given ? [] : shard ? units.filter((_, i) => inShard(i, shard)) : units;
  const played = new Map<string, unknown>();
  const queue = play.map((u, i) => ({ u, i })).sort((a, b) => weight(b.u) - weight(a.u) || a.i - b.i).map((x) => x.u);

  const results = new Map<string, unknown[]>(measures.map((m) => [m, new Array(keys.get(m)!.length)]));
  const left = new Map<string, number>(measures.map((m) => [m, keys.get(m)!.length]));
  const unitMs: Record<string, number> = {};
  const done: BlockResult[] = [];
  let nextBlock = 0;

  if (given) {
    for (const u of units) {
      results.get(u.measure)![u.at] = given.raws.get(idOf(u));
      left.set(u.measure, left.get(u.measure)! - 1);
      unitMs[idOf(u)] = given.unitMs[idOf(u)] ?? 0;
    }
  }

  o.progress?.units?.(play.length);

  /** Renders the blocks that have everything, in order (a shard renders none: it holds a part of each). */
  const renderReady = (): void => {
    while (!shard && nextBlock < blocks.length && needs[nextBlock].every((m) => left.get(m) === 0)) {
      const b = blocks[nextBlock];
      const raws: Raws = Object.fromEntries(needs[nextBlock].map((m) => [m, results.get(m)!]));
      const t = performance.now();
      const col = collector(o.onLine);
      b.render(ctx, raws, col.out);
      const renderMs = performance.now() - t;
      const unitsMs = needs[nextBlock].reduce((s, m) => s + keys.get(m)!.reduce((a, k) => a + (unitMs[`${m} ${k}`] ?? 0), 0), 0);
      const ms = unitsMs + renderMs;
      done.push({ id: b.id, title: b.title, lines: col.lines, metrics: col.metrics, series: col.series, ms });
      o.progress?.block?.(b.id, ms);
      nextBlock++;
    }
  };

  const record = (u: Unit, ms: number, raw: unknown): void => {
    results.get(u.measure)![u.at] = raw;
    if (shard) played.set(idOf(u), raw);
    left.set(u.measure, left.get(u.measure)! - 1);
    unitMs[`${u.measure} ${u.key}`] = ms;
    o.progress?.unit?.(u.measure, u.key, ms);
    renderReady();
  };
  const failure = (u: Unit, stack: string) => new Error(`unit ${u.measure} ${u.key} failed:\n${stack}`);

  renderReady();
  if (o.jobs <= 1 || !play.length) {
    for (const u of queue) {
      const t = performance.now();
      let raw: unknown;
      try {
        raw = runUnit(ctx, u.measure, u.key);
      } catch (e) {
        throw failure(u, e instanceof Error ? (e.stack ?? e.message) : String(e));
      }
      record(u, performance.now() - t, raw);
    }
  } else {
    const url = new URL('./worker.ts', import.meta.url);
    const workers = Array.from({ length: Math.min(o.jobs, play.length) }, () => new Worker(url, { workerData: { args: o.args } }));
    const sent = new Map<number, Unit>();
    let next = 0;
    try {
      await new Promise<void>((resolve, reject) => {
        let alive = workers.length;
        let over = false;
        const fail = (e: Error) => {
          if (over) return;
          over = true;
          reject(e);
        };
        const feed = (w: Worker) => {
          if (over) return;
          const u = queue[next];
          if (!u) {
            if (--alive === 0) resolve();
            return;
          }
          const id = next++;
          sent.set(id, u);
          w.postMessage({ id, measure: u.measure, key: u.key } satisfies UnitMessage);
        };
        for (const w of workers) {
          w.on('message', (m: UnitReply) => {
            const u = sent.get(m.id)!;
            sent.delete(m.id);
            try {
              if ('error' in m) return fail(failure(u, m.error));
              record(u, m.ms, m.raw);
            } catch (e) {
              return fail(e as Error);
            }
            feed(w);
          });
          w.on('error', (e) => fail(e instanceof Error ? e : new Error(String(e))));
          feed(w);
        }
      });
    } finally {
      await Promise.all(workers.map((w) => w.terminate()));
    }
  }
  renderReady();
  if (!shard && nextBlock < blocks.length) throw new Error(`block ${blocks[nextBlock].id} never had what it needs`);

  if (o.hintsFile !== null) {
    const file = o.hintsFile === undefined ? HINTS_FILE : o.hintsFile;
    try {
      mkdirSync(new URL('./', file), { recursive: true });
      writeFileSync(file, JSON.stringify({ ...readHints(file), ...Object.fromEntries(Object.entries(unitMs).map(([k, v]) => [k, Math.round(v)])) }));
    } catch {
      // The hints are an optimization: a read-only tree doesn't fail the run.
    }
  }
  return { blocks: done, unitMs, wallMs: performance.now() - start, ...(shard ? { raws: played } : {}) };
}

/* ---------- the snapshot ---------- */

const git = (...args: string[]): string => {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], cwd: new URL('../../', import.meta.url) }).trim();
  } catch {
    return '';
  }
};

export function gitInfo(): GitInfo {
  const status = git('status', '--porcelain');
  const changed = status
    .split('\n')
    // « XY path » (the helper trims the first line's leading space, so match it rather than slice); a rename keeps its new path.
    .map((l) => (/^\s*\S{1,2}\s+(.*)$/.exec(l)?.[1] ?? '').replace(/^.* -> /, '').trim())
    .filter(Boolean);
  return { sha: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), dirty: changed.length > 0, changed, subject: git('log', '-1', '--format=%s') };
}

const hashOf = (rel: string): string => createHash('sha256').update(readFileSync(new URL(rel, import.meta.url))).digest('hex');

/** The snapshot of a finished run. */
export function buildSnapshot(kind: SnapshotKind, start: Date, args: Record<string, string>, jobs: number, label: string | undefined, r: RunResult): Snapshot {
  const info = gitInfo();
  return {
    schema: 1,
    kind,
    id: snapshotId(start, info.sha),
    meta: { date: start.toISOString(), git: info, version: String(GAME_VERSION), node: process.version, jobs, wallMs: r.wallMs, ...(label ? { label } : {}), unitMs: r.unitMs },
    args,
    config: JSON.parse(JSON.stringify(CONFIG)),
    contentHash: { base: hashOf('../../src/content/base.json'), world: hashOf('../../src/content/world.json') },
    blocks: r.blocks,
  };
}
