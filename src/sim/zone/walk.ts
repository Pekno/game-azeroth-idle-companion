import { lang, tr } from '../../i18n/index.ts';
import type { Landmark, MobDef, Place, QuestGoal, Spot, ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { learnAlong } from './discover.ts';
import type { Game } from '../game.ts';
import { innOf, startZoneFor, zoneById } from '../../content/index.ts';
import { nearestTown, townById, usableTown, zoneTowns, type Town } from '../towns.ts';
import { factionOf } from '../hero.ts';
import { mealKinds, restock } from '../road.ts';
import { Rng } from '../rng.ts';
import { roadK } from '../mount.ts';
import { encounterWeight, pullPool } from './mobs.ts';
import { enderSpots, giverSpots, hubSpots, lineSpots, logWork, taskSpots } from './log.ts';
import { legMs, rideOf, routeAt, routeBetween, routeCut, routeMs, segMs, type Route, type RouteSeg } from './path.ts';
import { questEntry, questsReady } from '../quests.ts';
import { deliverOnly, giveUp, goalLine, lineMet } from './quests.ts';
import { dropShift, restOrWait } from './cast.ts';
import { startInn } from './inn.ts';
import { ghostRunMs, hearthLeftMs, heroGhost, routeNow, walkHome } from './trip.ts';
import type { OutingNode, TravelRoute, WalkKind, WalkLeg } from './types.ts';
import { chestsAlong, meetAlong, nodesAlong } from './spawns.ts';
import { checkStuck, extrasFor, routed } from './stops.ts';
import { orderTask } from './order.ts';
import { ferriesIn } from './transport.ts';
import { listedZone, offersAt } from './where.ts';

const W = CONFIG.zone.walk;
const P = CONFIG.zone.pace;

/*
 * The real walks (issue #285). The hero has a place in its zone (`ZoneState.at`, yards of the world: x north, y west) and every walk of the outing costs the
 * straight-line distance from it to where the next step happens, at Classic's run speed (`pace.runYps`, divided by the mount or road spell: mount.ts roadK), in
 * place of the flat 40 yards the walks cost before (#105). A walk is a `WalkLeg` planned once, when the group starts to walk (`ensureLeg`, on the `wait` phase), and finished when
 * the walk ends (`finishLeg`: the hero stands at its `to`). Nothing here draws from a stream: the pull of an ordinary fight is read on a copy of the zone
 * stream (as foreseePack does), so that the monster the walk leads to is the one the pull then draws.
 * The paths (issue #286): a walk is not the straight line but the way over the zone's walk grid (path.ts: around what cannot be crossed, swum where it is water, up a lift
 * where the zone has one), the leg keeps it as `route`, its time is the route's (`legMs`) and the hero is drawn along it (`heroNow`). Where a monster, a pull or a
 * place is *chosen* the distance stays the straight line (the pull's radius, the nearest vendor, the hub); only the walk to it is the path. A world with no grid for
 * the zone walks the straight line, as before.
 * A step with no place (a quest or an objective the dump gives none for, a chest, a stranger, a PvP fight, a world with no positions) is a step with no spot: the one rule, played where the hero stands for `pace.walkYards` (no switch selects it).
 */

export type Pt = [number, number];

/** Yards as the French client says distances: metres (a yard is 0.9144 m), for the chat. */
export const metresOf = (yd: number): number => Math.round(yd * 0.9144);

const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const sideOf = (g: Game): 'alliance' | 'horde' => (factionOf(g.content, g.hero.race)?.id === 'alliance' ? 'alliance' : 'horde');

/** The zone has positions (`ZoneDef.extent`): its walks are the real distances. A zone with none (the synthetic test dump) plays every step where the hero stands, as a step with no spot. */
export const realWalks = (g: Game): boolean => !!g.zoneDef().extent;

/* ---------- where things are ---------- */

/** A landmark the hero's side may use (a neutral one, or the side's own). */
export const usable = (g: Game) => (l: Landmark): boolean => !l.side || l.side === sideOf(g);

/** The nearest landmark of a list to `from` (the first of the list when `from` is null), or null when it is empty. */
function nearestMark(list: readonly Landmark[], from: Pt | null): Landmark | null {
  let best: Landmark | null = null;
  let bd = Infinity;
  for (const l of list) {
    const d = from ? dist(from, l.at) : 0;
    if (d < bd) [best, bd] = [l, d];
  }
  return best;
}

/**
 * Where the hero's trips home end in a zone: the nearest inn their side may use, else the nearest flight master, else the nearest graveyard, else the middle
 * of the zone's picture (a zone with none of them: the importer's counts say which). `from` null: the first of the list (a hero arriving).
 */
export function homeSpot(g: Game, from: Pt | null = null, zd: ZoneDef = g.zoneDef()): { at: Pt; src: 'start' | 'inn' | 'flight' | 'graveyard' | 'centre'; name: string } {
  // A new hero's home is where its race starts, in its starting zone, until it first stands at an inn (`standAt`): Classic binds the Hearthstone to the starting location.
  const bind = g.player.startBind;
  if (bind && zd.id === g.player.zone && zd.id === startZoneFor(g.content, g.hero.race.id)) return { at: [bind[0], bind[1]], src: 'start', name: zd.name };
  // The home town (issue #502): the nearest inn or capital of the side, else any town of the zone. One of another zone is where the hero sleeps by name only: the group stands where the old fallback puts it.
  const town = homeTown(g, from, zd);
  if (town && town.zone === zd.id) return { at: [town.at[0], town.at[1]], src: town.kind === 'flight' ? 'flight' : 'inn', name: town.name };
  const pl = zd.places;
  const ok = usable(g);
  for (const [src, list] of [['inn', pl?.inns], ['flight', pl?.flights], ['graveyard', pl?.graveyards]] as const) {
    const m = nearestMark((list ?? []).filter(ok), from);
    if (m) return { at: [m.at[0], m.at[1]], src, name: m.name };
  }
  const b = zd.extent!.box;
  return { at: [Math.round((b[0] + b[2]) / 2), Math.round((b[1] + b[3]) / 2)], src: 'centre', name: zd.name };
}

/**
 * The hero's home town in a zone (issue #502): the nearest town of his side that is an inn or a capital, else any town of the zone (a flight master's or a
 * repairer's camp), else the nearest town of his side in another zone (the zone has none for him). `from` null: the first of the list (a hero arriving).
 * Null only in a content with no towns (no `ZoneDef.people`).
 */
export function homeTown(g: Game, from: Pt | null = null, zd: ZoneDef = g.zoneDef()): Town | null {
  const mine = zoneTowns(g.content, zd.id).filter((t) => t.kind !== 'quartermaster' && usableTown(g, t));
  const pick = (list: Town[]): Town | null => {
    let best: Town | null = null;
    let bd = Infinity;
    for (const t of list) {
      const d = from ? dist(from, t.at) : 0;
      if (d < bd) [best, bd] = [t, d];
    }
    return best;
  };
  // (A hero arriving, `from` null, takes the zone's own first inn before a capital that stands in its box.)
  const inns = mine.filter((t) => t.kind === 'inn');
  const near = (!from ? pick(inns) : null) ?? pick(mine.filter((t) => t.kind === 'inn' || t.kind === 'city')) ?? pick(mine);
  if (near) return near;
  const b = zd.extent?.box;
  const from2: Pt = from ? [from[0], from[1]] : b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : [0, 0];
  return nearestTown(g, from2, zd.id, null);
}

/** The town the night is spent in: `ZoneState.town` resolved, else the hero's home town, else null (a content with no towns). */
export function nightTown(g: Game): Town | null {
  const z = g.zone;
  const t = z.town ? townById(g.content, z.town) : null;
  if (t) return t;
  const home = homeTown(g, z.at && z.atZone === g.player.zone ? z.at : null);
  // A home in another zone with no leg to it (the night stayed here with no town): none, never another zone's street, pages or name.
  return home && home.zone !== g.player.zone && z.phase === 'inn' ? null : home;
}

/** The name of the night's town, else the zone's inn as the content names it. For the sim's chat lines. */
export function townNameOf(g: Game): string {
  return nightTown(g)?.name ?? innOf(g.zoneDef());
}

/** The name of the hero's home town (where the way home ends), else the zone's inn. */
export function homeNameOf(g: Game): string {
  const z = g.zone;
  return homeTown(g, z.at && z.atZone === g.player.zone ? z.at : null)?.name ?? innOf(g.zoneDef());
}

/** The nearest vendor of food or drink the hero's side may use in the zone, from `from`, or null. */
export function vendorSpot(g: Game, from: Pt, zd: ZoneDef = g.zoneDef()): Landmark | null {
  return nearestMark((zd.places?.vendors ?? []).filter(usable(g)), from);
}

/** The nearest graveyard the hero's side may use, from `from`, else the zone's home. */
export function graveyardSpot(g: Game, from: Pt, zd: ZoneDef = g.zoneDef()): Pt {
  const m = nearestMark((zd.places?.graveyards ?? []).filter(usable(g)), from);
  return m ? [m.at[0], m.at[1]] : homeSpot(g, from, zd).at;
}

/**
 * Where the group stands: `ZoneState.at`, put at the hero's home when it has none yet or belongs to another zone: a new hero's starting spot (`startBind`), else the
 * zone's inn or flight master (an old save, a zone entered). A zone other than the starting one ends the starting home.
 */
export function heroAt(g: Game): Pt {
  const z = g.zone;
  if (!z.at || z.atZone !== g.player.zone) {
    if (g.player.startBind && g.player.zone !== startZoneFor(g.content, g.hero.race.id)) g.player.startBind = null;
    z.at = homeSpot(g).at;
    z.atZone = g.player.zone;
  }
  return z.at;
}

/** The group stands at this place now (a trip home done, a flight landed, a new outing from the inn). */
export function standAt(g: Game, at: Pt): void {
  g.zone.at = [at[0], at[1]];
  g.zone.atZone = g.player.zone;
  // The first time the hero stands at an inn of its side, it binds there (Classic's innkeeper): the starting spot is its home no more.
  if (g.player.startBind && (zoneTowns(g.content, g.player.zone).some((t) => (t.kind === 'inn' || t.kind === 'city') && usableTown(g, t) && dist(at, t.at) <= W.hubRadius)
    || (g.zoneDef().places?.inns ?? []).some((i) => usable(g)(i) && dist(at, i.at) <= W.hubRadius))) {
    g.player.startBind = null;
    g.touch('save');
  }
}

/**
 * The spots of a list of places that stand in the hero's zone (a place with no `zone` is the quest's own, which is the hero's: the log holds only the zone's
 * quests here). A place in another zone, or in a capital outside every zone, is not walked to: crossing a zone is the flight's and the Town's, not a walk of the
 * outing (a straight line of 6,000 yards through other zones is no road), so a quest line or a hand-in there is played where the hero stands, as one the dump
 * gives no spot for (issue #285, 2026-12-07; the capitals' errands wait for the travel of #282 and the paths of #286).
 */
export function placeSpots(g: Game, places: readonly Place[] | undefined, own: string = g.player.zone, zone: string = g.player.zone): Spot[] {
  const out: Spot[] = [];
  for (const p of places ?? []) if (p.map === undefined && (p.zone ?? own) === zone) out.push(...p.at);
  return out;
}

/** The nearest of the spots from `p`: the yards to walk to its edge (a camp is entered, not walked to its middle), and where one stops. Null: no spots. */
export function nearestSpot(p: Pt, spots: readonly Spot[]): { d: number; at: Pt } | null {
  let best: { d: number; s: Spot; full: number } | null = null;
  for (const s of spots) {
    const full = dist(p, s);
    const d = Math.max(0, full - s[2]);
    if (!best || d < best.d) best = { d, s, full };
  }
  if (!best) return null;
  if (best.d <= 0) return { d: 0, at: p };
  const k = best.d / best.full;
  return { d: best.d, at: [Math.round(p[0] + (best.s[0] - p[0]) * k), Math.round(p[1] + (best.s[1] - p[1]) * k)] };
}

/** The yards from the hero to the nearest of the spots (their edge): Infinity with none. */
export const yardsTo = (g: Game, spots: readonly Spot[]): number => nearestSpot(heroAt(g), spots)?.d ?? Infinity;

/** The hero stands within a hub's reach of one of the spots, or the thing has no spot at all (it is done where they stand). */
export const nearHere = (g: Game, spots: readonly Spot[]): boolean => !realWalks(g) || !spots.length || yardsTo(g, spots) <= W.hubRadius;

/* ---------- the legs ---------- */

const flat = (g: Game, kind: WalkKind, step: number): WalkLeg => {
  const at = (realWalks(g) ? heroAt(g) : g.zone.at ?? [0, 0]) as Pt;
  return { kind, from: at, to: at, yd: P.walkYards, step, flat: true };
};

/** A walk to the nearest of the spots, of at least `minYd` yards (the next pull of a camp is a few steps away; a giver's hub may be where the hero stands). */
function legTo(g: Game, kind: WalkKind, step: number, spots: readonly Spot[], minYd: number, extra: Partial<WalkLeg> = {}): WalkLeg | null {
  const from = heroAt(g);
  const n = nearestSpot(from, spots);
  if (!n) return null;
  if (n.d < minYd) return { kind, from, to: from, yd: minYd, step, ...extra };
  const route = routeBetween(g, from, n.at);
  return { kind, from, to: n.at, yd: route?.yd ?? n.d, step, ...(route ? { route } : {}), ...extra };
}

/** A walk the group does not make (an event of an objective played at once: `objectDone`, a node passed without stopping). */
export function skipWalk(g: Game): void {
  const z = g.zone;
  const at = realWalks(g) ? heroAt(g) : (z.at ?? [0, 0]);
  z.leg = { kind: 'objective', from: at, to: at, yd: 0, step: z.outing, flat: true };
  z.t = 0;
}

/**
 * The monster an ordinary fight draws and where it stands (`pullPool`: the zone's monsters the hero can fight, those that are not skulls): among the
 * ones with a spot within `pullRadius` yards of the hero (the nearest ones when none is), by the same weights as before, on a copy of the zone stream.
 */
function pullFrom(g: Game, from: Pt): { mob: MobDef; spots: readonly Spot[] } | null {
  const placed = pullPool(g).filter((m) => m.at?.length);
  if (!placed.length) return null;
  const reach = placed.map((m) => nearestSpot(from, m.at!)!.d);
  const limit = Math.max(W.pullRadius, Math.min(...reach) + W.pullRadius);
  const near = placed.filter((_, i) => reach[i] <= limit);
  const mob = new Rng(g.rng.zone.state).weighted(near, (m) => encounterWeight(m, g.player.level));
  return { mob, spots: mob.at! };
}

/**
 * The walk to the next step, as `nextStep` will play it, with what the route meets on the way (#481): before a stop's walk (a giver, an objective, a rare, a
 * node, a grind pull) the path is read against the spawn grid, and each point within aggro range of it is spliced in ahead of the stop as a fight on the
 * way (`met`, once an outing), with the extras of the yards walked (a chest, a stranger, a rare, a node, enemy players). The walk returned leads to the first.
 */
function planLeg(g: Game): WalkLeg {
  const z = g.zone;
  if (z.track[z.outing] && checkStuck(g)) z.leg = null;
  if (!routed(g)) return planStop(g);
  // An objective stop works its own quest (logWork keeps the quest under way): the nearest one may be another, whose spot the route visits at its own stop.
  const own = z.track[z.outing];
  if (own?.kind === 'objective' && own.plan && !own.failed) {
    const mine = z.log.find((t) => t.plan === own.plan && !t.done);
    if (mine) z.task = mine;
  }
  const leg = planStop(g);
  const node: OutingNode | undefined = z.track[z.outing];
  if (!node || node.failed || node.met || leg.flat || !realWalks(g)) return leg;
  const stop = node.kind === 'town' || node.kind === 'quest' || node.kind === 'objective' || node.kind === 'rare' || node.kind === 'node' || (node.kind === 'fight' && node.at);
  if (!stop) return leg;
  // A stop whose way is none (a zone with a grid and no path to it) is failed; the route goes on.
  if (leg.yd > 0 && leg.from !== leg.to && !leg.route && g.content.walkGrids?.[g.player.zone]) {
    node.failed = true;
    // Its quest is given up (back after `quest.backLevels` levels, as any quest given up): left in the log, the refresh would make the same stop again at every step.
    const lost = node.kind === 'objective' ? (node.order ? orderTask(g, g.player.mapOrder ?? {}) : logWork(g)) : null;
    if (lost) giveUp(g, lost, tr('aucun chemin n’y mène'));
    return flat(g, 'fight', z.outing);
  }
  if (leg.from[0] === leg.to[0] && leg.from[1] === leg.to[1]) return leg;
  const pts = leg.route?.pts ?? [leg.from, leg.to];
  const hits = meetAlong(g, pts, z.metPts);
  const found: OutingNode[] = hits.map((h) => ({ kind: 'fight', met: true, mob: h.p.mob, point: h.p.i, at: [Math.round(h.meet[0]), Math.round(h.meet[1])],
    ...(h.pack.length > 1 ? { pack: h.pack.map((m) => ({ mob: m.mob, point: m.i, zone: m.zone })) } : {}) }));
  for (const h of hits) for (const m of h.pack) z.metPts.add(m.i);
  // The nodes a gatherer sees on the minimap, within `trackYd` of the path, are walked to once an outing (the stop the walk leads to is not met twice).
  const seen = new Set(z.nodePts);
  if (node.kind === 'node' && node.point !== undefined) seen.add(node.point);
  const grow: OutingNode[] = nodesAlong(g, pts, seen).map((p) => ({ kind: 'node', met: true, node: p.node, point: p.i, at: [Math.round(p.at[0]), Math.round(p.at[1])] }));
  for (const n of grow) z.nodePts.add(n.point!);
  // The chests he sees (`route.chestYd`) are walked to and opened too, each once: the ones already on the track are not spliced twice (a reload keeps none of `nodePts`).
  const spliced = new Set(z.track.filter((t) => t.kind === 'chest' && t.point !== undefined).map((t) => t.point!));
  const chests: OutingNode[] = chestsAlong(g, pts, spliced).map((c) => ({ kind: 'chest', met: true, chest: c.chest, point: c.p.i, at: [Math.round(c.p.at[0]), Math.round(c.p.at[1])] }));
  // (The extras of a stop's walk are drawn once: the walk planned again after a fight on the way covers the same ground. Only a stop of the route draws them: an extra's own walk, to a rare's or a
  // node's spot, drew extras again, each with its own walk, and the track grew without end.)
  const routeStop = !!node.goal || node.kind === 'quest' || node.kind === 'objective' || (node.kind === 'fight' && !!node.grind);
  const extras = node.drawn || !routeStop ? [] : extrasFor(g, leg.yd);
  node.drawn = true;
  found.push(...grow, ...chests);
  if (!found.length && !extras.length) return leg;
  z.track.splice(z.outing, 0, ...found, ...extras);
  return planStop(g);
}

/** The walk to the node at `z.outing` alone: where it happens, and what it is (`flat`: no place, the walk of old, in place). */
function planStop(g: Game): WalkLeg {
  const z = g.zone;
  const step = z.outing;
  if (!realWalks(g)) return flat(g, 'fight', step);
  const node: OutingNode | undefined = z.track[step];
  const from = heroAt(g);
  if (!node || node.failed) return flat(g, 'fight', step);
  switch (node.kind) {
    case 'fight': {
      // The stranger's attackers (a road moment's « Aider »): fought where the stranger stands, no walk.
      if (node.help) return flat(g, 'fight', step);
      // A fight with a place (a grind's camp, a point met on the way) walks there; one with none draws among the monsters near the hero.
      if (node.at) return legTo(g, 'fight', step, [[node.at[0], node.at[1], 0, 1]], P.walkYards, node.mob ? { mob: node.mob } : {}) ?? flat(g, 'fight', step);
      const pull = pullFrom(g, from);
      return (pull && legTo(g, 'fight', step, pull.spots, P.walkYards, { mob: pull.mob })) ?? flat(g, 'fight', step);
    }
    case 'rare': return (node.at && legTo(g, 'fight', step, [[node.at[0], node.at[1], 0, 1]], P.walkYards)) || (node.mob?.at && legTo(g, 'fight', step, node.mob.at, P.walkYards)) || flat(g, 'fight', step);
    case 'chest': return (node.at && legTo(g, 'fight', step, [[node.at[0], node.at[1], 0, 1]], 0)) || flat(g, 'fight', step);
    case 'node': return (node.at && legTo(g, 'fight', step, [[node.at[0], node.at[1], 0, 1]], 0)) || (node.node?.at && legTo(g, 'fight', step, node.node.at, 0)) || flat(g, 'fight', step);
    case 'town': return (node.at && legTo(g, 'giver', step, [[node.at[0], node.at[1], 0, 1]], 0)) || flat(g, 'giver', step);
    case 'quest': {
      // An order's giver or ender is walked to at the mark's place, not at the nearest one.
      if (node.order && node.at) return legTo(g, 'giver', step, [[node.at[0], node.at[1], 0, 1]], 0) || flat(g, 'giver', step);
      const spots = hubSpots(g, node);
      if (spots) return legTo(g, 'giver', step, spots, 0) || flat(g, 'giver', step);
      // Nothing to do near: the step is played where the hero stands.
      return flat(g, 'giver', step);
    }
    case 'objective': {
      // The quest the step will work (nextStep asks logWork the same), if it is played at a place: a pull, a gathering, a use, an exploration, the ender's visit.
      const t = node.order ? orderTask(g, g.player.mapOrder ?? {}) : logWork(g);
      const work = t && !t.ambush && t.turns < CONFIG.zone.quest.maxTurns ? taskSpots(g, t) : null;
      if (!work) return flat(g, 'objective', step);
      return legTo(g, work.hand ? 'handin' : 'objective', step, work.spots, work.hand ? 0 : P.walkYards) ?? flat(g, 'objective', step);
    }
    default: return flat(g, 'fight', step);
  }
}

/** The walk under way, planned if the group has none for this step yet (the `wait` phase asks it each tick). */
export function ensureLeg(g: Game): WalkLeg {
  const z = g.zone;
  if (z.leg && !z.leg.done && z.leg.step === z.outing) return z.leg;
  const leg = (z.leg = planLeg(g));
  // A way around (a « Contourner » pick) lengthens the walk that follows it.
  if (z.aroundMs > 0) {
    leg.aroundMs = z.aroundMs;
    z.aroundMs = 0;
  }
  return leg;
}

/** The walk's end: the hero stands where it led (the tally counts it); what the walk was for (`then`) is returned for the step to do. */
export function finishLeg(g: Game): WalkLeg['then'] {
  const leg = ensureLeg(g);
  leg.done = true;
  if (!leg.flat) {
    learnAlong(g, leg.route?.pts ?? [leg.from, leg.to]);
    standAt(g, leg.to);
  }
  noteLeg(g, leg);
  return leg.then;
}

/** How far the walk under way has gone, 0 to 1 (the hero's place is the line from `from` to `to`: the views read it). */
export function legProgress(g: Game): number {
  const z = g.zone;
  const leg = z.leg;
  if (!leg || leg.yd <= 0) return 1;
  const ms = legMs(leg, roadK(g)) + (leg.aroundMs ?? 0);
  return Math.max(0, Math.min(1, ms > 0 ? z.t / ms : 1));
}

/**
 * The path of the walk under way or the last one walked (read-only, for the maps: `pts` is the polyline in world yards, `segs` what each stretch is, land, water or a
 * lift's ride); null when the leg has none (a flat leg, a world with no grid for the zone, no walk yet). The hero's place on it is `heroNow`, the share walked
 * `legProgress`; the ghost's own way is `ghostRoute`.
 */
export const legRoute = (g: Game): Route | null => g.zone.leg?.route ?? null;

/** Where the hero is now, yards: on the line of the walk under way, else where they stand. Null: no position (a world with none). */
export function heroNow(g: Game): Pt | null {
  if (!realWalks(g)) return null;
  const z = g.zone;
  const leg = z.leg;
  const at = heroAt(g);
  if (!leg || leg.done || leg.flat || z.phase !== 'wait') return at;
  // On the path when the walk has one (the time into the route at the pace of now), else on the straight line.
  if (leg.route) return routeAt(leg.route, z.t, roadK(g));
  const k = legProgress(g);
  return [Math.round(leg.from[0] + (leg.to[0] - leg.from[0]) * k), Math.round(leg.from[1] + (leg.to[1] - leg.from[1]) * k)];
}

/** What the hero is on now along the walk under way (`land`, `water`, `ride`); null with no route under way (a flat leg, a world with no grid, a fight, a rest). */
export function heroSeg(g: Game): RouteSeg['kind'] | null {
  const z = g.zone;
  const leg = z.leg;
  if (!realWalks(g) || !leg?.route || leg.done || leg.flat || z.phase !== 'wait') return null;
  return leg.route.segs[routeCut(leg.route, z.t, roadK(g)).seg]?.kind ?? null;
}

/**
 * The lift the hero is riding now, for the scene (read-only): `p` how far the ride has gone (0 to 1), `ms` how long the whole ride takes (the scene walks the group up
 * the landing's ramp and down it in the ride's own time), `down` which way it goes. Null off a `ride` stretch or when the
 * stretch is not a lift of the dump (a hand-made link is walked, not ridden). The direction is the grid's: a lift's link is stored top platform first (`rideOf`).
 */
export function heroRide(g: Game): { p: number; ms: number; down: boolean } | null {
  const z = g.zone;
  const leg = z.leg;
  if (heroSeg(g) !== 'ride' || !leg?.route) return null;
  const grid = g.content.walkGrids?.[g.player.zone];
  if (!grid) return null;
  const cut = routeCut(leg.route, z.t, roadK(g));
  const ride = rideOf(grid, leg.route.pts[cut.seg], leg.route.pts[cut.seg + 1]);
  return ride?.lift ? { p: cut.f, ms: leg.route.segs[cut.seg].ms, down: ride.down } : null;
}

/**
 * The lift the hero walks to now, for the scene (read-only): on a stretch of land whose next is a lift's ride, `lead` is the time left before the ride starts, `ms` the ride's
 * duration and `down` its way, so that the stop it starts from (the landing's ramp, the top's walkway: #490) comes up the road to meet the group. Null elsewhere.
 */
export function heroRideAhead(g: Game): { lead: number; ms: number; down: boolean } | null {
  const z = g.zone;
  const leg = z.leg;
  if (heroSeg(g) !== 'land' || !leg?.route) return null;
  const grid = g.content.walkGrids?.[g.player.zone];
  if (!grid) return null;
  const k = roadK(g);
  const cut = routeCut(leg.route, z.t, k);
  const next = leg.route.segs[cut.seg + 1];
  if (next?.kind !== 'ride') return null;
  const ride = rideOf(grid, leg.route.pts[cut.seg + 1], leg.route.pts[cut.seg + 2]);
  if (!ride?.lift) return null;
  return { lead: (1 - cut.f) * segMs(leg.route.segs[cut.seg], k), ms: next.ms, down: ride.down };
}

const WATER_REACH_YD = 400;

/**
 * The water stretches of the walk's route around the hero, for the road scene (read-only; no rng, no tick): `into` the yards walked on the route so far, `spans` the `water`
 * stretches in yards relative to the hero's place now (negative: behind), only those within `WATER_REACH_YD` either way (the view is about 50 yd wide: this is generous, the scene drops what is out of it). The scan stops at the first `ride` stretch ahead
 * (a lift or a ferry stands the scenery still, so yards past it mean nothing). Null where `heroSeg` is.
 */
export function heroWaterAhead(g: Game): { into: number; spans: Array<{ from: number; to: number }> } | null {
  const z = g.zone;
  const leg = z.leg;
  if (heroSeg(g) === null || !leg?.route) return null;
  const segs = leg.route.segs;
  const cut = routeCut(leg.route, z.t, roadK(g));
  let before = 0;
  for (let i = 0; i < cut.seg; i++) before += segs[i].yd;
  const into = before + cut.f * (segs[cut.seg]?.yd ?? 0);
  const spans: Array<{ from: number; to: number }> = [];
  let at = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.kind === 'ride' && i > cut.seg) break;
    if (s.kind === 'water') {
      const from = at - into;
      const to = at + s.yd - into;
      if (to > -WATER_REACH_YD && from < WATER_REACH_YD) spans.push({ from, to });
    }
    at += s.yd;
  }
  return { into, spans };
}

