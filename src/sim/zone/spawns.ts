import { CAMP_RADIUS, MAX_CAMPS, campsOf } from '../../content/camps.ts';
import type { MobDef, NodeDef, Spot, ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { isRareRank } from '../rares.ts';
import { zoneById } from '../../content/index.ts';
import { spawnZone } from '../spawn-state.ts';
import { pullPool } from './mobs.ts';
import type { Pt } from './walk.ts';

/*
 * The zone's spawn points as the route meets them (#481, step 2; #499's seam). Each point of `ZoneDef.spawns.mobs` is one monster standing in the
 * world; the route walks a path and meets the points whose aggro range (CMaNGOS's `Unit::GetAttackDistance`) reaches it. A killed point is down in
 * `Player.spawnBack` (sim/spawn-state.ts, saved as `spawnDown`) until a respawn rolled on `g.rng.spawn` between the dump's minimum and maximum.
 * Reading never draws and never writes; only `killPoint` does.
 */

const R = CONFIG.zone.route;

/** One monster's spawn point: `i` its index in the zone's points, `zone` the zone's id, `mob` who spawns, `at` where, `respawnS` / `respawnMax` its respawn in seconds, the dump's minimum and maximum. */
export interface SpawnPoint {
  i: number;
  zone: string;
  mob: MobDef;
  at: Pt;
  respawnS: number;
  respawnMax: number;
}

const cache = new WeakMap<ZoneDef, SpawnPoint[]>();

/**
 * Decodes `zd.spawns.mobs` (types/spawns.ts): a negative `who` is a set, of which the most likely alternative spawns (the first on a tie; #499 rolls the
 * rest); a row or set that does not resolve is skipped. A zone with no `spawns` gives []. Cached per zone.
 */
export function zonePoints(zd: ZoneDef): SpawnPoint[] {
  const hit = cache.get(zd);
  if (hit) return hit;
  const out: SpawnPoint[] = [];
  const sp = zd.spawns;
  for (const r of sp?.mobs ?? []) {
    let who = r[0];
    if (who < 0) {
      let best: [number, number] | null = null;
      for (const a of sp?.sets?.[-who - 1] ?? []) if (!best || a[1] > best[1]) best = a;
      who = best ? best[0] : -1;
    }
    const mob = zd.mobs[who];
    if (!mob) continue;
    for (let k = 5; k + 1 < r.length; k += 2) out.push({ i: out.length, zone: zd.id, mob, at: [r[k], r[k + 1]], respawnS: r[3], respawnMax: Math.max(r[3], r[4]) });
  }
  cache.set(zd, out);
  return out;
}

/** One resource node's spawn point: `i` its index in the zone's node points, `node` what grows there, `at` where. */
export interface NodePoint {
  i: number;
  node: NodeDef;
  at: Pt;
}

const nodeCache = new WeakMap<ZoneDef, NodePoint[]>();

/** Decodes `zd.spawns.nodes` (a row's `who` is an index into `ZoneDef.nodes`) into points, cached per zone; a row that does not resolve is skipped. */
export function nodePoints(zd: ZoneDef): NodePoint[] {
  const hit = nodeCache.get(zd);
  if (hit) return hit;
  const out: NodePoint[] = [];
  for (const r of zd.spawns?.nodes ?? []) {
    const node = zd.nodes[r[0]];
    if (!node) continue;
    for (let k = 5; k + 1 < r.length; k += 2) out.push({ i: out.length, node, at: [r[k], r[k + 1]] });
  }
  nodeCache.set(zd, out);
  return out;
}

/**
 * How far from a monster the hero is pulled: `max(min, detect + min(levels, mobLevel - heroLevel))` yards. No cap in yards (43 at most); a floor of `min` yards and no other cap
 * on the level difference below. The monster's level is the middle of its range: Classic rolls it per spawn, so this is a stand-in.
 */
export function aggroYd(mobLevel: number, heroLevel: number): number {
  const A = R.aggro;
  return Math.max(A.min, A.detect + Math.min(A.levels, mobLevel - heroLevel));
}

/** The distance from `p` to the segment `a`-`b`, and the fraction of the segment (0 to 1) of its nearest place. */
function toSegment(p: Pt, a: Pt, b: Pt): { d: number; t: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return { d: Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t)), t };
}

