import { tr } from '../i18n/index.ts';
import type { DungeonLayout, FloorPoint, LayoutFloor, LayoutNode } from './types.ts';
import { LAYOUT_H, LAYOUT_W } from './types.ts';

/*
 * A dungeon's or raid's route and packs, authored by hand in the workshop's Dungeons tab (issue #231, tools/import-cmangos/
 * routes.json). Pure, so the importer, the workshop's save and the tab's live editor share it.
 *
 * An instance's entry is its route as points on the layout's floors (`RoutePoint`): the start, each boss (by creature
 * entry, in the order the group fights them), the steps between them and the end chest. The walk is the straight lines
 * between the points. A step pulls the wing's fighters (elite or not: the importer's `trash`) standing within a radius of its point on its floor: the
 * instance's radius (`assist`, the import's `dungeonMap.assist` when missing) or the step's own, minus the step's `drop`
 * guids, plus its `add` guids (a spawn from anywhere, taken from any other step). A spawn two steps reach is the earlier
 * one's. A step with none is a bend of the walk; trash no step reaches is not fought. The steps after the last boss are
 * bends too (nothing is fought between the last boss and the chest). A boss point takes the same monster fields: its `add` guids are
 * the monsters that fight beside it (its adds), its radius is 0 yd unless set (no radius pull: linked and clicked adds only), and an
 * earlier point in the route keeps a monster like it does for steps. A floor change is a **stair**, a point of its own: its exit
 * on its floor and its arrival on the other (`to`); two consecutive points on two floors with no stair between are refused.
 */

/** A world box [x0, y0, z0, x1, y1, z1] (a floor's picture), as the dungeon maps give it. */
export type Region = [number, number, number, number, number, number];

export interface RoutePoint extends FloorPoint {
  k: 'start' | 'boss' | 'step' | 'chest' | 'stair';
  /** A stair's arrival, on another floor than its exit (the point's own x, y, f). */
  to?: FloorPoint;
  /** A boss's creature entry. */
  entry?: number;
  /** A step's own radius in yards, instead of the instance's (a boss's: 0 unless set). */
  assist?: number;
  /** Spawns (`creature.guid`) a step takes though out of its reach (or reached by an earlier step), and spawns it leaves alone. */
  add?: number[];
  drop?: number[];
}

/** One instance's authored route. */
export interface RouteEntry {
  assist?: number;
  route: RoutePoint[];
  graveyard: FloorPoint;
}

/** routes.json: the entries by dungeon or raid id. */
export type RouteEntries = Record<string, RouteEntry>;

/** A fighter of the wing the steps may pull: its spawn in the world's yards and its floor of the layout (an index into `floors`). */
export interface TrashSpawn {
  guid: number;
  entry: number;
  share: number;
  wx: number;
  wy: number;
  f: number;
  /** A real patroller (issue #37): it joins fights from its path (sim/run.ts) and no step pulls it, by radius or by `add`. */
  patrol?: true;
}

/** The world yards under a point of a floor's frame: the inverse of the importer's `onPicture` (tools/dungeon-maps/floors.ts). */
export function frameToWorld(region: Region, x: number, y: number): { x: number; y: number } {
  const [x0, y0, , x1, y1] = region;
  return { x: x1 - (y / LAYOUT_H) * (x1 - x0), y: y1 - (x / LAYOUT_W) * (y1 - y0) };
}

/** What the steps pull: each step's spawns (by route index), who owns each spawn and the spawns left out. */
export interface StepPacks {
  per: Map<number, number[]>;
  owner: Map<number, number>;
  left: number[];
}

/** The route index of the last boss, -1 without one. */
/** The floor the route is on after point `p` (a stair's arrival, else its own). */
export const floorAfter = (p: RoutePoint): number => (p.k === 'stair' && p.to ? p.to.f : p.f);

export const lastBossAt = (route: readonly RoutePoint[]): number => route.map((p) => p.k).lastIndexOf('boss');

