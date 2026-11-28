import { describe, expect, it } from 'vitest';
import { positionAt, stairsOf, stopsOf, timelineOf } from '../../../src/workshop/dungeon-route.ts';
import { CONTENT } from '../helpers/content.ts';

const L = {
  floors: [{ map: 1, name: 'A' }, { map: 2, name: 'B' }],
  route: [
    { x: 0, y: 0, f: 0, t: 'start' as const },
    { x: 20, y: 0, f: 0 },
    { x: 40, y: 0, f: 0, t: 'pack' as const, ref: 0 },
    { x: 50, y: 10, f: 1 },
    { x: 50, y: 30, f: 1, t: 'boss' as const, ref: 0 },
  ],
  graveyard: { x: 0, y: 0, f: 0 },
};

describe('workshop dungeon route', () => {
  it('numbers the typed stops in route order and finds the stair', () => {
    expect(stopsOf(L).map((s) => [s.n, s.t, s.f])).toEqual([[1, 'start', 0], [2, 'pack', 0], [3, 'boss', 1]]);
    const st = stairsOf(L);
    expect(st).toHaveLength(1);
    expect([st[0].from.f, st[0].to.f, st[0].n]).toEqual([0, 1, 1]);
  });
  it('walks at the speed, pauses on stops and swaps floor at the stair', () => {
    const tl = timelineOf(L, 20);
    expect(positionAt(L, tl, 0).node).toBe(0);
    const mid = positionAt(L, tl, tl.legs[1].at + 500);
    expect(mid.f).toBe(0);
    expect(mid.x).toBeCloseTo(10, 5);
    const end = positionAt(L, tl, tl.total + 1);
    expect([end.f, end.node, end.paused]).toEqual([1, 4, true]);
  });
  it('every real layout has a timeline that ends on its last node', () => {
    for (const d of [...CONTENT.dungeons, ...CONTENT.raids]) {
      const tl = timelineOf(d.layout, 20);
      expect(positionAt(d.layout, tl, tl.total + 1).node).toBe(d.layout.route.length - 1);
    }
  });
});
