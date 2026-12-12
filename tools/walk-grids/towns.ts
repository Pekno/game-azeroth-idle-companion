import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bit, WALK_CELL } from '../../src/content/walk-grids.ts';
import type { WalkGrids } from '../../src/content/types/walk.ts';
import type { ZoneDef } from '../../src/content/types.ts';
import { dumpFiles } from '../import-cmangos/inputs.ts';
import { readDump } from '../import-cmangos/sql.ts';
import { cellOf, components, inside, nearestCell } from './grid.ts';
import { MAPS, readTerrain, SWIM_DEPTH } from './terrain.ts';
import { isDeck, readPlacements, readWalkable, worldTris, WORLD_HALF, type Placement, type Tri } from './wmos.ts';

/*
 * The towns and buildings the grid lacks (issue #318, docs/content/walk-grids.md, « The towns »): the places of a zone that are not on the land the road reaches, and
 * the WMOs whose floors they stand on. `npm run walk-grids -- towns` writes the list (`local/walk-grid/towns.json`) from the last build; `--write` also writes
 * tools/walk-grids/ground-wmos.json, the placements the next build puts on the grid.
 *
 * A place is audited when it is a quest giver or ender, an inn, a flight master, a vendor or a graveyard. It is off the road's land when its cell is water, blocked, or
 * dry land (water a wall) the zone's main dry land does not reach. A floor is its proof when a triangle of a placed WMO's floors lies under the place in the plan and
 * its height is the place's own, the spawn's z in the dump within `STAND_Z` yards (a place with no spawn in the dump is held against the terrain's surface instead).
 */

/** How far a floor may be from the spawn's height for the place to stand on it, in yards. */
export const STAND_Z = 3;
/** A place that is blocked counts only when the nearest passable cell of the main land is farther than this (a stub shorter than that walks the same, whatever the model). */
export const STUB_YARDS = 25;

/** Models whose floors are not put on the grid although a place stands on them, and why: the floor is another level, or another zone's. */
export const NOT_GROUND: Array<{ part: string; why: string }> = [
  { part: 'undercity', why: 'the Undercity lies under Tirisfal Glades: its floors projected on the zone would join it to the surface everywhere along its outline, where the way in is the Ruins of Lordaeron' },
  { part: 'ogrimmar', why: 'Orgrimmar is in Durotar and an Azshara place on it is another zone\'s spot (an island of the report); the city would be put on Azshara\'s grid as a whole' },
];

export interface TownPlace {
  zone: string;
  zoneName: string;
  kind: 'giver' | 'ender' | 'inns' | 'flights' | 'vendors' | 'graveyards';
  what: string;
  x: number;
  y: number;
  state: 'water' | 'blocked' | 'pocket';
  /** Yards to the nearest passable cell of the main dry land. */
  dist: number;
  /** Cells of the dry land it stands on (`pocket`). */
  pocketCells: number;
  /** The WMOs placed over it (the footprint), by file. */
  wmos: string[];
  /** The spawn's heights in the dump. */
  z: number[];
  /** The placements whose floors it stands on. */
  floors: Array<{ file: string; uid: number; dz: number }>;
}

/** The heights of the dump's creature and gameobject spawns, by `map:x,y` rounded to the yard. */
export async function spawnHeights(dir: string): Promise<Map<string, number[]>> {
  return (await spawnTables(dir)).heights;
}

/** A spawn of the dump: where it stands (x, y), at what height, and the names of what spawns there (a creature's or an object's; an empty list when the dump names none). */
export type SpawnPoint = [number, number, number, string[]];

/**
 * The dump's spawns: `heights` as `spawnHeights`, and `points` per map in 64-yard buckets (`bucketKey`), for the places that are the centre of a cluster of spawns
 * (a pack, a node's cluster, a quest's goal) and so stand on no spawn of their own.
 */
