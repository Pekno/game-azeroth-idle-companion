import type { DungeonDef, RaidDef } from '../content/types.ts';
import { fnv1a, Rng } from './rng.ts';

/*
 * The bosses an instance draws (DungeonDef / RaidDef `draws`, issue #233; the owner, 2026-11-23: « Yes »): of each group one is
 * fought per run, as Classic's scripts draw them (the Ring of Law's six, the Edge of Madness's four). A dungeon draws from the
 * run's seed; a raid from its week, so a lockout keeps the same one, as Classic's raid id does. The draw has its own stream,
 * derived from the key: no other draw of the run moves.
 */

type Instance = Pick<DungeonDef | RaidDef, 'id' | 'bosses' | 'draws'>;

/** The boss indexes not fought this time: every group's members but the one drawn. */
export function drawnOut(d: Instance, key: string | number): Set<number> {
  const out = new Set<number>();
  if (!d.draws?.length) return out;
  const rng = new Rng(fnv1a(`${d.id}|draw|${key}`));
  for (const group of d.draws) {
    const kept = group[rng.int(group.length)];
    for (const i of group) if (i !== kept) out.add(i);
  }
  return out;
}

/** How many bosses a run fights: a group counts once. */
export function foughtBosses(d: Pick<DungeonDef | RaidDef, 'bosses' | 'draws'>): number {
  return d.bosses.length - (d.draws ?? []).reduce((s, g) => s + g.length - 1, 0);
}

/** The share of runs that fight boss `i`: 1, or one in its group's size. */
export function bossShare(d: Pick<DungeonDef | RaidDef, 'draws'>, i: number): number {
  const g = d.draws?.find((x) => x.includes(i));
  return g ? 1 / g.length : 1;
}
