import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { compareVersions, normalizeVersion } from '../../src/version.ts';
import type { Snapshot } from '../balance/report.ts';
import { parseMainBefore } from '../workflow/lib.ts';
import type { SimResult } from './simulate.ts';

/*
 * What the workshop's « Simulate » shows besides the run it just played (the owner, 2026-11-24: « why don't I see previous
 * simulation »): the runs played before, kept per instance in local/dungeon-routes/sims.json (newest first, HISTORY_MAX an
 * instance), and the same route as main plays it, read from the balance report's `routes` block in the newest
 * local/workflow/main-v<X.Y.Z>@<sha>-routes.json (`npm run balance:main`; the legacy main-v<X.Y.Z>-routes.json and main-vNN-routes.json, read as 0.NN.0, have no commit).
 */

/** One simulation kept: when, whether it played the route being edited (else the world's), and its result. */
export interface SimEntry {
  at: string;
  edited: boolean;
  result: SimResult;
}

/** Main's run of an instance's route: the version and commit it was measured on, and its result in the simulation's shape. */
export interface MainRun {
  version: string;
  sha: string;
  date: string;
  result: SimResult;
}

/** The runs kept an instance. */
export const HISTORY_MAX = 15;

type History = Record<string, SimEntry[]>;

function read(file: string): History {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as History;
  } catch {
    return {};
  }
}

/** The runs of `id` kept in `file`, newest first. */
export const historyOf = (file: string, id: string): SimEntry[] => read(file)[id] ?? [];

/** Keeps `entry` first among its instance's runs (the oldest past HISTORY_MAX dropped). */
export function addHistory(file: string, entry: SimEntry): void {
  const all = read(file);
  all[entry.result.id] = [entry, ...(all[entry.result.id] ?? [])].slice(0, HISTORY_MAX);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(all)}\n`);
}

/** The newest main-v<version>*.json of `dir` holding the `routes` block (the highest version, then the latest measured, then the fewest blocks). */
export function mainRoutesFile(dir: string): string | null {
  if (!existsSync(dir)) return null;
  const best = readdirSync(dir)
    .map((f) => ({ f, p: parseMainBefore(f) }))
    .filter((x) => x.p?.blocks.includes('routes'))
    .map((x) => ({ ...x, at: statSync(join(dir, x.f)).mtimeMs }))
    .sort((a, b) => compareVersions(b.p!.version, a.p!.version) || b.at - a.at || a.p!.blocks.length - b.p!.blocks.length)[0];
  return best ? join(dir, best.f) : null;
}

/**
 * The instance `id` of a snapshot's `routes` block, put back in the simulation's shape (tools/balance/blocks.ts writes it):
 * counts from the shares and the runs, a stop's wipes as a total, its place from its row's id (stop:<i>:<t>:<f>:<x>:<y>).
 * Only the stops where a group wiped are in the block; a stop's fights are not kept (0). Null when the block lacks it.
 */
export function fromRoutesBlock(snap: Snapshot, id: string): SimResult | null {
  const block = snap.blocks.find((b) => b.id === 'routes');
  if (!block) return null;
  const pre = `routes.${id}.`;
  const m = new Map(block.metrics.filter((x) => x.key.startsWith(pre)).map((x) => [x.key.slice(pre.length), x]));
  const cleared = m.get('cleared');
  if (!cleared) return null;
  const runs = cleared.n ?? 1;
  const count = (k: string) => Math.round((m.get(k)?.value ?? 0) * runs);
  const head = cleared.group?.[0];
  const name = typeof head === 'object' ? (head.label ?? id) : id;
  const stops = new Map<string, SimResult['stops'][number]>();
  for (const [k, x] of m) {
    const s = /^stops\.(.+)\.(wipes|gaveUp|fightS)$/.exec(k);
    const place = /^stop:(\d+):(pack|boss):(\d+):([\d.]+):([\d.]+)$/.exec(x.row?.id ?? '');
    if (!s || !place) continue;
    const label = /^(?:Boss|Pack) (.*) \(floor \d+\)$/.exec(x.row?.label ?? '')?.[1] ?? x.row?.label ?? '';
    const st = stops.get(s[1]) ?? { i: Number(place[1]), t: place[2] as 'pack' | 'boss', name: label, size: 0, f: Number(place[3]), x: Number(place[4]), y: Number(place[5]), fights: 0, wipes: 0, gaveUp: 0, fightS: 0 };
    if (s[2] === 'wipes') st.wipes = Math.round(x.value * runs);
    else if (s[2] === 'gaveUp') st.gaveUp = Math.round(x.value * runs);
    else st.fightS = x.value;
    stops.set(s[1], st);
  }
  return {
    id,
    name,
    level: m.get('level')?.value ?? 0,
    runs,
    done: Math.round(cleared.value * runs),
    gaveUp: count('gaveUp'),
    kicked: count('kicked'),
    unfinished: 0,
    wipes: m.get('wipes')?.value ?? 0,
    minutes: m.get('minutes')?.value ?? 0,
    stops: [...stops.values()].sort((a, b) => a.i - b.i),
  };
}

/**
 * An instance's completion score in the workshop's list (the owner, 2026-11-24: « a colored score for each dungeon representing their
 * completion, this way I can see which are good and which needs tweaking »): the share of its runs cleared, from its newest result,
 * a « Simulate » run of the workshop (`sim`, maybe of an edited route) or main's routes block (`main`).
 */
export interface Score {
  source: 'sim' | 'main';
  /** When the runs were played (main: the snapshot's date). */
  at: string;
  /** A workshop run of the route being edited, not the world's. */
  edited: boolean;
  /** Main's version, for a `main` score. */
  version?: string;
  done: number;
  runs: number;
  /** Wipes a run. */
  wipes: number;
}

/** Every instance's score: its newest workshop run when it is newer than main's routes run, else main's; an instance played by neither has none. */
export function scoresOf(file: string, dir: string): Record<string, Score> {
  const out: Record<string, Score> = {};
  const mainFile = mainRoutesFile(dir);
  if (mainFile) {
    const snap = JSON.parse(readFileSync(mainFile, 'utf8')) as Snapshot;
    const ids = new Set((snap.blocks.find((b) => b.id === 'routes')?.metrics ?? []).flatMap((x) => /^routes\.(.+)\.cleared$/.exec(x.key)?.[1] ?? []));
    for (const id of ids) {
      const r = fromRoutesBlock(snap, id);
      if (r) out[id] = { source: 'main', at: snap.meta.date, edited: false, version: normalizeVersion(snap.meta.version) ?? snap.meta.version, done: r.done, runs: r.runs, wipes: r.wipes };
    }
  }
  for (const [id, runs] of Object.entries(read(file))) {
    const e = runs[0];
    if (!e || (out[id] && out[id].at >= e.at)) continue;
    out[id] = { source: 'sim', at: e.at, edited: e.edited, done: e.result.done, runs: e.result.runs, wipes: e.result.wipes };
  }
  return out;
}

/** Main's run of `id` from the newest routes base in `dir`; null when there is none, or it lacks the instance. */
export function mainRun(dir: string, id: string): MainRun | null {
  const file = mainRoutesFile(dir);
  if (!file) return null;
  const snap = JSON.parse(readFileSync(file, 'utf8')) as Snapshot;
  const result = fromRoutesBlock(snap, id);
  return result ? { version: normalizeVersion(snap.meta.version) ?? snap.meta.version, sha: snap.meta.git.sha, date: snap.meta.date, result } : null;
}
