import { CAMP_RADIUS, MAX_CAMPS, campsOf } from '../../content/camps.ts';
import type { ChestDef, MobDef, NodeDef, Spot, ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { heroSide } from '../loot-conditions.ts';
import { rareUp } from '../rares.ts';
import { PROFESSIONS } from '../../content/types.ts';
import { gatherNodes } from '../professions.ts';
import { zoneById } from '../../content/index.ts';
import { spawnZone } from '../spawn-state.ts';
import { inPool, leavePool } from './pools.ts';
import type { Pt } from './walk.ts';
import type { PackMember } from './types.ts';

/*
 * The zone's spawn points as the route meets them (#481, step 2; #499's seam). Each point of `ZoneDef.spawns.mobs` is one monster standing in the
 * world; the route walks a path and meets the points whose aggro range (CMaNGOS's `Unit::GetAttackDistance`) reaches it. A killed point is down in
 * `Player.spawnBack` (sim/spawn-state.ts, saved as `spawnDown`) until a respawn rolled on `g.rng.spawn` between the dump's minimum and maximum.
 * Reading never rolls a respawn and never writes a point's state; only `killPoint` and `gatherPoint` do. (A pool's first read, `standing` in `pools.ts`, draws its standing members once on `g.rng.spawn`, so that stream's state depends on which zones were read, the planner's pricing included.)
 */

const R = CONFIG.zone.route;

/** One monster's spawn point: `i` its index in the zone's points, `zone` the zone's id, `mob` who spawns (a set's most likely alternative: `meetAlong` gives the one standing), `set` its index in `ZoneSpawns.sets` when several can spawn, `at` where, `respawnS` / `respawnMax` its respawn in seconds, the dump's minimum and maximum. */
export interface SpawnPoint {
  i: number;
  zone: string;
  mob: MobDef;
  set?: number;
  at: Pt;
  respawnS: number;
  respawnMax: number;
  /** Its pool in `ZoneSpawns.pools` (-1 for none) and its chance there in percent (0 when none is given): sim/zone/pools.ts. */
  pool: number;
  chance: number;
}

const cache = new WeakMap<ZoneDef, SpawnPoint[]>();

/**
 * Decodes `zd.spawns.mobs` (types/spawns.ts): a negative `who` is a set, whose most likely alternative (the first on a tie) is the point's `mob` until it is killed: `killPoint` then rolls the one that comes back; a row or set that does not resolve is skipped. A zone with no `spawns` gives []. Cached per zone.
 */
export function zonePoints(zd: ZoneDef): SpawnPoint[] {
  const hit = cache.get(zd);
  if (hit) return hit;
  const out: SpawnPoint[] = [];
  const sp = zd.spawns;
  for (const r of sp?.mobs ?? []) {
    let who = r[0];
    const set = who < 0 ? -who - 1 : undefined;
    if (who < 0) {
      let best: [number, number] | null = null;
      for (const a of sp?.sets?.[-who - 1] ?? []) if (!best || a[1] > best[1]) best = a;
      who = best ? best[0] : -1;
    }
    const mob = zd.mobs[who];
    if (!mob) continue;
    for (let k = 5; k + 1 < r.length; k += 2) out.push({ i: out.length, zone: zd.id, mob, ...(set === undefined ? {} : { set }), at: [r[k], r[k + 1]], respawnS: r[3], respawnMax: Math.max(r[3], r[4]), pool: r[1], chance: r[2] });
  }
  cache.set(zd, out);
  return out;
}

/** One resource node's spawn point: `i` its index in the zone's node points, `node` what grows there, `at` where, `respawnS` / `respawnMax` its respawn in seconds, `pool` and `chance` as a monster's. */
export interface NodePoint {
  i: number;
  node: NodeDef;
  at: Pt;
  respawnS: number;
  respawnMax: number;
  pool: number;
  chance: number;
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
    for (let k = 5; k + 1 < r.length; k += 2) out.push({ i: out.length, node, at: [r[k], r[k + 1]], respawnS: r[3], respawnMax: Math.max(r[3], r[4]), pool: r[1], chance: r[2] });
  }
  nodeCache.set(zd, out);
  return out;
}

/**
 * How far from a monster the hero is pulled: `max(min, detect + min(levels, mobLevel - heroLevel))` yards, `detect` the creature's own (`MobDef.detect`, the dump's
 * `creature_template.Detection`) and `CONFIG.zone.route.aggro.detect` when the world gives none. No cap in yards (43 at most at 18); a floor of `min` yards and no other
 * cap on the level difference below. The monster's level is the middle of its range: Classic rolls it per spawn, so this is a stand-in.
 */