export async function spawnTables(dir: string): Promise<{ heights: Map<string, number[]>; points: Map<string, SpawnPoint[]> }> {
  const dump = await readDump(dumpFiles(dir), new Set(['creature', 'gameobject', 'creature_template', 'gameobject_template', 'creature_spawn_entry']));
  const heights = new Map<string, number[]>();
  const points = new Map<string, SpawnPoint[]>();
  const cols = (t: { columns: string[] }): Record<string, number> => Object.fromEntries(t.columns.map((c, i) => [c.toLowerCase(), i]));
  const table = (name: string) => {
    const t = dump.tables.get(name);
    if (!t) throw new Error(`The dump has no ${name} table`);
    return { t, m: cols(t) };
  };
  const names = { creature: new Map<number, string>(), gameobject: new Map<number, string>() };
  for (const kind of ['creature', 'gameobject'] as const) {
    const { t, m } = table(`${kind}_template`);
    for (const r of t.rows) names[kind].set(Number(r[m.entry]), String(r[m.name]));
  }
  const entriesOf = new Map<number, number[]>();
  {
    const { t, m } = table('creature_spawn_entry');
    for (const r of t.rows) (entriesOf.get(Number(r[m.guid])) ?? entriesOf.set(Number(r[m.guid]), []).get(Number(r[m.guid]))!).push(Number(r[m.entry]));
  }
  for (const kind of ['creature', 'gameobject'] as const) {
    const { t, m } = table(kind);
    for (const r of t.rows) {
      const x = Number(r[m.position_x]);
      const y = Number(r[m.position_y]);
      const z = Number(r[m.position_z]);
      const key = `${Number(r[m.map])}:${Math.round(x)},${Math.round(y)}`;
      (heights.get(key) ?? heights.set(key, []).get(key)!).push(z);
      const ids = Number(r[m.id]) ? [Number(r[m.id])] : kind === 'creature' ? (entriesOf.get(Number(r[m.guid])) ?? []) : [];
      const named = ids.map((id) => names[kind].get(id)).filter((n): n is string => n !== undefined);
      const b = bucketKey(Number(r[m.map]), x, y);
      (points.get(b) ?? points.set(b, []).get(b)!).push([x, y, z, named]);
    }
  }
  return { heights, points };
}

const BUCKET = 64;
const bucketKey = (map: number, x: number, y: number): string => `${map}:${Math.floor(x / BUCKET)},${Math.floor(y / BUCKET)}`;

