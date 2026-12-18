/*
 * The exact spawn points of a zone's monsters and resource nodes (issue #497, docs/content/quest-places.md): each point is where one creature
 * or one node stands in the dump, in whole yards (`[x, y]`, x north, y west, like every position of the world), with what spawns there, how long
 * it is gone once killed or gathered, and the pool that limits how many of its members are up at once. The camps the sim walks to
 * (`MobDef.at`, `NodeDef.at`) are derived from these points when the content is built (content/camps.ts), never written to the world.
 */

/**
 * A run of spawn points that share who spawns there, a pool and a respawn time: `[who, pool, respawnMin, respawnMax, x0, y0, x1, y1, ...]`.
 * `who`: for a monster row, an index into `ZoneDef.mobs` (>= 0) or `-(k + 1)` for `sets[k]`; for a node row, an index into `ZoneDef.nodes`.
 * `pool`: an index into `ZoneSpawns.pools`, or -1 for a point in none. The respawn is in whole seconds, the dump's minimum and maximum.
 */
export type SpawnRow = [who: number, pool: number, respawnMin: number, respawnMax: number, ...xy: number[]];

/** The alternatives of a point where one of several monsters spawns (the dump's spawn entries): `[index into mobs, chance]`, the chance in (0, 1]. */
export type SpawnSet = Array<[who: number, chance: number]>;

/**
 * A pool: how many of its members are up at once (`limit`; 0 is no limit) and its mother pool (`parent`, an index into `pools`, or -1), which limits its
 * members as a whole. A spawn group of the dump is a pool too. A pool of the dump with members in several zones has one entry in each zone's table.
 */
export type SpawnPool = [limit: number, parent: number];

export interface ZoneSpawns {
  mobs: SpawnRow[];
  nodes: SpawnRow[];
  /** Missing: no point has several possible monsters. */
  sets?: SpawnSet[];
  /** Missing: no point is pooled. */
  pools?: SpawnPool[];
}
