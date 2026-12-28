import { tr } from '../../i18n/index.ts';
import { CAMP_RADIUS, MAX_CAMPS, campsOf } from '../../content/camps.ts';
import { PROFESSIONS, isEliteRank, type MobDef, type Spot } from '../../content/types.ts';
import { isRareRank } from '../rares.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { gatherNodes } from '../professions.ts';
import { pvpChance, rollPvp } from '../pvp.ts';
import { foeSeconds } from '../road.ts';
import { mobXp } from '../scale.ts';
import { enderSpots, hubSpots, hubWork, logReady, logWorkable, taskSpots } from './log.ts';
import { meetLevel, pullPool } from './mobs.ts';
import { nodeShare } from './track.ts';
import { heroAt, heroNow, homeSpot, nearestSpot, realWalks, type Pt } from './walk.ts';
import { routeBetween, routeCut } from './path.ts';
import { roadK } from '../mount.ts';
import { inPool } from './pools.ts';
import { nodePoints, nodeUp, zonePoints } from './spawns.ts';
import { fightable } from './danger.ts';
import type { OutingNode } from './types.ts';
import { endOrder } from './order.ts';

/*
 * The route of an outing as a list of stops (#481, step 4): where the hero goes, built from the quest log, never drawing from a stream and never
 * writing. The fights met on the way come from the spawn grid when the leg is planned (spawns.ts `meetAlong`); `extrasFor` is what a walk of so many
 * yards meets besides (a stranger, a rare, a resource node, enemy players), the draws the rolled track made per slot, per yard walked.
 */

const R = CONFIG.zone.route;
const T = CONFIG.zone.outing;

/** The biggest camp of the monster's points, the nearer to `from` on a tie; the lone point nearest to `from` when it has none. */
function campOf(g: Game, mob: MobDef, from: Pt): Pt | null {
  const pts = zonePoints(g.zoneDef()).filter((p) => p.mob.id === mob.id).map((p): Pt => p.at);
  if (!pts.length) return null;
  const camps = campsOf(pts, CAMP_RADIUS, MAX_CAMPS);
  const size = camps[0].members.length;
  let best: Spot | null = null;
  let bestD = Infinity;
  for (const c of camps) {
    if (c.members.length < size) break;
    const d = Math.hypot(c.spot[0] - from[0], c.spot[1] - from[1]);
    if (d < bestD) [best, bestD] = [c.spot, d];
  }
  return best ? [best[0], best[1]] : null;
}

/**
 * The monster worth the most experience a minute among those the hero pulls (`pullPool`), and where its biggest camp stands: its kill XP as `onKill`
 * pays it, over the length of the fight the engine estimates (`foeSeconds`). A monster with no spawn point is left out. Null when none has one.
 */
export function bestCamp(g: Game): { mob: MobDef; at: Pt } | null {
  const L = g.player.level;
  const from = here(g);
  const placed = new Set(zonePoints(g.zoneDef()).map((p) => p.mob.id));
  let best: { mob: MobDef; at: Pt; rate: number } | null = null;
  for (const m of pullPool(g)) {
    if (!placed.has(m.id)) continue;
    const level = meetLevel(m, L);
    const xp = mobXp(L, level, isEliteRank(m.rank), g.content.creatures[m.id]?.xpK ?? 1);
    const rate = xp / Math.max(1, foeSeconds(g, m.id, level));
    if (best && rate <= best.rate) continue;
    const at = campOf(g, m, from);
    if (at) best = { mob: m, at, rate };
  }
  return best ? { mob: best.mob, at: best.at } : null;
}

/** `n` fights at a camp (a goal that grinds, or a log with nothing workable); with no camp, `n` fights played where the hero stands. */
export function grindStops(camp: { mob: MobDef; at: Pt } | null, n: number = R.grindPulls): OutingNode[] {
  return Array.from({ length: n }, () => (camp ? { kind: 'fight', grind: true, mob: camp.mob, at: [camp.at[0], camp.at[1]] } : { kind: 'fight', grind: true }));
}

/** Where the hero stands, or the origin in a world with no positions (nothing is placed there). */
const here = (g: Game): Pt => (realWalks(g) ? heroAt(g) : (g.zone.at ?? [0, 0]));

