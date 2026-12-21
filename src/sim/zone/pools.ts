import { zoneById } from '../../content/index.ts';
import type { ZoneDef } from '../../content/types.ts';
import type { Game } from '../game.ts';
import { spawnZone } from '../spawn-state.ts';
import { chestPoints, nodePoints, zonePoints } from './spawns.ts';

/*
 * The pools of a zone's spawn points (#499, step 3; `ZoneDef.spawns.pools`, content/types/spawns.ts): a pool with a `limit` above 0 keeps only that many of its
 * members standing at once, whatever their number (CMaNGOS's pools: when one despawns, another of the pool spawns). Members are the zone's monster points, node
 * points and chest points (#545); a member's id here is its monster point's index, `nMobs + ` its node point's index, or `nMobs + nNodes + ` its chest point's index. The standing members are drawn on the first read, by the
 * members' chances (explicit ones first; the members with none share what is left equally), on `g.rng.spawn`, and kept in `Player.spawnBack[zone].pools`
 * (saved). A pool under a mother pool with a limit draws no more than the mother's limit leaves, over all its daughters. A pool with no limit, and a point in no pool, are always standing.
 */

export type PointKind = 'm' | 'n' | 'c';

interface Member {
  id: number;
  kind: PointKind;
  i: number;
  w: number;
  respawnS: number;
  respawnMax: number;
}

const cache = new WeakMap<ZoneDef, Map<number, Member[]>>();

/** The members of each pool of the zone with a limit, with their weight in the draw. Cached per zone. */
function membersOf(zd: ZoneDef): Map<number, Member[]> {
  const hit = cache.get(zd);
  if (hit) return hit;
  const pools = zd.spawns?.pools ?? [];
  const nMobs = zonePoints(zd).length;
  const by = new Map<number, Member[]>();
  const add = (pool: number, m: Omit<Member, 'w'> & { chance: number }): void => {
    if (pool < 0 || !((pools[pool]?.[0] ?? 0) > 0)) return;
    const list = by.get(pool) ?? [];
    list.push({ id: m.id, kind: m.kind, i: m.i, w: m.chance, respawnS: m.respawnS, respawnMax: m.respawnMax });
    by.set(pool, list);
  };
  for (const p of zonePoints(zd)) add(p.pool, { id: p.i, kind: 'm', i: p.i, chance: p.chance, respawnS: p.respawnS, respawnMax: p.respawnMax });
  for (const p of nodePoints(zd)) add(p.pool, { id: nMobs + p.i, kind: 'n', i: p.i, chance: p.chance, respawnS: p.respawnS, respawnMax: p.respawnMax });
  for (const p of chestPoints(zd)) add(p.pool, { id: nMobs + nodePoints(zd).length + p.i, kind: 'c', i: p.i, chance: p.chance, respawnS: p.respawnS, respawnMax: p.respawnMax });
  for (const list of by.values()) {
    const given = list.reduce((s, m) => s + m.w, 0);
    const none = list.filter((m) => m.w <= 0).length;
    const share = none ? Math.max(0, 100 - given) / none : 0;
    for (const m of list) if (m.w <= 0) m.w = Math.max(share, 1e-6);
  }
  cache.set(zd, by);
  return by;
}

/** A member's id in its pool: see the header. */
const idOf = (zd: ZoneDef, kind: PointKind, i: number): number => (kind === 'm' ? i : kind === 'n' ? zonePoints(zd).length + i : zonePoints(zd).length + nodePoints(zd).length + i);

const zoneOf = (g: Game, zoneId: string): ZoneDef | undefined => (zoneId === g.player.zone ? g.zoneDef() : zoneById(g.content, zoneId));

/** The pool's id of a member's point is looked up by the caller; this is the draw of one pool's standing members, `n` of them at most, none twice. */
function draw(g: Game, list: readonly Member[], n: number): number[] {
  const left = [...list];
  const out: number[] = [];
  while (out.length < n && left.length) {
    const m = g.rng.spawn.weighted(left, (x) => x.w);
    out.push(m.id);
    left.splice(left.indexOf(m), 1);
  }
  return out;
}

/**
 * The standing members of each pool with a limit in the zone, by pool index (a pool never read before is drawn now, in index order, and kept). A daughter of a
 * limited mother draws at most what the mother's limit leaves after her sisters already standing. Never changes a pool read before.
 */
export function standing(g: Game, zoneId: string): Record<number, number[]> {
  const zd = zoneOf(g, zoneId);
  const z = spawnZone(g.player, zoneId);
  const pools = zd?.spawns?.pools;
  if (!zd || !pools) return z.pools ?? {};
  const by = membersOf(zd);
  for (const [k, list] of [...by].sort((a, b) => a[0] - b[0])) {
    if (z.pools?.[k]) continue;
    const [limit, parent] = pools[k];
    let room = Math.min(limit, list.length);
    if (parent >= 0 && (pools[parent]?.[0] ?? 0) > 0) {
      let used = 0;
      pools.forEach((q, j) => {
        if (q[1] === parent) used += z.pools?.[j]?.length ?? 0;
      });
      room = Math.min(room, Math.max(0, pools[parent][0] - used));
    }
    (z.pools ??= {})[k] = draw(g, list, room);
  }
  return z.pools ?? {};
}

/** Whether a point stands as far as its pool goes: in no pool or one with no limit, or among the pool's standing members. A point that is not standing is not there to meet. */
export function inPool(g: Game, zoneId: string, kind: PointKind, p: { i: number; pool: number }): boolean {
  if (p.pool < 0) return true;
  const zd = zoneOf(g, zoneId);
  if (!zd || !((zd.spawns?.pools?.[p.pool]?.[0] ?? 0) > 0)) return true;
  const id = idOf(zd, kind, p.i);
  return standing(g, zoneId)[p.pool]?.includes(id) ?? false;
}

/**
 * A member of a pool with a limit was killed or gathered (its own down time is already written): it leaves the standing list, and another member that is neither
 * standing nor down takes its place, by chance, down for a respawn of its own rolled between its minimum and maximum, so the pool never shows more than its limit.
 * With no such member the place stays empty. Draws on `g.rng.spawn`; nothing for a point out of a pool.
 */
export function leavePool(g: Game, zoneId: string, kind: PointKind, p: { i: number; pool: number }): void {
  if (!inPool(g, zoneId, kind, p)) return;
  const zd = zoneOf(g, zoneId);
  if (!zd || p.pool < 0) return;
  const list = standing(g, zoneId)[p.pool];
  const id = idOf(zd, kind, p.i);
  const at = list?.indexOf(id) ?? -1;
  if (!list || at < 0) return;
  list.splice(at, 1);
  const z = spawnZone(g.player, zoneId);
  const open = (membersOf(zd).get(p.pool) ?? []).filter((m) => !list.includes(m.id) && m.id !== id && ((m.kind === 'm' ? z.m[m.i]?.[0] : m.kind === 'c' ? z.c[m.i]?.[0] : z.n[m.i]) ?? -Infinity) <= g.time);
  if (!open.length) return;
  const m = g.rng.spawn.weighted(open, (x) => x.w);
  const back = g.time + (m.respawnS + g.rng.spawn.int(m.respawnMax - m.respawnS + 1)) * 1000;
  if (m.kind === 'm') z.m[m.i] = [back, z.m[m.i]?.[1] ?? 0];
  else if (m.kind === 'c') z.c[m.i] = [back, z.c[m.i]?.[1] ?? 0];
  else z.n[m.i] = back;
  list.push(m.id);
}
