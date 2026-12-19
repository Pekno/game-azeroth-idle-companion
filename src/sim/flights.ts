import type { Content, FlightLine, FlightNetwork, FlightNode, FlightSide, ZoneDef } from '../content/types.ts';

/*
 * The flight network as the sim reads it (issue #326, #339 step 2; docs/content/flights.md and docs/sim/flights.md): Classic's flight masters and lines, a side's graph of them,
 * the masters a zone holds, and the masters a hero learns. Pure and Game-free (the content, a side and the known masters are the arguments), so `player.ts` reads it too. Every flight
 * time and fare is the world's (`world.flights`), nothing here is a number of its own. Ported from the branch `work/flight-trips` (`flights.ts`), whose Dijkstra over the
 * known masters is now `zone/route.ts`'s, over the lines this file gives.
 */

interface Indexed {
  byId: Map<string, FlightNode>;
  /** The lines each side may fly, by their start node: both ends are the side's. */
  out: Record<FlightSide, Map<string, FlightLine[]>>;
  /** The masters of a zone for a side, by `<side>|<zone>`. */
  zoneNodes: Map<string, FlightNode[]>;
}

const indexes = new WeakMap<FlightNetwork, Indexed>();

function indexOf(net: FlightNetwork): Indexed {
  let ix = indexes.get(net);
  if (ix) return ix;
  const byId = new Map(net.nodes.map((n) => [n.id, n]));
  const out: Indexed['out'] = { alliance: new Map(), horde: new Map() };
  for (const l of net.lines) {
    const a = byId.get(l.from);
    const b = byId.get(l.to);
    if (!a || !b) continue;
    for (const side of ['alliance', 'horde'] as const) {
      if (a.sides.includes(side) && b.sides.includes(side)) {
        const list = out[side].get(l.from) ?? [];
        list.push(l);
        out[side].set(l.from, list);
      }
    }
  }
  indexes.set(net, (ix = { byId, out, zoneNodes: new Map() }));
  return ix;
}

/** A master of the network by its id, or undefined. */
export const nodeById = (content: Content, id: string): FlightNode | undefined => (content.flights ? indexOf(content.flights).byId.get(id) : undefined);

/** The masters a side may use, on a continent when `map` is given. */
export const sideNodes = (content: Content, side: FlightSide, map?: number): FlightNode[] => (content.flights?.nodes ?? []).filter((n) => n.sides.includes(side) && (map === undefined || n.map === map));

/** The lines a side may fly from a master (both ends the side's). */
export const linesFrom = (content: Content, side: FlightSide, id: string): readonly FlightLine[] => (content.flights ? (indexOf(content.flights).out[side].get(id) ?? []) : []);

/** The side's master nearest to a point of a continent, or null when it has none there. */
export function nearestNode(content: Content, side: FlightSide, map: number, at: readonly number[]): FlightNode | null {
  let best: FlightNode | null = null;
  let bd = Infinity;
  for (const n of sideNodes(content, side, map)) {
    const d = Math.hypot(n.at[0] - at[0], n.at[1] - at[1]);
    if (d < bd) [best, bd] = [n, d];
  }
  return best;
}

/**
 * The flight masters of a zone for a side: the nodes the world puts in the zone (`FlightNode.zone`: the ground the master stands on). A zone the side has no
 * master in takes one of a neighbour's: among the side's masters standing in its picture, the one nearest to a graveyard of the side that the picture holds (a town
 * at its border: Thalanaar for the Alliance in Thousand Needles, not Marshal's Refuge across the crater's wall; Darkshire in Deadwind Pass); with no master or no
 * such graveyard in the picture, the side's node nearest to the middle of the zone's box on its continent. None for a zone with no position (the synthetic test
 * dump) or a continent the side has no node on.
 */
export function zoneNodes(content: Content, side: FlightSide, zd: ZoneDef): FlightNode[] {
  const net = content.flights;
  if (!net) return [];
  const ix = indexOf(net);
  const key = `${side}|${zd.id}`;
  let list = ix.zoneNodes.get(key);
  if (!list) {
    list = sideNodes(content, side).filter((n) => n.zone === zd.id);
    if (!list.length && zd.extent) {
      const b = zd.extent.box;
      const held = (at: readonly number[]): boolean => at[0] >= b[0] && at[0] <= b[2] && at[1] >= b[1] && at[1] <= b[3];
      const all = sideNodes(content, side, zd.extent.map);
      const here = all.filter((n) => held(n.at));
      const yards = here.length ? (zd.places?.graveyards ?? []).filter((m) => (!m.side || m.side === side) && held(m.at)).map((m) => m.at) : [];
      let near: FlightNode | null = null;
      let bd = Infinity;
      for (const n of here.length ? here : all) {
        for (const at of yards.length ? yards : [[(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]]) {
          const d = Math.hypot(n.at[0] - at[0], n.at[1] - at[1]);
          if (d < bd) [near, bd] = [n, d];
        }
      }
      if (near) list = [near];
    }
    ix.zoneNodes.set(key, list);
  }
  return list;
}

/** The ids of the masters a hero knows after arriving in a zone: those he knew and the zone's for the side (each once). */
export function learned(content: Content, side: FlightSide, zd: ZoneDef, known: readonly string[]): string[] {
  const out = [...known];
  for (const n of zoneNodes(content, side, zd)) if (!out.includes(n.id)) out.push(n.id);
  return out;
}
