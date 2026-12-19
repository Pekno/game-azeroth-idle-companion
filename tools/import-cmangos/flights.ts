import type { FlightLine, FlightNetwork, FlightNode, FlightSide } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import type { Cols } from './cols.ts';
import { GAMEOBJECT_MO_TRANSPORT, splineLengthBetween } from './transports.ts';

/*
 * The flight network (issue #326, the owner, 2026-12-09: « Yes we need real flight paths »): Classic's flight masters and the lines between them, written
 * into the world as `flights`. Nothing in `src/sim` reads it yet. The rules, and where each number comes from, are in docs/content/flights.md.
 *
 * Sources: the client's TaxiNodes.csv (the nodes: position, continent, Flags 1 Alliance and 2 Horde, CharacterBitNumber, the node's place in the player's
 * taxi mask), TaxiPath.csv (a line: from, to, Cost in copper) and TaxiPathNode.csv (the line's points: the flown path); the dump's flight masters
 * (creature_template NpcFlags 8, their `creature` spawns and Faction, with FactionTemplate.csv) say who stands at each node and for which side.
 * Pure: called by build.ts once the zones have their extents.
 */

/**
 * Yards a second of a flight: the core's taxi speed (`TAXI_FLIGHT_SPEED` 32.0f, the speed `TaxiMovementGenerator::Move` gives the spline of a taxi path; its Movement
 * code is not in the checkout under local/cmangos, which holds the entities, the spells and the AI only: read in CMaNGOS's public source, docs/content/flights.md).
 */
export const FLIGHT_SPEED = 32;
/** creature_template.NpcFlags of a flight master (UNIT_NPC_FLAG_FLIGHTMASTER, 0x08 in Classic). */
const NPC_FLIGHTMASTER = 8;
/** A node's flight master stands within this many yards of it (the farthest of the 61 is 7 yd away). */
export const MASTER_RANGE = 50;
const SIDE_BIT = { alliance: 2, horde: 4 } as const;

export interface FlightsInput {
  /** TaxiNodes.csv, TaxiPath.csv, TaxiPathNode.csv and FactionTemplate.csv. */
  taxi: ClientTable;
  paths: ClientTable;
  pathNodes: ClientTable;
  factions: ClientTable;
  /** The dump: creature_template, creature, creature_spawn_entry (a spawn whose `id` is 0 takes its entries there) and gameobject_template (the transports' own paths). */
  templates: Cols;
  creatures: Cols;
  spawnEntries: Cols;
  objects: Cols;
  /** The zone (its AreaTable id) the flight master `entry` standing by (x, y) is listed in (places.ts, `places.flights`), or null: a node is of its master's zone (#507). */
  zoneOf: (entry: number, x: number, y: number) => number | null;
}

export interface FlightsReport {
  /** One line each: what was kept, what was left out and why, the network's components. */
  summary: string[];
}

interface RawNode {
  id: number;
  name: string;
  map: number;
  x: number;
  y: number;
  flags: number;
  bit: number;
}

const need = (t: ClientTable, name: string, cols: string[]): void => {
  for (const c of cols) if (!t.columns.includes(c)) throw new Error(`flights: ${name} has no ${c} column`);
};

