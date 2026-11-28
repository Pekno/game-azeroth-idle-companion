import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { sceneDisplays } from '../../src/render/sheet.ts';
import { fightTotems, totemSpot, totemSpots } from '../../src/render/slots.ts';
import { dummy, fightOf, hero } from './helpers/combat.ts';
import { totemDrops } from '../../src/sim/totems.ts';
import { Game } from '../../src/sim/game.ts';
import type { Mate } from '../../src/sim/types.ts';

/* The shaman's totems on the render side: the row in front of the owner, the spots by owner, the sheets loaded with the scene. */

describe('totemSpot', () => {
  it('rings the shaman loosely: some in front, some behind, at different depths, none on top of them', () => {
    for (const n of [1, 2, 3, 4]) {
      const spots = Array.from({ length: n }, (_, i) => totemSpot(150, 100, i, n));
      // Every one stands clear of the shaman's body (12 px to one side, or 8 and farther back) and near their feet.
      for (const [x, feet] of spots) {
        expect(Math.abs(x - 150) >= 12 || (Math.abs(x - 150) >= 8 && feet <= 94)).toBe(true);
        expect(Math.abs(x - 150)).toBeLessThanOrEqual(24);
        expect(Math.abs(feet - 100)).toBeLessThanOrEqual(8);
      }
      // No two share a place (a spot or a line + 6 px).
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(Math.abs(spots[i][0] - spots[j][0]) >= 6 || Math.abs(spots[i][1] - spots[j][1]) >= 3).toBe(true);
    }
    // The first is in front of them and a little nearer the eye (the monsters that come to fight stand behind it); a pair has one behind.
    expect(totemSpot(150, 100, 0, 3)[0]).toBeGreaterThan(150);
    expect(totemSpot(150, 100, 0, 3)[1]).toBeGreaterThan(100);
    expect(totemSpot(150, 100, 1, 2)[0]).toBeLessThan(150);
    // Four are spread over at least three lines, not one row.
    expect(new Set([0, 1, 2, 3].map((i) => totemSpot(150, 100, i, 4)[1])).size).toBeGreaterThanOrEqual(3);
  });
});

describe('totemSpots', () => {
  it('orders each owner’s row by element and leaves out an owner that is not drawn', () => {
    const homes = new Map<string, readonly [number, number]>([['hero', [190, 120]]]);
    const spots = totemSpots(
      [
        { id: 'totem:hero:water', owner: 'hero', totemElement: 'water' },
        { id: 'totem:hero:earth', owner: 'hero', totemElement: 'earth' },
        { id: 'totem:hero:fire', owner: 'hero', totemElement: 'fire' },
        { id: 'totem:m:Bob:fire', owner: 'm:Bob', totemElement: 'fire' },
      ],
      homes,
    );
    expect([...spots.keys()]).toEqual(['totem:hero:earth', 'totem:hero:fire', 'totem:hero:water']);
    expect(spots.get('totem:hero:earth')).toEqual(totemSpot(190, 120, 0, 3));
    expect(spots.get('totem:hero:fire')).toEqual(totemSpot(190, 120, 1, 3));
    expect(spots.get('totem:hero:water')).toEqual(totemSpot(190, 120, 2, 3));
  });

  it('places a fight’s totems at their owner’s slot, whether they stand or not', () => {
    const s = hero('Chaman', 45, 'dps', undefined, 'hero');
    s.rotation = [];
    s.totemDrops = totemDrops(CONTENT, 'Chaman', 'dps', null, 45, false);
    const f = fightOf([s], [dummy(45)]);
    const me = { name: 'Toi', me: true } as Mate;
    const { spots, standing } = fightTotems(f, new Map([['hero', me]]), [{ mate: me, home: 193, feet: 120 }]);
    expect(standing.length).toBe(3);
    expect([...spots.keys()]).toEqual(['totem:hero:earth', 'totem:hero:fire', 'totem:hero:water']);
    for (const [x, feet] of spots.values()) {
      expect(Math.abs(x - 193)).toBeGreaterThanOrEqual(8);
      expect(Math.abs(feet - 120)).toBeLessThanOrEqual(8);
    }
  });
});

describe('the sheets of a shaman’s scene', () => {
  it('load the totems’ displays with the scene (and a mage’s scene has none)', () => {
    const shaman = new Game({ content: CONTENT, seed: 7, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Chaman' }), level: 30 } });
    const shown = sceneDisplays(shaman);
    for (const d of [4587, 4588, 4589]) expect(shown).toContain(d);
    const mage = new Game({ content: CONTENT, seed: 7, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' }), level: 30 } });
    for (const d of [4587, 4588, 4589]) expect(sceneDisplays(mage)).not.toContain(d);
  });
});
