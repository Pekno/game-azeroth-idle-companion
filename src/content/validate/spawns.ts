import { isNum, isObj, whole } from './context.ts';
import type { Validator } from './context.ts';
import { PLACE_TOLERANCE } from './places.ts';

/*
 * The zones' spawn grid (`ZoneDef.spawns`, issue #497, types/spawns.ts; optional until the import has run): the exact points of the monsters and nodes, in rows that
 * share who spawns there, a pool and a respawn time. Every number is whole; every point lies inside its zone's picture (the places' tolerance); a row's `who`, a set's
 * alternatives and a pool's mother resolve; the chances are in (0, 1]; the respawn's minimum is not above its maximum; the pools have no cycle.
 * The monsters' and nodes' camps (`at`) are derived from these points when the content is built, and checked by `places`.
 */
export const spawns: Validator = (ctx) => {
  const { err, p } = ctx;
  for (const [zi, z] of (Array.isArray(p.zones) ? p.zones : []).entries()) {
    if (!isObj(z) || z.spawns === undefined) continue;
    const at = `zones[${zi}].spawns`;
    const s = z.spawns;
    if (!isObj(s) || !Array.isArray(s.mobs) || !Array.isArray(s.nodes)) {
      err(at, 'expected { mobs: rows, nodes: rows, sets?, pools? }');
      continue;
    }
    const mobs = Array.isArray(z.mobs) ? z.mobs.length : 0;
    const nodes = Array.isArray(z.nodes) ? z.nodes.length : 0;
    const e = z.extent;
    const box = isObj(e) && Array.isArray(e.box) && e.box.length === 4 && e.box.every(isNum) ? (e.box as number[]) : null;

    /* --- the pools --- */
    const pools = s.pools === undefined ? [] : s.pools;
    if (!Array.isArray(pools)) err(`${at}.pools`, 'expected a list of [limit, parent]');
    else {
      let shaped = true;
      pools.forEach((pl, k) => {
        if (!Array.isArray(pl) || pl.length !== 2 || !whole(pl[0]) || pl[0] < 0 || !whole(pl[1]) || pl[1] < -1 || pl[1] >= pools.length || pl[1] === k) {
          err(`${at}.pools[${k}]`, `expected [limit >= 0, parent: a pool index or -1 (not itself)] of whole numbers (got ${JSON.stringify(pl)})`);
          shaped = false;
        }
      });
      if (shaped) pools.forEach((_, k) => {
        let up: unknown = k;
        for (let depth = 0; Array.isArray(pools[up as number]) && (pools[up as number] as unknown[])[1] !== -1; depth++) {
          up = (pools[up as number] as unknown[])[1];
          if (depth > pools.length) return void err(`${at}.pools[${k}]`, 'the chain of mother pools has a cycle');
        }
      });
    }
    const poolCount = Array.isArray(pools) ? pools.length : 0;

    /* --- the sets --- */
    const sets = s.sets === undefined ? [] : s.sets;
    if (!Array.isArray(sets)) err(`${at}.sets`, 'expected a list of alternatives');
    else {
      sets.forEach((alts, k) => {
        if (!Array.isArray(alts) || !alts.length) return err(`${at}.sets[${k}]`, 'expected a non-empty list of [who, chance]');
        alts.forEach((a, j) => {
          if (!Array.isArray(a) || a.length !== 2 || !whole(a[0]) || a[0] < 0 || a[0] >= mobs || !isNum(a[1]) || !(a[1] > 0) || a[1] > 1) {
            err(`${at}.sets[${k}][${j}]`, `expected [index of a monster of the zone, chance in (0, 1]] (got ${JSON.stringify(a)})`);
          }
        });
      });
    }
    const setCount = Array.isArray(sets) ? sets.length : 0;

    /* --- the rows --- */
    const rows = (name: 'mobs' | 'nodes', list: unknown[], who: (w: number) => boolean, what: string): void => {
      list.forEach((r, k) => {
        const a = `${at}.${name}[${k}]`;
        if (!Array.isArray(r) || r.length < 6 || r.length % 2 !== 0 || !r.every(whole)) return err(a, 'expected [who, pool, respawnMin, respawnMax, x, y, ...] of whole numbers, at least one point');
        if (!who(r[0] as number)) err(a, `who ${r[0]} is ${what}`);
        if ((r[1] as number) < -1 || (r[1] as number) >= poolCount) err(a, `pool ${r[1]} is not -1 or a pool of the zone (${poolCount})`);
        if ((r[2] as number) < 0 || (r[2] as number) > (r[3] as number)) err(a, `the respawn ${r[2]}..${r[3]} is not 0 <= min <= max`);
        for (let i = 4; box && i < r.length; i += 2) {
          const x = r[i] as number;
          const y = r[i + 1] as number;
          if (x < box[0] - PLACE_TOLERANCE || x > box[2] + PLACE_TOLERANCE || y < box[1] - PLACE_TOLERANCE || y > box[3] + PLACE_TOLERANCE) err(a, `the point (${x}, ${y}) lies outside the extent of ${String(z.id)}`);
        }
      });
    };
    rows('mobs', s.mobs, (w) => (w >= 0 ? w < mobs : -w - 1 < setCount), `neither a monster of the zone (${mobs}) nor a set (${setCount})`);
    rows('nodes', s.nodes, (w) => w >= 0 && w < nodes, `not a node of the zone (${nodes})`);
  }
};
