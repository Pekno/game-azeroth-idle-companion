import { campsOf, CAMP_RADIUS, clusterSpots, MAX_CAMPS } from '../../src/content/camps.ts';
import type { Landmark, Place, QuestAt, QuestDef, QuestGoal, Spot, ZoneDef, ZoneExtent } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import { areaAt } from '../walk-grids/areas.ts';
import type { Cols } from './cols.ts';
import { poolsOf, writeGrid, type GridPoint } from './spawn-grid.ts';
import { LootChances } from './quests.ts';
import type { Value } from './sql.ts';

/*
 * Where the quests happen (issue #284, the second sub-issue of #24): the positions the dump holds for each quest's giver, ender and objectives, and
 * for each zone's innkeepers, flight masters, food and drink vendors and resource nodes, written into the world in yards (types/places.ts).
 * Nothing in the sim reads them yet. The rules for what the dump does not give are in docs/content/quest-places.md; the importer's
 * diagnostics are `quest-places.txt` (the counts) and `quest-places-missing.txt` (one line per quest or objective with no spot, and why).
 *
 * Pure: called by build.ts with what the build already holds (the labelled spawn points, the tables), and the two client tables below.
 */

/** The rules' knobs (config.json `positions`, with their reasons; the clustering's two numbers are `CAMP_RADIUS` and `MAX_CAMPS` of content/camps.ts). */
export interface PlacesConfig {
  /** Node places nobody can walk to (config.json `positions.noWay`, #317): the matching cluster of the node is dropped; an entry that matches nothing is an error. */
  noWay?: Array<{ zone: number; node: string; at: readonly [number, number]; tolerance?: number; why: string }>;
  /** Copies filed under the wrong zone (config.json `positions.strays`, #317): the places of these creatures under `zone` are dropped, the terrain proving they stand in `of`. */
  strays?: StrayConfig[];
}

export interface StrayConfig {
  zone: number;
  /** An AreaTable id: the zone (a world zone, for a monster) or the town the copies really stand in. */
  of: number;
  monsters?: number[];
  npcs?: number[];
  /** Resource nodes (the template entry of `node:<entry>@<zone>`): only the places the terrain puts in `of` are dropped, the zone's own stay. */
  nodes?: number[];
  why: string;
}

/** A spawn point as the build keeps it (build.ts `Spawn`): its possible entries, the map, the position and the importer's own zone label. */
export interface PlaceSpawn {
  map: number;
  x: number;
  y: number;
  zone: number | null;
  entries: ReadonlyArray<readonly [number, number]>;
  /** The dump's respawn timer, minimum and maximum, in seconds (the grid of spawn points keeps both). */
  respawnRange?: readonly [number, number];
  /** The pool it belongs to (`pool:<pool_template entry>` or `group:<spawn group id>`), none when it is in no pool. */
  pool?: string | null;
}

/** The pools of the dump: how many of a pool's members are up at once (`limit`, 0 for no limit) and its mother pool. */
export interface PoolBook {
  limit: (pool: string) => number;
  parent: (pool: string) => string | null;
}

export interface PlacesInput {
  /** The pools the spawn points name. */
  pools: PoolBook;
  cfg: PlacesConfig;
  /** The world's zones, with their final quests, goals and nodes: positions are written into them. */
  zones: ZoneDef[];
  /** UiMapAssignment.csv and AreaTrigger.csv (the client's tables). */
  uiMapAssignments: ClientTable;
  areaTriggers: ClientTable;
  /** The client's terrain: the AreaTable ids a point stands in, its own area first and then its parents (empty where the client has no tile). Read only by `positions.strays`. */
  areaChain?: AreaChain;
  /** FactionTemplate.csv: which side may use a creature (FactionGroup / FriendGroup bits 2 Alliance, 4 Horde). */
  factions: ClientTable;
  T: (name: string) => Cols;
  ct: Cols;
  it: Cols;
  got: Cols;
  /** Every creature spawn point of the kept maps (event-only points are not in it), labelled by zone. */
  creatures: readonly PlaceSpawn[];
  /** The spawn points (event-only points left out, labelled by zone) of the game objects with these entries: asked once, for the quests' relations and goals, the nodes and the chests that drop a quest's item. */
  objectSpawnsOf: (entries: ReadonlySet<number>) => PlaceSpawn[];
  /** Each node of the world (`node:<entry>@<zone>`) → every template entry that was merged into it. */
  nodeEntries: ReadonlyMap<string, readonly number[]>;
  /** Loot rows that never drop whatever the world keeps (holiday rows, conditions never met). */
  seasonal: ReadonlySet<number>;
  nameOf: (creatureEntry: number) => string;
  /** Whether a vendor sells food or drink (an item of the innkeepers' supply categories). */
  sellsSupplies: (creatureEntry: number) => boolean;
}

/** What the pass counted, for the diagnostics. */
export interface PlacesReport {
  zones: number;
  /** The zone labels of the creature spawns the pass kept as they are, moved to the zone whose box holds them, or found in no zone's box. */
  spawns: { total: number; kept: number; moved: number; outside: number };
  /** Spawn points read for the spots, and the clusters they became. */
  points: number;
  spots: number;
  landmarks: { inns: number; flights: number; vendors: number; graveyards: number };
  /** Graveyards the dump links to a zone but that stand on another continent than the zone's picture (left out). */
  graveyardsOffMap: number;
  nodes: { total: number; placed: number; spots: number };
  /** The zones' ordinary monsters (`ZoneDef.mobs`): how many have spots, how many have none (no spawn point inside the zone's box), and the spots they became. */
  mobs: { total: number; placed: number; spots: number; unplaced: string[] };
  /** The spawn grid written into the zones (`ZoneDef.spawns`): points, the sets of alternatives, the pools of the zones' tables, and how many pools of the dump stand in more than one zone's table. */
  grid: { mobPoints: number; nodePoints: number; sets: number; pools: number; sharedPools: number };
  quests: Record<'alliance' | 'horde', SideTally>;
  /** `quest-places.txt`'s lines and `quest-places-missing.txt`'s. */
  summary: string[];
  missing: string[];
}

