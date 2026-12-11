import { zoneById } from '../../content/index.ts';
import type { Landmark, QuestDef, Spot, ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { mountK, roadK, travelMsOf } from '../mount.ts';
import { questEntry, questLogged, questsReady } from '../quests.ts';
import { groupedFor } from '../quest-group.ts';
import { enderSpots, giverSpots, hubNext, logFull, logReady } from './log.ts';
import { dropShift } from './cast.ts';
import { routeBetween, routeMs, type Route } from './path.ts';
import { heroAt, homeSpot, nearestSpot, realWalks, remotePlace, usable, type Pt } from './walk.ts';
import { crossing, type Ordinary, type Place } from './transport.ts';
import type { TripInfo, TripRide, WalkLeg, ZoneTask } from './types.ts';

const W = CONFIG.zone.walk;
const RUN = CONFIG.zone.pace.runYps;

/*
 * The price of a quest trip (issue #298). A quest step whose giver or ender stands in another zone, or in a capital (no zone box, no grid), is a round trip:
 * the walk to the zone's flight master, the flight the sim already plays (`travelMsOf`, no fare), the walk from the landing to the NPC, and back the same way.
 * Pure: nothing here draws from a stream or changes the game; `tripLeg` plans the leg, the caller plays it.
 */

/** One errand of the hero's zone: a quest to hand in, or to take, at a place elsewhere. */
export interface Errand {
  kind: 'hand' | 'offer';
  def: QuestDef;
  place: { zone?: string; map?: number; at: Spot[] };
}

/** The errands that share a destination and a hub: the trip's. */
export interface ErrandGroup {
  key: string;
  zone?: string;
  map?: number;
  errands: Errand[];
  /** The spot of the first errand: where the trip's far walk ends. */
  at: Pt;
}

export const keyOf = (p: { zone?: string; map?: number }): string => (p.map !== undefined ? `map:${p.map}` : `zone:${p.zone}`);

/** The continents' words for a trip's name (the capitals have no zone). */
const CONTINENTS: Record<number, string> = { 0: 'Eastern Kingdoms', 1: 'Kalimdor' };

/**
 * The hero's zone's errands: the ready quests whose ender has no spot here and stands elsewhere, and the quests a giver elsewhere would offer (the log has room,
 * or a quest of another zone to put off, as `hubSpots` asks). Empty with no real walks.
 */
export function errandsOf(g: Game): Errand[] {
  const out: Errand[] = [];
  if (!realWalks(g)) return out;
  for (const t of logReady(g)) {
    if (enderSpots(g, t.plan.def, t.zone).length) continue;
    const place = remotePlace(g, t.plan.def.at?.ender, t.zone);
    if (place) out.push({ kind: 'hand', def: t.plan.def, place });
  }
  const room = !logFull(g) || g.zone.log.some((x: ZoneTask) => !x.done && x.zone !== g.player.zone && !groupedFor(g, x.plan.quest));
  if (room) {
    for (const def of questsReady(g, g.zoneDef())) {
      if (questLogged(g, questEntry(def)) || g.zone.log.some((t) => t.plan.def === def)) continue;
      if (giverSpots(g, def).length) continue;
      const place = remotePlace(g, def.at?.giver);
      if (place) out.push({ kind: 'offer', def, place });
    }
  }
  return out;
}

/**
 * The next trip: the errands grouped by destination (a zone, or a capital's continent) and by spot within `walk.hubRadius` of the group's first one, the
 * destinations already visited this outing left out; the group with the most errands, the key order breaking a tie. Null with none.
 */
export function nextErrand(g: Game): ErrandGroup | null {
  const done = g.zone.tripped;
  const groups: ErrandGroup[] = [];
  for (const e of errandsOf(g)) {
    const key = keyOf(e.place);
    if (done.includes(key) || !e.place.at.length) continue;
    const spot = e.place.at[0];
    const at: Pt = [spot[0], spot[1]];
    const grp = groups.find((x) => x.key === key && (nearestSpot(x.at, e.place.at)?.d ?? Infinity) <= W.hubRadius);
    if (grp) grp.errands.push(e);
    else groups.push({ key, zone: e.place.zone, map: e.place.map, errands: [e], at });
  }
  let best: ErrandGroup | null = null;
  for (const grp of groups) if (!best || grp.errands.length > best.errands.length || (grp.errands.length === best.errands.length && grp.key < best.key)) best = grp;
  return best;
}

/** The nearest flight master of the zone the hero's side may use, from `from`, else the zone's home. */
function flightSpot(g: Game, from: Pt, zd: ZoneDef): Pt {
  let best: Landmark | null = null;
  let bd = Infinity;
  for (const l of (zd.places?.flights ?? []).filter(usable(g))) {
    const d = Math.hypot(from[0] - l.at[0], from[1] - l.at[1]);
    if (d < bd) [best, bd] = [l, d];
  }
  return best ? [best.at[0], best.at[1]] : homeSpot(g, from, zd).at;
}

const walkMs = (route: Route | null, yd: number, k: number): number => (route ? routeMs(route, k) : ((yd / RUN) * 1000) / k);

/** The NPC of a trip: the giver or the ender of its first errand, by the quest's name for the person. */
const npcOf = (e: Errand): string => (e.kind === 'hand' ? e.def.ender : e.def.giver) ?? '';

/**
 * The time between two places of one continent by the trip's ordinary means: the walk when both are in one zone, else the walk to the flight master of the first's
 * zone (`from`'s own is the zone's flight master already: 0), the flight (`travelMsOf`, no fare) and the walk from the other zone's flight master. A capital has no
 * zone: its walk is `walk.trip.capitalYd` flat. The walk from a flight master to a place is the same both ways (the route from the master), so a round trip is symmetric.
 */
function ordinaryOf(g: Game): Ordinary {
  const k = mountK(g);
  /** The walk between the flight master of the zone and a place: dry when the place is a boarding point (a pier is walked to dry, even where a swim is quicker). */
  const toMaster = (p: Place): number => {
    const zd = p.zone ? zoneById(g.content, p.zone) : undefined;
    if (!zd?.extent) return walkMs(null, W.trip.capitalYd, k);
    const fm = flightSpot(g, p.at, zd);
    if (fm[0] === p.at[0] && fm[1] === p.at[1]) return 0;
    const route = routeBetween(g, fm, p.at, zd.id, false, !!p.dock, [undefined, p.layer]);
    return walkMs(route, route?.yd ?? Math.hypot(fm[0] - p.at[0], fm[1] - p.at[1]), k);
  };
  return (a, b) => {
    if (a.zone && a.zone === b.zone) {
      const route = routeBetween(g, a.at, b.at, a.zone, false, !!(a.dock || b.dock), [a.layer, b.layer]);
      return walkMs(route, route?.yd ?? Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]), k);
    }
    return toMaster(a) + travelMsOf(g) + toMaster(b);
  };
}

