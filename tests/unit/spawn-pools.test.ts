import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { inPool, standing } from '../../src/sim/zone/pools.ts';
import { killPoint, meetAlong, nodePoints, pointUp, zonePoints } from '../../src/sim/zone/spawns.ts';

const ELWYNN = 'zone:12';
const zd = CONTENT.zones.find((z) => z.id === ELWYNN)!;
const pools = zd.spawns!.pools!;
/** A pool of the zone's monsters whose limit is below its members. */
const limited = (() => {
  for (let k = 0; k < pools.length; k++) {
    const mem = zonePoints(zd).filter((p) => p.pool === k);
    if (pools[k][0] > 0 && mem.length > pools[k][0] && !nodePoints(zd).some((p) => p.pool === k)) return { k, limit: pools[k][0], mem };
  }
  throw new Error('no limited pool');
})();
const upCount = (g: ReturnType<typeof game>) => limited.mem.filter((p) => pointUp(g, ELWYNN, p.i) && inPool(g, ELWYNN, 'm', p)).length;

describe('pools of spawn points (#499 step 3)', () => {
  it('draws the limit on the first read and keeps it', () => {
    const g = game(7, { zone: ELWYNN, level: 5 });
    const s = standing(g, ELWYNN)[limited.k];
    expect(s.length).toBe(limited.limit);
    expect(new Set(s).size).toBe(s.length);
    expect(standing(g, ELWYNN)[limited.k]).toEqual(s);
  });

  it('never shows more than the limit up, across 50 kills', () => {
    const g = game(7, { zone: ELWYNN, level: 5 });
    expect(upCount(g)).toBeLessThanOrEqual(limited.limit);
    for (let n = 0; n < 50; n++) {
      const up = limited.mem.find((p) => pointUp(g, ELWYNN, p.i) && inPool(g, ELWYNN, 'm', p));
      if (up) killPoint(g, ELWYNN, up.i);
      expect(upCount(g)).toBeLessThanOrEqual(limited.limit);
      expect(standing(g, ELWYNN)[limited.k].length).toBeLessThanOrEqual(limited.limit);
      g.time += 20_000;
    }
  });

  it('leaves a point in no pool alone, and a pooled one that is not standing is not met', () => {
    const g = game(7, { zone: ELWYNN, level: 5 });
    const free = zonePoints(zd).find((p) => p.pool < 0)!;
    expect(inPool(g, ELWYNN, 'm', free)).toBe(true);
    standing(g, ELWYNN);
    const out = limited.mem.find((p) => !inPool(g, ELWYNN, 'm', p))!;
    expect(out).toBeTruthy();
    const line: [number, number][] = [[out.at[0] - 3, out.at[1]], [out.at[0] + 3, out.at[1]]];
    expect(meetAlong(g, line).some((m) => m.p.i === out.i)).toBe(false);
    killPoint(g, ELWYNN, free.i);
    expect(inPool(g, ELWYNN, 'm', free)).toBe(true);
  });

  it('is the same for a seed', () => {
    const a = standing(game(11, { zone: ELWYNN, level: 5 }), ELWYNN);
    const b = standing(game(11, { zone: ELWYNN, level: 5 }), ELWYNN);
    expect(a).toEqual(b);
  });
});