/** The spawn nearest (x, y) within `radius` yards (of the creature or object named `name` when given), or null. */
export function nearestSpawn(points: ReadonlyMap<string, SpawnPoint[]>, map: number, x: number, y: number, radius: number, name?: string): SpawnPoint | null {
  let best: SpawnPoint | null = null;
  let bestD = radius * radius;
  for (let bx = Math.floor((x - radius) / BUCKET); bx <= Math.floor((x + radius) / BUCKET); bx++) {
    for (let by = Math.floor((y - radius) / BUCKET); by <= Math.floor((y + radius) / BUCKET); by++) {
      for (const s of points.get(`${map}:${bx},${by}`) ?? []) {
        if (name !== undefined && !s[3].includes(name)) continue;
        const d = (s[0] - x) ** 2 + (s[1] - y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
    }
  }
  return best;
}

/** The height of a triangle's plane at (x, y) when (x, y) is on it, else null. */
function planeAt(t: Tri, x: number, y: number): number | null {
  const [ax, ay, ah, bx, by, bh, cx, cy, ch] = t;
  const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(d) < 1e-9) return null;
  const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
  const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
  const w = 1 - u - v;
  return u < -0.01 || v < -0.01 || w < -0.01 ? null : ah * u + bh * v + ch * w;
}

/** The footprint of each placed WMO in the plan: the placement's box (`lower` and `upper`, in the tile's axes: the world's x is `WORLD_HALF - z`, its y `WORLD_HALF - x`). */
const footprints = (placed: Placement[]): Array<{ file: string; uid: number; x0: number; x1: number; y0: number; y1: number }> =>
  placed.map((p) => {
    const { lower, upper } = p as unknown as { lower: number[]; upper: number[] };
    return { file: p.file, uid: p.uid, x0: WORLD_HALF - upper[2], x1: WORLD_HALF - lower[2], y0: WORLD_HALF - upper[0], y1: WORLD_HALF - lower[0] };
  });

/** The places off the main land of each zone in `grids`, with the WMOs over them; the floors are looked at only for the WMOs whose floors were fetched (`missing` lists the others). */
export function townsEvidence(zones: ZoneDef[], grids: WalkGrids, terrainDir: string, heights: Map<string, number[]>): { rows: TownPlace[]; missing: string[] } {
  const placed = readPlacements(terrainDir);
  if (!placed) throw new Error('no wmos.json: npm run walk-grids -- export');
  const foot: Record<string, ReturnType<typeof footprints>> = {};
  const triCache = new Map<string, Array<{ uid: number; tris: Tri[] }> | null>();
  const missing = new Set<string>();
  const trisOf = (map: string, file: string): Array<{ uid: number; tris: Tri[] }> | null => {
    const key = `${map}|${file}`;
    if (triCache.has(key)) return triCache.get(key)!;
    const w = readWalkable(terrainDir, file.toLowerCase());
    let out: Array<{ uid: number; tris: Tri[] }> | null = null;
    if (w) out = placed[map].filter((p) => p.file.toLowerCase() === file.toLowerCase()).map((p) => ({ uid: p.uid, tris: worldTris(p, w) }));
    else missing.add(file.toLowerCase());
    triCache.set(key, out);
    return out;
  };
  const rows: TownPlace[] = [];
  for (const z of zones) {
    const g = grids[z.id];
    if (!z.extent || !g) continue;
    const map = MAPS[z.extent.map];
    const fp = (foot[map] ??= footprints(placed[map]));
    const f = { rows: g.rows, cols: g.cols, x0: g.x0, y0: g.y0 };
    const n = g.rows * g.cols;
    const land = new Uint8Array(n);
    const pass = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      pass[k] = bit(g.pass, k);
      land[k] = pass[k] && !bit(g.water, k) ? 1 : 0;
    }
    const { lab, sizes } = components(f, land);
    type Item = { x: number; y: number; kind: TownPlace['kind']; what: string };
    const items: Item[] = [];
    const own = (list: unknown, kind: Item['kind'], what: string): void => {
      for (const p of (list ?? []) as Array<{ zone?: string; map?: number; at: number[][] }>) if (p.zone === undefined && p.map === undefined) for (const s of p.at) items.push({ x: s[0], y: s[1], kind, what });
    };
    for (const q of z.quests) {
      own((q as unknown as { at?: { giver?: unknown } }).at?.giver, 'giver', q.name);
      own((q as unknown as { at?: { ender?: unknown } }).at?.ender, 'ender', q.name);
    }
    for (const k of ['inns', 'flights', 'vendors', 'graveyards'] as const) for (const l of z.places?.[k] ?? []) items.push({ x: l.at[0], y: l.at[1], kind: k, what: l.name });
    const cell = items.map((it) => {
      const [r, c] = cellOf(f, it.x, it.y);
      return inside(f, r, c) ? r * g.cols + c : -1;
    });
    const votes = new Map<number, number>();
    items.forEach((_, i) => {
      if (cell[i] >= 0 && land[cell[i]]) votes.set(lab[cell[i]], (votes.get(lab[cell[i]]) ?? 0) + 1);
    });
    const main = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    items.forEach((it, i) => {
      const k = cell[i];
      if (k < 0) return;
      if (land[k] && lab[k] === main) return;
      const state: TownPlace['state'] = !pass[k] ? 'blocked' : !land[k] ? 'water' : 'pocket';
      const [r, c] = cellOf(f, it.x, it.y);
      const near = nearestCell(f, (q) => land[q] === 1 && lab[q] === main, r, c, 120);
      const dist = near ? Math.round(Math.sqrt(near.d2) * WALK_CELL) : -1;
      const over = fp.filter((b) => it.x >= b.x0 && it.x <= b.x1 && it.y >= b.y0 && it.y <= b.y1);
      const zs = heights.get(`${z.extent!.map}:${Math.round(it.x)},${Math.round(it.y)}`) ?? [];
      const floors: TownPlace['floors'] = [];
      let surface: number | null = null;
      for (const b of over) {
        const list = trisOf(map, b.file)?.find((q) => q.uid === b.uid);
        if (!list) continue;
        let best: number | null = null;
        for (const t of list.tris) {
          const h = planeAt(t, it.x, it.y);
          if (h === null) continue;
          if (surface === null) surface = readTerrain(terrainDir, map, [it.x - 3, it.y - 3, it.x + 3, it.y + 3]).surface[0] ?? 0;
          const dz = zs.length ? zs.map((q) => h - q).sort((a, b2) => Math.abs(a) - Math.abs(b2))[0] : h - surface;
          // A floor is stood on at the spawn's height; one under the water by more than the wading depth is a diver's (a wreck on the bed), not a walker's.
          const stands = (zs.length ? Math.abs(dz) <= STAND_Z : dz >= -SWIM_DEPTH && dz <= 8) && (state !== 'water' || h >= surface - SWIM_DEPTH);
          if (stands && (best === null || Math.abs(dz) < Math.abs(best))) best = dz;
        }
        if (best !== null) floors.push({ file: b.file.toLowerCase(), uid: b.uid, dz: Math.round(best * 10) / 10 });
      }
      rows.push({ zone: z.id, zoneName: z.name, kind: it.kind, what: it.what, x: Math.round(it.x), y: Math.round(it.y), state, dist, pocketCells: state === 'pocket' ? sizes[lab[k]] : 0, wmos: [...new Set(over.map((b) => b.file.toLowerCase()))], z: zs, floors });
    });
  }
  return { rows, missing: [...missing].sort() };
}

