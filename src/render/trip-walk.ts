import type { Game } from '../sim/game.ts';
import { sideNodes } from '../sim/flights.ts';
import { roadK } from '../sim/mount.ts';
import { routeBetween, routeMs } from '../sim/zone/path.ts';
import { townStop } from '../sim/zone/route.ts';
import { boardingPoint, ridable } from '../sim/zone/transport.ts';
import { routeNow, travelLegOf } from '../sim/zone/trip.ts';
import { sideOf } from '../sim/zone/walk.ts';
import { onRoute, type Pt, type SegKind, type WalkPath } from './zone-marks.ts';

/*
 * The walks of a zone change, as the maps read them (issue #415): while the group is on the flight's leg of a trip, the route's `walk` legs go from a master to a
 * master, a dock or a Town. The sim keeps them as legs of the saved route (names, yards, ms), not as a walk with a path; this reads them for the render, with no sim
 * change: the places by their names, the path over the zone's grid when both ends are in the hero's zone. Pure: no DOM, no picture.
 */

/** What the walk of a trip ends at: a flight master (known or not yet), a dock, a zone's Town, the inn or master of the way home. */
export type TripGoal = { kind: 'master'; id: string; known: boolean; name: string } | { kind: 'dock' | 'zone' | 'home'; name: string };

/** A place a route leg names. */
export interface TripPlace {
  at: Pt;
  map: number;
  zone?: string;
  goal: TripGoal;
}

/** The place of a name a route leg carries (`from` or `to`): a master of the hero's side, a dock of a transport he may ride, a zone's Town. Null for any other name. */
export function placeOfName(g: Game, name: string): TripPlace | null {
  const master = sideNodes(g.content, sideOf(g)).find((n) => n.name === name);
  if (master) return { at: [master.at[0], master.at[1]], map: master.map, ...(master.zone ? { zone: master.zone } : {}), goal: { kind: 'master', id: master.id, known: g.player.taxi.includes(master.id), name } };
  for (const t of ridable(g)) {
    for (const i of [0, 1] as const) {
      const d = t.docks[i];
      if (d.name !== name) continue;
      const at = boardingPoint(g, t, i)?.at ?? d.at;
      return { at: [at[0], at[1]], map: d.map, ...(d.zone ? { zone: d.zone } : {}), goal: { kind: 'dock', name } };
    }
  }
  const zd = g.content.zones.find((z) => z.name === name);
  const stop = zd ? townStop(g, zd) : null;
  if (zd && stop) return { at: [stop.place.at[0], stop.place.at[1]], map: stop.place.map, zone: zd.id, goal: { kind: 'zone', name } };
  return null;
}

/** The walk of the zone change's route under way, as the maps draw it. */
export interface TripWalk {
  at: Pt;
  heading: Pt | null;
  seg: SegKind | null;
  ahead: WalkPath | null;
  /** Where the walk ends. */
  to: Pt;
  goal: TripGoal;
  /** The yards and the ms left of the leg. */
  yd: number;
  ms: number;
}

/** The walk leg of a zone change's route the group is on now (the flight's leg, a `walk` stretch of the route), null otherwise or when a name does not resolve. */
export function tripWalk(g: Game): TripWalk | null {
  if (g.mode !== 'zone' || g.zone.phase !== 'travel' || travelLegOf(g).leg !== 'fly') return null;
  const rn = routeNow(g);
  if (!rn || rn.leg.kind !== 'walk') return null;
  const here = g.zoneDef().extent;
  // The way from the inn to the zone's own master (#470) names no master or dock: it carries its two ends.
  const a: TripPlace | null = rn.leg.home && rn.leg.fromAt && here ? { at: [rn.leg.fromAt[0], rn.leg.fromAt[1]], map: here.map, zone: g.player.zone, goal: { kind: 'home', name: rn.leg.from } } : placeOfName(g, rn.leg.from);
  const b = placeOfName(g, rn.leg.to);
  if (!a || !b || !here || a.map !== here.map) return null;
  const left = { yd: (rn.leg.yd ?? 0) * (1 - rn.p), ms: rn.leg.ms - rn.into };
  const zone = g.player.zone;
  if (a.zone === zone && b.zone === zone) {
    const route = routeBetween(g, a.at, b.at, zone);
    if (route) {
      const k = roadK(g);
      const r = onRoute(route, rn.p * routeMs(route, k), k);
      return { at: r.at, heading: r.heading, seg: r.seg, ahead: r.ahead, to: b.at, goal: b.goal, ...left };
    }
  }
  const at: Pt = [a.at[0] + (b.at[0] - a.at[0]) * rn.p, a.at[1] + (b.at[1] - a.at[1]) * rn.p];
  return { at, heading: [b.at[0] - a.at[0], b.at[1] - a.at[1]], seg: 'land', ahead: { pts: [at, b.at], kinds: ['land'] }, to: b.at, goal: b.goal, ...left };
}