/**
 * The transport the group is at the dock of, or riding, now (#307; read-only, for the scene): `away` the group waits at the pier and the transport is not there yet
 * (`comesIn` ms to its arrival), `docked` it stands there, the group aboard, until it leaves (`leavesIn`), `sailing` the crossing (`p` how far, 0 to 1, `leftMs` the time left).
 * All from the leg's own times, so the scene and the bar agree. Null with no trip, no ride in reach, or off the `wait` phase. `dock` is where the transport goes, `from` the
 * dock the group waits at; `into` the ms since the wait began and `dockAt` when, in them, the transport docks (the zeppelin tower's walk and climb are timed by them).
 */
export interface DockView {
  kind: 'ship' | 'zeppelin';
  dock: string;
  from: string;
  into: number;
  dockAt: number;
  phase: 'away' | 'docked' | 'sailing';
  comesIn: number;
  leavesIn: number;
  p: number;
  leftMs: number;
}
/** The ferry stretch of the walk's own route the hero is on (issue #24): the stretch, how long into it (the wait first) and its whole time. Null off one. */
function ferryNow(g: Game): { boat: NonNullable<RouteSeg['boat']>; into: number; ms: number } | null {
  const z = g.zone;
  const leg = z.leg;
  if (z.phase !== 'wait' || !leg?.route || leg.done || leg.flat || leg.step !== z.outing) return null;
  const cut = routeCut(leg.route, z.t, roadK(g));
  const sg = leg.route.segs[cut.seg];
  return sg?.boat ? { boat: sg.boat, into: cut.into, ms: sg.ms } : null;
}