export function aggroYd(mob: Pick<MobDef, 'level' | 'detect'>, heroLevel: number): number {
  const A = R.aggro;
  return Math.max(A.min, (mob.detect ?? A.detect) + Math.min(A.levels, (mob.level[0] + mob.level[1]) / 2 - heroLevel));
}

const reachCache = new WeakMap<ZoneDef, number>();

/** The farthest any monster of the zone pulls, whoever the hero is: the largest `detect` plus `levels` (cached per zone), the bounding box `meetAlong` widens its path by. */
function zoneReach(zd: ZoneDef): number {
  let r = reachCache.get(zd);
  if (r === undefined) {
    r = Math.max(R.aggro.detect, ...zd.mobs.map((m) => m.detect ?? 0)) + R.aggro.levels;
    reachCache.set(zd, r);
  }
  return r;
}

/** Who stands on a point now: a set's point has its most likely alternative until it is killed, then the one `killPoint` rolled; any other point its own monster. */
function standing(g: Game, zd: ZoneDef, p: SpawnPoint): MobDef {
  const e = p.set === undefined ? undefined : g.player.spawnBack[zd.id]?.m[p.i];
  const alt = e ? zd.spawns?.sets?.[p.set!]?.[e[1]]?.[0] : undefined;
  return (alt === undefined ? undefined : zd.mobs[alt]) ?? p.mob;
}

/** The distance from `p` to the segment `a`-`b`, and the fraction of the segment (0 to 1) of its nearest place. */
export function toSegment(p: Pt, a: Pt, b: Pt): { d: number; t: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return { d: Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t)), t };
}

/**
 * Whether a monster attacks a hero of this side on sight (`MobDef.aggro`: Classic's faction rules, read by the importer). A neutral one (a boar, a stag)
 * fights only once attacked: a walk passes it by.
 */
export const attacksOnSight = (mob: MobDef, side: 'alliance' | 'horde'): boolean => mob.aggro === undefined || mob.aggro === side;

/**
 * The spawn points the walked path `pts` (a polyline) passes within aggro range of, in path order: `along` is the yards walked to the nearest place,
 * `meet` that place. Left out: a point that is down, a rare that is away (`rareUp`), an elite (`pullPool` draws among the non-elite; a dungeon's are fought as the dungeon's), a
 * monster that does not attack the hero on sight (`attacksOnSight`), one in `skip`. Skulls and monsters far under the hero are met: `pullPool` leaves them out for their level
 * only, and « he fights what he cannot avoid » (#494). `pack`: the met monster with those who answer its call for help, Classic's rule (CMaNGOS's `Creature::CallAssistance`,
 * `CanAssistTo`, `CreatureAI::OnCallForHelp`): the up points within its call (`MobDef.call`, `assistYd` unless its template says) whose monster is of the same faction, answers
 * calls (`assist`) and attacks the hero on sight itself. A world that names no faction (a test's) packs every neighbour.
 * The monster a set's point holds is the one `killPoint` rolled. Never rolls a respawn, never writes a point's state (a pool's first read draws, see the header).
 */
