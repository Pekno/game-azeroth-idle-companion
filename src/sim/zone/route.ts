import { tr } from '../../i18n/index.ts';
import { zoneById } from '../../content/index.ts';
import type { FlightLine, FlightNode, TransportDef, ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { linesFrom, nodeById, zoneNodes } from '../flights.ts';
import type { Game } from '../game.ts';
import { homeWalkMs, roadK } from '../mount.ts';
import { crossGround } from './cross.ts';
import { routeBetween, routeMs } from './path.ts';
import { WALK_CELL } from '../../content/walk-grids.ts';
import { mapOfZone, type PlaceAt } from './places.ts';
import { boardWaitMs, boardingPoint, ferriesIn, ridable, type Place } from './transport.ts';
import type { Town } from '../towns.ts';
import type { RouteLeg, TravelRoute } from './types.ts';
import { mastersAlong } from './discover.ts';
import { heroAt, homeSpot, homeWalk, realWalks, sideOf, type Pt } from './walk.ts';

const F = CONFIG.zone.flight;
const RUN = CONFIG.zone.pace.runYps;

/*
 * The price of a way (issue #339, step 2; docs/sim/flights.md, docs/sim/travel-and-town.md): `tripTo(g, dest)` is the legs a hero would take from where he stands to a zone's Town or to a
 * spot of a zone (or a capital's street, outside every zone) and their real time; `planZoneRoute` is the part between two Towns, which a zone change plays (`travel.ts`). Pure and
 * Game-state-only: nothing here draws from a stream, changes the game or pays; the caller plays and pays.
 *
 * One Dijkstra, by time (the lower fare breaking a tie), over a small graph: the start, the goals, the flight masters the hero KNOWS (`Player.taxi`), and the two ends of each transport
 * the hero's side may ride. Its edges:
 * - **a line** of Classic's network between two known masters, at the line's real time and fare; several lines are flown through without landing at the junctions (the owner on #326), so the
 *   times and the fares add;
 * - **a transport's ride** from a dock to the other (the real wait for it at the clock the hero reaches the dock, `boardWaitMs`, and its `rideMs`), boarded from its pier, dry (`boardingPoint`);
 * - **the ground** between two places of one continent: inside one zone the walk grid's path when one end is the start, a goal or a dock (the paths of #286), else the straight line at the run speed
 *   (`pace.runYps`, divided by the hero's mount or road spell: `roadK`). **Between two zones** the walk grids stop at their border: the Dijkstra prices the straight line (a path over a grid for every pair of places across the continent would be a search each); the walk it chooses is then
 *   cut where one zone's ground ends and the next's begins and each stretch is walked over its own grid (`cross.ts`, #499), when an end is exact (the start, a goal, a dock), the straight line when a stretch
 *   has no way. The legs' time and the route's follow the real walk. An island zone (`flight.islands`: Teldrassil) has none out of itself: it is
 *   left by its transport.
 * A hero who knows no master at the destination reaches it on foot from the nearest known place (the first time in a zone: Classic's way, from a neighbour or by the boat) and learns its masters on
 * arrival. A flight needs the fare in the purse: short of it the hero walks (`walkedFor`), and the boats are free.
 * Cost: a handful of arrays of the known masters (at most the network's 61) and the docks (16), the ground between every pair relaxed once (a few thousand `hypot`s), the grid paths only from the
 * start and to the goals (cached by `routeBetween`): about a tenth of a millisecond a destination once the paths are warm.
 */

/** A named place of a route: where, and what the legs say of it. */
interface Stop {
  place: Place;
  name: string;
}

interface Node extends Stop {
  kind: 'start' | 'goal' | 'master' | 'board' | 'alight';
  /** The grid's own path is used to and from this one inside a zone (the start, a goal, a dock). */
  exact: boolean;
  master?: FlightNode;
  ride?: { t: TransportDef; end: 0 | 1 };
}

interface Edge {
  from: number;
  to: number;
  ms: number;
  fare: number;
  kind: 'walk' | 'fly' | 'ride';
  yd: number;
  line?: FlightLine;
  wait?: number;
}

const islands = new Set<string>(F.islands);

/** Whether the ground joins two places: one continent, and neither on an island unless it is the same zone. */
const groundOk = (a: Place, b: Place): boolean => a.map === b.map && (a.zone === b.zone || !((a.zone && islands.has(a.zone)) || (b.zone && islands.has(b.zone))));

/**
 * The time on foot between two places of one continent, and the yards walked: the path over the zone's grid inside one zone when one end is `exact`, else the straight line. The one place
 * the ground between zones is priced. A dry end (a dock's pier) is walked to dry.
 */
function groundMs(g: Game, a: Node, b: Node, k: number): { ms: number; yd: number } {
  if (a.place.at[0] === b.place.at[0] && a.place.at[1] === b.place.at[1]) return { ms: 0, yd: 0 };
  const zone = a.place.zone;
  if (zone && zone === b.place.zone && (a.exact || b.exact) && g.content.walkGrids?.[zone]) {
    const route = routeBetween(g, a.place.at, b.place.at, zone, false, !!(a.place.dock || b.place.dock), [a.place.layer, b.place.layer]);
    if (route) return { ms: routeMs(route, k), yd: route.yd };
  }
  return straightMs(a.place, b.place, k);
}

const straightMs = (a: Place, b: Place, k: number): { ms: number; yd: number } => {
  const yd = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
  return { ms: ((yd / RUN) * 1000) / k, yd };
};

/** A rectangle of the world: where a zone's grid has ground, on its map. */
type Box = { map: number; x0: number; x1: number; y0: number; y1: number };

/**
 * The zones where the ground is quicker than the straight line (#541): a same-zone ferry of the hero's side (`ferriesIn`) or a link of the zone's grid that spans more yards than its ride at the quickest pace
 * (`mount.speed`: Teldrassil's hand link joins two parts of the island in no time). Everywhere else a path over the grids is never shorter than the line, so a trip priced by the lines is a lower bound of the real one.
 * The box is the grid's own (`crossGround` gives a stretch of the line to a zone only where its grid has ground).
 */
function quickZones(g: Game): Box[] {
  const kMax = Math.max(...CONFIG.mount.speed, ...Object.values(CONFIG.mount.roadSpells));
  const out: Box[] = [];
  for (const z of g.content.zones) {
    const grid = g.content.walkGrids?.[z.id];
    if (!grid || !z.extent) continue;
    const N = grid.rows * grid.cols;
    const at = (n: number): Pt => {
      const c = n % N;
      const r = Math.floor(c / grid.cols);
      return [grid.x0 - (r + 0.5) * WALK_CELL, grid.y0 - (c - r * grid.cols + 0.5) * WALK_CELL];
    };
    if (ferriesIn(g, z.id).length || grid.links.some((l) => (Math.hypot(at(l.a)[0] - at(l.b)[0], at(l.a)[1] - at(l.b)[1]) / (RUN * kMax)) * 1000 > l.ms)) {
      out.push({ map: z.extent.map, x0: grid.x0 - grid.rows * WALK_CELL, x1: grid.x0, y0: grid.y0 - grid.cols * WALK_CELL, y1: grid.y0 });
    }
  }
  return out;
}

/** Whether the line between two places meets one of the quick zones (Liang-Barsky): its price is then the real one, not the line's. */
function quickAround(boxes: Box[], a: Place, b: Place): boolean {
  const dx = b.at[0] - a.at[0];
  const dy = b.at[1] - a.at[1];
  return boxes.some((x) => {
    if (x.map !== a.map) return false;
    let t0 = 0;
    let t1 = 1;
    for (const [p, q] of [[-dx, a.at[0] - x.x0], [dx, x.x1 - a.at[0]], [-dy, a.at[1] - x.y0], [dy, x.y1 - a.at[1]]]) {
      if (p === 0) {
        if (q < 0) return false;
      } else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    return t0 <= t1;
  });
}

/** The masters (not known yet) near the straight line a walk follows: what the walker passes and learns (`flight.discoverYd`). */
const passed = (g: Game, a: Place, b: Place): string[] => mastersAlong(g, [a.at, b.at], a.map);

/** What `routeFrom` finds: the legs in order, their time and fare. */
export interface Found {
  ms: number;
  fare: number;
  legs: RouteLeg[];
  /** The index of the goal reached. */
  goal: number;
}

/**
 * The quickest way from one place to the first reached of several goals (the spots of one destination), starting at game time `startMs`, over the masters the hero knows; `fly` false takes no
 * line (a hero who cannot pay). Null when none is reachable (an island with no transport for the side, a goal on a continent no transport serves).
 */
export function routeFrom(g: Game, from: Stop, goals: readonly Stop[], startMs: number, fly: boolean, optimistic = false): Found | null {
  const quick = optimistic ? quickZones(g) : null;
  const side = sideOf(g);
  const k = roadK(g);
  const nodes: Node[] = [{ ...from, kind: 'start', exact: true }];
  const goalAt = nodes.length;
  for (const s of goals) nodes.push({ ...s, kind: 'goal', exact: true });
  const byMaster = new Map<string, number>();
  for (const id of g.player.taxi) {
    const m = nodeById(g.content, id);
    if (!m || !m.sides.includes(side)) continue;
    byMaster.set(id, nodes.length);
    nodes.push({ place: { map: m.map, ...(m.zone ? { zone: m.zone } : {}), at: [m.at[0], m.at[1]] }, name: m.name, kind: 'master', exact: false, master: m });
  }
  const boards: number[] = [];
  const alights = new Map<string, number>();
  for (const t of ridable(g)) {
    const piers = [boardingPoint(g, t, 0), boardingPoint(g, t, 1)];
    if (!piers[0] || !piers[1]) continue;
    for (const end of [0, 1] as const) {
      const d = t.docks[end];
      const place: Place = { map: d.map, ...(d.zone ? { zone: d.zone } : {}), at: piers[end]!.at, layer: piers[end]!.layer, dock: true };
      boards.push(nodes.length);
      nodes.push({ place, name: d.name, kind: 'board', exact: true, ride: { t, end } });
      alights.set(`${t.id}|${end}`, nodes.length);
      nodes.push({ place, name: d.name, kind: 'alight', exact: true, ride: { t, end } });
    }
  }
  const n = nodes.length;
  const ms = new Array<number>(n).fill(Infinity);
  const fare = new Array<number>(n).fill(0);
  const prev = new Array<Edge | null>(n).fill(null);
  const done = new Array<boolean>(n).fill(false);
  ms[0] = 0;
  let end = -1;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && ms[i] < Infinity && (u < 0 || ms[i] < ms[u] || (ms[i] === ms[u] && fare[i] < fare[u]))) u = i;
    if (u < 0) break;
    done[u] = true;
    const a = nodes[u];
    if (a.kind === 'goal') {
      end = u;
      break;
    }
    const relax = (v: number, e: Omit<Edge, 'from' | 'to'>): void => {
      const m = ms[u] + e.ms;
      const f = fare[u] + e.fare;
      if (m < ms[v] || (m === ms[v] && f < fare[v])) {
        ms[v] = m;
        fare[v] = f;
        prev[v] = { from: u, to: v, ...e };
      }
    };
    if (a.kind === 'board') {
      // The ride: to the other end's alighting node, for the real wait at the clock the hero is at the dock and the crossing.
      const { t, end: e } = a.ride!;
      const v = alights.get(`${t.id}|${1 - e}`)!;
      const wait = boardWaitMs(t, e, startMs + ms[u]);
      relax(v, { ms: wait + t.rideMs[e], fare: 0, kind: 'ride', yd: 0, wait });
      continue;
    }
    if (a.kind === 'master' && fly) {
      for (const l of linesFrom(g.content, side, a.master!.id)) {
        const v = byMaster.get(l.to);
        if (v !== undefined) relax(v, { ms: l.timeMs, fare: Math.round(l.fare * F.fare), kind: 'fly', yd: 0, line: l });
      }
    }
    // The ground, from the start, a master or a landing: on to every other place of the continent (not into a start, not into a landing: those are reached by their ride).
    for (let v = 1; v < n; v++) {
      const b = nodes[v];
      if (done[v] || v === u || b.kind === 'alight' || !groundOk(a.place, b.place)) continue;
      // (A master the goal stands at, or the start's own: no need to walk through a place twice.)
      const w = quick && !quickAround(quick, a.place, b.place) ? straightMs(a.place, b.place, k) : groundMs(g, a, b, k);
      relax(v, { ms: w.ms, fare: 0, kind: 'walk', yd: w.yd });
    }
  }
  if (end < 0) return null;
  const path: Edge[] = [];
  for (let v = end; prev[v]; v = prev[v]!.from) path.unshift(prev[v]!);
  const legs: RouteLeg[] = [];
  let total = ms[end];
  for (const e of path) {
    const a = nodes[e.from];
    const b = nodes[e.to];
    if (e.kind === 'fly') {
      const last = legs[legs.length - 1];
      if (last?.kind === 'fly') {
        last.ms += e.ms;
        last.fare = (last.fare ?? 0) + e.fare;
        last.to = b.name;
      } else legs.push({ kind: 'fly', ms: e.ms, from: a.name, to: b.name, fare: e.fare });
    } else if (e.kind === 'ride') {
      const { t, end: de } = a.ride!;
      const stay = t.docks[de].departMs - t.docks[de].arriveMs;
      const wait = e.wait ?? 0;
      if (wait > 0) legs.push({ kind: 'wait', ms: wait, from: a.name, to: b.name, by: t.kind, transport: t.id, dockAt: wait - Math.min(wait, stay) });
      legs.push({ kind: 'ride', ms: t.rideMs[de], from: a.name, to: b.name, by: t.kind, transport: t.id });
    } else if (e.ms > 0) {
      const learn = passed(g, a.place, b.place);
      // A walk from one zone into another is walked over the grids of the zones it crosses, when one end is exact (the line stays straight where a stretch has no way).
      const cross = a.place.zone && b.place.zone && a.place.zone !== b.place.zone && (a.exact || b.exact) && !(quick && !quickAround(quick, a.place, b.place)) ? crossGround(g, a.place, b.place, k) : null;
      if (cross) total += cross.ms - e.ms;
      legs.push({ kind: 'walk', ms: cross?.ms ?? e.ms, from: a.name, to: b.name, yd: Math.round(cross?.yd ?? e.yd), fromAt: [a.place.at[0], a.place.at[1]], toAt: [b.place.at[0], b.place.at[1]], ...(learn.length ? { learn } : {}), ...(cross ? { pieces: cross.pieces } : {}) });
    }
  }
  return { ms: total, fare: fare[end], legs, goal: end - goalAt };
}

