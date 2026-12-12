import { zoneById } from '../../content/index.ts';
import type { QuestDef, ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { questEntry, questLogged } from '../quests.ts';
import { xpToLevel } from '../scale.ts';
import { territory } from '../pvp.ts';
import { skulled } from './log.ts';
import { goalGot, goalNeed, questXp, questXpOf } from './quests.ts';
import { fightable, workable } from './danger.ts';
import { questPlaces } from './places.ts';
import { suggestZone } from './track.ts';
import { townStop, tripTo } from './route.ts';
import { enderZones, listedZone, offersAt } from './where.ts';
import { heroAt, realWalks } from './walk.ts';
import { roadK } from '../mount.ts';
import type { ZoneTask } from './types.ts';

const Z = CONFIG.zone;
const P = Z.plan;

/*
 * The planner (issue #339, step 3): where the hero's work is. One function decides it, `bestWork(g)`, at the decision points of the loop (a new outing, a hand-in, a level, a quest
 * with nothing left to do here), never per tick. For each zone the hero could be in:
 * - its **worth** is the XP waiting there: the quests he holds that are done and handed in there (the XP is earned, only the turn-in is left), the ones he holds that are worked there (the XP not
 *   yet earned: what is left of their lines), and the quests a giver standing there would offer him that he would take and can hold (the log's room, Classic's 20): `questWanted`, level, standing,
 *   `takeBlock`, all `questReadyOne`'s. A quest offered in a zone other than the one that lists it is worth `carryK` of its XP at the giver (the rest is the work's, where it is listed). XP only: a quest's
 *   gold and its reputation are not counted (no rate converts them; the climb's gold is bought by the same quests whose XP is counted);
 * - its **cost** is the way there (`tripTo`: real time, 0 for the zone he stands in) and the work (`questWorkMs`: an estimate from what a quest asks and the sim already knows, no stream, no state);
 * - its **score** is the worth over the cost, in XP an hour. The zone he stands in has no trip, so the zone of the work is finished before it is left: another zone is taken only when it pays
 *   `margin` more an hour than the work that is left here, and a zone with no work at all (a worth under `minWorth` of a level) is left for the best one that has some.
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
  /** XP an hour: worth over (trip + work). */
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

interface Part {
  hands: ZoneTask[];
  held: ZoneTask[];
  offers: QuestDef[];
}

/** The zone and the ranking: see the file's comment. Asks nothing of the game's streams and changes nothing. */
export function planWork(g: Game): WorkPlan {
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
  const zones = open.filter((z) => fightable(g, z));
  const room = Math.max(0, Z.quest.logMax - g.zone.log.length);
  if (room > 0) {
    for (const z of zones) {
      const taken = offersAt(g, z).filter((q) => !questLogged(g, questEntry(q)) && !g.zone.log.some((t) => t.plan.def === q) && !q.group && workable(g, q, z));
      if (taken.length) part(z.id).offers.push(...taken);
    }
  }
  const minWorth = P.minWorth * xpToLevel(L);
  const real = realWalks(g);
  const ranked: Candidate[] = [];
  const towns = open.filter((z) => !zones.includes(z) && parts.get(z.id)?.hands.some((t) => inTown(g, z, t)));
  for (const z of [...zones, ...towns]) {
    const p = parts.get(z.id);
    if (!p) continue;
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
    // The offers a log with `room` places can hold, the richest first: each is taken, worked where it is listed (here, or elsewhere at `carryK` of its worth) and handed in.
    const offers = p.offers
      .map((q) => ({ q, own: (listedZone(g, q) ?? z).id === z.id, xp: questXpOf(g, q, listedZone(g, q) ?? z) }))
      .sort((a, b) => b.xp * (b.own ? 1 : P.carryK) - a.xp * (a.own ? 1 : P.carryK))
      .slice(0, room);
    for (const o of offers) {
      worth += o.xp * (o.own ? 1 : P.carryK);
      workMs += o.own ? questWorkMs(g, o.q) : P.turnMs;
    }
    if (worth < minWorth && z.id !== cur.id) continue;
    let tripMs = 0;
    let fare = 0;
    if (z.id !== cur.id) {
      const trip = real ? tripTo(g, z) : null;
      if (real && !trip) continue;
      tripMs = trip ? trip.ms : Z.travelMs;
      fare = trip?.fare ?? 0;
    }
    ranked.push({ zone: z, worth, workMs, tripMs, fare, score: worth / Math.max(0.05, (tripMs + workMs) / 3_600_000), hands: hands.length, held: town ? 0 : p.held.length, offers: offers.length });
  }
  ranked.sort((a, b) => b.score - a.score || (a.zone.id === cur.id ? -1 : 0));
  const here = ranked.find((c) => c.zone.id === cur.id) ?? null;
  const best = ranked.find((c) => c.worth >= minWorth) ?? null;
  if (!best) return { zone: suggestZone(g), why: 'none', here, ranked };
  if (!here || here.worth < minWorth) return { zone: best.zone, why: 'leave', here, ranked };
  if (best === here || best.score <= here.score * (1 + P.margin)) return { zone: cur, why: 'stay', here, ranked };
  return { zone: best.zone, why: 'go', here, ranked };
}

/** The zone where the hero's work is now. */
export const bestWork = (g: Game): ZoneDef => planWork(g).zone;

