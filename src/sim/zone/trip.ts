import { buildParty, heroUnitOf } from '../combat-party.ts';
import type { Unit } from '../combat/types.ts';
import { CONFIG } from '../config.ts';
import type { InnLeg } from '../events.ts';
import type { Game } from '../game.ts';
import { mountK, travelMsOf, walkBackMs } from '../mount.ts';
import { ghostSpeedK } from '../racial-world.ts';
import { rezCastMs, rezCostPct, rezSpellOf, riseOf } from '../rez.ts';
import { ghostFootMs, realWalks } from './walk.ts';
import type { Mate } from '../types.ts';
import { zoneById } from '../../content/index.ts';
import type { SpellDef } from '../../content/types.ts';
import { homeLeg, planZoneRoute, townStop } from './route.ts';
import type { RouteLeg, TravelLeg, TravelRoute, TripLeg, ZoneState } from './types.ts';

const Z = CONFIG.zone;

/** How far ahead the bar, the tracker and the quest log show the road: the steps up to `route.ahead` past the current one. */
export const stepSeen = (z: ZoneState, i: number): boolean => i <= Math.min(z.outing, z.track.length) + Z.route.ahead;

/** Hearthstone cast progress (0..1) at which the group vanishes from the hunting grounds and lands at the inn. */
export const HEARTH_JUMP = 0.8;

/** How long the trip to the inn's first leg lasts, ms: the walk home along the road when the stone was on its cooldown, else the stone's cast. */
export const homeMs = (z: Pick<ZoneState, 'walk'>): number => (z.walk > 0 ? z.walk : Z.inn.hearthMs);

/**
 * Where the group is on its trip to the inn (phase 'inn'): casting the hearthstone (`hearth`) or, with the stone on its cooldown,
 * walking home along the road (`walk`), sleeping, walking back out (`walkMs`, the hero's mount's: mount.ts walkBackMs), and how
 * far into it (0..1).
 */
export function innLeg(z: Pick<ZoneState, 't' | 'walk' | 'trainMs'>, walkMs: number = Z.inn.walkMs): { leg: InnLeg; p: number } {
  const I = Z.inn;
  const first = homeMs(z);
  const train = z.trainMs;
  if (z.t < first) return { leg: z.walk > 0 ? 'walk' : 'hearth', p: z.t / first };
  // The trip to a class trainer's town (issue #502): between the way home and the night.
  if (z.t < first + train) return { leg: 'train', p: (z.t - first) / train };
  if (z.t < first + train + I.stayMs) return { leg: 'stay', p: (z.t - first - train) / I.stayMs };
  return { leg: 'back', p: Math.min(1, (z.t - first - train - I.stayMs) / (walkMs + train)) };
}

/** The Hearthstone's cooldown left, game ms (0: ready). Classic's hour (`world.hearthstone.cooldownMs`), ticked by Game.step. */
export const hearthLeftMs = (g: Game): number => Math.max(0, g.player.hearthCd);

/**
 * The way home on foot, while the group walks it (the stone was on its cooldown at the end of the outing): the steps walked back and
 * the ms left of that leg. Null the rest of the time (on the road, at the inn, a cast stone).
 */
export function walkHome(g: Game): { steps: number; leftMs: number } | null {
  const z = g.zone;
  if (z.phase !== 'inn' || z.walk <= 0 || z.t >= z.walk) return null;
  return { steps: z.outing, leftMs: Math.max(0, z.walk - z.t) };
}

/** The hero's trip to the inn, the walk back on their mount (what the views read). */
export const innLegOf = (g: Game): { leg: InnLeg; p: number } => innLeg(g.zone, walkBackMs(g));

/** Where each leg of the flight starts, in ms of `z.t` (the hearthstone at 0), and where the trip ends (CONFIG.zone.flight). */
export function flightMarks(flyMs: number, walkMs: number, homeMs: number = Z.inn.hearthMs, townMs: number = Z.flight.townMs): { town: number; fly: number; land: number; back: number; end: number } {
  const F = Z.flight;
  const town = homeMs;
  const fly = town + townMs;
  const land = fly + flyMs;
  const back = land + F.landMs;
  return { town, fly, land, back, end: back + walkMs };
}

/**
 * The way the zone change under way takes between the two Towns (issue #339, step 2: sim/zone/route.ts), planned the first time it is asked once the group has set off (the hearthstone or the
 * walk home, then the Town's street, come first: the route starts at the flight's own mark) and kept in `ZoneState.travel.route`, which is saved. Null when none is under way, the trip has not set
 * off, or the world has no positions or flights (the flat flight of `zone.travelMs` then plays).
 */
