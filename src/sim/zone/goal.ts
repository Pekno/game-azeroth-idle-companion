import { tr } from '../../i18n/index.ts';
import { CAMP_RADIUS, MAX_CAMPS, campsOf } from '../../content/camps.ts';
import { PROFESSIONS, isEliteRank, type MobDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { roadK } from '../mount.ts';
import { gatherNodes } from '../professions.ts';
import { rareNow, rareUp } from '../rares.ts';
import { foeSeconds } from '../road.ts';
import { mobXp } from '../scale.ts';
import { logReady, logWorkable } from './log.ts';
import { meetLevel, pullPool } from './mobs.ts';
import { legMs } from './path.ts';
import { inPool } from './pools.ts';
import { meetAlong, nodePoints, zonePoints } from './spawns.ts';
import { refreshRoute, routeStops } from './stops.ts';
import { OUTING_GOALS, type OutingGoal } from './types.ts';
import { realWalks, type Pt } from './walk.ts';

/*
 * The outing's goal as the player sets it (#481, step 7): the commands, and the read-only lines the goal window shows (what each goal would do now,
 * and about how long). Nothing here draws from a stream.
 */

const R = CONFIG.zone.route;
const P = CONFIG.zone.pace;

/** « Objectif de la sortie »: a change under way takes effect from the next stop (the route after the node under way is made again). */
export function setOutingGoal(g: Game, goal: OutingGoal): void {
  if (!goal || !OUTING_GOALS.includes(goal.kind)) return;
  const next: OutingGoal = { kind: goal.kind };
  if (goal.kind !== 'quests' && typeof goal.target === 'string' && goal.target) next.target = goal.target;
  if (goal.kind === 'gather' && typeof goal.count === 'number' && Number.isFinite(goal.count)) next.count = Math.min(99, Math.max(1, Math.round(goal.count)));
  if (goal.kind === 'hunt' && next.target && Array.isArray(goal.at) && goal.at.length === 2 && goal.at.every((v) => Number.isFinite(v))) next.at = [Math.round(goal.at[0]), Math.round(goal.at[1])];
  g.player.outingGoal = next;
  const z = g.zone;
  z.waitSince = null;
  if (z.phase !== 'inn') refreshRoute(g);
  g.touch('save', 'tracker');
}

/** « Rentrer quand l'équipement < »: one of `route.wornOptions` (0 is off), the nearest when it is none. */
export function setWornBelow(g: Game, v: number): void {
  if (!Number.isFinite(v)) return;
  const o = R.wornOptions;
  g.player.wornBelow = o.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best), o[0]);
  g.touch('save', 'inventory');
}

/** One camp the goal « Chasser » can hunt at. `target` is `null` for the first row, « le meilleur ». */
export interface HuntRow {
  target: string | null;
  at: [number, number] | null;
  mob: MobDef;
  n: number;
  place: string;
  /** Experience an hour, fights and the short walks between them (the walk to the camp not counted). */
  xpH: number;
  /** « <monstre> ×<n> · <lieu> », unique within the list. */
  label: string;
}

export interface GoalLines {
  quests: { todo: number; handin: number; min: number };
  hunt: HuntRow[];
  gather: Array<{ target: string; name: string; min: number }>;
  /** The rares the hero has seen in the zone, with the minutes since; `none` says why the list is empty. */
  track: Array<{ target: string; name: string; seenMin: number; up: boolean }>;
  trackNone: string | null;
}

/** The name of the zone's nearest known place to `p` (an inn, a flight master, a vendor or a graveyard), the zone's own name when none. */
function placeName(g: Game, p: Pt): string {
  const zd = g.zoneDef();
  const pl = zd.places;
  let best: { d: number; name: string } | null = null;
  for (const list of [pl?.inns, pl?.flights, pl?.vendors, pl?.graveyards]) {
    for (const m of list ?? []) {
      const d = Math.hypot(m.at[0] - p[0], m.at[1] - p[1]);
      if (!best || d < best.d) best = { d, name: m.name };
    }
  }
  return best?.name ?? zd.name;
}

/** Seconds a fight against `m` costs at hero level `L`, its wait and death included: the goal window's, and the planner's price of a trip's fights. */
export const secs = (g: Game, m: MobDef, L: number): number => foeSeconds(g, m.id, meetLevel(m, L)) + (P.waitMs + P.dieMs) / 1000;