const at2 = (p: Pt): [number, number] => [p[0], p[1]];

/**
 * The route for the goal « Quêtes »: first a hub stop while something is to hand in or to take, then one objective stop per workable quest of the log,
 * each the nearest to the one before, then a hub stop at the ender of each of those quests; a quest with no spot is played where the hero stands (a
 * stop with no `at`). There is no home node: `endOuting` makes the last hand-ins and the walk home. With nothing to do, a grind on the best camp.
 */
export function routeStops(g: Game, from: Pt = here(g), opts: { hub?: boolean } = {}): OutingNode[] {
  const byGoal = goalStops(g, from);
  if (byGoal) return byGoal;
  const out: OutingNode[] = [];
  let cur = from;
  const hub: OutingNode = { kind: 'quest' };
  // (`hub: false`, a route rebuilt on the way: what is ready is handed in at the end, with the enders, not by a trip back to the giver after each quest.)
  if (opts.hub !== false && hubWork(g, hub)) {
    const n = nearestSpot(cur, hubSpots(g, hub) ?? []);
    out.push(n ? { kind: 'quest', at: at2(n.at) } : { kind: 'quest' });
    if (n) cur = n.at;
  }
  const open = g.zone.log.filter((t) => !t.done && logWorkable(g, t));
  const ends: Spot[][] = [];
  if (opts.hub === false) for (const t of logReady(g)) ends.push(enderSpots(g, t.plan.def, t.zone));
  while (open.length) {
    let pick = 0;
    let pickAt: Pt | null = null;
    let pickD = Infinity;
    open.forEach((t, i) => {
      const spots = realWalks(g) ? taskSpots(g, t)?.spots : undefined;
      const n = spots ? nearestSpot(cur, spots) : null;
      const d = n ? n.d : 0;
      if (d < pickD) [pick, pickAt, pickD] = [i, n ? n.at : null, d];
    });
    const [t] = open.splice(pick, 1);
    out.push(pickAt ? { kind: 'objective', plan: t.plan, at: at2(pickAt) } : { kind: 'objective', plan: t.plan });
    if (pickAt) cur = pickAt;
    const end = enderSpots(g, t.plan.def, t.zone);
    if (end.length) ends.push(end);
  }
  // The enders: the nearest first, one hub where several stand within a hub's reach of each other.
  const W = CONFIG.zone.walk;
  const placed: Pt[] = out.filter((n) => n.kind === 'quest' && n.at).map((n) => n.at!);
  while (ends.length) {
    let pick = 0;
    let pickAt: Pt | null = null;
    let pickD = Infinity;
    ends.forEach((s, i) => {
      const n = nearestSpot(cur, s);
      if (n && n.d < pickD) [pick, pickAt, pickD] = [i, n.at, n.d];
    });
    ends.splice(pick, 1);
    if (!pickAt || placed.some((p) => Math.hypot(p[0] - pickAt![0], p[1] - pickAt![1]) <= W.hubRadius)) continue;
    out.push({ kind: 'quest', at: at2(pickAt) });
    placed.push(pickAt);
    cur = pickAt;
  }
  if (out.length) return out;
  return grindStops(bestCamp(g));
}

/**
 * The stops of the player's goal when it is not « Quêtes » (#481, step 7); null when the goal has none to make (no camp to hunt is still a grind: a hunt
 * always has stops; no material the hero can gather, no point of it, no rare of the zone with a place: the route is the log's, as « Quêtes »).
 *  - `hunt`: `grindStops` on the target's biggest camp, or on `bestCamp`; refreshRoute extends it when its last stop is reached.
 *  - `gather`: node stops on the nearest points of the material (the target, or any the hero can gather), one per use still to gather (`count`, or `route.gatherCount`).
 *  - `track`: the one `rare` stop at the rare's spot (none again once it was passed this outing).
 */