export function meetAlong(g: Game, pts: readonly Pt[], skip?: ReadonlySet<number>, zoneId: string = g.player.zone): Array<{ p: SpawnPoint; along: number; meet: Pt; pack: SpawnPoint[] }> {
  if (!pts.length) return [];
  const zd = zoneId === g.player.zone ? g.zoneDef() : zoneById(g.content, zoneId);
  if (!zd) return [];
  const all = zonePoints(zd);
  if (!all.length) return [];
  const L = g.player.level;
  const reach = zoneReach(zd);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of pts) [x0, x1, y0, y1] = [Math.min(x0, q[0]), Math.max(x1, q[0]), Math.min(y0, q[1]), Math.max(y1, q[1])];
  const out: Array<{ p: SpawnPoint; along: number; meet: Pt; pack: SpawnPoint[] }> = [];
  const side = heroSide(g);
  const eligible = (p: SpawnPoint): MobDef | null => {
    const mob = skip?.has(p.i) ? null : liveMob(g, zd, p);
    return mob && attacksOnSight(mob, side) ? mob : null;
  };
  for (const p of all) {
    const [x, y] = p.at;
    if (x < x0 - reach || x > x1 + reach || y < y0 - reach || y > y1 + reach) continue;
    const mob = eligible(p);
    if (!mob) continue;
    const range = aggroYd(mob, L);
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
    if (best) out.push({ p: mob === p.mob ? p : { ...p, mob }, along: best.along, meet: best.meet, pack: [] });
  }
  out.sort((a, b) => a.along - b.along || a.p.i - b.p.i);
  // A monster met calls for help: the up points within its call (`assistYd`, CMaNGOS's `CreatureFamilyAssistanceRadius`, unless its template says) of its own faction that
  // answer calls join it, each in one pack only, in path order. A point met that an earlier pack already took is not a pack of its own.
  const taken = new Set<number>();
  const packs: typeof out = [];
  for (const h of out) {
    if (taken.has(h.p.i)) continue;
    taken.add(h.p.i);
    h.pack = [h.p];
    const call = h.p.mob.call ?? R.assistYd;
    for (const q of call > 0 ? all : []) {
      if (taken.has(q.i) || Math.hypot(q.at[0] - h.p.at[0], q.at[1] - h.p.at[1]) > call) continue;
      const m = eligible(q);
      if (!m || m.faction !== h.p.mob.faction || m.assist === false) continue;
      taken.add(q.i);
      h.pack.push(m === q.mob ? q : { ...q, mob: m });
    }
    packs.push(h);
  }
  return packs;
}

/** The monster a point holds now, or null when it is not to be met: down, out of its pool's standing members, an elite, a rare that is away. */
export function liveMob(g: Game, zd: ZoneDef, p: SpawnPoint): MobDef | null {
  if (!pointUp(g, zd.id, p.i) || !inPool(g, zd.id, 'm', p)) return null;
  const mob = standing(g, zd, p);
  return mob.rank === 'elite' || !rareUp(g.player, mob) ? null : mob;
}

/** A pack as a trip meets it (`TripMeet.points` of zone `zoneId`): the members still to be met, as they stand now (a point killed meanwhile is left out). */
export function packOf(g: Game, zoneId: string, points: readonly number[]): PackMember[] {
  const zd = zoneById(g.content, zoneId);
  if (!zd) return [];
  const all = zonePoints(zd);
  const out: PackMember[] = [];
  for (const i of points) {
    const p = all.find((q) => q.i === i);
    const mob = p && liveMob(g, zd, p);
    if (mob) out.push({ mob, point: i, zone: zoneId });
  }
  return out;
}

/** Whether the zone's monster point `i` stands: it was never killed, or its respawn has run out. */
export function pointUp(g: Game, zoneId: string, i: number): boolean {
  return (g.player.spawnBack[zoneId]?.m[i]?.[0] ?? -Infinity) <= g.time;
}

/** A point killed is down for a respawn rolled whole seconds between the dump's minimum and maximum, and a set's point rolls by the set's chances which alternative comes back (`g.rng.spawn`, forked last: no other stream moves). */
export function killPoint(g: Game, zoneId: string, i: number): void {
  const zd = zoneId === g.player.zone ? g.zoneDef() : zoneById(g.content, zoneId);
  const p = zd ? zonePoints(zd)[i] : undefined;
  if (!p) return;
  const s = p.respawnS + g.rng.spawn.int(p.respawnMax - p.respawnS + 1);
  const z = spawnZone(g.player, zoneId);
  let alt = z.m[i]?.[1] ?? 0;
  const set = p.set === undefined ? undefined : zd!.spawns?.sets?.[p.set];
  if (set?.length) alt = set.indexOf(g.rng.spawn.weighted(set, (a) => a[1]));
  z.m[i] = [g.time + s * 1000, alt];
  leavePool(g, zoneId, 'm', p);
}

/**
 * Where a quest's monsters stand, « the nearest camp, the nearest lone spawn when there is none » (#494): the camps of 2 or more of their points
 * when there are any, else the lone points, as `[x, y, 0, 1]` spots.
 */
export function questCamps(g: Game, mobIds: readonly string[]): Spot[] {
  const ids = new Set(mobIds);
  const zoneId = g.player.zone;
  const pts = zonePoints(g.zoneDef()).filter((p) => ids.has(p.mob.id) && pointUp(g, zoneId, p.i) && inPool(g, zoneId, 'm', p));
  const camps = campsOf(pts.map((p): Pt => p.at), CAMP_RADIUS, MAX_CAMPS).filter((c) => c.members.length >= 2);
  return camps.length ? camps.map((c) => c.spot) : pts.map((p): Spot => [p.at[0], p.at[1], 0, 1]);
}