export interface SideTally {
  quests: number;
  /** Giver, ender and every objective that needs a spot have one / some have / none has (an item-started quest's drop counts as a giver spot). */
  complete: number;
  some: number;
  none: number;
  giver: Record<string, number>;
  ender: Record<string, number>;
  goals: Record<string, number>;
}

type Pt = readonly [number, number];

/* ---------- the zones' extents ---------- */

/** Each zone's picture box (UiMapAssignment: the area's whole-map row, `Region` = minX, minY, minZ, maxX, maxY, maxZ in yards). One row per zone, or an error. */
export function zoneExtents(table: ClientTable, zones: readonly number[]): Map<number, ZoneExtent> {
  for (const c of ['Region', 'MapID', 'AreaID', 'WMOGroupID']) if (!table.columns.includes(c)) throw new Error(`UiMapAssignment.csv has no ${c} column`);
  const out = new Map<number, ZoneExtent>();
  for (const z of zones) {
    const rows = table.rows.filter((r) => Number(r.AreaID) === z && Number(r.WMOGroupID) === 0);
    if (rows.length !== 1) throw new Error(`places: zone ${z} has ${rows.length} whole-area rows in UiMapAssignment.csv, one is needed`);
    const g = rows[0].Region.split(',').map(Number);
    if (g.length !== 6 || g.some((n) => !Number.isFinite(n))) throw new Error(`places: zone ${z}'s UiMapAssignment Region is not six numbers`);
    const [minX, minY, , maxX, maxY] = g;
    if (!(minX < maxX && minY < maxY)) throw new Error(`places: zone ${z}'s box is empty (${rows[0].Region})`);
    out.set(z, { map: Number(rows[0].MapID), box: [Math.round(minX), Math.round(minY), Math.round(maxX), Math.round(maxY)] });
  }
  return out;
}

const GRID = 150;

/**
 * The zone a point is in: the world zones whose box holds it; the importer's own label when it is one of them (it wins a tie of boxes: a capital's
 * street lies in its neighbour's box); else the zone of the nearest labelled spawn among them; none when no zone's box holds it.
 */
export class ZoneLocator {
  private near = new Map<string, Array<{ x: number; y: number; zone: number }>>();
  private extents: ReadonlyMap<number, ZoneExtent>;
  constructor(extents: ReadonlyMap<number, ZoneExtent>, labelled: readonly PlaceSpawn[]) {
    this.extents = extents;
    for (const s of labelled) {
      if (s.zone === null || !this.holds(s.zone, s.map, s.x, s.y)) continue;
      const k = `${s.map}:${Math.floor(s.x / GRID)}:${Math.floor(s.y / GRID)}`;
      const list = this.near.get(k) ?? [];
      list.push({ x: s.x, y: s.y, zone: s.zone });
      this.near.set(k, list);
    }
  }

  private holds(zone: number, map: number, x: number, y: number): boolean {
    const e = this.extents.get(zone);
    return !!e && e.map === map && x >= e.box[0] && x <= e.box[2] && y >= e.box[1] && y <= e.box[3];
  }

  of(map: number, x: number, y: number, label: number | null = null): number | null {
    const cand: number[] = [];
    for (const z of this.extents.keys()) if (this.holds(z, map, x, y)) cand.push(z);
    if (cand.length <= 1) return cand[0] ?? null;
    if (label !== null && cand.includes(label)) return label;
    const gx = Math.floor(x / GRID);
    const gy = Math.floor(y / GRID);
    let best: [number, number] | null = null;
    for (let r = 0; r <= 12 && !best; r++) {
      for (let i = gx - r; i <= gx + r; i++) {
        for (let j = gy - r; j <= gy + r; j++) {
          if (Math.max(Math.abs(i - gx), Math.abs(j - gy)) !== r) continue;
          for (const q of this.near.get(`${map}:${i}:${j}`) ?? []) {
            if (!cand.includes(q.zone)) continue;
            const d = Math.hypot(q.x - x, q.y - y);
            if (!best || d < best[1]) best = [q.zone, d];
          }
        }
      }
    }
    return best ? best[0] : cand[0];
  }
}

/* ---------- the clusters ---------- */

/**
 * The node places nobody can walk to (config.json `positions.noWay`, #317): the cluster of `node` in zone `zone` whose centre is within `tolerance` yards (default 2) of `at`
 * is dropped, the other clusters are untouched. `used` collects the entries that dropped something.
 */
export function dropNoWay(spots: Spot[], zone: number, node: string, noWay: PlacesConfig['noWay'], used: Set<number>): Spot[] {
  let out = spots;
  for (const [i, w] of (noWay ?? []).entries()) {
    if (w.zone !== zone || w.node !== node) continue;
    const k = out.findIndex((s) => Math.hypot(s[0] - w.at[0], s[1] - w.at[1]) <= (w.tolerance ?? 2));
    if (k < 0) continue;
    out = out.filter((_, j) => j !== k);
    used.add(i);
  }
  return out;
}

/** An entry of `noWay` that dropped nothing is an error: a stale list would say nothing. */
export function assertNoWayUsed(noWay: PlacesConfig['noWay'], used: ReadonlySet<number>): void {
  for (const [i, w] of (noWay ?? []).entries()) {
    if (!used.has(i)) throw new Error(`config.positions.noWay[${i}]: ${w.node} in zone:${w.zone} has no place within ${w.tolerance ?? 2} yards of (${w.at.join(', ')}); the entry matches nothing`);
  }
}

/** The areas a point stands in: the AreaTable id of its terrain chunk, then each parent up (Frostwhisper Gorge, Winterspring); empty when the client has no tile there. */
export type AreaChain = (map: number, x: number, y: number) => number[];