function goalStops(g: Game, from: Pt): OutingNode[] | null {
  const goal = g.player.outingGoal;
  const z = g.zone;
  const zd = g.zoneDef();
  if (goal.kind === 'hunt') {
    const mob = goal.target ? pullPool(g).find((m) => m.id === goal.target) : undefined;
    const at = mob ? (goal.at ? at2(goal.at) : campOf(g, mob, from)) : null;
    return grindStops(mob && at ? { mob, at } : bestCamp(g));
  }
  if (goal.kind === 'gather') {
    const want = new Set<string>();
    for (const prof of PROFESSIONS) for (const n of gatherNodes(g, prof).pool) if (!goal.target || n.id === goal.target) want.add(n.id);
    const all = nodePoints(zd).filter((p) => want.has(p.node.id) && inPool(g, zd.id, 'n', p));
    if (!all.length) return null;
    const left = (goal.count ?? R.gatherCount) - z.gathered;
    const pts = all.filter((p) => !z.nodePts.has(p.i) && nodeUp(g, zd.id, p.i));
    const out: OutingNode[] = [];
    let cur = from;
    while (out.length < left && pts.length) {
      let k = 0;
      for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i].at[0] - cur[0], pts[i].at[1] - cur[1]) < Math.hypot(pts[k].at[0] - cur[0], pts[k].at[1] - cur[1])) k = i;
      const [p] = pts.splice(k, 1);
      out.push({ kind: 'node', goal: true, node: p.node, point: p.i, at: at2(p.at) });
      cur = p.at;
    }
    return out;
  }
  if (goal.kind === 'track') {
    const mob = zd.mobs.find((m) => m.id === goal.target && isRareRank(m.rank));
    if (!mob) return null;
    if (z.goalPassed) return [];
    const n = mob.at?.length ? nearestSpot(from, mob.at) : null;
    return [{ kind: 'rare', goal: true, mob, ...(n ? { at: at2(n.at) } : {}) }];
  }
  return null;
}

/**
 * Whether the outing's goal is met (read in `afterStep`; the outing then ends): « Récolter » when the count is gathered, « Traquer » once the rare's stop is passed
 * (it was killed, or the wait at its spot is over); « Quêtes » ends when its route does, « Chasser » never.
 */
export function goalMet(g: Game): boolean {
  const z = g.zone;
  const goal = g.player.outingGoal;
  if (!routed(g)) return false;
  if (goal.kind === 'gather') return z.gathered >= (goal.count ?? R.gatherCount);
  if (goal.kind === 'track') return z.goalPassed;
  return false;
}

/** The route's shape as one string: its kinds, plans and spots, so that a rebuilt route is told from the one under way. */
export const routeSig = (nodes: readonly OutingNode[]): string =>
  nodes.map((n) => `${n.kind}${n.grind ? 'g' : ''}:${n.plan ? `${n.plan.quest}.${n.plan.name}` : ''}:${n.mob?.id ?? ''}:${n.node?.id ?? n.chest?.id ?? ''}:${n.at ? `${Math.round(n.at[0])},${Math.round(n.at[1])}` : ''}`).join('|');

/** A count of rolls for an expected number: the whole part always, the rest by one chance. */
function rolls(c: number, chance: (p: number) => boolean): number {
  const whole = Math.floor(c);
  return whole + (c - whole > 0 && chance(c - whole) ? 1 : 0);
}

/**
 * What a walk of `yd` yards meets besides the fights (the chests are the zone's real ones, spliced by walk.ts, not rolled): the draws the rolled track made per slot,
 * scaled to the yards (`yd / slotYd` slots), on the same streams and in the same order. A chance above 1 is several rolls. A place is not a slot: the
 * extras are per yard walked, not per fight met, so the aggro rule moves none of their rates.
 */
