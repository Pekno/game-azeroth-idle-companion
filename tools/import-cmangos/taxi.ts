import type { Table } from '../lib/item-icons.ts';

/*
 * The flight masters' flyers: the client's TaxiNodes table (wow.export CSV) gives each flight path node its position, its
 * continent, the sides that see it (`Flags`: 1 the Alliance, 2 the Horde; 0 never shown: Northshire Abbey, the
 * transports, the test nodes) and the creature that carries a side ("horde,alliance" in `MountCreatureID`). A zone's
 * flyer, for a side, is the commonest creature among that side's nodes in the zone; a zone with none takes the side's
 * nearest node of its continent.
 */

export type Side = 'alliance' | 'horde';
export const SIDES: readonly Side[] = ['alliance', 'horde'];

export interface TaxiNode {
  id: number;
  map: number;
  x: number;
  y: number;
  /** The creature that carries each side from here (0: none). */
  mount: Record<Side, number>;
  /** The sides that see the node. */
  sees: Record<Side, boolean>;
}

/** The table's nodes that count: on Eastern Kingdoms or Kalimdor (map 0 or 1), seen by a side that has a creature. */
export function taxiNodes(t: Table): TaxiNode[] {
  for (const c of ['ID', 'Pos', 'ContinentID', 'Flags', 'MountCreatureID']) if (!t.columns.includes(c)) throw new Error(`TaxiNodes.csv has no ${c} column`);
  const nodes: TaxiNode[] = [];
  for (const r of t.rows) {
    const map = Number(r.ContinentID);
    const flags = Number(r.Flags);
    if (map !== 0 && map !== 1) continue;
    const [x, y] = r.Pos.split(',').map(Number);
    const [horde, alliance] = r.MountCreatureID.split(',').map(Number);
    const node: TaxiNode = {
      id: Number(r.ID), map, x, y,
      mount: { alliance: alliance || 0, horde: horde || 0 },
      sees: { alliance: (flags & 1) !== 0, horde: (flags & 2) !== 0 },
    };
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(node.id)) throw new Error(`TaxiNodes.csv: node ${r.ID} has a position or id that isn't numbers`);
    if (SIDES.some((s) => node.sees[s] && node.mount[s])) nodes.push(node);
  }
  return nodes;
}

export interface ZoneAnchor {
  /** The zone's map and the centre of its spawns. */
  map: number;
  x: number;
  y: number;
}

/**
 * Each zone's flyer creature for each side. `zoneOf` maps a node to the world zone it stands in (null: none, the node
 * doesn't vote); `anchors` is each zone's map and centroid, for the nearest node when it has none of its own.
 */
export function zoneFlyers(nodes: readonly TaxiNode[], zoneOf: (n: TaxiNode) => number | null, anchors: ReadonlyMap<number, ZoneAnchor>): Map<number, Record<Side, number>> {
  const votes = new Map<number, Record<Side, Map<number, { n: number; first: number }>>>();
  for (const n of nodes) {
    const z = zoneOf(n);
    if (z === null) continue;
    const v = votes.get(z) ?? { alliance: new Map(), horde: new Map() };
    votes.set(z, v);
    for (const s of SIDES) {
      if (!n.sees[s] || !n.mount[s]) continue;
      const e = v[s].get(n.mount[s]) ?? { n: 0, first: n.id };
      e.n++;
      e.first = Math.min(e.first, n.id);
      v[s].set(n.mount[s], e);
    }
  }
  const out = new Map<number, Record<Side, number>>();
  for (const [z, a] of [...anchors].sort((p, q) => p[0] - q[0])) {
    const res = { alliance: 0, horde: 0 };
    for (const s of SIDES) {
      const own = [...(votes.get(z)?.[s] ?? [])].sort((p, q) => q[1].n - p[1].n || p[1].first - q[1].first)[0];
      if (own) res[s] = own[0];
      else {
        let best = Infinity;
        for (const n of nodes) {
          if (n.map !== a.map || !n.sees[s] || !n.mount[s]) continue;
          const d = Math.hypot(n.x - a.x, n.y - a.y);
          if (d < best) [best, res[s]] = [d, n.mount[s]];
        }
        if (!res[s]) throw new Error(`zone:${z}: no ${s} flight node on map ${a.map}`);
      }
    }
    out.set(z, res);
  }
  return out;
}