export function heroDock(g: Game): DockView | null {
  // A zone change's own route (#339, step 2): the wait at the pier and the crossing, read from the saved legs and the flight's clock.
  const rn = routeNow(g);
  if (rn && (rn.leg.kind === 'wait' || rn.leg.kind === 'ride') && rn.leg.by) {
    const l = rn.leg;
    if (l.kind === 'wait') return { kind: l.by!, dock: l.to, from: l.from, into: rn.into, dockAt: l.dockAt ?? 0, phase: rn.into < (l.dockAt ?? 0) ? 'away' : 'docked', comesIn: Math.max(0, (l.dockAt ?? 0) - rn.into), leavesIn: Math.max(0, l.ms - rn.into), p: 0, leftMs: 0 };
    return { kind: l.by!, dock: l.to, from: l.from, into: 0, dockAt: 0, phase: 'sailing', comesIn: 0, leavesIn: 0, p: rn.p, leftMs: Math.max(0, l.ms - rn.into) };
  }
  const fy = ferryNow(g);
  if (fy) {
    const b = fy.boat;
    const phase = fy.into < b.dockAt ? 'away' : fy.into < b.wait ? 'docked' : 'sailing';
    return { kind: b.kind, dock: b.dock, from: b.from, into: fy.into, dockAt: b.dockAt, phase, comesIn: Math.max(0, b.dockAt - fy.into), leavesIn: Math.max(0, b.wait - fy.into), p: Math.max(0, Math.min(1, (fy.into - b.wait) / (fy.ms - b.wait))), leftMs: Math.max(0, fy.ms - fy.into) };
  }
  return null;
}

