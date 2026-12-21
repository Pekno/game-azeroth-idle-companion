/*
 * The exact spawn points of a zone's monsters and resource nodes (issue #497, docs/content/quest-places.md): each point is where one creature
 * or one node stands in the dump, in whole yards (`[x, y]`, x north, y west, like every position of the world), with what spawns there, how long
 * it is gone once killed or gathered, and the pool that limits how many of its members are up at once. The camps the sim walks to
 * (`MobDef.at`, `NodeDef.at`) are derived from these points when the content is built (content/camps.ts), never written to the world.
 */

/**
 * A run of spawn points that share who spawns there, a pool, its chance and a respawn time: `[who, pool, chance, respawnMin, respawnMax, x0, y0, x1, y1, ...]`.
 * `who`: for a monster row, an index into `ZoneDef.mobs` (>= 0) or `-(k + 1)` for `sets[k]`; for a node row, an index into `ZoneDef.nodes`.
 * `pool`: an index into `ZoneSpawns.pools`, or -1 for a point in none. The respawn is in whole seconds, the dump's minimum and maximum.
 * `chance`: the point's own chance in its pool, in percent, as the dump stores it (`pool_creature`, `pool_creature_template`, `pool_gameobject`,
 * `pool_gameobject_template`: a float, 16.6667 for one in six). 0 is none given (the column's default), and the pool's members with none share the
 * chance the explicit ones leave, equally (CMaNGOS's `PoolGroup`: a member with a chance of 0 goes in the equal-chanced list, the others are rolled first,
 * in order, against their own chance; the checkout holds no PoolManager source, this is the importer's `memberShare` and the dump's column default).
 * A point in no pool, or in a spawn group (the dump's groups have no member chance), has 0. The coordinates are whole; the chance need not be.
 */
export type SpawnRow = [who: number, pool: number, chance: number, respawnMin: number, respawnMax: number, ...xy: number[]];

/** The alternatives of a point where one of several monsters spawns (the dump's spawn entries): `[index into mobs, chance]`, the chance in (0, 1]. */
export type SpawnSet = Array<[who: number, chance: number]>;

/**
 * A pool: how many of its members are up at once (`limit`; 0 is no limit) and its mother pool (`parent`, an index into `pools`, or -1), which limits its
 * members as a whole. A spawn group of the dump is a pool too. A pool of the dump with members in several zones has one entry in each zone's table.
 * `chance`: the pool's own chance in its mother pool (`pool_pool.chance`, in percent, as the dump stores it), 0 when none is given or it has no mother.
 */
export type SpawnPool = [limit: number, parent: number, chance: number];

export interface ZoneSpawns {
  mobs: SpawnRow[];
  nodes: SpawnRow[];
  /** The treasure chests' points (#545): `who` is an index into `ZoneDef.chests`, or `-(k + 1)` for `chestSets[k]` (a point where one of several chests stands). Missing: the zone has none. */
  chests?: SpawnRow[];
  /** Missing: no point has several possible monsters. */
  sets?: SpawnSet[];
  /** The alternatives of a chest's point, as `sets` are the monsters': `[index into chests, chance]`. Missing: no chest point has several possible chests. */
  chestSets?: SpawnSet[];
  /** Missing: no point is pooled. */
  pools?: SpawnPool[];
}
