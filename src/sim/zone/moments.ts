import { isEliteRank, type MobDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { roadK } from '../mount.ts';
import { foeCost, foeSeconds } from '../road.ts';
import { mobXp } from '../scale.ts';
import { meetLevel, pullPool } from './mobs.ts';
import { legMs } from './path.ts';
import { aggroYd } from './spawns.ts';
import { routed } from './stops.ts';
import type { OutingNode, RoadKind, RoadMoment, RoadOption, RoadPick, WalkLeg } from './types.ts';
import { homeSpot, type Pt } from './walk.ts';

const M = CONFIG.zone.roadMoments;
const O = CONFIG.zone.objectives;

/** The player's answer to the open « Sur la route » frame (issue #482). Behaviour comes in a later step: for now nothing happens. */
export function roadChoice(_g: Game, _id: number, _pick: RoadPick): void {
  return;
}

/**
 * What kind of moment a node of the route can raise, else null: the one predicate of the rule (#482). A rare or a node the player's goal did not make, a camp of
 * enemy players, an elite met on the path. Never a goal's stop, a failed or done one, one already asked, or a track that is not the route's (when #500's orders
 * land, the marker of a node an order placed is added here: an order is already a choice).
 */
export function roadKindOf(g: Game, node: OutingNode): RoadKind | null {
  if (node.failed || node.done || node.asked || !routed(g)) return null;
  switch (node.kind) {
    case 'rare': return node.goal ? null : 'rare';
    case 'node': return node.goal ? null : 'node';
    case 'pvp': return node.pvp?.length ? 'camp' : null;
    case 'fight': return node.met && node.mob && isEliteRank(node.mob.rank) ? 'pack' : null;
    default: return null;
  }
}

/**
 * The moments this outing can still raise: what its length has earned (none before `leadMs`, then one more every `everyMs`, at most `max`) less those raised,
 * and none within `gapMs` of the last. An outing with no summary (resumed from a save) raises none. Read-only, no draw.
 */
export function budgetLeft(g: Game): number {
  const z = g.zone;
  if (!z.sum) return 0;
  const elapsed = g.time - z.sum.t;
  if (elapsed < M.leadMs) return 0;
  const allowed = Math.min(M.max, 1 + Math.floor((elapsed - M.leadMs) / M.everyMs));
  if (g.time - z.roads.lastAt < M.gapMs) return 0;
  return Math.max(0, allowed - z.roads.raised);
}

const sec = (ms: number): number => Math.round(ms / 1000) * 1000;
const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Risk pips of a fight that costs `cost` of the hero's life: up to `low` of the objectives' cost cap is 1, up to `mid` is 2, above is 3. */
function pips(cost: number): 1 | 2 | 3 {
  return cost <= M.risk.low * O.maxCost ? 1 : cost <= M.risk.mid * O.maxCost ? 2 : 3;
}

/** The stop after the one at `z.outing` that has a place, else where the hero's way home starts (the inn). */
function nextStop(g: Game): Pt {
  const z = g.zone;
  for (let i = z.outing + 1; i < z.track.length; i++) {
    const at = z.track[i].at;
    if (at) return [at[0], at[1]];
  }
  return homeSpot(g).at;
}

/**
 * The time, in ms, a stop off the path costs on top of the walk it replaces: here → the place → the next stop, less here → the next stop straight, at the
 * leg's own pace. The way here → the place is the leg's own time (`legMs`, the path the walk follows), the other two are straight lines.
 */
function detourMs(g: Game, leg: WalkLeg): number {
  const k = roadK(g);
  const there = legMs(leg, k);
  if (!(there > 0) || leg.flat) return 0;
  const ypms = leg.yd > 0 ? leg.yd / there : CONFIG.zone.pace.runYps / 1000 / k;
  const next = nextStop(g);
  return Math.max(0, there + dist(leg.to, next) / ypms - dist(leg.from, next) / ypms);
}

/** The monster of a rare or an elite pack, priced: the level the hero meets it at, the XP of its kill, the fight's time and its risk. */
function foe(g: Game, mob: MobDef, n = 1): { level: number; xp: number; ms: number; risk: 1 | 2 | 3 } {
  const L = g.player.level;
  const level = meetLevel(mob, L);
  const xp = mobXp(L, level, isEliteRank(mob.rank), g.content.creatures[mob.id]?.xpK ?? 1) * n;
  return { level, xp, ms: foeSeconds(g, mob.id, level) * 1000 * n, risk: pips(foeCost(g, mob.id, level, n)) };
}

const bits = (n: number, one: string, many: string): string => `${n} ${n > 1 ? many : one}`;

/**
 * The moment the node at `z.outing` raises on the walk `leg` planned to it, with its options priced (the default first, at no risk), or null when the node
 * raises none or cannot be priced. Every number is read from the code that plays the node: the leg's time, the aggro radius, the fight's estimate, the kill's
 * XP. Read-only: it marks nothing and draws nothing; `raiseMoment` does.
 */
export function priceMoment(g: Game, node: OutingNode, leg: WalkLeg): RoadMoment | null {
  const m = price(g, node, leg);
  // A fight the engine cannot finish (an unbeatable rare) has no time to show: no moment.
  return m && m.options.every((o) => Number.isFinite(o.addMs) && Number.isFinite(o.xp)) ? m : null;
}

function price(g: Game, node: OutingNode, leg: WalkLeg): RoadMoment | null {
  const kind = roadKindOf(g, node);
  if (!kind) return null;
  const z = g.zone;
  const L = g.player.level;
  const base = { id: z.roads.seq + 1, kind, step: z.outing, t: 0, dur: M.timerMs[kind] };
  const skip = (label: string, addMs = 0): RoadOption => ({ pick: 'skip', label, addMs, risk: 0, xp: 0, reward: '' });
  if (kind === 'rare' && node.mob) {
    const f = foe(g, node.mob);
    const xp = Math.round(f.xp);
    return {
      ...base, name: node.mob.name, defaultPick: 'skip',
      options: [skip('Continuer'), { pick: 'go', label: 'Y aller', addMs: sec(detourMs(g, leg) + f.ms), risk: f.risk, xp, reward: `rare, ${xp} XP` }],
    };
  }
  if (kind === 'node' && node.node) {
    return {
      ...base, name: node.node.name, defaultPick: 'skip',
      options: [skip('Continuer'), { pick: 'go', label: 'Détour', addMs: sec(detourMs(g, leg) + CONFIG.zone.route.gatherMs), risk: 0, xp: 0, reward: `1 récolte : ${node.node.name}` }],
    };
  }
  if (kind === 'pack' && node.mob) {
    const f = foe(g, node.mob);
    const mid = Math.round((node.mob.level[0] + node.mob.level[1]) / 2);
    const aroundMs = ((Math.PI - 2) * aggroYd(mid, L) / (CONFIG.zone.pace.runYps * roadK(g))) * 1000;
    const xp = Math.round(f.xp);
    return {
      ...base, name: node.mob.name, defaultPick: 'around',
      options: [
        { pick: 'around', label: 'Contourner', addMs: sec(aroundMs), risk: 0, xp: 0, reward: '' },
        { pick: 'fight', label: 'Combattre', addMs: sec(f.ms), risk: f.risk, xp, reward: `élite, ${xp} XP` },
      ],
    };
  }
  if (kind === 'camp' && node.pvp?.length) {
    const n = node.pvp.length;
    const top = Math.max(...node.pvp.map((e) => e.level));
    const risk = Math.max(1, Math.min(3, n + (top - L >= 3 ? 1 : 0))) as 1 | 2 | 3;
    const options: RoadOption[] = [{ pick: 'around', label: 'Contourner', addMs: M.pvpAroundMs, risk: 0, xp: 0, reward: '' }];
    // The PvP fight has no estimate of its own: one typical monster of the zone, once for each enemy.
    const typical = pullPool(g)[0];
    if (typical) options.push({ pick: 'fight', label: 'Combattre', addMs: sec(foeSeconds(g, typical.id, meetLevel(typical, L)) * 1000 * n), risk, xp: 0, reward: `honneur, ${bits(n, 'ennemi', 'ennemis')}` });
    options.push({ pick: 'wait', label: 'Attendre', addMs: M.pvpWaitMs, risk: 1, xp: 0, reward: '' });
    return { ...base, name: 'Joueurs ennemis', defaultPick: 'around', options };
  }
  return null;
}