/** A quest's place on the hero's zone, for the maps (read-only): where it is offered (`giver`), handed in (`ender`) or worked (`objective`, one line of it). */
export interface QuestMark {
  kind: 'giver' | 'ender' | 'incomplete' | 'objective';
  /** The quest's name. */
  name: string;
  /** What is done there, in French: « Donnée par X », « À rendre à X », « À rendre à X, quand elle sera faite » (`incomplete`), the objective's line with its count. */
  text: string;
  /** The kind of the line (an `objective` mark's). */
  goal?: QuestGoal['kind'];
  /** The quest's dump entry (what an order from the map names). */
  quest?: number;
  spots: Spot[];
}

/**
 * The quests of the hero's zone where they happen: the ready ones at their enders, the open ones at the spots of each line still to do and, grey, at their enders too (`incomplete`), and the quests
 * the log lacks and a giver would offer (`questsReady`) at their givers. A quest the dump gives no spot for, or whose spot is in another zone or a capital
 * (`placeSpots`), has no mark: it is played where the hero stands. Empty when the walks are not real.
 */
export function questMarks(g: Game, zoneId: string = g.player.zone): QuestMark[] {
  const out: QuestMark[] = [];
  if (!realWalks(g)) return out;
  if (zoneId !== g.player.zone) return otherZoneMarks(g, zoneId);
  const zone = g.player.zone;
  for (const t of g.zone.log) {
    if (t.zone !== zone) {
      // A done quest of another zone whose ender stands here is handed in here.
      const spots = t.done ? enderSpots(g, t.plan.def, t.zone) : [];
      if (spots.length) out.push({ kind: 'ender', quest: questEntry(t.plan.def), name: t.plan.name, text: tr`À rendre à ${t.plan.ender}`, spots });
      continue;
    }
    if (t.done || deliverOnly(t.plan)) {
      const spots = enderSpots(g, t.plan.def);
      if (spots.length) out.push({ kind: 'ender', quest: questEntry(t.plan.def), name: t.plan.name, text: tr`À rendre à ${t.plan.ender}`, spots });
      continue;
    }
    t.plan.goals.forEach((goal, i) => {
      if (lineMet(g, t, i)) return;
      const spots = lineSpots(g, goal);
      if (spots.length) out.push({ kind: 'objective', quest: questEntry(t.plan.def), name: t.plan.name, text: goalLine(g, t, i), goal: goal.kind, spots });
    });
    // The client's grey « ? » at the ender of a quest held and not finished.
    const enders = enderSpots(g, t.plan.def);
    if (enders.length) out.push({ kind: 'incomplete', quest: questEntry(t.plan.def), name: t.plan.name, text: tr`À rendre à ${t.plan.ender}, quand elle sera faite`, spots: enders });
  }
  const held = new Set(g.zone.log.map((t) => t.plan.def));
  for (const def of questsReady(g, g.zoneDef())) {
    if (held.has(def)) continue;
    const spots = giverSpots(g, def);
    if (spots.length) out.push({ kind: 'giver', quest: questEntry(def), name: def.name, text: def.giver ? tr`Donnée par ${def.giver}` : tr('À prendre ici'), spots });
  }
  return out;
}