/** `AreaChain` over AreaTable.csv and the terrain tiles `npm run walk-grids -- export` wrote (`terrainDir`). */
export function areaChainOf(areas: ClientTable, terrainDir: string): AreaChain {
  for (const c of ['ID', 'ParentAreaID']) if (!areas.columns.includes(c)) throw new Error(`AreaTable.csv has no ${c} column`);
  const parent = new Map<number, number>();
  for (const r of areas.rows) parent.set(Number(r.ID), Number(r.ParentAreaID));
  return (map, x, y) => {
    const out: number[] = [];
    for (let a: number | null | undefined = areaAt(terrainDir, map, x, y), depth = 0; a && depth < 8; a = parent.get(a), depth++) out.push(a);
    return out;
  };
}

/**
 * The copies filed under the wrong zone (config.json `positions.strays`, #317): for each entry, the spawn points the importer labelled `zone` whose creature is
 * one of its `monsters` or `npcs`. Each must stand, by the client's terrain, in `of` (up its parents) and not in `zone`; for a monster `of` must already hold it
 * (`holds`); an entry (or one of its creatures) that matches nothing is an error. Returns, per spawn point, the creature entries to leave out of `zone`.
 */
export function planStrays(
  strays: PlacesConfig['strays'],
  spawns: ReadonlyArray<{ spawn: PlaceSpawn; zone: number | null }>,
  areaChain: AreaChain | undefined,
  holds: (zone: number, monster: number) => boolean,
): Map<PlaceSpawn, Set<number>> {
  const out = new Map<PlaceSpawn, Set<number>>();
  for (const [i, e] of (strays ?? []).entries()) {
    const what = `config.positions.strays[${i}] (zone:${e.zone}, of ${e.of})`;
    if (!e.why) throw new Error(`${what} has no why`);
    if (!areaChain) throw new Error(`${what}: no terrain to check it against (npm run walk-grids -- export)`);
    const ids = [...(e.monsters ?? []).map((m) => ({ id: m, monster: true })), ...(e.npcs ?? []).map((m) => ({ id: m, monster: false }))];
    if (!ids.length && !e.nodes?.length) throw new Error(`${what} names no monster, no npc and no node`);
    for (const { id, monster } of ids) {
      const mine = spawns.filter((s) => s.zone === e.zone && s.spawn.entries.some(([x]) => x === id));
      if (!mine.length) throw new Error(`${what}: creature ${id} has no place filed under zone:${e.zone}; the entry matches nothing`);
      if (monster && !holds(e.of, id)) throw new Error(`${what}: zone ${e.of} holds no place of monster ${id}, so its copies in zone:${e.zone} are not strays`);
      for (const { spawn } of mine) {
        const chain = areaChain(spawn.map, spawn.x, spawn.y);
        if (!chain.includes(e.of) || chain.includes(e.zone)) {
          throw new Error(`${what}: creature ${id} at (${Math.round(spawn.x)}, ${Math.round(spawn.y)}) stands in areas [${chain.join(', ')}], not in ${e.of} alone; the claim is untrue`);
        }
        (out.get(spawn) ?? out.set(spawn, new Set()).get(spawn)!).add(id);
      }
    }
  }
  return out;
}

/**
 * The node places filed under the wrong zone (`positions.strays[].nodes`): per object spawn point filed under `zone` among the node's entries, the terrain says
 * it stands in `of` (dropped), in `zone` (kept) or in neither (an error: the importer does not guess). `of` must already hold the node with spawns
 * (`holds`); a node with no dropped point is an error. Returns per spawn point the object entries to leave out of `zone`.
 */
export function planNodeStrays(
  strays: PlacesConfig['strays'],
  entriesOf: (zone: number, node: number) => readonly number[] | undefined,
  spawnsOf: (entries: readonly number[]) => ReadonlyArray<{ spawn: PlaceSpawn; zone: number | null }>,
  areaChain: AreaChain | undefined,
  holds: (zone: number, node: number) => boolean,
): Map<PlaceSpawn, Set<number>> {
  const out = new Map<PlaceSpawn, Set<number>>();
  for (const [i, e] of (strays ?? []).entries()) {
    for (const node of e.nodes ?? []) {
      const what = `config.positions.strays[${i}] (zone:${e.zone}, of ${e.of}), node ${node}`;
      if (!areaChain) throw new Error(`${what}: no terrain to check it against (npm run walk-grids -- export)`);
      const entries = entriesOf(e.zone, node);
      if (!entries) throw new Error(`${what}: zone:${e.zone} has no node:${node}`);
      if (!holds(e.of, node)) throw new Error(`${what}: zone ${e.of} holds no place of the node, so its copies in zone:${e.zone} are not strays`);
      let dropped = 0;
      for (const { spawn, zone } of spawnsOf(entries)) {
        if (zone !== e.zone) continue;
        const chain = areaChain(spawn.map, spawn.x, spawn.y);
        const inOf = chain.includes(e.of);
        const inZone = chain.includes(e.zone);
        if (inOf === inZone) throw new Error(`${what}: spawn at (${Math.round(spawn.x)}, ${Math.round(spawn.y)}) stands in areas [${chain.join(', ')}], ${inOf ? 'in both' : 'in neither'} of ${e.of} and ${e.zone}`);
        if (!inOf) continue;
        const set = out.get(spawn) ?? out.set(spawn, new Set()).get(spawn)!;
        for (const [x] of spawn.entries) if (entries.includes(x)) set.add(x);
        dropped++;
      }
      if (!dropped) throw new Error(`${what}: no spawn point stands in ${e.of}; the entry matches nothing`);
    }
  }
  return out;
}

/* ---------- the pass ---------- */

const NPC_VENDOR = 4;
const NPC_FLIGHT = 8;
const NPC_INNKEEPER = 128;
const ZONE_ID = (n: number): string => `zone:${n}`;
const entryOf = (id: string): number => Number(/(\d+)/.exec(id)![1]);

