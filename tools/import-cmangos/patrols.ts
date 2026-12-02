// Note: dungeons.ts imports this file back; both uses of AGGRO_LINK are inside functions, so the cycle is harmless.
import { AGGRO_LINK } from './dungeons.ts';
import type { DungeonInput, InstSpawn, P3 } from './dungeons.ts';

/**
 * creature_linking flag `LINKING_FLAG_FOLLOW` (0x40, CreatureLinkingMgr.h of CMaNGOS): the slave walks behind its master.
 * Unverified: written from memory of the header, not read from the dump. A wrong value shows as empty or too large groups, which the
 * import's per-instance counts (Ragefire Chasm: 7 walkers) catch.
 */
export const FOLLOW = 0x40;

/** A patrol: the walker (`leader`, its guid), the spawns the dump links to it, and the walker's path. */
export interface PatrolGroup {
  leader: number;
  guids: number[];
  path: P3[];
}

/**
 * The patrols among an instance's fighters: every spawn on a waypoint path (MovementType 2 and a path of 2 points or more,
 * its own first, else its entry's; a path whose points are all one spot is none) plus the fighters linked to it (aggro or follow). A walker that is itself linked to another
 * walker is a follower, not a group. `exclude` (the boss entries and the guids of a boss's adds) are never walkers.
 */
/** Whether a path goes anywhere: a creature whose points are all one spot stands there and plays a script (Maraudon's Celebrian Dryad, Naxxramas's Deathknights), it is no patroller. */
const walks = (p: readonly P3[]): boolean => p.some((q) => q.x !== p[0].x || q.y !== p[0].y || q.z !== p[0].z);

export function patrolGroups(
  fighters: ReadonlyArray<Pick<InstSpawn, 'guid' | 'entry' | 'move'>>,
  input: Pick<DungeonInput, 'paths' | 'links'>,
  exclude: { entries?: ReadonlySet<number>; guids?: ReadonlySet<number> } = {},
): PatrolGroup[] {
  const barred = (s: { guid: number; entry: number }) => exclude.entries?.has(s.entry) || exclude.guids?.has(s.guid);
  const pathOf = (s: { guid: number; entry: number }): P3[] | undefined => {
    for (const p of [input.paths?.byGuid.get(s.guid), input.paths?.byEntry.get(s.entry)]) if (p && p.length >= 2 && walks(p)) return p;
    return undefined;
  };
  const byGuid = new Map(fighters.map((s) => [s.guid, s] as const));
  const walkers = new Map(fighters.filter((s) => s.move === 2 && !barred(s) && pathOf(s)).map((s) => [s.guid, s] as const));
  const links = (input.links ?? []).filter((l) => l.flag & (AGGRO_LINK | FOLLOW));
  const followers = new Map<number, number[]>();
  for (const l of links) {
    if (!walkers.has(l.master)) continue;
    const f = byGuid.get(l.guid);
    if (!f || l.guid === l.master || barred(f)) continue;
    followers.set(l.master, [...(followers.get(l.master) ?? []), l.guid]);
  }
  // A walker linked to another walker follows it.
  const owned = new Set(links.filter((l) => walkers.has(l.guid) && walkers.has(l.master) && l.guid !== l.master).map((l) => l.guid));
  return [...walkers.values()]
    .filter((w) => !owned.has(w.guid))
    .map((w) => ({ leader: w.guid, guids: [w.guid, ...[...new Set(followers.get(w.guid) ?? [])].sort((a, b) => a - b)], path: pathOf(w)! }))
    .sort((a, b) => a.leader - b.leader);
}