/**
 * The quests of another zone the hero could do there (the map of a zone he is not in, issue #500): the quests a giver there would offer, the ready ones of the log whose ender stands there, and the spots of the
 * lines of the log's quests of that zone. A kill line's camps are the grid's of the hero's own zone: another zone's marks use the dump's places alone.
 */
function otherZoneMarks(g: Game, zoneId: string): QuestMark[] {
  const out: QuestMark[] = [];
  const zd = zoneById(g.content, zoneId);
  if (!zd) return out;
  for (const t of g.zone.log) {
    if (t.done || deliverOnly(t.plan)) {
      const spots = placeSpots(g, t.plan.def.at?.ender, t.zone, zoneId);
      if (spots.length) out.push({ kind: 'ender', quest: questEntry(t.plan.def), name: t.plan.name, text: tr`À rendre à ${t.plan.ender}`, spots });
      continue;
    }
    if (t.zone !== zoneId) continue;
    t.plan.goals.forEach((goal, i) => {
      if (lineMet(g, t, i)) return;
      const spots = placeSpots(g, (goal as { at?: Place[] }).at, t.zone, zoneId);
      if (spots.length) out.push({ kind: 'objective', quest: questEntry(t.plan.def), name: t.plan.name, text: goalLine(g, t, i), goal: goal.kind, spots });
    });
  }
  const held = new Set(g.zone.log.map((t) => t.plan.def));
  for (const def of offersAt(g, zd)) {
    if (held.has(def)) continue;
    const spots = placeSpots(g, def.at?.giver, listedZone(g, def)?.id ?? zoneId, zoneId);
    if (spots.length) out.push({ kind: 'giver', quest: questEntry(def), name: def.name, text: def.giver ? tr`Donnée par ${def.giver}` : tr('À prendre ici'), spots });
  }
  return out;
}