const bump = (m: Record<string, number>, k: string): void => void (m[k] = (m[k] ?? 0) + 1);
const tally = (): SideTally => ({ quests: 0, complete: 0, some: 0, none: 0, giver: {}, ender: {}, goals: {} });

/** A goal or a giver found nothing: why, for the counts and the missing list. */
type Found = { places: Place[]; why?: undefined } | { places?: undefined; why: string };

export function planPlaces(input: PlacesInput): PlacesReport {
  const { cfg, zones, T, ct, it, got } = input;
  const zoneNums = zones.map((z) => Number(z.id.slice('zone:'.length)));
  const extents = zoneExtents(input.uiMapAssignments, zoneNums);
  for (const z of zones) z.extent = extents.get(Number(z.id.slice('zone:'.length)))!;
  const loc = new ZoneLocator(extents, input.creatures);
  const report: PlacesReport = {
    zones: zones.length,
    spawns: { total: 0, kept: 0, moved: 0, outside: 0 },
    points: 0,
    spots: 0,
    landmarks: { inns: 0, flights: 0, vendors: 0, graveyards: 0 },
    graveyardsOffMap: 0,
    nodes: { total: 0, placed: 0, spots: 0 },
    mobs: { total: 0, placed: 0, spots: 0, unplaced: [] },
    grid: { mobPoints: 0, nodePoints: 0, sets: 0, pools: 0, sharedPools: 0 },
    quests: { alliance: tally(), horde: tally() },
    summary: [],
    missing: [],
  };

  /* --- the quests --- */
  const rel = (name: string): Map<number, number[]> => {
    const t = T(name);
    const m = new Map<number, number[]>();
    for (const r of t.rows) {
      const q = t.num(r, 'quest');
      (m.get(q) ?? m.set(q, []).get(q)!).push(t.num(r, 'id'));
    }
    return m;
  };
  const giverC = rel('creature_questrelation');
  const giverO = rel('gameobject_questrelation');
  const enderC = rel('creature_involvedrelation');
  const enderO = rel('gameobject_involvedrelation');
  const triggers = new Map<number, number>();
  {
    const t = T('areatrigger_involvedrelation');
    for (const r of t.rows) triggers.set(t.num(r, 'quest'), t.num(r, 'id'));
  }
  const triggerAt = new Map<number, { map: number; x: number; y: number; r: number }>();
  for (const c of ['ID', 'Pos', 'ContinentID', 'Radius']) if (!input.areaTriggers.columns.includes(c)) throw new Error(`AreaTrigger.csv has no ${c} column`);
  for (const r of input.areaTriggers.rows) {
    const [x, y] = r.Pos.split(',').map(Number);
    triggerAt.set(Number(r.ID), { map: Number(r.ContinentID), x, y, r: Number(r.Radius) });
  }

  // The creatures and chests that drop an item that starts a quest (item_template.startquest): the places the quest is taken.
  const itemQuests = new Map<number, number[]>();
  for (const r of it.rows) {
    const q = it.num(r, 'startquest');
    if (q > 0) (itemQuests.get(q) ?? itemQuests.set(q, []).get(q)!).push(it.num(r, 'entry'));
  }
  const startItems = new Set([...itemQuests.values()].flat());
  const droppers = new Map<number, { creatures: Set<number>; objects: Set<number> }>();
  if (startItems.size) {
    const rlt = T('reference_loot_template');
    const group = (t: Cols): Map<number, Value[][]> => {
      const m = new Map<number, Value[][]>();
      for (const r of t.rows) (m.get(t.num(r, 'entry')) ?? m.set(t.num(r, 'entry'), []).get(t.num(r, 'entry'))!).push(r);
      return m;
    };
    const refs = group(rlt);
    const clt = T('creature_loot_template');
    const glt = T('gameobject_loot_template');
    const creatureLoot = new LootChances(clt, group(clt), refs, rlt, input.seasonal);
    const objectLoot = new LootChances(glt, group(glt), refs, rlt, input.seasonal);
    const of = (item: number) => droppers.get(item) ?? droppers.set(item, { creatures: new Set(), objects: new Set() }).get(item)!;
    for (const r of ct.rows) {
      const loot = ct.num(r, 'LootId');
      if (loot <= 0) continue;
      for (const [item, p] of creatureLoot.of(loot)) if (p > 0 && startItems.has(item)) of(item).creatures.add(ct.num(r, 'Entry'));
    }
    for (const r of got.rows) {
      if (got.num(r, 'type') !== 3 || got.num(r, 'data1') <= 0) continue;
      for (const [item, p] of objectLoot.of(got.num(r, 'data1'))) if (p > 0 && startItems.has(item)) of(item).objects.add(got.num(r, 'entry'));
    }
  }

  // The game objects whose spawn points are wanted: the relations', the goals', the nodes', and the chests that drop an item that starts a quest.
  const wantedObjects = new Set<number>();
  for (const l of [...giverO.values(), ...enderO.values()]) for (const e of l) wantedObjects.add(e);
  for (const d of droppers.values()) for (const e of d.objects) wantedObjects.add(e);
  for (const l of input.nodeEntries.values()) for (const e of l) wantedObjects.add(e);
  for (const z of zones) {
    for (const q of z.quests) {
      for (const g of q.goals ?? []) {
        if (g.kind === 'gather') for (const f of g.from) wantedObjects.add(entryOf(f.object));
        else if (g.kind === 'use' && g.object) wantedObjects.add(entryOf(g.object));
      }
    }
  }
  const objects = input.objectSpawnsOf(wantedObjects);
  /* --- every spawn point, once: its zone --- */
  type Located = { x: number; y: number; zone: number | null; map: number };
  const locate = (list: readonly PlaceSpawn[], count: boolean): Map<PlaceSpawn, Located> => {
    const out = new Map<PlaceSpawn, Located>();
    for (const s of list) {
      const zone = loc.of(s.map, s.x, s.y, s.zone);
      out.set(s, { x: s.x, y: s.y, zone, map: s.map });
      if (!count) continue;
      report.spawns.total++;
      if (zone === null) report.spawns.outside++;
      else if (s.zone === zone) report.spawns.kept++;
      else report.spawns.moved++;
    }
    return out;
  };
  const creatureAt = locate(input.creatures, true);
  const objectAt = locate(objects, false);
  const byEntry = (list: readonly PlaceSpawn[]): Map<number, PlaceSpawn[]> => {
    const m = new Map<number, PlaceSpawn[]>();
    for (const s of list) for (const [e] of s.entries) (m.get(e) ?? m.set(e, []).get(e)!).push(s);
    return m;
  };
  const creatureSpawns = byEntry(input.creatures);
  const objectSpawns = byEntry(objects);
  // The copies filed under the wrong zone (`positions.strays`): left out of the zone they were filed in, wherever they are read.
  const strayOf = planStrays(
    cfg.strays,
    input.creatures.map((spawn) => ({ spawn, zone: creatureAt.get(spawn)!.zone })),
    input.areaChain,
    (zone, monster) => zones.some((z) => z.id === ZONE_ID(zone) && z.mobs.some((m) => entryOf(m.id) === monster)) && (creatureSpawns.get(monster) ?? []).some((s) => creatureAt.get(s)!.zone === zone),
  );

  const nodeStrayOf = planNodeStrays(
    cfg.strays,
    (zone, node) => zones.find((z) => z.id === ZONE_ID(zone))?.nodes.find((n) => entryOf(n.id) === node) && input.nodeEntries.get(`node:${node}@${zone}`),
    (entries) => entries.flatMap((e) => (objectSpawns.get(e) ?? []).map((spawn) => ({ spawn, zone: objectAt.get(spawn)!.zone }))),
    input.areaChain,
    (zone, node) => !!zones.find((z) => z.id === ZONE_ID(zone))?.nodes.some((n) => entryOf(n.id) === node) && (input.nodeEntries.get(`node:${node}@${zone}`) ?? []).some((e) => (objectSpawns.get(e) ?? []).some((sp) => objectAt.get(sp)!.zone === zone)),
  );

  const cluster = (pts: readonly Pt[]): Spot[] => {
    const spots = clusterSpots(pts, CAMP_RADIUS, MAX_CAMPS);
    report.points += pts.length;
    report.spots += spots.length;
    return spots;
  };

  /** The spawn points of these entries, once each, by the zone they stand in (null: in none of the world's zones, then by map). */
  type Group = { zone: number | null; map: number; pts: Pt[]; spawns: PlaceSpawn[] };
  const grouped = (entries: readonly number[], kind: 'creature' | 'object'): Map<string, Group> => {
    const index = kind === 'creature' ? creatureSpawns : objectSpawns;
    const at = kind === 'creature' ? creatureAt : objectAt;
    const seen = new Set<PlaceSpawn>();
    const out = new Map<string, Group>();
    for (const e of entries) {
      for (const s of index.get(e) ?? []) {
        if (seen.has(s)) continue;
        seen.add(s);
        if ((kind === 'creature' ? strayOf : nodeStrayOf).get(s)?.has(e)) continue;
        const l = at.get(s)!;
        const key = l.zone === null ? `m${l.map}` : `z${l.zone}`;
        const g = out.get(key) ?? out.set(key, { zone: l.zone, map: l.map, pts: [], spawns: [] }).get(key)!;
        g.pts.push([l.x, l.y]);
        g.spawns.push(s);
      }
    }
    return out;
  };

  /** Several zones' spawn points → places, the quest's own zone first (no `zone` key), then the others by zone id, then the map-only ones. */
  const placesOf = (groups: ReturnType<typeof grouped>, own: number): Place[] => {
    const mine = groups.get(`z${own}`);
    const out: Place[] = [];
    if (mine) return [{ at: cluster(mine.pts) }];
    const rest = [...groups.values()].filter((g) => g.zone !== own);
    rest.sort((a, b) => (a.zone ?? 1e9) - (b.zone ?? 1e9) || a.map - b.map);
    for (const g of rest) out.push(g.zone === null ? { map: g.map, at: cluster(g.pts) } : { zone: ZONE_ID(g.zone), at: cluster(g.pts) });
    return out;
  };

  /** Spots strictly inside the quest's own zone (an objective is where the quest is played), or why not. */
  const inZone = (entries: readonly number[], kind: 'creature' | 'object', zone: number, what: string): Found => {
    if (!entries.length) return { why: `${what}: nothing to place` };
    const g = grouped(entries, kind);
    if (!g.size) return { why: `${what} has no spawn point on the continents (summoned, scripted or only on an instance's map, or only during a holiday)` };
    const mine = g.get(`z${zone}`);
    if (!mine) return { why: `${what} has spawn points, none inside the zone's extent (they stand in ${[...g.values()].map((x) => (x.zone === null ? `no zone (map ${x.map})` : ZONE_ID(x.zone))).join(', ')})` };
    return { places: [{ at: cluster(mine.pts) }] };
  };

  /* --- the sides: who may use a creature (FactionTemplate) --- */
  for (const c of ['ID', 'FactionGroup', 'FriendGroup']) if (!input.factions.columns.includes(c)) throw new Error(`FactionTemplate.csv has no ${c} column`);
  const factionMask = new Map<number, number>();
  for (const r of input.factions.rows) factionMask.set(Number(r.ID), Number(r.FactionGroup) | Number(r.FriendGroup));
  const ctRows = new Map<number, Value[]>();
  for (const r of ct.rows) ctRows.set(ct.num(r, 'Entry'), r);
  const SIDE_BIT = { alliance: 2, horde: 4 } as const;
  const sidesOf = (entry: number): Array<'alliance' | 'horde'> => {
    const r = ctRows.get(entry);
    const mask = r ? (factionMask.get(ct.num(r, 'Faction')) ?? 0) : 0;
    return (['alliance', 'horde'] as const).filter((s) => mask & SIDE_BIT[s]);
  };

  /* --- the zones' service NPCs --- */
  const zoneIndex = new Map(zones.map((z) => [Number(z.id.slice('zone:'.length)), z] as const));
  for (const z of zones) z.places = { inns: [], flights: [], vendors: [], graveyards: [] };
  const flag = (r: Value[], bit: number): boolean => (ct.num(r, 'NpcFlags') & bit) !== 0;
  for (const s of input.creatures) {
    const l = creatureAt.get(s)!;
    const zone = l.zone === null ? undefined : zoneIndex.get(l.zone);
    if (!zone) continue;
    for (const [entry] of s.entries) {
      const r = ctRows.get(entry);
      if (!r || strayOf.get(s)?.has(entry)) continue;
      const kinds: Array<'inns' | 'flights' | 'vendors'> = [];
      if (flag(r, NPC_INNKEEPER)) kinds.push('inns');
      if (flag(r, NPC_FLIGHT)) kinds.push('flights');
      if (flag(r, NPC_VENDOR) && input.sellsSupplies(entry)) kinds.push('vendors');
      for (const k of kinds) {
        const sides = sidesOf(entry);
        const mark: Landmark = { entry, name: input.nameOf(entry), at: [Math.round(l.x), Math.round(l.y)] };
        if (sides.length === 1) mark.side = sides[0];
        zone.places![k].push(mark);
        report.landmarks[k]++;
      }
    }
  }
  // The graveyards: game_graveyard_zone says which safe locations (world_safe_locs) serve a zone (`ghost_loc` is the zone's area id; `faction` 469
  // Alliance, 67 Horde, 0 both); one on another continent than the zone's picture is left out. A graveyard may stand outside the zone's box (it is
  // where the ghost wakes, not part of the zone), so its position is not checked against the box.
  {
    const gz = T('game_graveyard_zone');
    const wsl = T('world_safe_locs');
    const safe = new Map<number, Value[]>(wsl.rows.map((r) => [wsl.num(r, 'id'), r]));
    const SIDE_OF: Record<number, 'alliance' | 'horde'> = { 469: 'alliance', 67: 'horde' };
    for (const r of gz.rows) {
      const zone = zoneIndex.get(gz.num(r, 'ghost_loc'));
      const row = safe.get(gz.num(r, 'id'));
      if (!zone || !row) continue;
      if (wsl.num(row, 'map') !== zone.extent!.map) {
        report.graveyardsOffMap++;
        continue;
      }
      // (The dump keeps a test row of the game masters' own: « TEST for GM Client Only - Do Not Bug ».)
      if (/^TEST/.test(wsl.str(row, 'name').trim())) continue;
      const mark: Landmark = { entry: wsl.num(row, 'id'), name: wsl.str(row, 'name').trim(), at: [Math.round(wsl.num(row, 'x')), Math.round(wsl.num(row, 'y'))] };
      const side = SIDE_OF[gz.num(r, 'faction')];
      if (side) mark.side = side;
      zone.places!.graveyards.push(mark);
      report.landmarks.graveyards++;
    }
  }
  for (const z of zones) for (const k of ['inns', 'flights', 'vendors', 'graveyards'] as const) z.places![k].sort((a, b) => a.entry - b.entry || a.at[0] - b.at[0] || a.at[1] - b.at[1]);

  /* --- the zones' spawn grid: the exact points of the resource nodes and of the ordinary monsters (the camps are derived from them, content/camps.ts) --- */
  type Standing = { x: number; y: number; spawn: PlaceSpawn; who: Map<number, number> };
  /** Whole-yard points of a group, each with the spawn point it came from. */
  const roundedOf = (g: Group): Array<readonly [number, number]> => g.pts.map((p) => [Math.round(p[0]), Math.round(p[1])] as const);
  const stand = (acc: Map<PlaceSpawn, Standing>, spawn: PlaceSpawn, p: Pt, who: number, entries: ReadonlySet<number>): void => {
    const s = acc.get(spawn) ?? acc.set(spawn, { x: p[0], y: p[1], spawn, who: new Map() }).get(spawn)!;
    let chance = 0;
    for (const [e, c] of spawn.entries) if (entries.has(e)) chance += c;
    s.who.set(who, Math.min(1, (s.who.get(who) ?? 0) + chance));
  };
  const toPoint = (s: Standing): GridPoint => ({
    x: s.x,
    y: s.y,
    who: [...s.who].sort((a, b) => a[0] - b[0]),
    respawn: [Math.round(s.spawn.respawnRange![0]), Math.round(s.spawn.respawnRange![1])],
    pool: s.spawn.pool ?? null,
  });
  const dropped = new Set<number>();
  const poolZones = new Map<string, Set<number>>();
  for (const z of zones) {
    const zid = Number(z.id.slice('zone:'.length));
    const nodeAt = new Map<PlaceSpawn, Standing>();
    const mobAt = new Map<PlaceSpawn, Standing>();
    for (const [j, n] of z.nodes.entries()) {
      report.nodes.total++;
      const entries = input.nodeEntries.get(n.id);
      if (!entries) throw new Error(`places: node ${n.id} has no merged entries`);
      const g = grouped(entries, 'object').get(`z${zid}`);
      if (!g) continue;
      const pts = roundedOf(g);
      const bySpawn = new Map<Pt, PlaceSpawn>(pts.map((p, i) => [p, g.spawns[i]]));
      const camps = campsOf(pts, CAMP_RADIUS, MAX_CAMPS);
      report.points += pts.length;
      report.spots += camps.length;
      const left = new Set(dropNoWay(camps.map((c) => c.spot), zid, n.id, cfg.noWay, dropped));
      const kept = camps.filter((c) => left.has(c.spot));
      report.spots -= camps.length - kept.length;
      if (!kept.length) continue;
      for (const c of kept) for (const p of c.members) stand(nodeAt, bySpawn.get(p)!, p, j, new Set(entries));
      report.nodes.placed++;
      report.nodes.spots += kept.length;
    }
    /* the zones' ordinary monsters: where each stands (the pulls of a zone's fights are drawn from the camps near the hero) */
    for (const [i, m] of z.mobs.entries()) {
      report.mobs.total++;
      const g = grouped([entryOf(m.id)], 'creature').get(`z${zid}`);
      if (!g) {
        report.mobs.unplaced.push(`${z.name} | ${m.id} ${m.name}`);
        continue;
      }
      const pts = roundedOf(g);
      const camps = campsOf(pts, CAMP_RADIUS, MAX_CAMPS);
      report.points += pts.length;
      report.spots += camps.length;
      pts.forEach((p, k) => stand(mobAt, g.spawns[k], p, i, new Set([entryOf(m.id)])));
      report.mobs.placed++;
      report.mobs.spots += camps.length;
    }
    const mobPoints = [...mobAt.values()].map(toPoint);
    const nodePoints = [...nodeAt.values()].map(toPoint);
    z.spawns = writeGrid(mobPoints, nodePoints, input.pools, z.id);
    report.grid.mobPoints += mobPoints.length;
    report.grid.nodePoints += nodePoints.length;
    report.grid.sets += z.spawns.sets?.length ?? 0;
    for (const k of poolsOf([...mobPoints, ...nodePoints], input.pools, z.id)) (poolZones.get(k) ?? poolZones.set(k, new Set()).get(k)!).add(zid);
  }
  report.grid.pools = [...poolZones.values()].reduce((s, z) => s + z.size, 0);
  report.grid.sharedPools = [...poolZones.values()].filter((z) => z.size > 1).length;
  assertNoWayUsed(cfg.noWay, dropped);

  const sideFilter = (entries: number[], side: 'alliance' | 'horde' | undefined): number[] => {
    if (!side) return entries;
    const mine = entries.filter((e) => sidesOf(e).includes(side));
    return mine.length ? mine : entries;
  };
  const sortedUnique = (xs: Iterable<number>): number[] => [...new Set(xs)].sort((a, b) => a - b);

  for (const z of zones) {
    const zid = Number(z.id.slice('zone:'.length));
    for (const q of z.quests) {
      const entry = entryOf(q.id!);
      const label = `${z.name} | ${entry} | L${q.level ?? '?'} ${q.name}`;
      const side = q.side;
      const at: QuestAt = {};
      const lack: string[] = [];
      const where = (places: Place[]): string => (places[0].zone === undefined && places[0].map === undefined ? 'in the zone' : places[0].zone !== undefined ? 'in another zone' : 'in no zone');

      /* the giver */
      let giver: Found | null = null;
      let giverKey = '';
      const gc = sideFilter(sortedUnique(giverC.get(entry) ?? []), side);
      const go = sortedUnique(giverO.get(entry) ?? []);
      const startedBy = itemQuests.get(entry) ?? [];
      const groupsOf = (entries: number[], kind: 'creature' | 'object'): Found => {
        const g = grouped(entries, kind);
        if (!g.size) return { why: `its ${kind === 'creature' ? 'creature' : 'object'} (${entries.join(', ')}) has no spawn point on the continents (an instance's, a scripted or event-only one)` };
        return { places: placesOf(g, zid) };
      };
      if (gc.length) {
        giver = groupsOf(gc, 'creature');
        giverKey = 'creature';
      } else if (go.length) {
        giver = groupsOf(go, 'object');
        giverKey = 'object';
        if (giver.places) at.from = 'object';
      } else if (startedBy.length) {
        const d = startedBy.map((i) => droppers.get(i)).filter((x): x is NonNullable<typeof x> => !!x);
        const ce = sortedUnique(d.flatMap((x) => [...x.creatures]));
        const oe = sortedUnique(d.flatMap((x) => [...x.objects]));
        const gcs = grouped(ce, 'creature');
        const gos = grouped(oe, 'object');
        // Where the item drops: the quest's own zone first (a drop elsewhere is another zone's creature), else every zone the droppers stand in.
        const merged = new Map([...gcs, ...gos].map(([k, v]) => [`${k}`, v] as const));
        for (const [k, v] of gos) if (gcs.has(k)) merged.get(k)!.pts.push(...v.pts);
        const own = merged.get(`z${zid}`);
        if (own) giver = { places: [{ at: cluster(own.pts) }] };
        else if (merged.size) giver = { places: placesOf(merged, zid) };
        else giver = { why: `started by ${startedBy.map((i) => `item ${i}`).join(', ')}, which no creature or chest with a spawn point drops` };
        giverKey = 'drop';
        if (giver.places) at.from = 'drop';
      }
      // An escort quest nobody gives from a spot starts where its escortee stands.
      const escort = (q.goals ?? []).find((g): g is Extract<QuestGoal, { kind: 'escort' }> => g.kind === 'escort');
      if ((!giver || !giver.places) && escort) {
        const e = inZone([entryOf(escort.npc)], 'creature', zid, 'its escortee');
        if (e.places) {
          giver = e;
          giverKey = 'escort';
          at.from = 'escort';
        }
      }
      if (giver?.places) at.giver = giver.places;
      else lack.push(`giver: ${giver?.why ?? 'no relation row names a giver (a script or an area trigger takes it)'}`);

      /* the ender */
      const ec = sideFilter(sortedUnique(enderC.get(entry) ?? []), side);
      const eo = sortedUnique(enderO.get(entry) ?? []);
      let ender: Found | null = null;
      if (ec.length) ender = groupsOf(ec, 'creature');
      else if (eo.length) ender = groupsOf(eo, 'object');
      if (ender?.places) at.ender = ender.places;
      else lack.push(`ender: ${ender?.why ?? 'no relation row names an ender'}`);

      /* the objectives */
      const goalKinds: string[] = [];
      for (const g of q.goals ?? []) {
        let r: Found | null = null;
        let what = '';
        if (g.kind === 'kill') {
          what = `kill ${g.target}`;
          r = g.summon ? { why: `${what} is summoned (${g.summon.by}${g.summon.id ? ` ${g.summon.id}` : ''}), it has no spawn point` } : inZone([g.target, ...(g.credit ?? [])].map(entryOf), 'creature', zid, what);
        } else if (g.kind === 'loot') {
          what = `loot ${g.item}`;
          const from = g.from.filter((f) => !f.summon);
          r = from.length ? inZone(from.map((f) => entryOf(f.mob)), 'creature', zid, what) : { why: `${what}: every dropper is summoned, none has a spawn point` };
        } else if (g.kind === 'gather') {
          what = `gather ${g.item}`;
          r = inZone(g.from.map((f) => entryOf(f.object)), 'object', zid, what);
        } else if (g.kind === 'use') {
          what = `use ${g.object ?? g.target ?? 'a spell'}`;
          if (g.object) r = inZone([entryOf(g.object)], 'object', zid, what);
          else if (g.target) r = g.summon ? { why: `${what} is summoned (${g.summon.by}${g.summon.id ? ` ${g.summon.id}` : ''}), it has no spawn point` } : inZone([entryOf(g.target)], 'creature', zid, what);
          else r = null;
        } else if (g.kind === 'escort') {
          what = `escort ${g.npc}`;
          r = inZone([entryOf(g.npc)], 'creature', zid, what);
        } else if (g.kind === 'explore') {
          what = `explore ${g.name}`;
          const t = triggerAt.get(triggers.get(entry) ?? -1);
          if (!t) r = { why: `${what}: the quest has no area trigger with a position (areatrigger_involvedrelation, AreaTrigger.csv)` };
          else {
            const zone = loc.of(t.map, t.x, t.y);
            const place: Place = { at: [[Math.round(t.x), Math.round(t.y), Math.round(t.r), 1]] };
            if (zone === null) place.map = t.map;
            else if (zone !== zid) place.zone = ZONE_ID(zone);
            report.points++;
            report.spots++;
            r = { places: [place] };
          }
        }
        if (r === null) continue;
        if (r.places) (g as { at?: Place[] }).at = r.places;
        else lack.push(`objective ${r.why}`);
        goalKinds.push(`${g.kind} ${r.places ? 'ok' : 'missing'}`);
      }

      if (at.giver || at.ender) q.at = at;
      /* the tallies, per side the quest is for */
      const spots = [!!at.giver, !!at.ender, ...goalKinds.map((k) => k.endsWith(' ok'))];
      const all = spots.every(Boolean);
      const any = spots.some(Boolean);
      for (const t of tallies(q)) {
        t.quests++;
        if (all) t.complete++;
        else if (any) t.some++;
        else t.none++;
        bump(t.giver, giver?.places ? `${giverKey} ${where(giver.places)}` : giver ? 'missing' : 'no relation');
        bump(t.ender, ender?.places ? where(ender.places) : ender ? 'missing' : 'no relation');
        for (const k of goalKinds) bump(t.goals, k);
      }
      for (const l of lack) report.missing.push(`${label}: ${l}`);
    }
  }

  function tallies(q: QuestDef): SideTally[] {
    return q.side ? [report.quests[q.side]] : [report.quests.alliance, report.quests.horde];
  }
  for (const u of report.mobs.unplaced) report.missing.push(`monster no spawn point inside its zone's box: ${u}`);
  report.summary = formatPlaces(report);
  return report;
}