export function stepPacks(entry: RouteEntry, trash: readonly TrashSpawn[], regions: readonly Region[], assist: number): StepPacks {
  const route = entry.route;
  const last = lastBossAt(route);
  const byGuid = new Map(trash.map((t) => [t.guid, t] as const));
  const owner = new Map<number, number>();
  const claims = (p: RoutePoint, i: number) => (p.k === 'step' || p.k === 'boss') && i <= last;
  route.forEach((p, i) => {
    if (!claims(p, i)) return;
    for (const g of p.add ?? []) if (byGuid.has(g) && !byGuid.get(g)!.patrol && !(p.drop ?? []).includes(g)) owner.set(g, i);
  });
  route.forEach((p, i) => {
    if (!claims(p, i)) return;
    const region = regions[p.f];
    if (!region) return;
    const at = frameToWorld(region, p.x, p.y);
    const r = p.assist ?? (p.k === 'boss' ? 0 : assist);
    if (r <= 0) return;
    const dropped = new Set(p.drop ?? []);
    for (const t of trash) {
      if (t.patrol || owner.has(t.guid) || t.f !== p.f || dropped.has(t.guid)) continue;
      if (Math.hypot(t.wx - at.x, t.wy - at.y) <= r) owner.set(t.guid, i);
    }
  });
  const per = new Map<number, number[]>();
  for (const [g, i] of owner) per.set(i, [...(per.get(i) ?? []), g]);
  for (const list of per.values()) list.sort((a, b) => a - b);
  return { per, owner, left: trash.filter((t) => !t.patrol && !owner.has(t.guid)).map((t) => t.guid) };
}

/** A pack's monsters by kind as the importer counts them: n = the spawns' shares summed (at least 1), split by largest remainder. */
export function packKinds(pts: ReadonlyArray<{ entry: number; share: number }>): { n: number; kinds: Array<{ entry: number; n: number }> } {
  const by = new Map<number, number>();
  for (const p of pts) by.set(p.entry, (by.get(p.entry) ?? 0) + p.share);
  const w = pts.reduce((s, p) => s + p.share, 0) || 1;
  const n = Math.max(1, Math.round(w));
  const kinds = [...by].sort((a, b) => a[0] - b[0]).map(([e, sh]) => ({ e, q: (n * sh) / w }));
  const count = new Map(kinds.map((k) => [k.e, Math.floor(k.q + 1e-9)]));
  let left = n - [...count.values()].reduce((a, b) => a + b, 0);
  for (const k of [...kinds].sort((a, b) => b.q - Math.floor(b.q) - (a.q - Math.floor(a.q)) || a.e - b.e)) {
    if (left <= 0) break;
    count.set(k.e, count.get(k.e)! + 1);
    left--;
  }
  return { n, kinds: [...count].map(([entry, k]) => ({ entry, n: k })) };
}