/** The walk the group is on, for the views: its kind, the yards and the game ms left (at the hero's pace now), and what its end does. Null when the group does not walk (a fight, a rest, the town, a world with no positions). */
export interface LegLeft {
  kind: WalkKind;
  yd: number;
  ms: number;
  then?: 'handin' | 'vendor';
  vendor?: string;
  /** The boat or zeppelin the walk's own route rides now, and the dock it goes to. */
  ride?: { kind: 'ship' | 'zeppelin'; dock: string; /** Still waiting for it (the countdown is to its departure) or on board (to its arrival). */ boarding: boolean; leftMs: number };
  /** What the group is on now when the walk has a path: land, a swim, a lift's ride (the views say « à la nage », « dans l'ascenseur »). */
  seg?: RouteSeg['kind'];
}

/** The walk under way: a leg of the outing, the way home on foot (the stone on its cooldown) or the ghost's run, read from the state the sim keeps. */
export function legLeft(g: Game): LegLeft | null {
  if (!realWalks(g)) return null;
  const z = g.zone;
  const leg = z.leg;
  if (z.phase === 'wait' && leg && !leg.done && !leg.flat && leg.step === z.outing && leg.yd > 0) {
    const rest = 1 - legProgress(g);
    const seg = heroSeg(g);
    // The same-zone ferry the walk's own route rides now (issue #24): the wait at its pier, then the crossing.
    const f = seg === 'ride' ? ferryNow(g) : null;
    let ride: LegLeft['ride'] | null = null;
    if (f) ride = { kind: f.boat.kind, dock: f.boat.dock, boarding: f.into < f.boat.wait, leftMs: f.into < f.boat.wait ? f.boat.wait - f.into : f.ms - f.into };
    return { kind: leg.kind, yd: leg.yd * rest, ms: Math.max(0, (legMs(leg, roadK(g)) + (leg.aroundMs ?? 0)) * rest), then: leg.then, vendor: leg.vendor, ...(ride ? { ride } : {}), ...(seg ? { seg } : {}) };
  }
  if (heroGhost(g) && (z.phase === 'dead' || z.phase === 'fallen')) {
    const total = ghostRunMs(g);
    const run = ghostRoute(g);
    const yd = run?.yd ?? 0;
    const seg = run?.route ? run.route.segs[routeCut(run.route, Math.min(1, z.t / total) * routeMs(run.route, 1), 1).seg]?.kind : undefined;
    return { kind: 'ghost', yd: yd * Math.max(0, 1 - z.t / total), ms: Math.max(0, total - z.t), ...(seg ? { seg } : {}) };
  }
  const home = walkHome(g);
  if (home && leg?.kind === 'home' && z.walk > 0) {
    const seg = leg.route ? leg.route.segs[routeCut(leg.route, (1 - home.leftMs / z.walk) * routeMs(leg.route, roadK(g)), roadK(g)).seg]?.kind : undefined;
    return { kind: 'home', yd: leg.yd * (home.leftMs / z.walk), ms: home.leftMs, ...(seg ? { seg } : {}) };
  }
  return null;
}