export function planFlights(input: FlightsInput): { flights: FlightNetwork; report: FlightsReport } {
  const { taxi, paths, pathNodes, factions, templates, creatures, spawnEntries, objects, zoneOf } = input;
  const summary: string[] = [];
  need(taxi, 'TaxiNodes.csv', ['ID', 'Name_lang', 'Pos', 'ContinentID', 'Flags', 'CharacterBitNumber']);
  need(paths, 'TaxiPath.csv', ['ID', 'FromTaxiNode', 'ToTaxiNode', 'Cost']);
  need(pathNodes, 'TaxiPathNode.csv', ['PathID', 'NodeIndex', 'Loc', 'ContinentID', 'Flags']);
  need(factions, 'FactionTemplate.csv', ['ID', 'FactionGroup', 'FriendGroup']);
  for (const c of ['entry', 'name', 'npcflags', 'faction']) if (!templates.has(c)) throw new Error(`flights: creature_template has no ${c} column`);
  for (const c of ['guid', 'id', 'map', 'position_x', 'position_y']) if (!creatures.has(c)) throw new Error(`flights: creature has no ${c} column`);

  /* --- the nodes the game keeps: seen by a side, on a continent, part of the player's taxi mask --- */
  const raw: RawNode[] = taxi.rows.map((r) => {
    const [x, y] = r.Pos.split(',').map(Number);
    const n = { id: Number(r.ID), name: r.Name_lang, map: Number(r.ContinentID), x, y, flags: Number(r.Flags), bit: Number(r.CharacterBitNumber) };
    if (![n.id, x, y, n.map, n.flags, n.bit].every(Number.isFinite)) throw new Error(`flights: TaxiNodes.csv node ${r.ID} has a value that isn't a number`);
    return n;
  });
  const keep: RawNode[] = [];
  const left: Record<string, string[]> = { 'seen by no side (Flags & 3 = 0: the transports\' stops, test and world-target nodes, Northshire, Naxxramas)': [], 'not in the player\'s taxi mask (CharacterBitNumber 0: Season of Discovery, quest and event nodes)': [], 'on no continent (map other than 0 and 1: Alterac Valley)': [] };
  const reasons = Object.keys(left);
  for (const n of raw) {
    if ((n.flags & 3) === 0) left[reasons[0]].push(`${n.id} ${n.name}`);
    else if (n.bit === 0) left[reasons[1]].push(`${n.id} ${n.name}`);
    else if (n.map !== 0 && n.map !== 1) left[reasons[2]].push(`${n.id} ${n.name}`);
    else keep.push(n);
  }
  for (const [why, list] of Object.entries(left)) if (list.length) summary.push(`left out, ${why}: ${list.length}: ${list.join('; ')}`);

  /* --- the dump's flight masters: who stands at each node, for which side --- */
  const mask = new Map(factions.rows.map((r) => [Number(r.ID), Number(r.FactionGroup) | Number(r.FriendGroup)] as const));
  const masters = new Map<number, { name: string; faction: number }>();
  for (const r of templates.rows) if (templates.num(r, 'npcflags') & NPC_FLIGHTMASTER) masters.set(templates.num(r, 'entry'), { name: templates.str(r, 'name'), faction: templates.num(r, 'faction') });
  const entriesOf = new Map<number, number[]>();
  for (const r of spawnEntries.rows) {
    const g = spawnEntries.num(r, 'guid');
    entriesOf.set(g, [...(entriesOf.get(g) ?? []), spawnEntries.num(r, 'entry')]);
  }
  const spawns: Array<{ entry: number; map: number; x: number; y: number }> = [];
  for (const r of creatures.rows) {
    const own = creatures.num(r, 'id');
    for (const entry of own ? [own] : (entriesOf.get(creatures.num(r, 'guid')) ?? [])) if (masters.has(entry)) spawns.push({ entry, map: creatures.num(r, 'map'), x: creatures.num(r, 'position_x'), y: creatures.num(r, 'position_y') });
  }
  const sideOfMaster = (entry: number): FlightSide[] => {
    const m = mask.get(masters.get(entry)!.faction) ?? 0;
    return (['alliance', 'horde'] as const).filter((s) => (m & SIDE_BIT[s]) !== 0);
  };

  const nodes: FlightNode[] = [];
  const claimed = new Set<number>();
  const mismatches: string[] = [];
  for (const n of keep) {
    const sides = (['alliance', 'horde'] as const).filter((_, i) => (n.flags & (1 << i)) !== 0);
    let best: (typeof spawns)[number] | null = null;
    let bd = MASTER_RANGE;
    for (const s of spawns) {
      if (s.map !== n.map) continue;
      const d = Math.hypot(s.x - n.x, s.y - n.y);
      if (d < bd) [bd, best] = [d, s];
    }
    if (!best) throw new Error(`flights: node ${n.id} "${n.name}" has no flight master of the dump within ${MASTER_RANGE} yd`);
    claimed.add(best.entry);
    // The two sources agree: a master of one side serves that side's node; a neutral master (Ratchet, Un'Goro) stands at a node both sides see.
    const own = sideOfMaster(best.entry);
    const agree = own.length === 0 || own.length === 2 ? sides.length === 2 : sides.length === 1 && sides[0] === own[0];
    if (!agree) mismatches.push(`${n.id} "${n.name}": the client's flags say ${sides.join('+')}, ${masters.get(best.entry)!.name} (${best.entry}) is ${own.join('+') || 'neutral'}`);
    const zone = zoneOf(best.entry, best.x, best.y);
    nodes.push({
      id: `taxi:${n.id}`,
      name: n.name,
      map: n.map,
      at: [Math.round(n.x), Math.round(n.y)],
      ...(zone !== null ? { zone: `zone:${zone}` } : {}),
      sides,
      master: { entry: best.entry, name: masters.get(best.entry)!.name },
    });
  }
  if (mismatches.length) throw new Error(`flights: the client's node sides and the dump's flight masters disagree:\n  ${mismatches.join('\n  ')}`);
  const strays = [...new Set(spawns.filter((s) => (s.map === 0 || s.map === 1) && !claimed.has(s.entry)).map((s) => `${s.entry} ${masters.get(s.entry)!.name}`))];
  if (strays.length) throw new Error(`flights: flight masters of the dump on the continents at no node of the client: ${strays.join(', ')}`);
  summary.push(`nodes kept: ${nodes.length} (${(['alliance', 'horde'] as const).map((s) => `${s} ${nodes.filter((n) => n.sides.includes(s)).length}`).join(', ')}); every one has a flight master of the dump within ${MASTER_RANGE} yd whose faction agrees with the client's flags, and every flight master of the continents stands at one`);

  /* --- the lines: a TaxiPath row between two kept nodes --- */
  const byPath = new Map<number, Array<{ i: number; map: number; x: number; y: number; z: number; flags: number }>>();
  for (const r of pathNodes.rows) {
    const [x, y, z] = r.Loc.split(',').map(Number);
    const n = { i: Number(r.NodeIndex), map: Number(r.ContinentID), x, y, z, flags: Number(r.Flags) };
    if (![n.i, n.map, x, y, z, n.flags].every(Number.isFinite)) throw new Error(`flights: TaxiPathNode.csv row ${r.ID} has a value that isn't a number`);
    const list = byPath.get(Number(r.PathID)) ?? [];
    list.push(n);
    byPath.set(Number(r.PathID), list);
  }
  for (const list of byPath.values()) list.sort((a, b) => a.i - b.i);
  const transportPaths = new Set(objects.rows.filter((r) => objects.num(r, 'type') === GAMEOBJECT_MO_TRANSPORT).map((r) => objects.num(r, 'data0')));
  const nodeIds = new Set(nodes.map((n) => Number(n.id.slice(5))));
  const lines: FlightLine[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const r of [...paths.rows].sort((a, b) => Number(a.ID) - Number(b.ID))) {
    const from = Number(r.FromTaxiNode);
    const to = Number(r.ToTaxiNode);
    if (!nodeIds.has(from) || !nodeIds.has(to)) {
      dropped++;
      continue;
    }
    const id = Number(r.ID);
    if (transportPaths.has(id)) throw new Error(`flights: path ${id} between two flight nodes is a transport's own path`);
    const key = `${from}>${to}`;
    if (seen.has(key)) throw new Error(`flights: two paths from node ${from} to node ${to}`);
    seen.add(key);
    const path = byPath.get(id);
    if (!path || path.length < 4) throw new Error(`flights: path ${id} (${from} to ${to}) has ${path?.length ?? 0} points in TaxiPathNode.csv`);
    if (path.some((p) => p.map !== path[0].map || (p.flags & 1) !== 0)) throw new Error(`flights: path ${id} (${from} to ${to}) crosses maps or teleports: a flight line stays on one continent`);
    const fare = Number(r.Cost);
    if (!Number.isInteger(fare) || fare < 0) throw new Error(`flights: path ${id} has a fare that isn't whole copper (${r.Cost})`);
    // The spline the core flies: the Catmull-Rom curve through the points, whose first and last are its control points (as for the transports' key frames).
    const yards = splineLengthBetween(path.map((p) => [p.x, p.y, p.z]), 1, path.length - 2);
    lines.push({ from: `taxi:${from}`, to: `taxi:${to}`, fare, timeMs: Math.round((yards / FLIGHT_SPEED) * 1000), yards: Math.round(yards) });
  }
  summary.push(`lines kept: ${lines.length}; TaxiPath rows left out because an end is not a kept node: ${dropped} (the transports' and quests' paths, the Alterac Valley ones, the unused)`);

  const network: FlightNetwork = { speed: FLIGHT_SPEED, nodes, lines };

  /* --- the network of each side on each continent: the components --- */
  for (const side of ['alliance', 'horde'] as const) {
    for (const map of [0, 1]) {
      const mine = nodes.filter((n) => n.map === map && n.sides.includes(side));
      const parent = new Map(mine.map((n) => [n.id, n.id] as const));
      const find = (a: string): string => (parent.get(a) === a ? a : find(parent.get(a)!));
      for (const l of lines) if (parent.has(l.from) && parent.has(l.to)) parent.set(find(l.from), find(l.to));
      const groups = new Map<string, string[]>();
      for (const n of mine) groups.set(find(n.id), [...(groups.get(find(n.id)) ?? []), n.name]);
      summary.push(`${side} ${map === 0 ? 'Eastern Kingdoms' : 'Kalimdor'}: ${mine.length} nodes, ${groups.size} component(s): ${[...groups.values()].map((g) => `[${g.length}: ${g.join('; ')}]`).join(' ')}`);
    }
  }
  return { flights: network, report: { summary } };
}