/**
 * The trip's leg, `then: 'errand'`: from where the hero stands to the zone's flight master (the leg's own walk), then the round trip priced in `trip.ms`: the flight
 * each way (`travelMsOf`) and the walk from the landing to the NPC and back (the far zone's route at the mount's pace, or `walk.trip.capitalYd` yards for a capital).
 * A trip to another continent takes the boat or the zeppelin instead of the flight over the sea (`crossing`, sim/zone/transport.ts: Classic's own transports the side
 * may ride, for their real crossing times, the shortest way each direction), and has no leg at all (null: the step is played where the hero stands) when no transport
 * serves the pair for the side. Null too for a world with no positions, or a destination zone the world lacks.
 */
export function tripLeg(g: Game, grp: ErrandGroup): WalkLeg | null {
  if (!realWalks(g)) return null;
  const zd = g.zoneDef();
  const from = heroAt(g);
  const fm = flightSpot(g, from, zd);
  const route = routeBetween(g, from, fm);
  const ydA = route?.yd ?? Math.hypot(from[0] - fm[0], from[1] - fm[1]);
  let ydB: number;
  let msB: number;
  let name: string;
  let map: number;
  let target: Place;
  let far: TripInfo['far'];
  if (grp.map !== undefined) {
    ydB = W.trip.capitalYd;
    msB = walkMs(null, ydB, mountK(g));
    name = CONTINENTS[grp.map] ?? 'la capitale';
    map = grp.map;
    target = { map, at: grp.at };
  } else {
    const zb = zoneById(g.content, grp.zone!);
    if (!zb?.extent) return null;
    const fmB = flightSpot(g, grp.at, zb);
    const routeB = routeBetween(g, fmB, grp.at, zb.id);
    ydB = routeB?.yd ?? Math.hypot(fmB[0] - grp.at[0], fmB[1] - grp.at[1]);
    far = { zone: zb.id, waterYd: 2 * (routeB?.waterYd ?? 0) };
    msB = walkMs(routeB, ydB, mountK(g));
    name = zb.name;
    map = zb.extent.map;
    target = { map, zone: zb.id, at: grp.at };
  }
  const walkA = walkMs(route, ydA, roadK(g));
  let roundMs = 2 * (travelMsOf(g) + msB);
  let rides: TripRide[] = [];
  if (map !== zd.extent!.map) {
    const ord = ordinaryOf(g);
    const start: Place = { map: zd.extent!.map, zone: zd.id, at: fm };
    // The waits are the ones the hero will really have: the crossing starts when the walk to the flight master ends (a pure function of the clock, see `boardWaitMs`).
    const t0 = g.time + walkA;
    const out = crossing(g, start, target, ord, t0);
    const back = out && crossing(g, target, start, ord, t0 + out.ms);
    if (!out || !back) return null;
    roundMs = out.ms + back.ms;
    const shift = (r: TripRide, by: number): TripRide => ({ ...r, at: by + r.at, dockAt: by + r.dockAt });
    rides = [...out.rides.map((r) => shift(r, walkA)), ...back.rides.map((r) => shift(r, walkA + out.ms))];
  }
  const first = grp.errands[0];
  const ms = walkA + roundMs;
  const trip: TripInfo = {
    key: grp.key,
    ...(grp.zone ? { zone: grp.zone } : {}),
    ...(grp.map !== undefined ? { map: grp.map } : {}),
    name,
    npc: npcOf(first),
    at: grp.at,
    ms,
    hands: grp.errands.filter((e) => e.kind === 'hand').length,
    offers: grp.errands.filter((e) => e.kind === 'offer').length,
    ...(rides.length ? { rides } : {}),
    ...(far ? { far } : {}),
  };
  return { kind: 'trip', from, to: fm, yd: ydA + 2 * ydB, step: g.zone.outing, ...(route ? { route } : {}), then: 'errand', trip };
}