/* ---------- the errands: hand in, restock ---------- */

/** Walk to where a ready quest is handed in (the outing's end, a giver's step reaches the ones at its hub), and hand in there (`then`). */
export function startHandIn(g: Game, spots: readonly Spot[]): void {
  const z = g.zone;
  const leg = legTo(g, 'handin', z.outing, spots, 0, { then: 'handin' });
  z.phase = 'wait';
  z.t = 0;
  z.leg = leg ?? flat(g, 'handin', z.outing);
  if (!leg) z.leg.then = 'handin';
  g.touch('tracker');
}

/**
 * The food is across the water (#632): the stone is on its cooldown and the walk to the nearest vendor boards the zone's ferry (Feralas, whose Alliance vendors all stand on Feathermoon's isle). Two waits at a pier and two crossings
 * are some eight minutes for what a rest without provisions costs in seconds: he hunts on (cast.ts `startMeal`).
 */
export function foodByFerry(g: Game): boolean {
  if (W.home === 'inn' || !realWalks(g) || hearthLeftMs(g) <= 0 || !ferriesIn(g, g.player.zone).length) return false;
  const from = heroAt(g);
  const v = vendorSpot(g, from);
  return !!v && !!routeBetween(g, from, [v.at[0], v.at[1]])?.segs.some((s) => s.boat);
}

/**
 * The provisions ran out (cast.ts startMeal): where the hero restocks, by `walk.home`. `inn`: the inn (by the hearthstone when it is ready, else on foot).
 * `vendor`: on foot to the nearest vendor of food and drink their side may use (none in the zone: the inn). `vendor+hearth`: the stone to the inn when it is ready,
 * else on foot to the vendor.
 */
export function provisionsOut(g: Game): void {
  const z = g.zone;
  const mode = W.home;
  if (mode === 'inn' || !realWalks(g) || (mode === 'vendor+hearth' && hearthLeftMs(g) <= 0)) return startInn(g, 'out');
  const v = vendorSpot(g, heroAt(g));
  if (!v) return startInn(g, 'out');
  const from = heroAt(g);
  const to: Pt = [v.at[0], v.at[1]];
  const route = routeBetween(g, from, to);
  dropShift(g);
  z.phase = 'wait';
  z.t = 0;
  z.leg = { kind: 'home', from, to, yd: route?.yd ?? dist(from, to), step: z.outing, then: 'vendor', vendor: v.name, ...(route ? { route } : {}) };
  z.meal = { food: { left: 0, rate: 0 }, drink: { left: 0, rate: 0 } };
  noteHome(g, 'vendor', z.leg.yd, z.leg);
  g.say(tr`Plus de provisions : tu vas chez ${v.name}, le marchand le plus proche (${metresOf(z.leg.yd)} m).`, 'orange');
  g.touch('tracker', 'inventory');
}

/** The hero reached the vendor: the food and the drink are restocked at the hero's price, then the outing goes on. */
export function vendorStop(g: Game): void {
  const leg = g.zone.leg;
  restock(g, mealKinds(g), 0, `${lang() === 'fr' ? 'à' : 'from'} ${leg?.vendor ?? tr('le marchand')}`);
  g.touch('inventory', 'save', 'tracker');
  restOrWait(g, 0);
}

/* ---------- the way home and the ghost run ---------- */

/** The way home on foot from where the hero stands: to the inn (or flight master) of the zone, as a route when the zone has a grid; null when the walks are not real. */
function homeRoute(g: Game): { yd: number; route: Route | null } | null {
  if (!realWalks(g)) return null;
  const from = heroAt(g);
  const to = homeSpot(g, from).at;
  const route = routeBetween(g, from, to);
  return { yd: route?.yd ?? dist(from, to), route };
}

/** The yards of the walk home on foot from where the hero stands (the path's when the zone has a grid); null when the walks are not real. */
export const homeYards = (g: Game): number | null => homeRoute(g)?.yd ?? null;

/** The way home on foot, in ms at the hero's pace now: a leg of its own, at least 1 ms. */
export function homeWalk(g: Game, legacy: number): number {
  const home = homeRoute(g);
  if (!home) return legacy;
  const k = roadK(g);
  return Math.max(1, Math.round(home.route ? routeMs(home.route, k) : ((home.yd / P.runYps) * 1000) / k));
}

/**
 * The hero goes home (the inn's phase begins): they stand at the inn at once for the next outing, the leg to read by the views is kept (`z.leg`, kind `home`, from
 * where they were: the walk of `z.walk` ms when the stone is on cooldown).
 */
export function goHome(g: Game, why: string): void {
  const z = g.zone;
  if (!realWalks(g)) return;
  const from = heroAt(g);
  const to = homeSpot(g, from).at;
  const route = routeBetween(g, from, to);
  z.leg = { kind: 'home', from, to, yd: route?.yd ?? dist(from, to), step: z.outing, done: true, ...(route ? { route } : {}) };
  learnAlong(g, route?.pts ?? [from, to]);
  noteHome(g, why, z.walk > 0 ? z.leg.yd : 0, z.leg);
  standAt(g, to);
}

/** The ghost's way: from the graveyard the hero's side may use nearest to the body (chosen by the straight line, as Classic's spirit healer is the nearest) to the body where the group fell (the hero's place). */
export function ghostRoute(g: Game): { yd: number; route: Route | null } | null {
  if (!realWalks(g)) return null;
  const body = heroAt(g);
  const from = graveyardSpot(g, body);
  // A ghost walks on the water as on the land, at the ghost's speed (Classic's Ghost aura; the owner, #302): its route has no swum stretch.
  const route = routeBetween(g, from, body, g.player.zone, true);
  return { yd: route?.yd ?? dist(from, body), route };
}

/** The ghost's run, in yards: the path's length from the graveyard to the body. */
export const ghostYards = (g: Game): number | null => ghostRoute(g)?.yd ?? null;

/** The ghost's run in ms at the run speed on foot (a lift's ride and the swim included; null when the walks are not real). */
export function ghostFootMs(g: Game): number | null {
  const run = ghostRoute(g);
  if (!run) return null;
  return Math.round(run.route ? routeMs(run.route, 1) : (run.yd / P.runYps) * 1000);
}

/* ---------- the tally (the balance report's, never saved) ---------- */