/**
 * The spawn points the walked path `pts` (a polyline) passes within aggro range of, in path order: `along` is the yards walked to the nearest place,
 * `meet` that place. Left out: a point that is down, one whose monster is not in `pullPool` (skulls, the unfightable), a rare (rolled until #499), one
 * in `skip`. Never draws, never writes.
 */
export function meetAlong(g: Game, pts: readonly Pt[], skip?: ReadonlySet<number>, zoneId: string = g.player.zone): Array<{ p: SpawnPoint; along: number; meet: Pt }> {
  if (!pts.length) return [];
  const zd = zoneId === g.player.zone ? g.zoneDef() : zoneById(g.content, zoneId);
  if (!zd) return [];
  const all = zonePoints(zd);
  if (!all.length) return [];
  const L = g.player.level;
  const reach = R.aggro.detect + R.aggro.levels;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of pts) [x0, x1, y0, y1] = [Math.min(x0, q[0]), Math.max(x1, q[0]), Math.min(y0, q[1]), Math.max(y1, q[1])];
  const pool = new Set(pullPool(g).map((m) => m.id));
  const out: Array<{ p: SpawnPoint; along: number; meet: Pt }> = [];
  for (const p of all) {
    const [x, y] = p.at;
    if (x < x0 - reach || x > x1 + reach || y < y0 - reach || y > y1 + reach) continue;
    if (skip?.has(p.i) || !pointUp(g, zoneId, p.i)) continue;
    if (isRareRank(p.mob.rank) || !pool.has(p.mob.id)) continue;
    const range = aggroYd((p.mob.level[0] + p.mob.level[1]) / 2, L);
    let best: { d: number; along: number; meet: Pt } | null = null;
    let walked = 0;
    for (let s = 0; s < Math.max(1, pts.length - 1); s++) {
      const a = pts[s];
      const b = pts[s + 1] ?? a;
      const seg = toSegment(p.at, a, b);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (seg.d <= range && (!best || seg.d < best.d)) {
        best = { d: seg.d, along: walked + len * seg.t, meet: [a[0] + (b[0] - a[0]) * seg.t, a[1] + (b[1] - a[1]) * seg.t] };
      }
      walked += len;
    }
    if (best) out.push({ p, along: best.along, meet: best.meet });
  }
  return out.sort((a, b) => a.along - b.along || a.p.i - b.p.i);
}

/** Whether the zone's monster point `i` stands: it was never killed, or its respawn has run out. */
export function pointUp(g: Game, zoneId: string, i: number): boolean {
  return (g.player.spawnBack[zoneId]?.m[i]?.[0] ?? -Infinity) <= g.time;
}

/** A point killed is down for a respawn rolled whole seconds between the dump's minimum and maximum (`g.rng.spawn`, forked last: no other stream moves). */
export function killPoint(g: Game, zoneId: string, i: number): void {
  const zd = zoneId === g.player.zone ? g.zoneDef() : zoneById(g.content, zoneId);
  const p = zd ? zonePoints(zd)[i] : undefined;
  if (!p) return;
  const s = p.respawnS + g.rng.spawn.int(p.respawnMax - p.respawnS + 1);
  const z = spawnZone(g.player, zoneId);
  z.m[i] = [g.time + s * 1000, z.m[i]?.[1] ?? 0];
}

/**
 * Where a quest's monsters stand, « the nearest camp, the nearest lone spawn when there is none » (#494): the camps of 2 or more of their points
 * when there are any, else the lone points, as `[x, y, 0, 1]` spots.
 */
export function questCamps(g: Game, mobIds: readonly string[]): Spot[] {
  const ids = new Set(mobIds);
  const pts = zonePoints(g.zoneDef()).filter((p) => ids.has(p.mob.id));
  const camps = campsOf(pts.map((p): Pt => p.at), CAMP_RADIUS, MAX_CAMPS).filter((c) => c.members.length >= 2);
  return camps.length ? camps.map((c) => c.spot) : pts.map((p): Spot => [p.at[0], p.at[1], 0, 1]);
}