export function extrasFor(g: Game, yd: number): OutingNode[] {
  const out: OutingNode[] = [];
  if (!(yd > 0) || !(R.slotYd > 0)) return out;
  const slots = yd / R.slotYd;
  const r = g.rng.zone;
  const zd = g.zoneDef();
  for (let k = rolls((T.adventurer / T.per) * slots, (p) => r.chance(p)); k > 0; k--) out.push({ kind: 'adventurer' });
  const share = nodeShare(zd);
  // A zone with node points has its nodes where they grow (walkLeg splices them): no node is rolled for the scenery or the gatherer.
  const placed = nodePoints(zd).length > 0;
  if (share > 0 && !placed) for (let k = rolls(share * slots, (p) => r.chance(p)); k > 0; k--) out.push({ kind: 'node', node: r.weighted(zd.nodes, (n) => n.weight) });
  const c = pvpChance(g, zd);
  if (c > 0) {
    const names: string[] = [];
    for (let k = rolls(c * slots, (p) => g.rng.pvp.chance(p)); k > 0; k--) {
      const pvp = rollPvp(g, g.rng.pvp, names);
      pvp.forEach((e) => names.push(e.name));
      out.push({ kind: 'pvp', pvp });
    }
  }
  const G = T.gatherer;
  const gr = g.rng.gather;
  for (const prof of PROFESSIONS) {
    if (placed) break;
    const { pool, standing } = gatherNodes(g, prof);
    if (!pool.length) continue;
    for (let k = rolls((Math.min(G.max, standing / G.perRoll) * slots) / T.per, (p) => gr.chance(p)); k > 0; k--) out.push({ kind: 'node', node: gr.weighted(pool, (n) => n.weight) });
  }
  return out;
}

/* ---------- the route on the way (#481, step 5) ---------- */

/** The outing's track is the one the route made (a track set by hand keeps its own rules). */
export const routed = (g: Game): boolean => g.mode === 'zone' && g.zone.routeTrack !== null && g.zone.track === g.zone.routeTrack;

/** A stop is the one the other stands for: the same kind, and the same quest, or (a giver's hub) within a hub's reach. */
function sameStop(a: OutingNode, b: OutingNode): boolean {
  if (a.order || b.order) return !!a.order && !!b.order;
  if (a.kind !== b.kind) return false;
  if (a.goal || b.goal) return !!a.goal && !!b.goal && a.mob === b.mob && a.point === b.point;
  if (a.kind === 'objective') return !!a.plan && a.plan === b.plan;
  if (a.kind !== 'quest') return false;
  const W = CONFIG.zone.walk;
  return !a.at || !b.at || Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) <= W.hubRadius;
}

/**
 * The route rebuilt from the log as it stands, after a stop: the stops past the one at `z.outing` (and the met fights that lead to it) are made again from
 * where it leaves the hero, and when their `routeSig` differs `z.track` is spliced **in place** (the walk and the tools key on its identity). The steps
 * done and the node at `z.outing` are kept, whether it is a route stop or an order of #500's; the leg under way is never re-routed. The new nodes are marked
 * `fresh`. A route that would be only a grind (nothing left in the log) ends the outing, except where the outing already is a grind. Never draws.
 */
export function refreshRoute(g: Game): void {
  const z = g.zone;
  if (!routed(g) || !fightable(g, g.zoneDef())) return;
  // The grind a stuck route fell back on stays until it is played (or the outing ends): the log's stops do not come back over it.
  if (grindPending(z)) return;
  // What stays: the nodes up to the next route stop, the extras and fights on the way that lead to it included (drawn once), and the stop itself.
  const isStop = (n: OutingNode): boolean => !!n.order || !!n.goal || n.kind === 'quest' || n.kind === 'objective' || (n.kind === 'fight' && !!n.grind);
  let k = z.outing;
  while (z.track[k] && !isStop(z.track[k])) k++;
  // An order's nodes (a camp's fights) are one stop: all of them stay.
  while (z.track[k]?.order && z.track[k + 1]?.order) k++;
  const kept = z.track[k];
  const first = kept ?? null;
  const from = first?.at ?? here(g);
  let next = routeStops(g, from, { hub: false }).filter((n) => !z.track.some((o) => o.failed && sameStop(o, n)));
  if (first) {
    const i = next.findIndex((n) => sameStop(first, n));
    if (i >= 0) next.splice(i, 1);
  }
  const start = kept ? k + 1 : z.outing;
  const tail = z.track.slice(start);
  // A route that is only a grind: kept where the outing already grinds, dropped (the outing ends) unless the goal is to hunt.
  const onlyGrind = next.length > 0 && next.every((n) => n.grind);
  const grindsNow = tail.some((n) => n.grind);
  const huntGoal = g.player.outingGoal.kind === 'hunt';
  if (onlyGrind && (grindsNow || !huntGoal)) next = grindsNow ? tail : [];
  if (routeSig(next) === routeSig(tail)) return;
  z.track.splice(start, z.track.length - start, ...next.map((n): OutingNode => ({ ...n, fresh: true })));
  g.touch('tracker', 'save');
}