/** Whether the zone's node point `i` stands: it was never gathered, or its respawn has run out. */
export function nodeUp(g: Game, zoneId: string, i: number): boolean {
  return (g.player.spawnBack[zoneId]?.n[i] ?? -Infinity) <= g.time;
}

/** A node point gathered is down for a respawn rolled whole seconds between the dump's minimum and maximum (`g.rng.spawn`), and leaves its pool as a killed monster does. */
export function gatherPoint(g: Game, zoneId: string, i: number): void {
  const zd = zoneId === g.player.zone ? g.zoneDef() : zoneById(g.content, zoneId);
  const p = zd ? nodePoints(zd)[i] : undefined;
  if (!p) return;
  spawnZone(g.player, zoneId).n[i] = g.time + (p.respawnS + g.rng.spawn.int(p.respawnMax - p.respawnS + 1)) * 1000;
  leavePool(g, zoneId, 'n', p);
}


/** The distance from `at` to the polyline `pts`, and the yards walked along it to the nearest place. */
function nearestAlong(pts: readonly Pt[], at: Pt): { d: number; along: number } {
  let best = Infinity;
  let along = 0;
  let walked = 0;
  for (let s = 0; s < Math.max(1, pts.length - 1); s++) {
    const a = pts[s];
    const b = pts[s + 1] ?? a;
    const seg = toSegment(at, a, b);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (seg.d < best) [best, along] = [seg.d, walked + len * seg.t];
    walked += len;
  }
  return { d: best, along };
}

/** One treasure chest's point (#545): `i` its index in the zone's chest points, `chest` what stands there (a set's most likely alternative: `standingChest` gives the one standing), `set` its index in `ZoneSpawns.chestSets` when several can stand, the rest as a node's. */
export interface ChestPoint {
  i: number;
  chest: ChestDef;
  set?: number;
  at: Pt;
  respawnS: number;
  respawnMax: number;
  pool: number;
  chance: number;
}

const chestCache = new WeakMap<ZoneDef, ChestPoint[]>();

/** Decodes `zd.spawns.chests` as `zonePoints` does the monsters' (a negative `who` is a `chestSets` entry, its most likely alternative first); a row that does not resolve is skipped. Cached per zone. */
export function chestPoints(zd: ZoneDef): ChestPoint[] {
  const hit = chestCache.get(zd);
  if (hit) return hit;
  const out: ChestPoint[] = [];
  const sp = zd.spawns;
  for (const r of sp?.chests ?? []) {
    let who = r[0];
    const set = who < 0 ? -who - 1 : undefined;
    if (who < 0) {
      let best: [number, number] | null = null;
      for (const a of sp?.chestSets?.[-who - 1] ?? []) if (!best || a[1] > best[1]) best = a;
      who = best ? best[0] : -1;
    }
    const chest = zd.chests?.[who];
    if (!chest) continue;
    for (let k = 5; k + 1 < r.length; k += 2) out.push({ i: out.length, chest, ...(set === undefined ? {} : { set }), at: [r[k], r[k + 1]], respawnS: r[3], respawnMax: Math.max(r[3], r[4]), pool: r[1], chance: r[2] });
  }
  chestCache.set(zd, out);
  return out;
}

/** The chest that stands on a point now: a set's point has its most likely alternative until it is opened, then the one `openChestPoint` rolled. */
export function standingChest(g: Game, zd: ZoneDef, p: ChestPoint): ChestDef {
  const e = p.set === undefined ? undefined : g.player.spawnBack[zd.id]?.c[p.i];
  const alt = e ? zd.spawns?.chestSets?.[p.set!]?.[e[1]]?.[0] : undefined;
  return (alt === undefined ? undefined : zd.chests?.[alt]) ?? p.chest;
}

/** Whether the zone's chest point `i` stands: it was never opened, or its respawn has run out. */
export function chestUp(g: Game, zoneId: string, i: number): boolean {
  return (g.player.spawnBack[zoneId]?.c[i]?.[0] ?? -Infinity) <= g.time;
}

/**
 * A chest nobody's lock stops (#545): none of the locked ones is walked to or opened, whatever the hero can do. The one rule to change when the owner says who opens
 * a footlocker (the lock's `pick` is a Rogue's Pick Lock, its `key` an item; none is modelled).
 */