const SIDE_NAME = { alliance: 'Alliance', horde: 'Horde' } as const;

/** `quest-places.txt`: the counts. */
export function formatPlaces(r: PlacesReport): string[] {
  const L: string[] = [];
  const sort = (m: Record<string, number>) => Object.entries(m).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k} ${v}`).join(', ');
  L.push(`Quest places: ${r.zones} zones; ${r.points} spawn points became ${r.spots} spots.`);
  L.push(`Spawn grid: ${r.grid.mobPoints} monster points and ${r.grid.nodePoints} node points, ${r.grid.sets} sets of alternatives, ${r.grid.pools} pools in the zones' tables (${r.grid.sharedPools} pools of the dump stand in more than one zone's table).`);
  L.push(`Creature spawn points: ${r.spawns.total}; ${r.spawns.kept} in the zone the build labelled them, ${r.spawns.moved} in another zone's box than their label, ${r.spawns.outside} in no zone's box (capitals' streets and the like: their spots name a map).`);
  L.push(`Landmarks: ${r.landmarks.inns} innkeepers, ${r.landmarks.flights} flight masters, ${r.landmarks.vendors} food or drink vendors, ${r.landmarks.graveyards} graveyards (${r.graveyardsOffMap} more on another continent than the zone's picture, left out). Monsters: ${r.mobs.placed} of ${r.mobs.total} with spots (${r.mobs.spots} spots; the others have no spawn point inside their zone's box, listed in quest-places-missing.txt). Nodes: ${r.nodes.placed} of ${r.nodes.total} with spots (${r.nodes.spots} spots).`);
  for (const s of ['alliance', 'horde'] as const) {
    const t = r.quests[s];
    L.push(`${SIDE_NAME[s]} (its own quests and the ones for both sides): ${t.quests} quests, ${t.complete} with every position (giver, ender, objectives), ${t.some} with some, ${t.none} with none.`);
    L.push(`  giver: ${sort(t.giver)}`);
    L.push(`  ender: ${sort(t.ender)}`);
    L.push(`  objectives: ${sort(t.goals)}`);
  }
  return L;
}