export function travelRoute(g: Game): TravelRoute | null {
  const z = g.zone;
  const t = z.travel;
  if (!t) return null;
  if (t.route) return t.route;
  if (z.phase !== 'travel' || t.to === g.player.zone) return null;
  const to = zoneById(g.content, t.to);
  if (!to) return null;
  // The walk from the bind to the master (#470) is the route's first leg when the stone was cast (not for a trip asked from the Town's door); it replaces the Town's street beat.
  const from = g.zoneDef();
  const stop = townStop(g, from);
  const home = z.t < flightMarks(0, 0, homeMs(z)).town && !!stop && homeLeg(g, from, stop) !== null;
  const route = planZoneRoute(g, from, to, g.time + (flightMarks(0, 0, homeMs(z), home ? 0 : Z.flight.townMs).fly - z.t), home);
  if (route) t.route = route;
  return route;
}

/** The departure Town takes a flyer: the route's first leg is a flight, or there is no route (the flat flight). A route that starts on foot or by boat walks the Town's first leg (#417). */
export const takesOff = (g: Game): boolean => { const r = travelRoute(g); return !r || r.legs[0]?.kind === 'fly'; };

/** The arrival Town glides a flyer in: the route's last leg is a flight, or there is no route. A route that ends on foot walks into the Town (#417). */
export const glidesIn = (g: Game): boolean => { const r = travelRoute(g); return !r || r.legs[r.legs.length - 1]?.kind === 'fly'; };

/** The Town's street beat before the route: none when the route starts with the walk from the bind to the master (#470, the walk is the departure), else `flight.townMs`. */
export const townMsOf = (g: Game): number => (g.zone.travel?.route?.legs[0]?.home ? 0 : Z.flight.townMs);

/** The time the flight leg takes: the route's, else the flat flight (`zone.travelMs`, on the mount). */
const flyMsOf = (g: Game): number => travelRoute(g)?.ms ?? travelMsOf(g);

/** The flight's marks for the hero (the route's time, the walk into the zone on their mount: mount.ts walkBackMs). */
export const flightMarksOf = (g: Game): ReturnType<typeof flightMarks> => { const fly = flyMsOf(g); return flightMarks(fly, walkBackMs(g), homeMs(g.zone), townMsOf(g)); };

/** The stretch of the route the hero is on during the `fly` leg: the leg, its index, how far into it (ms and 0..1). Null off that leg or with no route. */
export function routeNow(g: Game): { leg: RouteLeg; i: number; into: number; p: number } | null {
  const z = g.zone;
  const r = z.travel?.route;
  if (z.phase !== 'travel' || !r) return null;
  const M = flightMarksOf(g);
  if (z.t < M.fly || z.t >= M.land) return null;
  let at = z.t - M.fly;
  for (let i = 0; i < r.legs.length; i++) {
    const leg = r.legs[i];
    if (at < leg.ms || i === r.legs.length - 1) return { leg, i, into: Math.min(at, leg.ms), p: leg.ms > 0 ? Math.min(1, at / leg.ms) : 1 };
    at -= leg.ms;
  }
  return null;
}

/** Where the group is on its flight to another zone (phase 'travel'), and how far into that leg (0..1). */
export function travelLeg(z: ZoneState, flyMs: number, walkMs: number, townMs: number = Z.flight.townMs): { leg: TravelLeg; p: number } {
  const M = flightMarks(flyMs, walkMs, homeMs(z), townMs);
  if (z.t < M.town) return { leg: z.walk > 0 ? 'walk' : 'hearth', p: z.t / M.town };
  if (z.t < M.fly) return { leg: 'town', p: (z.t - M.town) / townMs };
  if (z.t < M.land) return { leg: 'fly', p: (z.t - M.fly) / flyMs };
  if (z.t < M.back) return { leg: 'land', p: (z.t - M.land) / Z.flight.landMs };
  return { leg: 'back', p: Math.min(1, (z.t - M.back) / walkMs) };
}

/** The hero's flight, on their mount (what the views read). */
export const travelLegOf = (g: Game): { leg: TravelLeg; p: number } => { const fly = flyMsOf(g); return travelLeg(g.zone, fly, walkBackMs(g), townMsOf(g)); };

/** The trip under way, the inn's or the flight's (null on the road): one read for the views. */
export const legOf = (g: Game): { leg: TripLeg; p: number } | null =>
  g.zone.phase === 'inn' ? innLegOf(g) : g.zone.phase === 'travel' ? travelLegOf(g) : null;

/**
 * The hero is on their mount now (what the buff row reads): they own one and are on the road with it, between two steps (phase
 * 'wait') or walking the trip's legs (the way home on foot, the walk back out of the inn or into the new zone). Not in a fight,
 * at the inn, in the Town, on the flyer (the flight leg is the flyer's), in a dungeon or as a ghost.
 */
export function riding(g: Game): boolean {
  if (!g.player.mount || g.mode !== 'zone') return false;
  const z = g.zone;
  if (z.phase === 'wait') return true;
  if (z.phase !== 'inn' && z.phase !== 'travel') return false;
  const leg = legOf(g)?.leg;
  return leg === 'walk' || leg === 'back' || (leg === 'fly' && routeNow(g)?.leg.kind === 'walk');
}