export const chestOpens = (c: ChestDef): boolean => !c.lock;

/** A chest point opened is away for a respawn rolled whole seconds between the dump's minimum and maximum (`g.rng.spawn`), and a set's point rolls which alternative comes back; it leaves its pool as a gathered node does. */
export function openChestPoint(g: Game, zoneId: string, i: number): void {
  const zd = zoneId === g.player.zone ? g.zoneDef() : zoneById(g.content, zoneId);
  const p = zd ? chestPoints(zd)[i] : undefined;
  if (!zd || !p) return;
  const s = p.respawnS + g.rng.spawn.int(p.respawnMax - p.respawnS + 1);
  const z = spawnZone(g.player, zoneId);
  let alt = z.c[i]?.[1] ?? 0;
  const set = p.set === undefined ? undefined : zd.spawns?.chestSets?.[p.set];
  if (set?.length) alt = set.indexOf(g.rng.spawn.weighted(set, (a) => a[1]));
  z.c[i] = [g.time + s * 1000, alt];
  leavePool(g, zoneId, 'c', p);
}

/**
 * The chest points the walked path `pts` passes within `route.chestYd` of (the player sees a chest: Classic has no tracking for them), in path order, that stand (up, in their
 * pool) and that nobody's lock stops (`chestOpens`), none in `skip`. Never rolls a respawn, never writes a point's state.
 */
export function chestsAlong(g: Game, pts: readonly Pt[], skip?: ReadonlySet<number>): Array<{ p: ChestPoint; chest: ChestDef }> {
  if (!pts.length) return [];
  const zd = g.zoneDef();
  const out: Array<{ p: ChestPoint; chest: ChestDef; along: number }> = [];
  for (const p of chestPoints(zd)) {
    if (skip?.has(p.i) || !chestUp(g, zd.id, p.i) || !inPool(g, zd.id, 'c', p)) continue;
    const chest = standingChest(g, zd, p);
    if (!chestOpens(chest)) continue;
    const { d, along } = nearestAlong(pts, p.at);
    if (d <= R.chestYd) out.push({ p, chest, along });
  }
  return out.sort((a, b) => a.along - b.along || a.p.i - b.p.i);
}

/**
 * The node points the walked path `pts` passes within `trackYd` of, in path order, that the hero can gather (`gatherNodes`) and that stand (up, in their pool), none in `skip`:
 * the minimap shows them to a gatherer, so he walks to them. Never rolls a respawn, never writes a point's state.
 */
export function nodesAlong(g: Game, pts: readonly Pt[], skip?: ReadonlySet<number>): NodePoint[] {
  if (!pts.length) return [];
  const zd = g.zoneDef();
  const all = nodePoints(zd);
  if (!all.length) return [];
  const want = new Set<string>();
  for (const prof of PROFESSIONS) for (const n of gatherNodes(g, prof).pool) want.add(n.id);
  if (!want.size) return [];
  const out: Array<{ p: NodePoint; along: number }> = [];
  for (const p of all) {
    if (!want.has(p.node.id) || skip?.has(p.i) || !nodeUp(g, zd.id, p.i) || !inPool(g, zd.id, 'n', p)) continue;
    const { d, along } = nearestAlong(pts, p.at);
    if (d <= R.trackYd) out.push({ p, along });
  }
  return out.sort((a, b) => a.along - b.along || a.p.i - b.p.i).map((o) => o.p);
}

/**
 * The node points of the hero's zone that he can gather now and that stand (up, in their pool), each with its profession: what the minimap shows a gatherer, as
 * Classic's tracking does (Find Minerals, Find Herbs). A hero without the profession gets none. Never rolls a respawn, never writes a point's state.
 */
export function nearNodes(g: Game): Array<{ p: NodePoint; prof: NodeDef['prof'] }> {
  const zd = g.zoneDef();
  const all = nodePoints(zd);
  if (!all.length) return [];
  const want = new Map<string, NodeDef['prof']>();
  for (const prof of PROFESSIONS) for (const n of gatherNodes(g, prof).pool) want.set(n.id, n.prof);
  if (!want.size) return [];
  const out: Array<{ p: NodePoint; prof: NodeDef['prof'] }> = [];
  for (const p of all) {
    const prof = want.get(p.node.id);
    if (prof && nodeUp(g, zd.id, p.i) && inPool(g, zd.id, 'n', p)) out.push({ p, prof });
  }
  return out;
}
