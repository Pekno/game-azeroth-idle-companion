import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { flyerMasters, flyerName, flyerOf } from '../../src/sim/mount.ts';

/*
 * The side's flyers: the zone's flight master gives the hero's side its flyer (Classic's), with its model (the baked
 * steed of render/sheet.ts) and its French words.
 */

describe('the flyers', () => {
  it('the flyer is the departure zone’s for the hero’s side (Classic’s flight masters), with its model and its French words', () => {
    const hero = (race: string, cls: string, zone: string) => {
      const save = trainedSave(CONTENT, { name: 'Testeur', race, cls });
      save.zone = zone;
      return new Game({ content: CONTENT, seed: 1, save });
    };
    const elwynn = hero('humain', 'Guerrier', 'zone:12');
    expect(flyerOf(elwynn)).toEqual({ id: 'npc:541', name: 'Riding Gryphon', display: 6852 });
    expect([flyerName(elwynn), flyerMasters(elwynn)]).toEqual(['gryphon', 'gryphons']);
    const darkshore = hero('elfe-de-la-nuit', 'Chasseur', 'zone:148');
    expect(flyerOf(darkshore).id).toBe('npc:3837');
    expect([flyerName(darkshore), flyerMasters(darkshore)]).toEqual(['hippogriffe', 'hippogriffes']);
    const tirisfal = hero('mort-vivant', 'Mage', 'zone:85');
    expect(flyerOf(tirisfal)).toEqual({ id: 'npc:3574', name: 'Riding Bat', display: 1566 });
    expect([flyerName(tirisfal), flyerMasters(tirisfal)]).toEqual(['chauve-souris', 'chauves-souris']);
    const durotar = hero('orc', 'Guerrier', 'zone:14');
    expect(flyerOf(durotar).id).toBe('npc:2224');
    expect([flyerName(durotar), flyerMasters(durotar)]).toEqual(['vouivre', 'coursiers du vent']);
    // The same zone, the other side: an Alliance hero in Durotar has Ratchet’s gryphon.
    expect(flyerOf(hero('humain', 'Guerrier', 'zone:14')).id).toBe('npc:541');
  });
});