/** A copy of a route (the saved one and the played one are never the same object). */
export const cloneRoute = (r: TravelRoute): TravelRoute => ({ ...r, legs: r.legs.map((l) => ({ ...l, ...(l.learn ? { learn: [...l.learn] } : {}) })) });

/** A zone's Town as a place: its first master of the hero's side (where a flight lands), else the middle of its box. Null for a zone with no position. */
export function townStop(g: Game, zd: ZoneDef): Stop | null {
  if (!zd.extent) return null;
  const m = zoneNodes(g.content, sideOf(g), zd)[0];
  const b = zd.extent.box;
  const at: Pt = m ? [m.at[0], m.at[1]] : [Math.round((b[0] + b[2]) / 2), Math.round((b[1] + b[3]) / 2)];
  return { place: { map: zd.extent.map, zone: zd.id, at }, name: m?.name ?? zd.name };
}

/**
 * The walk from where the Hearthstone lands (`homeSpot`: the start bind, else the inn) to the zone's flight master, the first leg of a zone change (issue #470): over the walk grid at the hero's pace
 * (`roadK`). Null when home and master are one town (within `walk.hubRadius`), or the zone has no positions.
 */
export function homeLeg(g: Game, from: ZoneDef, stop: Stop): RouteLeg | null {
  if (!from.extent) return null;
  const z = g.zone;
  const home = homeSpot(g, z.at && z.atZone === g.player.zone ? z.at : null, from);
  const to = stop.place.at;
  const crow = Math.hypot(home.at[0] - to[0], home.at[1] - to[1]);
  if (crow <= CONFIG.zone.walk.hubRadius) return null;
  const route = routeBetween(g, home.at, to, from.id);
  // No grid path: no walk (never a straight line through walls and water).
  if (!route) return null;
  const ms = Math.max(1, Math.round(routeMs(route, roadK(g))));
  return { kind: 'walk', ms, from: home.name, to: stop.name, yd: Math.round(route.yd), fromAt: [home.at[0], home.at[1]], toAt: [to[0], to[1]], home: true };
}