/** Read-only: what each goal would do from here, for the goal window. */
export function goalLines(g: Game): GoalLines {
  const L = g.player.level;
  const zd = g.zoneDef();
  const z = g.zone;
  // Quêtes: the log's work, and its time (the walks of the route as the hero would take them, the points met on them fought).
  const todo = z.log.filter((t) => !t.done && logWorkable(g, t)).length;
  const handin = logReady(g).length;
  let ms = 0;
  if (realWalks(g)) {
    let cur: Pt = g.zone.at ?? [0, 0];
    for (const n of routeStops(g)) {
      if (!n.at) continue;
      const yd = Math.hypot(n.at[0] - cur[0], n.at[1] - cur[1]);
      ms += legMs({ kind: 'objective', from: cur, to: n.at, yd, step: 0 }, roadK(g));
      for (const h of meetAlong(g, [cur, n.at])) for (const m of h.pack) ms += secs(g, m.mob, L) * 1000;
      cur = n.at;
    }
  }
  // Chasser: one row per camp of a monster the hero pulls, the best first.
  const rows: HuntRow[] = [];
  const pool = new Map(pullPool(g).map((m) => [m.id, m]));
  const pts = new Map<string, Pt[]>();
  for (const p of zonePoints(zd)) if (pool.has(p.mob.id)) (pts.get(p.mob.id) ?? pts.set(p.mob.id, []).get(p.mob.id)!).push(p.at);
  for (const [id, list] of pts) {
    const mob = pool.get(id)!;
    const xp = mobXp(L, meetLevel(mob, L), isEliteRank(mob.rank), g.content.creatures[id]?.xpK ?? 1);
    const xpH = Math.round((xp / secs(g, mob, L)) * 3600);
    for (const c of campsOf(list, CAMP_RADIUS, MAX_CAMPS)) {
      const at: [number, number] = [c.spot[0], c.spot[1]];
      rows.push({ target: id, at, mob, n: c.members.length, place: placeName(g, at), xpH, label: `${mob.name} ×${c.members.length} · ${placeName(g, at)}` });
    }
  }
  rows.sort((a, b) => b.xpH - a.xpH || b.n - a.n || a.label.localeCompare(b.label));
  const seen = new Map<string, number>();
  for (const r of rows) {
    const k = (seen.get(r.label) ?? 0) + 1;
    seen.set(r.label, k);
    if (k > 1) r.label += ` (${k})`;
  }
  const hunt: HuntRow[] = rows.length ? [{ ...rows[0], target: null, at: null, label: tr('le meilleur') }, ...rows.slice(0, 40)] : [];
  // Récolter: each material the hero can gather, and the time of the default count (its nearest points, one by one).
  const gather: GoalLines['gather'] = [];
  const nodePts = nodePoints(zd).filter((p) => inPool(g, zd.id, 'n', p));
  for (const prof of PROFESSIONS) {
    for (const n of gatherNodes(g, prof).pool) {
      const mine = nodePts.filter((p) => p.node.id === n.id);
      if (!mine.length) continue;
      const use = n.uses[0] + (n.uses[1] - n.uses[0]) / 2;
      const stops = Math.min(mine.length, Math.ceil(R.gatherCount / Math.max(1, use)));
      const span = mine.length > 1 ? Math.hypot(...[0, 1].map((k) => Math.max(...mine.map((p) => p.at[k])) - Math.min(...mine.map((p) => p.at[k])))) / mine.length : 0;
      const walkMs = legMs({ kind: 'objective', from: [0, 0], to: [span, 0], yd: span, step: 0 }, roadK(g)) * stops;
      gather.push({ target: n.id, name: n.name, min: Math.max(1, Math.round((walkMs + stops * (P.waitMs + R.gatherMs)) / 60000)) });
    }
  }
  // Traquer: the rares of the zone the hero has met (a rare is no use to look for before it was seen).
  const now = rareNow(g.player);
  const track: GoalLines['track'] = [];
  for (const m of zd.mobs) {
    const at = g.player.rareSeen[m.id];
    if (at === undefined || !m.at?.length) continue;
    track.push({ target: m.id, name: m.name, seenMin: Math.max(0, Math.round((now - at) / 60000)), up: rareUp(g.player, m) });
  }
  return { quests: { todo, handin, min: Math.round(ms / 60000) }, hunt, gather, track, trackNone: track.length ? null : tr('aucun rare vu dans la zone') };
}
