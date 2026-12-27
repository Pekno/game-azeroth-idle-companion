import { startZoneFor, zoneById } from '../../content/index.ts';
import type { QuestDef, ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { questEntry, questDone, questFits, questLogged, questsReady } from '../quests.ts';
import { mobXp, xpToLevel } from '../scale.ts';
import { questOpensAt, zoneLevel } from '../levels.ts';
import { territory } from '../pvp.ts';
import { skulled } from './log.ts';
import { goalGot, goalNeed, questXp, questXpOf } from './quests.ts';
import { fightable, pardonOldest, workable } from './danger.ts';
import { questPlaces } from './places.ts';
import { suggestZone } from './track.ts';
import { townStop, tripTo, type Trip } from './route.ts';
import { tripMeets } from './travel.ts';
import { packOf } from './spawns.ts';
import { meetLevel } from './mobs.ts';
import { secs } from './goal.ts';
import { enderZones, listedZone, offersAt } from './where.ts';
import { heroAt, realWalks } from './walk.ts';
import { roadK } from '../mount.ts';
import type { ZoneTask } from './types.ts';

const questDoneEntry = (g: Game, e: string): boolean => g.player.questsDone.includes(Number(e.slice(6)));
const Z = CONFIG.zone;
const P = Z.plan;

/*
 * The planner (issue #339, step 3): where the hero's work is. One function decides it, `bestWork(g)`, at the decision points of the loop (a new outing, a hand-in, a level, a quest
 * with nothing left to do here), never per tick. For each zone the hero could be in:
 * - its **worth** is the XP waiting there, at what the game pays him at his level (`questXp`, `questXpOf`: Classic's decay for a quest below him): the quests he holds that are done and handed in there, the ones
 *   he holds that are worked there (what is left of their lines), and the quests a giver standing there would offer him that are listed there, that he would take and can hold (`questReadyOne`'s tests, the log's
 *   room). An offer listed in another zone is worth nothing to this one: it is taken only for the zone that lists it when that zone is the next best (`workable`). XP only: gold and reputation are not counted;
 * - its **cost** is the way there (`tripTo`: real time, 0 where he stands) and the work (`questWorkMs`: an estimate from what a quest asks, no stream, no state);
 * - plans are compared over **the same span**, the horizon `H` (`plan.horizonMs`): going is nothing earned during the trip, then the zone's work at its own pace until it runs out or `H` does, and, all the time he is not travelling, the base
 *   pace of the zone (`basePace`: what he earns killing monsters with no quest; a quest's kills pay it too); staying is the same with no trip. He goes when the best zone earns `margin` more over `H` than staying. A rate would rank a
 *   zone by its best cheap morsel (two minutes of work after a five-minute trip reads as a fortune an hour, then the zone is empty and he flies again): over `H` the trip is time at nothing and a morsel is small.
 * A zone with no work left is not weighed against the others at the base pace (#631): the best zone with work he can reach is the answer.
 * With no work anywhere the hero goes where `suggestZone` sends a hero of his level and gear, to grind and to find offers: he is never left without a decision.
 */

/** One zone's work. */
export interface Candidate {
  zone: ZoneDef;
  /** The XP waiting there (hand-ins, held quests, offers: see the parts). */
  worth: number;
  /** The estimated play time of the work there (ms). */
  workMs: number;
  /** The way there, ms (0 where he stands) and the fare in copper. */
  tripMs: number;
  fare: number;
  /** What he earns over the horizon by working here (the trip at nothing; the work at its pace; the base pace all the time not travelling), XP. */
  gain: number;
  /** The same gain in XP an hour (for the trace). */
  score: number;
  hands: number;
  held: number;
  offers: number;
}

/** The decision: the zone, why, and the ranking it came from (the first five are what the trace prints). */
export interface WorkPlan {
  zone: ZoneDef;
  /** `stay` (the work here holds), `go` (a zone pays `margin` more), `none` (no work anywhere: `suggestZone`), `leave` (nothing left here, work elsewhere). */
  why: 'stay' | 'go' | 'leave' | 'none';
  here: Candidate | null;
  ranked: Candidate[];
}

/** The time the lines of a quest still ask, ms: kills, drops by the chance of the source, gatherings, uses, an exploration or an escort, then the quest's own frames. `t` is the quest in the log (what is done is not counted). */
export function questWorkMs(g: Game, def: QuestDef, t?: ZoneTask): number {
  let ms = 0;
  (def.goals ?? []).forEach((goal, i) => {
    const left = Math.max(0, goalNeed(goal) - (t ? goalGot(g, t, i) : 0));
    if (!left) return;
    switch (goal.kind) {
      case 'kill': ms += left * P.killMs; break;
      case 'loot': ms += (left / chanceOf(goal.from.map((f) => f.chance), 0.05)) * P.killMs; break;
      case 'gather': ms += (left / chanceOf(goal.from.map((f) => f.chance), 0.1)) * P.gatherMs; break;
      case 'use': ms += left * P.useMs; break;
      case 'explore': ms += P.exploreMs; break;
      case 'escort': ms += P.escortMs; break;
      default: break;
    }
  });
  return (ms + P.questMs) * workK(g.player.level);
}

/** What the lines' own time is multiplied by to come to the time a quest takes the hero all in (the walks between pulls, the rests, the loot, the supplies): the last row whose level the hero has reached. */
const workK = (level: number): number => P.workK.reduce((k, [from, x]) => (level >= from ? x : k), P.workK[0][1]);

/** The mean chance of a line's sources (a kill of any of them rolls it), held to [`least`, 1]. */
const chanceOf = (chances: number[], least: number): number => Math.min(1, Math.max(least, chances.length ? chances.reduce((a, b) => a + b, 0) / chances.length : 1));

/** The share of a held quest's lines still to do, 0 to 1 (a line with nothing to count is whole until it is met). */
function leftShare(g: Game, t: ZoneTask): number {
  const goals = t.plan.goals.filter((x) => x.kind !== 'bring' && x.kind !== 'standing');
  if (!goals.length) return 1;
  let done = 0;
  t.plan.goals.forEach((goal, i) => {
    if (goal.kind === 'bring' || goal.kind === 'standing') return;
    done += Math.min(1, goalGot(g, t, i) / Math.max(1, goalNeed(goal)));
  });
  return Math.max(0, 1 - done / goals.length);
}

/**
 * A hand-in that stands in the Town of the zone: the flight master's perch (where a flight lands) is within `walk.trip.capitalYd` (250: the street's walk from a flight master to a person, the number a capital's quest uses) of the ender's nearest spot, so the walk from the landing to him stays in the Town, under its guards,
 * and no monster is fought to reach him. A zone he cannot fight in counts for such hand-ins and for nothing else. A step the dump gives no place for stands at the zone that lists it, its Town.
 */
export function inTown(g: Game, z: ZoneDef, t: ZoneTask): boolean {
  const ender = questPlaces(g.content, t.plan.def).ender;
  if (ender.status !== 'placed') return true;
  const at = townStop(g, z)?.place.at;
  if (!at) return false;
  return ender.at.some((p) => p.spots.some((s) => Math.hypot(s[0] - at[0], s[1] - at[1]) <= CONFIG.zone.walk.trip.capitalYd));
}

/** The walk to the ender of a held quest that stands in zone `z`, ms: the straight line at the run speed from where he stands now (the zone he is in) or from the flight master he would land at (another). */
function handWalkMs(g: Game, z: ZoneDef, t: ZoneTask): number {
  const from = z.id === g.zoneDef().id ? heroAt(g) : townStop(g, z)?.place.at;
  if (!from) return 0;
  const spots = questPlaces(g.content, t.plan.def).ender.at.filter((p) => p.zone === z.id || p.zone === null).flatMap((p) => p.spots);
  if (!spots.length) return 0;
  const yd = Math.min(...spots.map((s) => Math.hypot(s[0] - from[0], s[1] - from[1])));
  return ((yd / Z.pace.runYps) * 1000) / roadK(g);
}

/**
 * The work `z`'s own list holds a little ahead of the offers (the genre's reason to stay in a starting zone: its chain goes on): the quests the hero's side could take, not a group's, not done, not in the log, not offered now,
 * that open within `plan.followAhead` levels of his own and whose earlier quests are done, held or counted here (the offers, or what this adds). A valley's chain is worth its whole length, not its first quest.
 */
function chainAhead(g: Game, z: ZoneDef, offers: QuestDef[], room: number): QuestDef[] {
  const out: QuestDef[] = [];
  const have = new Set<string>([...offers, ...g.zone.log.map((t) => t.plan.def)].map((q) => `quest:${questEntry(q)}`));
  const reach = g.player.level + P.followAhead;
  const ok = (e: string): boolean => have.has(e) || questDoneEntry(g, e);
  for (let grew = true; grew; ) {
    grew = false;
    for (const q of z.quests) {
      const e = `quest:${questEntry(q)}`;
      if (out.length >= room) return out;
      if (have.has(e) || q.group || questDone(g, q) || !questFits(g, q) || questOpensAt(q) > reach || (q.level ?? 0) > reach) continue;
      if ((q.prev && !q.prev.every(ok)) || (q.prevOne && !q.prevOne.some(ok))) continue;
      have.add(e);
      out.push(q);
      grew = true;
    }
  }
  return out;
}

interface Part {
  hands: ZoneTask[];
  held: ZoneTask[];
  offers: QuestDef[];
}

/** A candidate while it is priced: `exact` when its trip and its trip's fights are the real ones, else the optimistic trip (`tripTo`'s lines) its gain is an upper bound of. */
type Item = Candidate & { reach: boolean; base: number; exact: boolean };

/**
 * The zone and the ranking: see the file's comment. Asks nothing of the game's streams and changes nothing. A trip is dear to price (its walks laid on the grids, its fights), so the candidates are first priced
 * by an optimistic trip (the straight lines, no monster: never longer than the real one, so its gain is never lower) and priced for real from the best bound down, until the best of the other zones beats the next bound (#541):
 * the decision, and the first zone after the one he stands in, are the same as with every trip priced, which `exhaustive` does (the test's reference). `ranked` holds the candidates priced for real.
 */
export function planWork(g: Game, opts: { exhaustive?: boolean } = {}): WorkPlan {
  const cur = g.zoneDef();
  const L = g.player.level;
  const parts = new Map<string, Part>();
  const part = (id: string): Part => {
    let p = parts.get(id);
    if (!p) parts.set(id, (p = { hands: [], held: [], offers: [] }));
    return p;
  };
  for (const t of g.zone.log) {
    if (t.done) {
      const at = enderZones(g, t.plan.def, t.zone);
      part(at.includes(cur.id) ? cur.id : at[0]).hands.push(t);
    } else if (!skulled(g, t, zoneById(g.content, t.zone) ?? cur)) part(t.zone).held.push(t);
  }
  // The zones he can fight in count whole; a zone he cannot fight in counts for the hand-ins that stand in its Town (below), nothing else.
  const open = g.content.zones.filter((z) => z.id === cur.id || territory(g, z) !== 'enemy');
  let zones = open.filter((z) => fightable(g, z));
  // (A hero with no zone of his level left to fight in gets the first zone he lost back: the death rule must not leave him nowhere to level.)
  if (!zones.some((z) => z.maxLevel >= L && questsReady(g, z).length > 0)) {
    pardonOldest(g);
    zones = open.filter((z) => fightable(g, z));
  }
  const room = Math.max(0, Z.quest.logMax - g.zone.log.length);
  if (room > 0) {
    for (const z of zones) {
      const taken = offersAt(g, z).filter((q) => !questLogged(g, questEntry(q)) && !g.zone.log.some((t) => t.plan.def === q) && !q.group && workable(g, q, z));
      if (taken.length) part(z.id).offers.push(...taken);
    }
  }
  const minWorth = P.minWorth * xpToLevel(L);
  const real = realWalks(g);
  const ranked: Item[] = [];
  // A hero's own starting zone with quests he can take at his level (offers, and the chain ahead where he stands) keeps him there: another race's starting zone is no candidate (issue #469; Classic levels a new hero in his valley).
  const home = startZoneFor(g.content, g.hero.race.id);
  const homeZone = zones.find((z) => z.id === home);
  const homeOffers = homeZone ? (parts.get(home)?.offers ?? []).filter((q) => (listedZone(g, q) ?? homeZone).id === home) : [];
  const homeWork = !!homeZone && (homeOffers.length > 0 || (home === cur.id && chainAhead(g, homeZone, parts.get(home)?.offers ?? [], room).length > 0));
  const otherStarts = new Set(Object.values(g.content.hero.startZone).filter((id) => id !== home));
  const towns = open.filter((z) => !zones.includes(z) && parts.get(z.id)?.hands.some((t) => inTown(g, z, t)));
  for (const z of [...zones, ...towns]) {
    const p = parts.get(z.id);
    if (!p || (homeWork && otherStarts.has(z.id) && z.id !== cur.id)) continue;
    const town = !zones.includes(z);
    let worth = 0;
    let workMs = 0;
    const hands = town ? p.hands.filter((x) => inTown(g, z, x)) : p.hands;
    for (const t of hands) {
      worth += questXp(g, t.plan);
      workMs += P.turnMs + handWalkMs(g, z, t);
    }
    for (const t of town ? [] : p.held) {
      worth += questXp(g, t.plan) * leftShare(g, t);
      workMs += questWorkMs(g, t.plan.def, t);
    }
    // The offers a giver here makes that are listed here, the richest first, as many as the log has room for: each is taken, worked and handed in here. An offer listed in another zone is worth nothing to this one
    // (it is worth what it adds to the zone that lists it, and only if that zone is the next best: `workable`).
    const offers = p.offers
      .filter((q) => (listedZone(g, q) ?? z).id === z.id)
      .map((q) => ({ q, xp: questXpOf(g, q, listedZone(g, q) ?? z) }))
      .sort((a, b) => b.xp - a.xp)
      .slice(0, room);
    for (const o of offers) {
      worth += o.xp;
      workMs += questWorkMs(g, o.q);
    }
    // (His own zone's chain only: the work he has begun goes on; another zone's is priced by its offers, as a hero arriving there would find them.)
    if (z.id === cur.id) {
      for (const f of chainAhead(g, z, p.offers, Math.max(0, room - offers.length))) {
        const ms = questWorkMs(g, f);
        if (workMs + ms > P.horizonMs) break; // (the horizon is all a plan prices: a follow-up that runs past it only dilutes the pace of the work already counted)
        worth += questXpOf(g, f, z);
        workMs += ms;
      }
    }
    if (worth < minWorth && z.id !== cur.id) continue;
    ranked.push(candidate(g, z, town, worth, workMs, hands.length, town ? 0 : p.held.length, offers.length, real, !opts.exhaustive));
  }
  // Staying is always a plan, with no work or with some: the zone he stands in earns the base pace of its monsters over the horizon. And the zone of his level (`suggestZone`), where a hero with nothing to do is sent to grind and to find offers.
  if (!ranked.some((c) => c.zone.id === cur.id)) ranked.push(candidate(g, cur, false, 0, 0, 0, 0, 0, real, false));
  const grind = suggestZone(g);
  // (When that zone is one he cannot plan for, the other side's territory or a zone he died out of, the zones of his level he can fight in are the grind's candidates: else a hero over a grey zone's band stays in it, #567.)
  const grinds = zones.some((z) => z.id === grind.id) ? [grind] : zones.filter((z) => z.minLevel <= L && L <= z.maxLevel);
  for (const z of grinds) if (!ranked.some((c) => c.zone.id === z.id)) ranked.push(candidate(g, z, false, 0, 0, 0, 0, 0, real, !opts.exhaustive));
  // Every candidate is priced over the same span, the horizon (tried longer and shorter in step 5b: 30 minutes is the best of 15, 30 and 120, see config/zone.ts).
  const H = P.horizonMs;
  const all = ranked.filter((c) => c.reach);
  for (const c of all) price(c, H);
  // The real price, best bound first. A skull makes a candidate no candidate; one is refused for good only by its real trip.
  const pend = all.filter((c) => !c.exact).sort((a, b) => b.gain - a.gain);
  const settle = (c: Item): void => {
    settleTrip(g, c);
    price(c, H);
  };
  let next = 0;
  // Nothing left here (#631): only a zone with work beats it, so the pricing goes on until one is reached. Weighed against the base pace the work elsewhere lost by a few percent, and the hero ground for up to 43 hours in a row
  // at half of what he earns where there is work.
  const dry = !all.some((c) => c.zone.id === cur.id && c.worth >= minWorth);
  const wins = (c: Item): boolean => c.exact && c.reach && c.zone.id !== cur.id && (!dry || c.worth >= minWorth);
  // (Stop when the best of the other zones beats the next bound: it also beats every bound after it, and the zone he stands in costs no trip. A tie goes on, the order of a tie is the order of the candidates.)
  let other = Math.max(-Infinity, ...all.filter(wins).map((c) => c.gain));
  while (next < pend.length && !(other > pend[next].gain)) {
    const c = pend[next++];
    settle(c);
    if (wins(c)) other = Math.max(other, c.gain);
  }
  const ok = all.filter((c) => c.exact && c.reach);
  ok.sort((a, b) => b.gain - a.gain || (a.zone.id === cur.id ? -1 : 0));
  const here = ok.find((c) => c.zone.id === cur.id) ?? null;
  const best = ok[0] ?? null;
  const out: Candidate[] = ok;
  const work = ok.find((c) => c.worth >= minWorth);
  if (!work) return { zone: best && (!here || best.gain > here.gain * (1 + P.margin)) ? best.zone : here ? cur : suggestZone(g), why: 'none', here, ranked: out };
  if (!here || dry) return { zone: work.zone, why: 'leave', here, ranked: out };
  if (best === here || best!.gain <= here.gain * (1 + P.margin)) return { zone: cur, why: 'stay', here, ranked: out };
  return { zone: best!.zone, why: 'go', here, ranked: out };
}

/**
 * One zone's candidate: its work, and what the hero earns over the horizon `H` by working it (`gain`, XP). The trip is time at nothing; then the work at its own pace until it runs out or `H` does; the rest of
 * `H`, and the base pace of the zone (`basePace`: the XP a hero earns killing with no quest) all the time he is not travelling. `score` is the same gain in XP an hour, for the trace.
 */
function candidate(g: Game, z: ZoneDef, town: boolean, worth: number, workMs: number, hands: number, held: number, offers: number, real: boolean, optimistic: boolean): Item {
  let tripMs = 0;
  let fare = 0;
  let reach = true;
  let exact = true;
  if (z.id !== g.zoneDef().id) {
    // (The optimistic trip is the lines' and none of the fights, less what the legs' rounding could add: never longer than the real one.)
    const trip = real ? tripTo(g, z, optimistic) : null;
    if (real && !trip) reach = false;
    tripMs = trip ? trip.ms : Z.travelMs;
    fare = trip?.fare ?? 0;
    if (trip && optimistic) {
      tripMs = Math.max(0, tripMs - trip.legs.length - 1);
      exact = false;
    } else if (trip) {
      const f = tripFights(g, trip);
      if (f.skull) reach = false;
      tripMs += f.ms;
    }
  }
  // (A zone he cannot fight in earns no grind: he dies there.)
  const base = town || !fightable(g, z) ? 0 : basePace(g, z);
  return { zone: z, worth, workMs, tripMs, fare, gain: 0, score: 0, hands, held, offers, reach, base, exact };
}

/** Prices a candidate's trip for real: the way laid on the grids, the fights of its walks, and a skull on it makes the candidate unreachable (only the planner refuses it: an order of the player's goes through `travelTo`). */
function settleTrip(g: Game, c: Item): void {
  const trip = tripTo(g, c.zone);
  c.exact = true;
  if (!trip) {
    c.reach = false;
    return;
  }
  const f = tripFights(g, trip);
  c.reach = !f.skull;
  c.tripMs = trip.ms + f.ms;
  c.fare = trip.fare;
}

/**
 * What a trip's walks will fight (`tripMeets`): the time of each pack member's kill, priced with the helper the goal window uses (`secs`), and whether any
 * member is `plan.skullLevels` or more levels above the hero (`skull`). Read only: nothing is drawn.
 */
export function tripFights(g: Game, trip: Pick<Trip, 'ms' | 'fare' | 'legs'>): { ms: number; skull: boolean } {
  const L = g.player.level;
  let ms = 0;
  let skull = false;
  for (const m of tripMeets(g, trip)) {
    for (const q of packOf(g, m.zone, m.points)) {
      const lv = meetLevel(q.mob, L);
      if (lv - L >= P.skullLevels) skull = true;
      const t = secs(g, q.mob, L);
      // (A monster he cannot kill at all, a kill time with no end, is a skull whatever its level.)
      if (Number.isFinite(t)) ms += t * 1000;
      else skull = true;
    }
  }
  return { ms: Math.round(ms), skull };
}

/** The candidate priced over the span `H`: the trip is time at nothing, the work earns its worth at its own pace until it runs out or `H` does, and the base pace runs all the time he is not travelling (a quest's kills are kills, and pay their own XP besides the quest's). */
function price(c: Candidate & { base: number }, H: number): void {
  const left = Math.max(0, H - c.tripMs);
  const earned = c.workMs > 0 ? c.worth * (Math.min(c.workMs, left) / c.workMs) : 0;
  c.gain = earned + c.base * left;
  c.score = c.gain * (3_600_000 / H);
}

/** What a hero earns grinding in the zone with no quest, XP a ms: a kill of the zone's level (`zoneLevel` of his, a grey zone pays him the gray factor) every `grindMs` of play (the fight, its rest, the walk and the loot between pulls). */
export function basePace(g: Game, z: ZoneDef): number {
  return mobXp(g.player.level, zoneLevel(g.player.level, z)) / P.grindMs;
}

/** The zone where the hero's work is now. */
export const bestWork = (g: Game): ZoneDef => planWork(g).zone;

