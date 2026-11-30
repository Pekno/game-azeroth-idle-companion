import { describe, expect, it } from 'vitest';
import { walkPace, walkTown, WALK_CAP_MS, type TownView } from '../../src/render/inn-scene.ts';
import { ROAD_SPEED } from '../../src/render/walk.ts';

const fresh = (): TownView => ({ ox: 0, hero: 0, at: -1, goal: null, heroV: 0, oxV: 0, walking: false });
const DT = 50;
/** Steps until the hero reaches `to` (or 100,000 steps), returns the elapsed ms. */
const walk = (T: TownView, goal: string, to: number): number => {
  let t = 0;
  while (T.hero !== to && t < 5_000_000) {
    walkTown(T, goal, to, 0, DT);
    t += DT;
  }
  return t;
};

describe('the Town walk', () => {
  it('goes at the road\'s pace, capped by the whole way in WALK_CAP_MS', () => {
    expect(walkPace(100)).toBe(ROAD_SPEED);
    expect(walkPace(-100)).toBe(ROAD_SPEED);
    expect(walkPace(4000)).toBe(4000 / WALK_CAP_MS);
  });

  it('crosses a long street within the cap and a short one at the road\'s pace', () => {
    expect(walk(fresh(), 'a', 3800)).toBeLessThanOrEqual(WALK_CAP_MS + DT);
    const ms = walk(fresh(), 'a', 200);
    expect(Math.abs(ms - 200 / ROAD_SPEED)).toBeLessThanOrEqual(DT);
  });

  it('fixes the pace per goal: a new goal recomputes it, the same goal keeps it', () => {
    const T = fresh();
    walkTown(T, 'a', 3000, 0, DT);
    const v = T.heroV;
    walkTown(T, 'a', 3000, 0, DT);
    expect(T.heroV).toBe(v);
    walkTown(T, 'b', 100, 0, DT);
    expect(T.heroV).toBe(ROAD_SPEED);
    expect(T.goal).toBe('b');
  });

  it('drops the goal without moving', () => {
    const T = { ...fresh(), hero: 40, ox: 10, goal: 'a' };
    walkTown(T, null, 500, 500, DT);
    expect([T.hero, T.ox, T.goal]).toEqual([40, 10, null]);
  });
});

describe('the walk holds the window open', () => {
  it('is walking until both have arrived, and not after', () => {
    const T = fresh();
    walkTown(T, 'inn', 100, 50, 50);
    expect(T.walking).toBe(true);
    for (let i = 0; i < 200; i++) walkTown(T, 'inn', 100, 50, 50);
    expect(T.walking).toBe(false);
    walkTown(T, null, 0, 0, 0);
    expect(T.walking).toBe(false);
  });
});
