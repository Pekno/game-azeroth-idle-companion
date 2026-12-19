import type { Game } from '../game.ts';
import { noRewards, type NodeKind, type OutingNode, type ZoneState } from './types.ts';
import { planQuest } from './quests.ts';
import { enderHere, listedZone, offersAt } from './where.ts';
import { logStale } from './log.ts';
import { encounterWeight, rareMobs } from './mobs.ts';
import { PROFESSIONS, type ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { gatherNodes } from '../professions.ts';
import { roadReady } from '../guild.ts';
import { pvpChance, rollPvp, territory } from '../pvp.ts';
import { bandMid } from '../levels.ts';
import { fightable, geared as gearedFor, startOuting } from './danger.ts';
import { questEntry, questsReady } from '../quests.ts';
import { homeSpot, realWalks, standAt } from './walk.ts';
import { routeStops } from './stops.ts';
import { beginSum } from './summary.ts';
import { companionMate, meMate } from '../members.ts';
import { bootPoisons } from '../poisons.ts';
import { wantedPosture } from '../posture.ts';
import { noMeal, outingLength } from '../road.ts';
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


/**
 * `len` steps of an outing, rolled as steps `at..at+len-1` of a track: fights, a quest giver every `questEvery` steps
 * each followed by its objective (one per part of the segment, in quest order, none of `exclude`), maybe a chest and an
 * adventurer every `per` steps, and far out (CONFIG.zone.far.rare) a fight may be the zone's rare (judged on the
 * absolute step). A whole track (`at` 0) starts with a fight; so does every segment.
 */
export function rollNodes(g: Game, at: number, len: number, exclude: readonly number[]): OutingNode[] {
  const r = g.rng.zone;
  const T = Z.outing;
  const zd = g.zoneDef();
  const nodes: OutingNode[] = Array.from({ length: len }, () => ({ kind: 'fight' as NodeKind }));
  // The zone's quests not done yet and open to the hero, once each: none, no giver (the steps stay fights). A quest put off
  // (no room in the bag, or a skull: takeBlock) isn't offered again until the hero can take it (questsReady), as it says.
  const left = offersAt(g, zd).filter((q) => !exclude.includes(questEntry(q)));
  const quests = Math.max(1, Math.floor(len / T.questEvery));
  const part = Math.floor((len - 1) / quests);
  for (let q = 0; q < Math.min(quests, left.length) && part >= 2; q++) {
    const i = 1 + q * part + r.int(part - 1);
    const plan = planQuest(g, left[q], listedZone(g, left[q]) ?? zd);
    nodes[i] = { kind: 'quest', plan };
    nodes[i + 1] = { kind: 'objective', plan };
  }
  // One roll of each per `per` steps, a share of the chance for the rest (at 10 steps, one roll each).
  for (const [kind, chance] of [['chest', T.chest], ['adventurer', T.adventurer]] as const) {
    for (let u = 0; u < len / T.per; u++) {
      const free = nodes.map((n, i) => (i > 0 && n.kind === 'fight' ? i : -1)).filter((i) => i > 0);
      if (free.length && r.chance(chance * Math.min(1, len / T.per - u))) nodes[r.pick(free)] = { kind };
    }
  }
  // Far from the inn, a fight may be the zone's rare (one in reach and up), more often the further: a long outing's meeting.
  const R = Z.far.rare;
  const L = g.player.level;
  const rares = at + len > R.from + 1 ? rareMobs(zd, L, g.player) : [];
  for (let j = 0; j < len && rares.length; j++) {
    const i = at + j;
    if (i <= R.from) continue;
    if (nodes[j].kind === 'fight' && r.chance(Math.min(R.max, R.perStep * (i - R.from)))) nodes[j] = { kind: 'rare', mob: r.weighted(rares, (m) => encounterWeight(m, L)) };
  }
  // Resource nodes, for everyone like a chest: a free fight is one at the zone's real share (who gathers is decided on the spot).
  const share = nodeShare(zd);
  for (let j = 1; j < len && share > 0; j++) {
    if (nodes[j].kind === 'fight' && r.chance(share)) nodes[j] = { kind: 'node', node: r.weighted(zd.nodes, (n) => n.weight) };
  }
  // Then, on their own stream (the zone's draws above are the same with or without PvP: an own-territory track never changes):
  // a free fight step (never the first) may be enemy players (CONFIG.pvp, sim/pvp.ts).
  const c = pvpChance(g, zd);
  if (c > 0) {
    const names: string[] = [];
    for (let j = 0; j < len; j++) {
      if (at + j <= 0 || nodes[j].kind !== 'fight' || !g.rng.pvp.chance(c)) continue;
      const pvp = rollPvp(g, g.rng.pvp, names);
      pvp.forEach((e) => names.push(e.name));
      nodes[j] = { kind: 'pvp', pvp };
    }
  }
  // Last, on the gathering stream (a hero without a gathering profession draws nothing): what the zone really holds for a gatherer.
  const G = T.gatherer;
  const gr = g.rng.gather;
  for (const prof of PROFESSIONS) {
    const { pool, standing } = gatherNodes(g, prof);
    if (!pool.length) continue;
    for (let want = (Math.min(G.max, standing / G.perRoll) * len) / T.per; want > 0; want--) {
      if (!gr.chance(Math.min(1, want))) continue;
      const free = nodes.map((n, i) => (i > 0 && n.kind === 'fight' ? i : -1)).filter((i) => i > 0);
      if (free.length) nodes[gr.pick(free)] = { kind: 'node', node: gr.weighted(pool, (n) => n.weight) };
    }
  }
  return nodes;
}

/** The chance that a road step of this zone is a resource node: the zone's standing nodes among its nodes and creatures (the dump's weights, on one scale). */
export function nodeShare(zd: ZoneDef): number {
  const nodes = zd.nodes.reduce((s, n) => s + n.weight, 0);
  return nodes > 0 ? nodes / (nodes + zd.mobs.reduce((s, m) => s + (m.weight ?? 1), 0)) : 0;
}

/** The steps of a new outing, as many as the hero set. The first step is a fight. */
export const rollTrack = (g: Game): OutingNode[] => rollNodes(g, 0, g.player.outingSteps, []);

/** The lengths the outing under way can be stretched or cut to (never behind the step reached, nor its objective), or null at the inn, in flight or in a dungeon. */
export function stretchRange(g: Game): { lo: number; hi: number } | null {
  const z = g.zone;
  if (g.mode !== 'zone' || z.phase === 'inn' || z.phase === 'travel') return null;
  const O = Z.outing;
  // A giver whose offer is under way keeps its objective: the offer and the next step read its plan.
  return { lo: Math.max(O.min, z.outing + (z.track[z.outing]?.kind === 'quest' ? 2 : 1)), hi: O.max };
}

/**
 * Stretch or cut the outing under way to `n` steps (clamped to stretchRange). The track is changed in place (the walk and
 * the headless tools key on its identity); new steps are rolled past the old end, without the quests already on the
 * track. A giver left at the new last step without its objective becomes a fight. The length is kept for the next
 * outings too (`outingSteps`, as the Aventure window's stepper sets it). Returns false if nothing changed.
 */
export function stretchOuting(g: Game, n: number): boolean {
  const range = stretchRange(g);
  if (!range) return false;
  const z = g.zone;
  const N = z.track.length;
  n = Math.max(range.lo, Math.min(range.hi, Math.round(n)));
  if (range.lo > range.hi || n === N) return false;
  if (n > N) {
    const planned = z.track.flatMap((s) => (s.plan && s.plan.quest >= 0 ? [s.plan.quest] : []));
    z.track.push(...rollNodes(g, N, n - N, planned));
  } else {
    if (z.track[n - 1].kind === 'quest' && z.track[n]?.plan === z.track[n - 1].plan) z.track[n - 1] = { kind: 'fight' };
    z.track.length = n;
  }
  // A cut clamped at the step reached can fall between two of the stepper's lengths: the next outings take the nearest.
  const next = outingLength(n);
  g.player.outingSteps = next;
  const then = next === n ? ', et les prochaines aussi' : ` ; les prochaines : ${next}`;
  g.say(`${n > N ? 'Tu pousses' : 'Tu raccourcis'} la sortie : ${n} étapes avant l’auberge${then}.`, 'faint');
  g.touch('tracker', 'save', 'inventory', 'shop');
  return true;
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
  z.routeYd = 0;
  z.gathered = 0;
  z.nodePts.clear();
  z.waitSince = null;
  z.goalPassed = false;
  z.lastGainAt = z.lastStopAt = g.time;
  z.track = z.routeTrack = routeStops(g);
  // A zone he cannot fight in (the planner sent him for the hand-ins of its Town, plan.ts): one giver's step, no pull. The hand-ins are made there, then he goes home and the planner sends him on.
  if (!fightable(g, g.zoneDef()) && z.log.some((t) => t.done && enderHere(g, t.plan.def, t.zone))) { z.track = [{ kind: 'quest' }]; z.routeTrack = null; }
  beginSum(g);
  g.touch('tracker');
}

export function createZone(g: Game): ZoneState {
  return {
    sum: null,
    down: new Map(),
    stuck: null,
    routeTrack: null,
    metPts: new Set(),
    routeYd: 0,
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