/**
 * The way between two zones' Towns, the part of a zone change that is the flight: planned for a start at game time `startMs`, the flights over the known masters when the hero can pay them
 * (the fare of the whole route in the purse), else on foot and by the boats. Null for a world with no positions (the flat flight stays) or when no way exists.
 */
export function planZoneRoute(g: Game, from: ZoneDef, to: ZoneDef, startMs: number, withHome = true): TravelRoute | null {
  const a = townStop(g, from);
  const b = townStop(g, to);
  if (!a || !b || !g.content.flights) return null;
  const lead = withHome ? homeLeg(g, from, a) : null;
  const t0 = startMs + (lead?.ms ?? 0);
  let found = routeFrom(g, a, [b], t0, true);
  let walkedFor: TravelRoute['walkedFor'];
  if (found && found.fare > g.player.gold) {
    found = routeFrom(g, a, [b], t0, false);
    walkedFor = 'money';
  }
  if (!found) return null;
  const legs = [...(lead ? [lead] : []), ...found.legs.map((l) => ({ ...l, ms: Math.round(l.ms) }))];
  return { ms: legs.reduce((s, l) => s + l.ms, 0), fare: found.fare, legs, ...(walkedFor ? { walkedFor } : {}) };
}

/** What a trip from where the hero stands costs: the lead (the stone or the walk home, and the Town's street), then the legs of the route. */
export interface Trip {
  /** The whole time, the lead included. */
  ms: number;
  /** The time before the route starts: the hearthstone's cast (`hearth`) or the walk home from where the hero stands (`homeWalk`), and the Town's street to the flight master (zero for a goal in the hero's own zone). */
  lead: number;
  /** The Hearthstone is cast for the lead. */
  hearth: boolean;
  fare: number;
  legs: RouteLeg[];
  walkedFor?: 'money';
}

