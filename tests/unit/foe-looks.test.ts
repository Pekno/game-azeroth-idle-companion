import { describe, expect, it } from 'vitest';
import { lookKey } from '../../src/content/displays.ts';
import { aheadFoeSpec, runFightSeed, zoneFoeSpec } from '../../src/render/foe-looks.ts';
import { foeKey } from '../../src/render/monsters.ts';
import { foeSpecAt } from '../../src/render/run-foes.ts';
import { game } from './helpers/content.ts';

const three = { display: 10, displays: [10, 11, 12], equip: [5, 6] as [number, number] };
const single = { display: 20 };

describe('the look a foe wears on screen', () => {
  it('holds from one tick to the next of a fight, and for the same slot', () => {
    const g = game(1);
    const a = zoneFoeSpec(g, three, 1);
    g.advance(200);
    expect(zoneFoeSpec(g, three, 1)).toEqual(a);
    expect(foeKey(a)).toMatch(/^1[012]\.5\.6$/);
  });
  it('is the same for the pack ahead and the fight, slot by slot', () => {
    const g = game(2);
    g.content.creatures['t:three'] = { ...(Object.values(g.content.creatures)[0] as object), ...three } as never;
    for (let i = 0; i < 3; i++) {
      expect(aheadFoeSpec(g, { kind: 'mob', display: 10, mob: 't:three', mobs: 3, elite: false }, i)).toEqual(zoneFoeSpec(g, three, i));
    }
  });
  it('can differ between two slots of a pack', () => {
    const g = game(3);
    const keys = new Set<string | number>();
    for (let o = 0; o < 20; o++) {
      g.zone.outing = o;
      for (let i = 0; i < 3; i++) keys.add(foeKey(zoneFoeSpec(g, three, i)));
    }
    expect(keys.size).toBe(3);
  });
  it('is the bare display for a single look', () => {
    const g = game(4);
    expect(foeKey(zoneFoeSpec(g, single, 0))).toBe('20');
  });
  it('is one for the scene, foeSpecAt and the frame of a run fight at slot 0', () => {
    const node = { t: 'boss', name: 'B', def: { look: { display: 10, displays: [10, 11, 12], equip: [5, 6] } } };
    const run = { seed: 77, dungeon: { id: 'x' }, map: { route: [{}, node] }, fight: { boss: true, node, foeIds: ['foe0'], combat: { units: new Map() } } } as never;
    const a = foeSpecAt(run, 0);
    expect(foeSpecAt(run, 0)).toEqual(a);
    expect(runFightSeed(run)).toBe(runFightSeed(run));
    expect(['10', '11', '12'].map((d) => lookKey(Number(d), [5, 6]))).toContain(String(foeKey(a)));
  });
});
