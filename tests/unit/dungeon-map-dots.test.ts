import { describe, expect, it } from 'vitest';
import { patrolNear, type PatrolView } from '../../src/workshop/dungeon-dots.ts';
import { createFog, livingSpots, reveal, visibleDots } from '../../src/render/dungeon-map.ts';
import { layoutOf } from '../../src/sim/map.ts';
import type { RouteNode } from '../../src/sim/map.ts';
import type { RunFight } from '../../src/sim/run.ts';
import { CONTENT } from './helpers/content.ts';

/* The dungeon map's dots: one per monster still standing, at its own spawn, only where the fog is lifted. */

const at = (n: number, x0: number, f = 0): Array<[number, number, number]> => Array.from({ length: n }, (_, i) => [x0 + i * 10, 50, f]);
const pack = (left?: number[]): RouteNode =>
  ({
    t: 'pack', x: 40, y: 50, f: 0, left,
    def: { mobs: [{ id: 'npc:1', n: 3, at: at(3, 20) }, { id: 'npc:2', n: 2, at: at(2, 100) }] },
  }) as unknown as RouteNode;

const fightOf = (node: RouteNode, dead: string[], over: null | 'win' = null): RunFight => {
  const units = new Map<string, { alive: boolean }>();
  for (const id of ['foe0', 'foe1']) units.set(id, { alive: !dead.includes(id) });
  return { node, inc: null, pulled: 2, taken: [2, 0], foeIds: ['foe0', 'foe1'], takenNext: null, combat: { over, units } } as unknown as RunFight;
};

describe("the map's dots", () => {
  it('has one spot per monster, fewer once a pull has been won', () => {
    expect(livingSpots(pack(), null)).toHaveLength(5);
    const left = livingSpots(pack([1, 2]), null);
    expect(left).toHaveLength(3);
    // The first pulled are the first of `at`: the last one of kind 1 stands.
    expect(left[0]).toEqual({ x: 40, y: 50, f: 0 });
  });

  it('drops a dead monster during the pull, and subtracts nothing once the win moved `left`', () => {
    const n = pack();
    expect(livingSpots(n, fightOf(n, ['foe0']))).toHaveLength(4);
    const won = pack([1, 2]);
    expect(livingSpots(won, fightOf(won, ['foe0', 'foe1'], 'win'))).toHaveLength(3);
  });

  it('draws a cleared pack and a boss with none', () => {
    const n = pack();
    n.cleared = true;
    expect(livingSpots(n, null)).toEqual([]);
    expect(livingSpots({ ...pack(), t: 'boss' } as RouteNode, null)).toEqual([]);
  });

  it('shows a dot only where the fog is lifted, on its own floor', () => {
    const n = pack();
    const fog = createFog(2);
    expect(visibleDots(fog, 0, n, null)).toHaveLength(0);
    reveal(fog, 0, 60, 50, 80);
    expect(visibleDots(fog, 0, n, null)).toHaveLength(5);
    expect(visibleDots(fog, 1, n, null)).toHaveLength(0);
    (n.def as unknown as { mobs: Array<{ at: Array<[number, number, number]> }> }).mobs[1].at[0][2] = 1;
    expect(visibleDots(fog, 0, n, null)).toHaveLength(4);
  });

  it('gives a real pack of 5 monsters 5 spots', () => {
    for (const dj of Object.values(CONTENT.dungeons)) {
      const m = layoutOf(dj, 1);
      const node = m.route.find((r) => r.t === 'pack' && (r.def as { mobs: Array<{ n: number }> }).mobs.reduce((s, k) => s + k.n, 0) === 5);
      if (node) {
        expect(livingSpots(node, null)).toHaveLength(5);
        return;
      }
    }
    throw new Error('no pack of 5 in the world');
  });
});

describe('patrolNear (the workshop picks a patrol by its path)', () => {
  const P = (leader: number, path: PatrolView['path']): PatrolView => ({ leader, guids: [leader], name: 'Walker', level: 12, rank: 1, path, near: [] });
  const a = P(1, [{ x: 10, y: 10, f: 0 }, { x: 50, y: 10, f: 0 }]);
  const b = P(2, [{ x: 10, y: 30, f: 0 }, { x: 50, y: 30, f: 1 }]);
  it('hits within reach of a segment, nearest first, in canvas pixels', () => {
    expect(patrolNear([a, b], 0, 60, 14, 2, 10).map((p) => p.leader)).toEqual([1]);
    const c = P(3, [{ x: 10, y: 12, f: 0 }, { x: 50, y: 12, f: 0 }]);
    expect(patrolNear([c, a], 0, 60, 21, 2, 10).map((p) => p.leader)).toEqual([1, 3]);
  });
  it('misses past the reach, past a segment end, and on another floor', () => {
    expect(patrolNear([a], 0, 60, 60, 2, 10)).toEqual([]);
    expect(patrolNear([a], 0, 140, 20, 2, 10)).toEqual([]);
    expect(patrolNear([a], 1, 60, 20, 2, 10)).toEqual([]);
    // a segment that changes floor is not a drawn line
    expect(patrolNear([b], 0, 60, 60, 2, 10)).toEqual([]);
  });
});
