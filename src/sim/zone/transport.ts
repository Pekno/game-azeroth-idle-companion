import type { TransportDef } from '../../content/types.ts';
import { bit, WALK_CELL } from '../../content/walk-grids.ts';
import { zoneById } from '../../content/index.ts';
import { CONFIG } from '../config.ts';
import { routeBetween } from './path.ts';
import type { Game } from '../game.ts';
import { sideOf, type Pt } from './walk.ts';
import type { TripRide } from './types.ts';

/*
 * The crossing between continents (issue #306, docs/content/transports.md): a trip that changes continent goes to the dock of one of Classic's boats or zeppelins,
 * rides it for the real time of the crossing (`TransportDef.rideMs`, the world's) and goes on from the far dock, a chain of two when that is the shortest. Pure: nothing
 * here draws from a stream or changes the game. The price of the parts between two places (the walks and the flight) is the caller's (`Ordinary`), as the trips
 * already price them; a ride is the world's number, nothing else.
 */

/** A place of a crossing: a continent, the zone it stands in (missing for a capital, which has none) and where. */
export interface Place {
  map: number;
  zone?: string;
  at: Pt;
  /** A boarding point: the walks to and from it are dry (no swimming), the owner's rule for a ship's pier. */
  dock?: true;
  /** The layer of a boarding point's node (see `Boarding`). */
  layer?: number;
}

/** The ordinary means between two places of one continent, in game ms (the walk, or the flight to the other zone and the walk from it): `errand.ts`'s. */
export type Ordinary = (a: Place, b: Place) => number;

/** A boarding point: where, and the layer of the grid's node there (0 the ground, 1 and up a pier's deck over the water). */
export interface Boarding {
  at: Pt;
  layer: number;
}

/** One crossing: its time in game ms, and each ride in it from its own start (`at` counts from the start of the crossing). */
export interface Crossing {
  ms: number;
  rides: TripRide[];
}

/**
 * Where a hero boards, and lands from, a transport at its dock end (issue #306, the owner, 2026-12-09, on #331: « Since the boat can't be accessed through the water you need
 * to stand on a pier to access it »): the cell of the zone's walk grid nearest to the dock's `at` that can be stood on (the shore, a pier's deck: ground that is not water, or a floor), within
 * `walk.trip.dockReachYd`, that a **dry** route from the zone's flight master reaches (`routeBetween`'s `dry`: no swimming, even where a swim is quicker). A ship's `at` is its
 * stop out in the water; the point is the end of its pier. A zeppelin's tower is ground, and its own cell is the point. Null when there is none: a dock with no dry boarding point
 * is an error of the world's grid, which `boat-trips.test.ts` says for every dock of the real world, and the transport is not used. A zone with no grid keeps `at`. Pure and
 * remembered per content. The route's own yards swum are the check (a place is taken by x and y, so a cell the route reaches as water is passed over): it must swim 0.
 */
export function boardingPoint(g: Game, t: TransportDef, end: 0 | 1): Boarding | null {
  const d = t.docks[end];
  let memo = boardings.get(g.content);
  if (!memo) boardings.set(g.content, (memo = new Map()));
  const key = `${t.id}|${end}`;
  if (memo.has(key)) return memo.get(key)!;
  const grid = d.zone ? g.content.walkGrids?.[d.zone] : undefined;
  let out: Boarding | null = { at: [d.at[0], d.at[1]], layer: 0 };
  if (grid) {
    out = null;
    const zd = zoneById(g.content, d.zone!);
    let fm: [number, number] | null = null;
    let fd = Infinity;
    for (const l of zd?.places?.flights ?? []) {
      const dd = Math.hypot(l.at[0] - d.at[0], l.at[1] - d.at[1]);
      if (dd < fd) [fm, fd] = [[l.at[0], l.at[1]], dd];
    }
    const r0 = Math.floor((grid.x0 - d.at[0]) / WALK_CELL);
    const c0 = Math.floor((grid.y0 - d.at[1]) / WALK_CELL);
    const max = Math.ceil(CONFIG.zone.walk.trip.dockReachYd / WALK_CELL);
    // The nodes that can be stood on: a cell of the ground that is not water (layer 0), and a floor's cell (a pier's deck, layer 1 and up), the nearest first.
    const cands: Array<[d2: number, r: number, c: number, layer: number]> = [];
    for (let dr = -max; dr <= max; dr++) {
      for (let dc = -max; dc <= max; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        const d2 = dr * dr + dc * dc;
        if (d2 > max * max || r < 0 || c < 0 || r >= grid.rows || c >= grid.cols) continue;
        const k = r * grid.cols + c;
        if (bit(grid.pass, k) && !bit(grid.water, k)) cands.push([d2, r, c, 0]);
        (grid.floors ?? []).forEach((f, i) => {
          if (bit(f, k)) cands.push([d2, r, c, i + 1]);
        });
      }
    }
    cands.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3]);
    for (const [, r, c, layer] of cands.slice(0, BOARDING_TRIES)) {
      const at: [number, number] = [Math.round(grid.x0 - (r + 0.5) * WALK_CELL), Math.round(grid.y0 - (c + 0.5) * WALK_CELL)];
      const way = fm ? routeBetween(g, fm, at, d.zone, false, true, [undefined, layer]) : null;
      if (!fm || (way && way.waterYd === 0)) {
        out = { at, layer };
        break;
      }
    }
  }
  memo.set(key, out);
  return out;
}
/** How many of the nearest cells of ground are tried, nearest first (the route is the check). */
const BOARDING_TRIES = 60;
const boardings = new WeakMap<object, Map<string, Boarding | null>>();