/** A destination: a zone (its Town) or a place of a zone, or outside every zone (a capital's street): `PlaceAt` of `places.ts`. */
export type Dest = ZoneDef | PlaceAt;

const isZone = (d: Dest): d is ZoneDef => 'minLevel' in d;

/** The spots of a destination worth pricing: the three biggest clusters (a `Spot`'s fourth number is how many points it holds), the biggest first. */
const spotsOf = (p: PlaceAt): Pt[] => [...p.spots].sort((a, b) => b[3] - a[3]).slice(0, 3).map((s) => [s[0], s[1]]);

/**
 * What it takes to be there, from where the hero stands now: for a place of the hero's own zone, the walk over the grid; for a zone's Town or a place elsewhere, the lead of a zone change (the
 * Hearthstone to the inn when it is ready, else the walk home from where he stands; then the Town's street to the flight master) and the route from this zone's Town: flights over the lines of the masters
 * he knows, boats with their real wait, ground between zones, and the last walk to the spot. The time is the real one (`ms`), the fare in copper. Null when no way exists, or the world has no positions.
 * A zone's Town as the destination is the arrival a zone change plays: the same legs, so the price is what the leg takes.
 */
export function tripTo(g: Game, dest: Dest, optimistic = false): Trip | null {
  if (!realWalks(g) || !g.content.flights) return null;
  const here = g.zoneDef();
  const zone = isZone(dest) ? dest.id : dest.zone;
  const goals: Stop[] = [];
  if (isZone(dest)) {
    const s = townStop(g, dest);
    if (!s) return null;
    goals.push(s);
  } else {
    const map = dest.map ?? (dest.zone ? mapOfZone(g.content, dest.zone) : null);
    if (map === null) return null;
    const name = dest.zone ? (zoneById(g.content, dest.zone)?.name ?? dest.zone) : tr('la capitale');
    for (const at of spotsOf(dest)) goals.push({ place: { map, ...(dest.zone ? { zone: dest.zone } : {}), at }, name });
  }
  if (zone === here.id) {
    // The hero's own zone: a walk, none for a Town he stands in.
    if (isZone(dest)) return { ms: 0, lead: 0, hearth: false, fare: 0, legs: [] };
    const from = heroAt(g);
    let best: { ms: number; yd: number } | null = null;
    for (const s of goals) {
      const route = routeBetween(g, from, s.place.at, here.id);
      const yd = route?.yd ?? Math.hypot(from[0] - s.place.at[0], from[1] - s.place.at[1]);
      const ms = route ? routeMs(route, roadK(g)) : ((yd / RUN) * 1000) / roadK(g);
      if (!best || ms < best.ms) best = { ms, yd };
    }
    if (!best) return null;
    return { ms: Math.round(best.ms), lead: 0, hearth: false, fare: 0, legs: best.ms > 0 ? [{ kind: 'walk', ms: Math.round(best.ms), from: here.name, to: goals[0].name, yd: Math.round(best.yd) }] : [] };
  }
  const start = townStop(g, here);
  if (!start) return null;
  const hearth = g.player.hearthCd <= 0;
  const homeLegMs = homeLeg(g, here, start);
  // The walk home is the one played (`homeWalk`: the path from where he stands), not the road walked out: on a route the outing has no length, so the road
  // walked grows past the planner's horizon and no zone was ever worth the trip while the stone was on its cooldown (#481).
  const lead = (hearth ? CONFIG.zone.inn.hearthMs : homeWalk(g, homeWalkMs(g))) + (homeLegMs ? 0 : F.townMs);
  const t0 = g.time + lead + (homeLegMs?.ms ?? 0);
  let found = routeFrom(g, start, goals, t0, true, optimistic);
  let walkedFor: Trip['walkedFor'];
  if (found && found.fare > g.player.gold) {
    found = routeFrom(g, start, goals, t0, false, optimistic);
    walkedFor = 'money';
  }
  if (!found) return null;
  const legs = [...(homeLegMs ? [homeLegMs] : []), ...found.legs.map((l) => ({ ...l, ms: Math.round(l.ms) }))];
  return { ms: Math.round(lead) + legs.reduce((s, l) => s + l.ms, 0), lead: Math.round(lead), hearth, fare: found.fare, legs, ...(walkedFor ? { walkedFor } : {}) };
}