/** The grind a stuck route fell back on is still to be played: the log's stops stay off the track and the stuck guard waits. */
function grindPending(z: Game['zone']): boolean {
  return !!z.stuck && z.track.slice(z.outing).some((n) => n.grind && !n.failed);
}

/**
 * The route is stuck when `route.stuckMs` of game time pass with no XP gained and no stop reached, or when every stop ahead is failed (its path is none).
 * Then the stops ahead become a grind on the best camp (said in the chat, `z.stuck` set for the bar); with no camp the outing ends there and the planner
 * sends the hero on. `z.stuck` stays for the bar until the next outing, but the guard arms again once the fallback's grind is played (the log's stops come back and may stall again). True when it fired.
 */
export function checkStuck(g: Game): boolean {
  const z = g.zone;
  if (grindPending(z) || !routed(g) || z.phase === 'inn' || z.travel) return false;
  const ahead = z.track.slice(z.outing).filter((n) => !n.met);
  const idle = g.time - Math.max(z.lastGainAt, z.lastStopAt) >= R.stuckMs;
  const failed = ahead.length > 0 && ahead.every((n) => n.failed);
  if (!idle && !failed) return false;
  // An order that makes no progress ends with the rest (the route's own fallback follows).
  if (g.player.mapOrder) endOrder(g, 'stuck');
  const camp = bestCamp(g);
  z.stuck = failed ? tr('chemins impossibles') : tr('rien ne progresse');
  z.lastGainAt = z.lastStopAt = g.time;
  z.task = null;
  z.track.splice(z.outing, z.track.length - z.outing, ...(camp ? grindStops(camp).map((n): OutingNode => ({ ...n, fresh: true })) : []));
  z.leg = null;
  g.say(camp ? tr`Itinéraire bloqué (${z.stuck}) : tu chasses ${camp.mob.name} en attendant.` : tr`Itinéraire bloqué (${z.stuck}) : tu rentres.`, 'faint');
  g.touch('tracker', 'save');
  return true;
}

/**
 * The yards of the walk to the stop at track index `i` (the outing bar's width for it, read-only): from the previous stop's `at` (a met fight is no
 * stop), or from the hero when it is the first one still to come, to its own `at`; at least `pace.walkYards`, which is also what a stop with no place
 * (an extra met on the way, a quest played where the hero stands) gets.
 */
export function stopYards(g: Game, i: number): number {
  const z = g.zone;
  const floor = CONFIG.zone.pace.walkYards;
  const to = z.track[i]?.at;
  if (!to) return floor;
  let from: Pt | null = null;
  for (let j = i - 1; j >= 0 && !from; j--) if (!z.track[j].met && z.track[j].at) from = z.track[j].at!;
  from ??= i >= z.outing ? here(g) : null;
  return from ? Math.max(floor, Math.hypot(to[0] - from[0], to[1] - from[1])) : floor;
}

/**
 * The nodes of the route the maps show (read-only): from the one at `z.outing` (the leg under way leads to it) up to the `route.ahead`-th stop, the fights met
 * on the way (`met`) between them included; `walking` is whether the leg under way has a path to draw.
 */
export function routeAhead(g: Game): { nodes: OutingNode[]; walking: boolean } {
  const z = g.zone;
  const leg = z.leg;
  const walking = !!leg && !leg.done && !leg.flat && z.phase === 'wait' && leg.step === z.outing && !!leg.route;
  const nodes: OutingNode[] = [];
  let stops = 0;
  for (let i = z.outing; i < z.track.length && stops < R.ahead + 1; i++) {
    const n = z.track[i];
    if (!n.met) stops++;
    if (stops <= R.ahead + 1 && n.at && !n.failed) nodes.push(n);
  }
  return { nodes, walking };
}

/** The route as the maps draw it: the points, and `boats[i]`, whether the stretch from `pts[i]` to `pts[i + 1]` is a ferry's crossing (drawn dashed). */
export interface RouteLine {
  pts: Pt[];
  boats: boolean[];
}