/** A remote place is the destination of the trip just made (`ZoneState.errand`): the same key, within a hub's reach of the errand's spot. */
export function inErrand(g: Game, place: { zone?: string; map?: number; at: Spot[] } | null): boolean {
  const e = g.zone.errand;
  return !!e && !!place && e.key === keyOf(place) && (nearestSpot(e.at, place.at)?.d ?? Infinity) <= W.hubRadius;
}

const minutes = (ms: number): string => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`;
};

/** The chat line a trip starts with. */
export function tripLine(leg: WalkLeg): string {
  const t = leg.trip!;
  const what = [t.hands ? `${t.hands} quête${t.hands > 1 ? 's' : ''} à rendre` : '', t.offers ? `${t.offers} quête${t.offers > 1 ? 's' : ''} à prendre` : ''].filter(Boolean).join(', ');
  return `Tu pars pour ${t.name} : ${what} (${t.npc}) · aller-retour ≈ ${minutes(t.ms)}.`;
}

/** Starts the trip: the hero walks to the flight master and the round trip plays as one leg. */
export function startTrip(g: Game, leg: WalkLeg): void {
  const z = g.zone;
  dropShift(g);
  z.shiftFor = z.outing;
  z.phase = 'wait';
  z.t = 0;
  z.leg = leg;
  g.say(tripLine(leg), 'gold');
  g.touch('tracker');
}

/** The trip is over: the hero is back at the flight master, and the errands' frames play (hand-ins, then offers). */
export function errandArrive(g: Game): void {
  const z = g.zone;
  const t = z.leg!.trip!;
  z.errand = { ...t, offered: [] };
  z.tripped.push(t.key);
  g.say(`De retour de ${t.name}.`, 'faint');
  hubNext(g);
}