/** The placements the rows prove are ground: a place off the road's land (water, a pocket, or blocked and farther than `STUB_YARDS` from it) stands on their floors; a model that is already a deck or in `NOT_GROUND` is left out. */
export function groundPlacements(rows: readonly TownPlace[]): Record<string, { file: string; why: string; hand?: boolean }> {
  const by = new Map<number, { file: string; places: Set<string>; zones: Set<string>; states: Record<string, number>; example: string }>();
  for (const p of rows) {
    if (!(p.state === 'water' || p.state === 'pocket' || p.dist > STUB_YARDS)) continue;
    for (const f of p.floors) {
      if (isDeck(f.file) || NOT_GROUND.some((n) => f.file.includes(n.part))) continue;
      const e = by.get(f.uid) ?? { file: f.file, places: new Set(), zones: new Set(), states: {}, example: `${p.what} (${p.kind}, ${p.zoneName}, ${p.x}, ${p.y}, ${p.state})` };
      e.places.add(`${p.what}|${p.x}|${p.y}`);
      e.zones.add(p.zoneName);
      e.states[p.state] = (e.states[p.state] ?? 0) + 1;
      by.set(f.uid, e);
    }
  }
  const out: Record<string, { file: string; why: string; hand?: boolean }> = {};
  for (const [uid, e] of [...by].sort((a, b) => a[1].file.localeCompare(b[1].file) || a[0] - b[0])) {
    out[uid] = { file: e.file, why: `${e.places.size} places of ${[...e.zones].join(', ')} stand on its floor at their spawn's height (z within ${STAND_Z} yards) while the grid had them off the road's dry land (${Object.entries(e.states).map(([k, v]) => `${v} ${k}`).join(', ')}); e.g. ${e.example}` };
  }
  return out;
}

/**
 * The list `towns --write` writes: the placements the rows prove, and the entries written by hand (`hand`: a floor the client's data proves another way than a place off the road's
 * land, each with its `why`: Auberdine's inn, Ratchet's dock) that the file already holds, in the list's order (the model's file, then the placement).
 */
export function withHandEntries<E extends { file: string; hand?: boolean }>(ground: Record<string, E>, existing: Record<string, E>): Record<string, E> {
  const kept = Object.entries(existing).filter(([, e]) => e.hand);
  return Object.fromEntries(Object.entries({ ...ground, ...Object.fromEntries(kept) }).sort((a, b) => a[1].file.localeCompare(b[1].file) || Number(a[0]) - Number(b[0])));
}

export function writeTowns(file: string, rows: TownPlace[], ground: Record<string, unknown>): void {
  writeFileSync(file, JSON.stringify({ places: rows, ground }, null, 1));
}

export const groundFile = (root: string): string => join(root, 'tools/walk-grids/ground-wmos.json');