/** The transports the hero's side may ride: a transport with no `side` is for both (Booty Bay and Ratchet), in the world's order. */
export const ridable = (g: Game): TransportDef[] => {
  const side = sideOf(g);
  // (A ferry whose two docks are in one zone is a walk of that zone's grid, not a crossing of the trips: left out.)
  return (g.content.transports ?? []).filter((t) => (!t.side || t.side === side) && t.docks[0].zone !== t.docks[1].zone);
};

/**
 * The wait for the transport at a dock: none, the boarding is instant (the owner, 2026-12-09, issue #306). **The one place the real wait is added** (#307): the time from
 * `arrivalMs` (the game ms the hero stands at the dock `end` of `t`, counted from the start of the trip) to the transport's next `arriveMs + k * periodMs` there, boarding while it stands.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const boardWaitMs = (_g: Game, _t: TransportDef, _end: 0 | 1, _arrivalMs: number): number => 0;

interface Node {
  place: Place;
  /** A boarding node (a dock end, the transport leaves from it) or an alighting one (it arrived there). */
  board?: { t: TransportDef; end: 0 | 1 };
  alight?: { t: TransportDef; end: 0 | 1 };
}

interface Edge {
  from: number;
  ms: number;
  ride?: { t: TransportDef; end: 0 | 1 };
}

/**
 * The shortest way from `from` to `to`, two places on different continents: the ordinary means to the dock of a transport the hero's side may ride, its ride, and from
 * the far dock the ordinary means to `to` or to the dock of another transport (a chain). The shortest total time wins, the world's order of the transports breaking a
 * tie. Null when no transport serves the pair for the side (the caller's trip is then not made: nothing is invented).
 */
export function crossing(g: Game, from: Place, to: Place, ordinary: Ordinary): Crossing | null {
  const nodes: Node[] = [{ place: from }, { place: to }];
  for (const t of ridable(g)) {
    const piers = [boardingPoint(g, t, 0), boardingPoint(g, t, 1)];
    if (!piers[0] || !piers[1]) continue;
    for (const end of [0, 1] as const) {
      const place: Place = { map: t.docks[end].map, zone: t.docks[end].zone, at: piers[end]!.at, layer: piers[end]!.layer, dock: true };
      nodes.push({ place, board: { t, end } }, { place, alight: { t, end } });
    }
  }
  const best = nodes.map(() => Infinity);
  const prev: (Edge | null)[] = nodes.map(() => null);
  const done = nodes.map(() => false);
  best[0] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && best[i] < Infinity && (u < 0 || best[i] < best[u])) u = i;
    if (u < 0 || u === 1) break;
    done[u] = true;
    const a = nodes[u];
    const relax = (v: number, ms: number, ride?: Edge['ride']): void => {
      if (best[u] + ms < best[v]) {
        best[v] = best[u] + ms;
        prev[v] = { from: u, ms, ...(ride ? { ride } : {}) };
      }
    };
    if (a.board) {
      // The ride: to the alighting node of the other end, for the crossing's own time in that direction.
      const { t, end } = a.board;
      const v = nodes.findIndex((n) => n.alight?.t === t && n.alight.end === 1 - end);
      relax(v, boardWaitMs(g, t, end, best[u]) + t.rideMs[end], { t, end });
      continue;
    }
    // From the start or a landing: on to the target, or to a dock of the same continent.
    for (let v = 1; v < nodes.length; v++) {
      const b = nodes[v];
      if (done[v] || v === u || b.alight || b.place.map !== a.place.map) continue;
      relax(v, ordinary(a.place, b.place));
    }
  }
  if (best[1] === Infinity) return null;
  const edges: Edge[] = [];
  for (let v = 1; prev[v]; v = prev[v]!.from) edges.unshift(prev[v]!);
  const rides: TripRide[] = [];
  let at = 0;
  for (const e of edges) {
    if (e.ride) {
      const { t, end } = e.ride;
      rides.push({ at, ms: e.ms, kind: t.kind, dock: t.docks[1 - end].name, transport: t.id });
    }
    at += e.ms;
  }
  return { ms: best[1], rides };
}
