import type { Content, ZoneDef } from '../../content/types.ts';
import type { ZoneSpawnDown } from '../../sim/spawn-state.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj, list } from './shared.ts';

/* The zones' spawn points still down (#499): the monsters and nodes killed or gathered, and the pools' standing members. */

const MAX_MS = 24 * 3_600_000;
const MAX_ENTRIES = 2000;

const points = (rows: readonly (readonly number[])[] | undefined): number => (rows ?? []).reduce((s, r) => s + Math.max(0, Math.floor((r.length - 5) / 2)), 0);

const whole = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min ? Math.min(max, Math.round(v)) : null);

/** One zone's entries: indexes whole, ≥ 0 and below `mobs` / `nodes` when the zone is known; the ms left whole in [1, 24 h]; a point once. */
function zoneDown(raw: unknown, zd: ZoneDef | undefined): ZoneSpawnDown | null {
  if (!isObj(raw)) return null;
  const nMobs = zd ? points(zd.spawns?.mobs) : Infinity;
  const nNodes = zd ? points(zd.spawns?.nodes) : Infinity;
  const nChests = zd ? points(zd.spawns?.chests) : Infinity;
  const out: ZoneSpawnDown = {};
  let left = MAX_ENTRIES;
  const seen = new Set<number>();
  const m: Array<[number, number, number]> = [];
  for (const e of list(raw.m)) {
    if (left <= 0 || !Array.isArray(e)) continue;
    const i = whole(e[0], 0, Infinity);
    const ms = whole(e[1], 1, MAX_MS);
    const alt = whole(e[2], 0, 1e6) ?? 0;
    if (i === null || ms === null || i >= nMobs || seen.has(i)) continue;
    seen.add(i);
    m.push([i, ms, alt]);
    left--;
  }
  const seenN = new Set<number>();
  const n: Array<[number, number]> = [];
  for (const e of list(raw.n)) {
    if (left <= 0 || !Array.isArray(e)) continue;
    const i = whole(e[0], 0, Infinity);
    const ms = whole(e[1], 1, MAX_MS);
    if (i === null || ms === null || i >= nNodes || seenN.has(i)) continue;
    seenN.add(i);
    n.push([i, ms]);
    left--;
  }
  const seenC = new Set<number>();
  const c: Array<[number, number, number]> = [];
  for (const e of list(raw.c)) {
    if (left <= 0 || !Array.isArray(e)) continue;
    const i = whole(e[0], 0, Infinity);
    const ms = whole(e[1], 1, MAX_MS);
    const alt = whole(e[2], 0, 1e6) ?? 0;
    if (i === null || ms === null || i >= nChests || seenC.has(i)) continue;
    seenC.add(i);
    c.push([i, ms, alt]);
    left--;
  }
  const pools: Record<string, number[]> = {};
  if (isObj(raw.p)) {
    const nPools = zd ? (zd.spawns?.pools?.length ?? 0) : Infinity;
    for (const [k, v] of Object.entries(raw.p)) {
      const pi = whole(Number(k), 0, Infinity);
      if (left <= 0 || pi === null || pi >= nPools || String(pi) !== k) continue;
      const ids = [...new Set(list(v).map((x) => whole(x, 0, Infinity)).filter((x): x is number => x !== null && x < nMobs + nNodes + nChests))].slice(0, left);
      left -= ids.length;
      pools[k] = ids;
    }
  }
  if (m.length) out.m = m;
  if (n.length) out.n = n;
  if (c.length) out.c = c;
  if (Object.keys(pools).length) out.p = pools;
  return out.m || out.n || out.c || out.p ? out : null;
}

/** `spawnDown`: the zones with something down; the content's own zones when it is given; missing or bad: nothing down. */
export function spawnFields(o: Record<string, unknown>, content?: Content): Pick<SaveV4, 'spawnDown'> {
  const out: Record<string, ZoneSpawnDown> = {};
  if (!isObj(o.spawnDown)) return { spawnDown: out };
  for (const [id, raw] of Object.entries(o.spawnDown).slice(0, 500)) {
    const zd = content?.zones.find((z) => z.id === id);
    if (content && !zd) continue;
    const z = zoneDown(raw, zd);
    if (z) out[id] = z;
  }
  return { spawnDown: out };
}

export const sanitizeSpawns = ({ o, content }: Ctx): Pick<SaveV4, 'spawnDown'> => spawnFields(o, content);
