import type { Game } from '../game.ts';
import { noRewards, type ZoneState } from './types.ts';
import { enderHere } from './where.ts';
import { logStale } from './log.ts';
import { type ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { roadReady } from '../guild.ts';
import { territory } from '../pvp.ts';
import { bandMid } from '../levels.ts';
import { fightable, geared as gearedFor, startOuting } from './danger.ts';
import { questsReady } from '../quests.ts';
import { homeSpot, realWalks, standAt } from './walk.ts';
import { routeStops } from './stops.ts';
import { applyOrder } from './order.ts';
import { beginSum } from './summary.ts';
import { companionMate, meMate } from '../members.ts';
import { bootPoisons } from '../poisons.ts';
import { wantedPosture } from '../posture.ts';
import { noMeal } from '../road.ts';
import { type Mate, type Role } from '../types.ts';
const Z = CONFIG.zone;

/**
 * The zone that suits the hero best: one whose band holds their level and whose recommended gear their score reaches
 * (70 %, levels.ts underGeared), with the most quests left (the lowest band on a tie); when their gear reaches none of
 * those, the lowest of them (easier ground, never a wall); else the closest band above them; else the highest one.
 * `level`: the level it is asked for (the hero's own; a broke hero's way out asks for five below, easierZone).
 */
export function suggestZone(g: Game, level: number = g.player.level): ZoneDef {
  const L = level;
  const zones = g.content.zones;
  // Each zone's count once a call, not once per comparison of the sorts (the balance climb's cost, issue #170).
  const counts = new Map<string, number>();
  const left = (z: ZoneDef): number => {
    let n = counts.get(z.id);
    if (n === undefined) counts.set(z.id, (n = questsReady(g, z).length));
    return n;
  };
  // The other faction's territory comes last (PvP steps are frequent there): after the own and the contested zones, the order is unchanged.
  const enemy = (z: ZoneDef) => (territory(g, z) === 'enemy' ? 1 : 0);
  const fit = zones.filter((z) => z.minLevel <= L && L <= z.maxLevel).sort((a, b) => enemy(a) - enemy(b) || left(b) - left(a) || a.maxLevel - b.maxLevel);
  const geared = fit.filter((z) => fightable(g, z, L) && gearedFor(g, z));
  // (A geared zone that is dry, as the grey and the put-off quests leave it, is not a place to stay while another zone of the hero's band has quests: the easier ground among those, 2026-12-06. When their gear reaches none, the easiest zone stays the pick, quests or not.)
  if (geared.length && !left(geared[0])) {
    const busy = fit.filter((z) => left(z) > 0 && fightable(g, z, L)).sort((a, b) => enemy(a) - enemy(b) || bandMid(a) - bandMid(b) || left(b) - left(a));
    if (busy.length) return busy[0];
  }
  if (geared.length) return geared[0];
  if (fit.length) return [...fit].sort((a, b) => bandMid(a) - bandMid(b) || left(b) - left(a))[0];
  const above = zones.filter((z) => z.minLevel > L).sort((a, b) => a.minLevel - b.minLevel);
  return above[0] ?? [...zones].sort((a, b) => b.maxLevel - a.maxLevel)[0];
}


/** The chance that a road step of this zone is a resource node: the zone's standing nodes among its nodes and creatures (the dump's weights, on one scale). */
export function nodeShare(zd: ZoneDef): number {
  const nodes = zd.nodes.reduce((s, n) => s + n.weight, 0);
  return nodes > 0 ? nodes / (nodes + zd.mobs.reduce((s, m) => s + (m.weight ?? 1), 0)) : 0;
}

/** A new outing: a fresh track from the first step, no quest being worked (the log is kept), the hearthstone put away. */
export function newOuting(g: Game): void {
  const z = g.zone;
  g.player.trips++;
  z.outing = 0;
  z.walked = 0;
  z.task = null;
  z.event = null;
  z.hearth = false;
  startOuting(g);
  z.rezzed = false;
  z.shiftFor = -1;
  z.leg = null;
  z.decide = true;
  // The night's over, or a flight landed: the group stands at its inn (or flight master) to set off, the nearest one to where it slept.
  if (realWalks(g)) standAt(g, homeSpot(g, z.atZone === g.player.zone ? z.at : null).at);
  // The quests of a zone the hero outgrew leave the log (the zone they arrive in is already theirs: landing).
  logStale(g);
  z.stuck = null;
  z.metPts.clear();
  z.moment = null;
  z.aroundMs = 0;
  z.roads.raised = 0;
  z.roads.givers.clear();
  z.gathered = 0;
  z.nodePts.clear();
  z.waitSince = null;
  z.goalPassed = false;
  z.lastGainAt = z.lastStopAt = g.time;
  z.track = z.routeTrack = routeStops(g);
  // A zone he cannot fight in (the planner sent him for the hand-ins of its Town, plan.ts): one giver's step, no pull. The hand-ins are made there, then he goes home and the planner sends him on.
  if (!fightable(g, g.zoneDef()) && z.log.some((t) => t.done && enderHere(g, t.plan.def, t.zone))) { z.track = [{ kind: 'quest' }]; z.routeTrack = null; }
  beginSum(g);
  // A pending order goes back ahead of the route (a night, a flight, a full bag sent him home and kept it).
  applyOrder(g, 'new');
  g.touch('tracker');
}

export function createZone(g: Game): ZoneState {
  return {
    sum: null,
    stuck: null,
    routeTrack: null,
    metPts: new Set(),
    moment: null,
    covered: false,
    aroundMs: 0,
    roads: { raised: 0, lastAt: -Infinity, seq: 0, givers: new Set() },
    lastGainAt: 0,
    lastStopAt: 0,
    gathered: 0,
    nodePts: new Set(),
    waitSince: null,
    goalPassed: false,
    phase: 'wait',
    t: 0,
    // The posture the hero wants is in effect at boot, free (as the long buffs are at the pull); a reload drops a pending cast.
    posture: wantedPosture(g),
    poisons: bootPoisons(g),
    cast: null,
    demonGone: false,
    shift: null,
    shiftFor: -1,
    at: null,
    atZone: null,
    leg: null,
    mobX: Z.pace.mobStartX,
    fight: null,
    // The route is built by the Game's constructor once the zone exists (routeStops reads the log): `newOuting` makes every other one.
    track: [],
    outing: 0,
    log: [],
    task: null,
    tally: { hubs: 0, handedIn: 0, credited: 0, shared: 0 },
    event: null,
    quests: 0,
    rewards: noRewards(),
    invite: null,
    offer: null,
    travel: null,
    rezzed: false,
    released: false,
    hearth: false,
    walk: 0,
    walked: 0,
    walkFrom: 0,
    meal: noMeal(),
    shop: null,
    townAsk: null,
    town: null,
    trainMs: 0,
    shopDone: false,
    decide: true,
    lastPlan: null,
    spent: 0,
    bagsSpent: 0,
    repaired: 0,
    registrar: [],
  };
}

/** The zone group anew: the hero, and the companion when they are free (online, not in a dungeon of their own; guild.ts). */
export function zoneGroupInit(g: Game): void {
  const me = g.group.find((m) => m.me) ?? meMate(g, g.hero.role);
  g.group = [me];
  const c = g.companion();
  if (c && roadReady(c)) g.group.push(companionMate(c));
  g.touch('party');
}

/** A partner (not the hero) of the given role in the zone group. */
export const zoneMate = (g: Game, role: Role): Mate | null => g.group.find((m) => !m.me && m.role === role) ?? null;
