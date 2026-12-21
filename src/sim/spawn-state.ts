import type { Content } from '../content/types.ts';
import { rareNow } from './rares.ts';
import type { Player } from './types.ts';

/*
 * The spawn points' state, per zone (#499, step 1), after the rares' pattern (rares.ts): `Player.spawnBack` holds the game time each killed point is up
 * again, read against `Game.time`; the save (`spawnDown`) keeps the ms left of the points still down. Pure, never draws.
 */

/** A zone's points down: monsters by point index (`[game time it is back, the set alternative that comes back]`), nodes by index, the standing members of the pools with a limit. */
export interface ZoneSpawnBack {
  m: Record<number, [back: number, alt: number]>;
  n: Record<number, number>;
  /** The treasure chests opened (#545), by point index: `[game time it is back, the set alternative that comes back]`, as the monsters'. */
  c: Record<number, [back: number, alt: number]>;
  pools?: Record<number, number[]>;
}

/** The save's shape of one zone's state (`SaveV4.spawnDown`). */
export interface ZoneSpawnDown {
  m?: Array<[i: number, msLeft: number, alt: number]>;
  n?: Array<[i: number, msLeft: number]>;
  /** The chests opened (#545): added without a bump, missing: none open. */
  c?: Array<[i: number, msLeft: number, alt: number]>;
  p?: Record<string, number[]>;
}

/** The state of a zone, made when first written. */
export function spawnZone(p: Pick<Player, 'spawnBack'>, zoneId: string): ZoneSpawnBack {
  return (p.spawnBack[zoneId] ??= { m: {}, n: {}, c: {} });
}

/** The save's `spawnDown`: for each zone, only what is still down, with the game ms left (≥ 1); a zone with nothing down is left out. */
export function spawnLeftAll(p: Pick<Player, 'spawnBack'>): Record<string, ZoneSpawnDown> {
  const now = rareNow(p);
  const out: Record<string, ZoneSpawnDown> = {};
  for (const [zone, s] of Object.entries(p.spawnBack)) {
    const z: ZoneSpawnDown = {};
    const m = Object.entries(s.m).filter(([, [back]]) => back > now).map(([i, [back, alt]]): [number, number, number] => [Number(i), Math.max(1, Math.round(back - now)), alt]);
    const n = Object.entries(s.n).filter(([, back]) => back > now).map(([i, back]): [number, number] => [Number(i), Math.max(1, Math.round(back - now))]);
    const c = Object.entries(s.c).filter(([, [back]]) => back > now).map(([i, [back, alt]]): [number, number, number] => [Number(i), Math.max(1, Math.round(back - now)), alt]);
    if (m.length) z.m = m;
    if (n.length) z.n = n;
    if (c.length) z.c = c;
    if (s.pools && Object.keys(s.pools).length) z.p = Object.fromEntries(Object.entries(s.pools).map(([k, v]) => [k, [...v]]));
    if (z.m || z.n || z.c || z.p) out[zone] = z;
  }
  return out;
}

/** A save's `spawnDown` as the runtime state (the ms left become the game time it is back, the clock starting at 0 as the rares'): the world's own zones only. */
export function spawnBackOf(content: Content, down: Record<string, ZoneSpawnDown> | undefined): Record<string, ZoneSpawnBack> {
  const out: Record<string, ZoneSpawnBack> = {};
  for (const [zone, d] of Object.entries(down ?? {})) {
    if (!content.zones.some((z) => z.id === zone)) continue;
    const s: ZoneSpawnBack = { m: {}, n: {}, c: {} };
    for (const [i, ms, alt] of d.m ?? []) s.m[i] = [ms, alt];
    for (const [i, ms] of d.n ?? []) s.n[i] = ms;
    for (const [i, ms, alt] of d.c ?? []) s.c[i] = [ms, alt];
    if (d.p) s.pools = Object.fromEntries(Object.entries(d.p).map(([k, v]) => [Number(k), [...v]]));
    out[zone] = s;
  }
  return out;
}
