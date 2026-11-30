import { describe, expect, it } from 'vitest';
import { lookKey } from '../../src/content/displays.ts';
import { aheadFoeSpec, runFightSeed, runFoeSpec, zoneFoeSpec } from '../../src/render/foe-looks.ts';
import { foeKey } from '../../src/render/monsters.ts';
import { foeLook, foeSpecAt } from '../../src/render/run-foes.ts';
import { Game } from '../../src/sim/game.ts';
import { cloneContent, game } from './helpers/content.ts';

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
  it('is the same for the pack ahead and the fight, slot by slot, for a zone mob by its own id', () => {
    const content = cloneContent();
    const g = new Game({ seed: 2, content });
    const mob = g.zoneDef().mobs[0];
    Object.assign(mob, three);
    const sameDisplay = Object.keys(content.creatures).find((k) => content.creatures[k].display === mob.display);
    expect(sameDisplay === undefined || mob.id !== sameDisplay).toBe(true);
    const keys = new Set<string | number>();
    for (let o = 0; o < 12; o++) {
      g.zone.outing = o;
      for (let i = 0; i < 3; i++) {
        const ahead = aheadFoeSpec(g, { kind: 'mob', display: mob.display, mob: mob.id, mobs: 3, elite: false }, i);
        expect(ahead).toEqual(zoneFoeSpec(g, mob, i));
        keys.add(foeKey(ahead));
      }
    }
    expect(keys.size).toBe(3);
    expect(() => aheadFoeSpec(g, { kind: 'mob', display: 10, mob: 'npc:none', mobs: 1, elite: false }, 0)).toThrow();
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
  it('keeps the look of a fight for its corpses once the sim has moved the outing on', () => {
    const g = game(5);
    const fight = {};
    const before = [0, 1, 2].map((i) => zoneFoeSpec(g, three, i, fight));
    for (let o = 1; o < 6; o++) {
      g.zone.outing += 1;
      expect([0, 1, 2].map((i) => zoneFoeSpec(g, three, i, fight))).toEqual(before);
    }
  });
  it('is the bare display for a single look', () => {
    const g = game(4);
    expect(foeKey(zoneFoeSpec(g, single, 0))).toBe('20');
  });
  it('is one for the scene, foeSpecAt and the frame of a run fight at slot 0', () => {
    const def = { display: 10, displays: [10, 11, 12], equip: [5, 6] as [number, number] };
    const node = { t: 'boss', name: 'B', def: { look: def } };
    const run = { seed: 77, dungeon: { id: 'x' }, map: { route: [{}, node] }, fight: { boss: true, node, foeIds: ['foe0'], combat: { units: new Map() } } } as never;
    const scene = foeLook(run).spec; // arena.ts draws the boss through foeLook, the target frame through foeSpecAt
    expect(foeSpecAt(run, 0)).toEqual(scene);
    expect(runFoeSpec(run, def, 0)).toEqual(scene);
    expect(['10', '11', '12'].map((d) => lookKey(Number(d), [5, 6]))).toContain(String(foeKey(scene)));
    // a pack member at slot 1 of the same fight: the scene's and the frame's pick agree, and move with the run's seed only
    const unit = { creature: def };
    const pack = { seed: 77, dungeon: { id: 'x' }, map: { route: [{}, { t: 'pack' }] }, fight: { boss: false, node: { t: 'pack' }, foeIds: ['a', 'b'], combat: { units: new Map([['a', unit], ['b', unit]]) } } } as never;
    expect(foeSpecAt(pack, 1)).toEqual(runFoeSpec(pack, def, 1));
    expect(runFightSeed(run)).toBe(runFightSeed(run));
  });
});