/** The flight has landed: the group is at the destination's Town, or walking into the zone (`z.travel.to` is the hero's zone). */
export const landed = (g: Game): boolean => !!g.zone.travel && g.zone.travel.to === g.player.zone;

/**
 * The road from the inn to the body, in ms of a walk on foot: the walk out of the inn, then every walk to a step this
 * outing (`walked`, as `homeWalkMs` reads it).
 */
export const ghostRoadMs = (g: Game): number => {
  // Real walks (#285, the paths #286): the way from the graveyard nearest the body to the body, at Classic's run speed on foot (the swim and the lifts of the path included).
  const ms = ghostFootMs(g);
  return ms === null ? Z.inn.walkMs + g.zone.walked : ms;
};

/**
 * The ghost runs the road from the inn back to the body at the walk's pace (issue #68): the time of `ghostRoadMs`, shorter
 * for a race with the ghost trait, and on a mount (mount.ts mountK).
 */
export const ghostRunMs = (g: Game): number =>
  // A ghost runs at Classic's +25 % (CONFIG.zone.walk.ghostK); the mount's factor, the older rule, serves a hero who has one when it is faster (never both).
  ghostRoadMs(g) / ghostSpeedK(g) / (realWalks(g) ? Math.max(CONFIG.zone.walk.ghostK, mountK(g)) : mountK(g));

/**
 * Who resurrects the fallen out of combat (#618): a living member who knows their class's rez line (rez.ts), in a fixed order: the partners of
 * role heal, then the hero, then the other partners, in the group's order. Null: the dead run back from the inn (the ghost run).
 */
export function rezzer(g: Game): Mate | null {
  const can = (m: Mate): boolean => m.hp > 0 && rezSpellOf(g, m) !== null;
  const me = g.group[0];
  return g.group.find((m) => !m.me && m.role === 'heal' && can(m)) ?? (can(me) ? me : null) ?? g.group.find((m) => !m.me && can(m)) ?? null;
}

/** The body the rezzer casts on: the first of the group lying dead (the hero first; pets are not in g.group). */
export const rezBody = (g: Game): Mate | null => (rezzer(g) ? (g.group.find((m) => m.hp <= 0 && !(m.me && g.zone.released)) ?? null) : null);

/** The rez cast under way in phase 'fallen': who casts what on whom, the cast's ms, its cost in percent of the caster's mana and what the body rises with. */
export interface ZoneRez {
  by: Mate;
  body: Mate;
  spell: SpellDef;
  ms: number;
  costPct: number;
  rise: { hp: number; mana: number };
}

/** The cast's numbers by game, built once a cast: the render reads them every frame and a unit is dear to build. */
const casts = new WeakMap<Game, { key: string; rez: ZoneRez }>();

/** Drops the numbers kept: a later wait reads gear and talents again. */
export const forgetRez = (g: Game): void => void casts.delete(g);

/** The rez cast under way (the next one, while the rezzer drinks); null with nobody to raise or to raise them. */
export function zoneRez(g: Game): ZoneRez | null {
  const body = rezBody(g);
  if (!body) return null;
  const by = rezzer(g)!;
  const spell = rezSpellOf(g, by)!;
  const key = `${by.name}|${by.level ?? g.player.level}|${body.name}|${body.level ?? g.player.level}|${spell.id}`;
  const kept = casts.get(g);
  if (kept && kept.key === key && kept.rez.by === by && kept.rez.body === body) return kept.rez;
  const unit = (m: Mate): Unit => (m.me ? heroUnitOf(g) : buildParty(g, null, { mates: [m], run: true }).party[0]);
  const u = unit(by);
  const rez: ZoneRez = { by, body, spell, ms: rezCastMs(u, spell), costPct: rezCostPct(g, by, u, spell), rise: riseOf(unit(body), spell) };
  casts.set(g, { key, rez });
  return rez;
}

/** How long a wait of phase 'fallen' lasts: the cast under way (one body's) with a rezzer, else the ghost run. */
export const fallenMs = (g: Game): number => zoneRez(g)?.ms ?? ghostRunMs(g);

/** The game time left before the group moves again (a ghost run, or every cast to come), floored at 0. */
export function waitLeftMs(g: Game): number {
  const z = g.zone;
  let left = 0;
  if (z.phase === 'mourn') left = Z.death.lieMs + Z.death.releaseMs - z.t;
  else if (z.phase === 'dead') left = ghostRunMs(g) - z.t;
  else if (z.phase === 'fallen') {
    const rez = zoneRez(g);
    left = rez ? rez.ms * g.group.filter((m) => m.hp <= 0 && !(m.me && z.released)).length - z.t : ghostRunMs(g) - z.t;
  }
  return Math.max(0, left);
}

/** The hero is a ghost: the wipe's run, or a won fight with the hero down and nobody to resurrect them. */
export const heroGhost = (g: Game): boolean => g.zone.phase === 'dead' || (g.zone.phase === 'fallen' && g.group[0].hp <= 0 && (!rezzer(g) || g.zone.released));