/** What a level's play was made of: seconds by use of the time, the legs walked by kind, the trips home by reason. */
export interface WalkTally {
  ms: Record<string, number>;
  /** By kind: the walks, their yards (the path's), the yards of the straight lines between their ends and the yards swum. */
  legs: Record<string, { n: number; yd: number; straight: number; water: number; ms?: number; rides?: number; rideMs?: number; waitMs?: number }>;
  homes: Record<string, { n: number; yd: number; straight: number; water: number }>;
  /** By the zone the walk was in: the yards of the walks' paths and the yards swum (a vendor trip is a leg, counted once), to see where the water is crossed (issue #302). */
  zones: Record<string, { yd: number; water: number }>;
  /** The same-zone ferry's crossings the walks' routes rode (issue #24): how many and their game ms (a trip's boats are `legs.trip.rides`). */
  ferry: { n: number; ms: number; waitMs: number };
  /** The zone changes (#339, step 2): how many, as planned (their route's ms), the flights, boats and walks in them, the copper of the fares and the changes a hero could not pay a flight for. */
  travel: TravelTally;
}

/** What the zone changes of a level add up to: the routes planned when the group set off (the balance report's, never saved). */
export interface TravelTally {
  n: number;
  ms: number;
  flights: number;
  flightMs: number;
  boats: number;
  rideMs: number;
  waitMs: number;
  walkMs: number;
  walkYd: number;
  fare: number;
  broke: number;
  /** The planner's decisions (#339, step 3), and the game ms the hero went 20 min with no XP (the climb's own count, tools/balance/lib.ts). */
  decisions: number;
  idleMs: number;
  /** The stall guards' firings (danger.ts `noteOutingDeath`, `startOuting`, travel.ts `landing`): an outing ended by its deaths, a zone lost for outings with no XP, a landing that cleared the decision. */
  guardDeaths: number;
  guardDry: number;
  guardLanding: number;
  /** The met quests a full log put off (log.ts `roomMaker`), and their XP at the level he had: XP earned and not paid (#339, step 5b). */
  putOffMet: number;
  putOffXp: number;
}
export const noTravel = (): TravelTally => ({ n: 0, ms: 0, flights: 0, flightMs: 0, boats: 0, rideMs: 0, waitMs: 0, walkMs: 0, walkYd: 0, fare: 0, broke: 0, decisions: 0, idleMs: 0, guardDeaths: 0, guardDry: 0, guardLanding: 0, putOffMet: 0, putOffXp: 0 });

/** The planner decided (the balance report counts them). */
export function noteDecision(g: Game): void {
  tallyOf(g).travel.decisions++;
}

/** A stall guard fired (the balance report counts them). */
export function noteGuard(g: Game, which: 'guardDeaths' | 'guardDry' | 'guardLanding'): void {
  tallyOf(g).travel[which]++;
}
const tallies = new WeakMap<Game, Map<number, WalkTally>>();

/** The tally by hero level (the climb adds levels into its brackets). */
export function walkTally(g: Game): Map<number, WalkTally> {
  let m = tallies.get(g);
  if (!m) tallies.set(g, (m = new Map()));
  return m;
}
export const tallyOf = (g: Game): WalkTally => {
  const m = walkTally(g);
  const l = g.player.level;
  let t = m.get(l);
  if (!t) m.set(l, (t = { ms: {}, legs: {}, homes: {}, zones: {}, ferry: { n: 0, ms: 0, waitMs: 0 }, travel: noTravel() }));
  return t;
};

/** A zone change's route, planned (the tally counts it when the group sets off, as planned). */
export function noteTravel(g: Game, route: TravelRoute): void {
  const e = tallyOf(g).travel;
  e.n++;
  e.ms += route.ms;
  e.fare += route.fare;
  if (route.walkedFor) e.broke++;
  for (const l of route.legs) {
    if (l.kind === 'fly') {
      e.flights++;
      e.flightMs += l.ms;
    } else if (l.kind === 'ride') {
      e.boats++;
      e.rideMs += l.ms;
    } else if (l.kind === 'wait') e.waitMs += l.ms;
    else {
      e.walkMs += l.ms;
      e.walkYd += l.yd ?? 0;
    }
  }
}

function noteLeg(g: Game, leg: WalkLeg): void {
  const e = (tallyOf(g).legs[leg.kind] ??= { n: 0, yd: 0, straight: 0, water: 0 });
  e.n++;
  e.yd += leg.yd;
  e.straight += dist(leg.from, leg.to);
  e.water += leg.route?.waterYd ?? 0;
  noteZone(g, leg.yd, leg.route?.waterYd ?? 0);
  noteFerry(g, leg.route);
}

/** The ferry crossings of a route walked (the tally's, never saved). */
function noteFerry(g: Game, route: Route | undefined | null): void {
  for (const s of route?.segs ?? []) {
    if (!s.boat) continue;
    const f = tallyOf(g).ferry;
    f.n++;
    f.ms += s.ms - (s.boat.wait ?? 0);
    f.waitMs += s.boat.wait ?? 0;
  }
}

function noteZone(g: Game, yd: number, water: number): void {
  const e = (tallyOf(g).zones[g.player.zone] ??= { yd: 0, water: 0 });
  e.yd += yd;
  e.water += water;
}

/** A trip to restock or sleep: why (end, out, full, worn, hearth, vendor...), and the yards walked home (0 by the stone). */
export function noteHome(g: Game, why: string, yd: number, leg: WalkLeg | null = null): void {
  const e = (tallyOf(g).homes[why] ??= { n: 0, yd: 0, straight: 0, water: 0 });
  e.n++;
  e.yd += yd;
  if (leg && yd > 0) {
    e.straight += dist(leg.from, leg.to);
    e.water += leg.route?.waterYd ?? 0;
    // (A vendor trip is a leg, noted when it ends.)
    if (why !== 'vendor') {
      noteZone(g, yd, leg.route?.waterYd ?? 0);
      noteFerry(g, leg.route);
    }
  }
}

/** Where `dt` ms of the zone's play went: a walk by kind, a fight for a quest or a grind, a rest, an event, the town, a cast, a ghost run. */
export function tallyTime(g: Game, dt: number): void {
  if (g.mode !== 'zone') return;
  const z = g.zone;
  const node = z.track[z.outing];
  let key: string;
  switch (z.phase) {
    case 'wait': key = `walk:${z.leg && !z.leg.done && z.leg.step === z.outing ? z.leg.kind : 'fight'}`; break;
    case 'come': case 'fight': case 'die': case 'loot': key = node?.kind === 'objective' ? 'fight:quest' : 'fight:grind'; break;
    case 'dead': key = 'walk:ghost'; break;
    case 'rest': case 'cast': case 'event': key = z.phase; break;
    case 'inn': key = 'inn'; break;
    case 'travel': key = 'travel'; break;
    default: key = 'death';
  }
  const t = tallyOf(g);
  t.ms[key] = (t.ms[key] ?? 0) + dt;
}
