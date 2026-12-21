import type { SpawnPool, SpawnRow, SpawnSet, ZoneSpawns } from '../../src/content/types.ts';
import type { PoolBook } from './places.ts';

/*
 * The exact spawn points of a zone's monsters and nodes, as the world holds them (issue #497, types/spawns.ts): one entry per point with who spawns there
 * (one monster or node, or the alternatives and their chances), its respawn time, its pool and its chance in it, packed into rows of points that share all four.
 * Pure: called by places.ts with the points it has already put in their zones (strays and the node places nobody can walk to left out).
 */

/** One spawn point of a zone: whole yards, who may spawn there as `[index into mobs or nodes, chance]`, its respawn in seconds and its pool key. */
export interface GridPoint {
  x: number;
  y: number;
  who: Array<[number, number]>;
  respawn: readonly [number, number];
  pool: string | null;
  /** Its chance in the pool, in percent as the dump stores it; 0 when none (or in no pool). */
  chance: number;
}

const poolOrder = (a: string, b: string): number => {
  const [ka, na] = a.split(':');
  const [kb, nb] = b.split(':');
  return ka < kb ? -1 : ka > kb ? 1 : Number(na) - Number(nb);
};

/** The pools these points name and their mother pools, once each, in the order of a zone's `pools` table. */
export function poolsOf(points: readonly GridPoint[], book: PoolBook, what: string): string[] {
  const keys = new Set<string>();
  for (const p of points) {
    for (let k = p.pool, depth = 0; k; k = book.parent(k), depth++) {
      if (depth > 8) throw new Error(`${what}: pool ${p.pool} has a chain of mother pools deeper than 8 (a cycle?)`);
      keys.add(k);
    }
  }
  return [...keys].sort(poolOrder);
}

/**
 * A zone's `spawns`: the monsters' points and the nodes' points, the sets of alternatives and the pools they name (with their mother pools). The chests' points (#545)
 * come last, and the pools only they name come after the others, so the pool indexes of the monsters and nodes are the ones they had before the chests.
 */
export function writeGrid(mobs: readonly GridPoint[], nodes: readonly GridPoint[], book: PoolBook, what: string, chests: readonly GridPoint[] = []): ZoneSpawns {
  const first = poolsOf([...mobs, ...nodes], book, what);
  const order = [...first, ...poolsOf(chests, book, what).filter((k) => !first.includes(k))];
  const index = new Map(order.map((k, i) => [k, i] as const));
  const pools: SpawnPool[] = order.map((k) => {
    const parent = book.parent(k);
    return [book.limit(k), parent === null ? -1 : index.get(parent)!, parent === null ? 0 : book.chance(k)];
  });

  const setKeys = new Map<string, SpawnSet>();
  for (const p of mobs) if (p.who.length > 1 || p.who[0][1] !== 1) setKeys.set(JSON.stringify(p.who), p.who);
  const sets = [...setKeys.keys()].sort().map((k) => setKeys.get(k)!);
  const setIndex = new Map(sets.map((s, i) => [JSON.stringify(s), i] as const));
  // A chest's point may be one of several chests (the dump's spawn entries: a Weapon Crate or an Armor Crate): its own table of alternatives, indexes into the chests.
  const chestSetKeys = new Map<string, SpawnSet>();
  for (const p of chests) if (p.who.length > 1 || p.who[0][1] !== 1) chestSetKeys.set(JSON.stringify(p.who), p.who);
  const chestSets = [...chestSetKeys.keys()].sort().map((k) => chestSetKeys.get(k)!);
  const chestSetIndex = new Map(chestSets.map((s, i) => [JSON.stringify(s), i] as const));

  const rowsOf = (points: readonly GridPoint[], setIndex: ReadonlyMap<string, number> | null): SpawnRow[] => {
    const rows = new Map<string, SpawnRow>();
    for (const p of points) {
      const alone = p.who.length === 1 && p.who[0][1] === 1;
      if (!alone && !setIndex) throw new Error(`${what}: a node point at (${p.x}, ${p.y}) has several possible nodes (${JSON.stringify(p.who)})`);
      const who = alone ? p.who[0][0] : -(setIndex!.get(JSON.stringify(p.who))! + 1);
      const pool = p.pool === null ? -1 : index.get(p.pool)!;
      const key = `${who}|${pool}|${p.chance}|${p.respawn[0]}|${p.respawn[1]}`;
      const row = rows.get(key) ?? rows.set(key, [who, pool, p.chance, p.respawn[0], p.respawn[1]]).get(key)!;
      row.push(p.x, p.y);
    }
    // Rows by who, pool, chance and respawn; the points of a row by x, then y: a rebuild is the same file byte for byte.
    return [...rows.values()]
      .map((r): SpawnRow => {
        const xy: Array<[number, number]> = [];
        for (let i = 5; i < r.length; i += 2) xy.push([r[i], r[i + 1]]);
        xy.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        return [r[0], r[1], r[2], r[3], r[4], ...xy.flat()];
      })
      .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[4] - b[4]);
  };

  return { mobs: rowsOf(mobs, setIndex), nodes: rowsOf(nodes, null), ...(chests.length ? { chests: rowsOf(chests, chestSetIndex) } : {}), ...(sets.length ? { sets } : {}), ...(chestSets.length ? { chestSets } : {}), ...(pools.length ? { pools } : {}) };
}