/**
 * The trip from the home town to another town (issue #502: the class trainer's), one way: the walk over the grid at the hero's pace when both stand in one zone, else the route between the two
 * (`routeFrom`: the flights he knows, the boats, the ground between zones) from the home town's place. The lead (the stone or the walk home) is not counted: the way home plays it first. The
 * fare is one way, in copper; the trip is paid out and back, so the fare of a route the purse cannot pay twice is repriced on foot, as `tripTo` does. Null when the walks are not real or no way exists.
 */
export function townTrip(g: Game, home: Town, town: Town): { ms: number; fare: number } | null {
  if (!realWalks(g)) return null;
  if (home.id === town.id) return { ms: 0, fare: 0 };
  if (home.zone === town.zone) {
    const route = routeBetween(g, home.at, town.at, town.zone);
    return route ? { ms: Math.max(1, Math.round(routeMs(route, roadK(g)))), fare: 0 } : null;
  }
  if (!g.content.flights) return null;
  const stop = (t: Town): Stop | null => {
    const map = mapOfZone(g.content, t.zone);
    return map === null ? null : { place: { map, zone: t.zone, at: [t.at[0], t.at[1]] }, name: t.name };
  };
  const a = stop(home);
  const b = stop(town);
  if (!a || !b) return null;
  let found = routeFrom(g, a, [b], g.time, true);
  if (found && found.fare * 2 > g.player.gold) found = routeFrom(g, a, [b], g.time, false);
  return found ? { ms: Math.max(1, Math.round(found.ms)), fare: found.fare } : null;
}