/**
 * The route for the zone map and the minimap (#481, step 12, read-only, never draws): the path of the leg under way from where the hero stands (`heroNow`),
 * then the way from each next stop's place to the following one (`route.ahead` of them, the fights met on the way between), then home (`homeSpot`, from
 * the last of them). Each way is the one the hero would walk (`routeBetween`: the grid's path, the boat where he takes it, never a straight stroke over a
 * channel), a straight line where the zone has no grid or no way. Empty in a world with no positions or out of a zone.
 */
export function routePath(g: Game): RouteLine {
  if (g.mode !== 'zone' || !realWalks(g)) return { pts: [], boats: [] };
  const z = g.zone;
  const pts: Pt[] = [heroNow(g) ?? heroAt(g)];
  const boats: boolean[] = [];
  const push = (p: Pt, boat = false): void => {
    const l = pts[pts.length - 1];
    if (l[0] === p[0] && l[1] === p[1]) return;
    pts.push([p[0], p[1]]);
    boats.push(boat);
  };
  const walkTo = (to: Pt): void => {
    const way = routeBetween(g, pts[pts.length - 1], to);
    // The way's own ends are the two places in whole yards: the stop's exact place closes it instead.
    way?.segs.forEach((s, i) => push(i === way.segs.length - 1 ? to : way.pts[i + 1], !!s.boat));
    push(to);
  };
  const { nodes, walking } = routeAhead(g);
  let skip = 0;
  if (walking && z.leg?.route) {
    const r = z.leg.route;
    for (let i = routeCut(r, z.t, roadK(g)).seg; i < r.segs.length; i++) push(r.pts[i + 1], !!r.segs[i].boat);
    // The node at `z.outing` is where that path ends.
    if (z.track[z.outing]?.at) skip = 1;
  }
  for (const n of nodes.slice(skip)) walkTo(n.at!);
  walkTo(homeSpot(g, pts[pts.length - 1]).at);
  return { pts, boats };
}

/** Two crossings whose ends lie this close (yards) are one line on the maps: a pier's boarding spot differs a little from one way to the other. */
const SAME_CROSSING_YD = 40;

/** How far `p` lies from the segment `a`-`b`. */
function segmentDist(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = dx * dx + dy * dy;
  const t = len ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/**
 * The crossings the maps dash, each stretch of water once: the way out and the way back (and what is left of a crossing under way) lie on one line, and
 * drawn over each other their dashes, started from opposite ends, filled one another's gaps into a solid stroke. The longest of a line is kept.
 */
export function crossingsOf({ pts, boats }: RouteLine): [Pt, Pt][] {
  const all = boats.flatMap((boat, i): [Pt, Pt][] => (boat ? [[pts[i], pts[i + 1]]] : []));
  const long = ([a, b]: [Pt, Pt]): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const kept: [Pt, Pt][] = [];
  for (const c of all.sort((x, y) => long(y) - long(x))) {
    if (!kept.some(([a, b]) => c.every((p) => segmentDist(p, a, b) <= SAME_CROSSING_YD))) kept.push(c);
  }
  return kept;
}

/** The points of `routePath` alone. */
export const routeLine = (g: Game): Pt[] => routePath(g).pts;

/** The places of the fights met on the route ahead (the swords on the maps): only these, never every spawn of the zone. */
export function routeMet(g: Game): Pt[] {
  if (g.mode !== 'zone' || !realWalks(g)) return [];
  return routeAhead(g).nodes.filter((n) => n.met).map((n): Pt => [n.at![0], n.at![1]]);
}

/** The fights met on the route ahead with what an order from the map needs: the monster and its spawn point (read-only, beside `routeMet`). */
export function routeMetNodes(g: Game): { at: Pt; mob: string; point: number }[] {
  if (g.mode !== 'zone' || !realWalks(g)) return [];
  return routeAhead(g).nodes.filter((n) => n.met && n.mob && n.point !== undefined).map((n) => ({ at: [n.at![0], n.at![1]] as Pt, mob: n.mob!.id, point: n.point! }));
}