/** A pack's commonest creature (by share; ties to the lower entry): it names the pack. */
export function packLead(pts: ReadonlyArray<{ entry: number; share: number }>): number {
  const by = new Map<number, number>();
  for (const p of pts) by.set(p.entry, (by.get(p.entry) ?? 0) + p.share);
  return [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
}

/** The problems of an entry for an instance whose bosses are `bosses` (creature entries), on `floors` floors, over the trash `guids`. */
export function checkEntry(entry: RouteEntry, bosses: readonly number[], floors: number, guids: ReadonlySet<number>): string[] {
  const out: string[] = [];
  const r = entry.route;
  if (!Array.isArray(r) || r.length < 3) return [tr('the route needs a start, its bosses and the chest')];
  const inFrame = (p: { x: number; y: number }) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= LAYOUT_W && p.y >= 0 && p.y <= LAYOUT_H;
  r.forEach((p, i) => {
    if (!inFrame(p)) out.push(`point ${i + 1} is off the map`);
    if (!Number.isInteger(p.f) || p.f < 0 || p.f >= floors) out.push(`point ${i + 1} is on floor ${p.f}, the layout has ${floors}`);
    if (!['start', 'boss', 'step', 'chest', 'stair'].includes(p.k)) out.push(`point ${i + 1} is a "${String(p.k)}"`);
    if (p.assist !== undefined && !(p.assist >= (p.k === 'boss' ? 0 : 1) && p.assist <= 100)) out.push(`point ${i + 1}: radius ${p.assist} yd is not ${p.k === 'boss' ? 0 : 1} to 100`);
    for (const g of [...(p.add ?? []), ...(p.drop ?? [])]) if (!guids.has(g)) out.push(`point ${i + 1}: spawn ${g} is not a fighter of the wing`);
  });
  r.forEach((p, i) => {
    if (p.k === 'stair') {
      if (!p.to || !inFrame(p.to) || !Number.isInteger(p.to.f) || p.to.f < 0 || p.to.f >= floors) out.push(`stair at #${i + 1} has no arrival on the map`);
      else if (p.to.f === p.f) out.push(`stair at #${i + 1} has both ends on floor ${p.f}`);
    }
    const next = r[i + 1];
    if (next && floorAfter(p) !== next.f && Number.isInteger(next.f)) out.push(`a floor change needs a stair: between #${i + 1} and #${i + 2}`);
  });
  if (r[0].k !== 'start' || r.filter((p) => p.k === 'start').length !== 1) out.push(tr('the route must start at its only start'));
  if (r[r.length - 1].k !== 'chest' || r.filter((p) => p.k === 'chest').length !== 1) out.push(tr('the route must end at its only chest'));
  const have = r.filter((p) => p.k === 'boss').map((p) => p.entry);
  const miss = bosses.filter((b) => !have.includes(b));
  const extra = have.filter((b, i) => !bosses.includes(b as number) || have.indexOf(b) !== i);
  if (miss.length || extra.length) out.push(`the bosses must be the import's, each once (${bosses.join(', ')}): ${miss.length ? `missing ${miss.join(', ')}` : ''}${miss.length && extra.length ? '; ' : ''}${extra.length ? tr`unknown or twice ${extra.join(', ')}` : ''}`);
  if (entry.assist !== undefined && !(entry.assist >= 1 && entry.assist <= 100)) out.push(`the radius ${entry.assist} yd is not 1 to 100`);
  return out;
}

export interface Composed {
  layout: DungeonLayout;
  /** The layout node each route point starts at (a stair is two nodes), and the route point each node belongs to. */
  nodeOf: number[];
  pointOf: number[];
  /** The route index of each pack's step, in pack order (a pack's ref is its place here). */
  packAt: number[];
  /** The bosses' creature entries in play order (a boss's ref is its place here). */
  bosses: number[];
}

/** The layout an entry plays: its points as nodes (a step with monsters is a pack stop, one with none a corner), refs in route order. */
export function composeLayout(floors: LayoutFloor[], entry: RouteEntry, packs: StepPacks): Composed {
  const last = lastBossAt(entry.route);
  const packAt: number[] = [];
  const bosses: number[] = [];
  const route: LayoutNode[] = [];
  const nodeOf: number[] = [];
  const pointOf: number[] = [];
  const add = (i: number, n: LayoutNode) => {
    route.push(n);
    pointOf.push(i);
  };
  entry.route.forEach((p, i) => {
    nodeOf.push(route.length);
    const base = { x: p.x, y: p.y, f: p.f };
    if (p.k === 'start') add(i, { ...base, t: 'start' });
    else if (p.k === 'chest') add(i, { ...base, t: 'chest' });
    else if (p.k === 'boss') {
      bosses.push(p.entry ?? 0);
      add(i, { ...base, t: 'boss', ref: bosses.length - 1, ...(i === last ? { last: true } : {}) });
    } else if (p.k === 'stair' && p.to) {
      add(i, base);
      add(i, { x: p.to.x, y: p.to.y, f: p.to.f });
    } else if ((packs.per.get(i)?.length ?? 0) > 0) {
      packAt.push(i);
      add(i, { ...base, t: 'pack', ref: packAt.length - 1 });
    } else add(i, base);
  });
  return { layout: { floors, route, graveyard: entry.graveyard }, nodeOf, pointOf, packAt, bosses };
}
