import { describe, expect, it } from 'vitest';
import { openerFor, pullerOf } from '../../src/sim/combat/opener.ts';
import type { CreatureDef } from '../../src/content/types.ts';
import { creatureUnit, type Unit } from '../../src/sim/combat/index.ts';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, hero, mate, plainCreature } from './helpers/combat.ts';

/* The pull from range (issue #576): the puller of a party and the spell it opens with. */

/** The line of the opener `u` would cast on `foe` at the start of a fight, or null. */
const opens = (u: Unit, foe: Unit = dummy(u.level)): string | null => {
  // (Asked before the unit has decided anything, as at the pull: `idle` keeps the new fight from starting a cast and its global cooldown.)
  u.idle = true;
  return openerFor(fightOf([u], [foe]), u, foe)?.line ?? null;
};

describe('who pulls', () => {
  it('the hero alone pulls', () => {
    const h = hero('Mage', 12);
    expect(pullerOf([h])).toBe(h);
  });

  it('a group with a living tank has no puller', () => {
    const group = [hero('Mage', 12), mate('Guerrier', 12, 'tank', 'Bouclidur')];
    expect(pullerOf(group)).toBeNull();
  });

  it('a group with no tank: the first damage dealer with an opener, in party order', () => {
    const priest = mate('Prêtre', 12, 'heal', 'Lumière');
    const warrior = mate('Guerrier', 12, 'dps', 'Cogneur');
    const mage = mate('Mage', 12, 'dps', 'Givre');
    const warlock = mate('Démoniste', 12, 'dps', 'Ombre');
    expect(pullerOf([priest, warrior, mage, warlock])).toBe(mage);
    expect(pullerOf([priest, warrior])).toBeNull();
  });
});

describe('the opener', () => {
  it('a level-12 mage opens with Frostbolt, a level-1 mage with Fireball', () => {
    expect(opens(hero('Mage', 12))).toBe('Frostbolt');
    // (A first-level mage's bar holds the class's starting spell: sim/trainer.ts heroRotation.)
    expect(opens(hero('Mage', 1, 'dps', ['Fireball']))).toBe('Fireball');
  });

  it('the other classes with an entry open from their default rotation', () => {
    expect(opens(hero('Démoniste', 12))).toBe('Shadow Bolt');
    expect(opens(hero('Prêtre', 12))).toBe('Smite');
    expect(opens(hero('Prêtre', 12, 'heal'))).toBe('Smite');
    expect(opens(hero('Chasseur', 12))).toBe('Arcane Shot');
    expect(opens(hero('Chaman', 12))).toBe('Lightning Bolt');
  });

  it('a warrior has none', () => {
    expect(opens(hero('Guerrier', 12))).toBeNull();
  });

  it('nor a mage with an empty mana bar', () => {
    const h = hero('Mage', 12);
    h.mana = 0;
    expect(opens(h)).toBeNull();
  });

  it('a foe immune to Frost makes the mage open with Fireball', () => {
    // (SchoolImmuneMask: bit 4 is frost, immunity.ts.)
    const c: CreatureDef = { ...plainCreature(12), schoolImmune: 1 << 4 };
    expect(opens(hero('Mage', 12), creatureUnit(CONTENT, c, 12, { id: 'foe' }))).toBeNull();
    expect(opens(hero('Mage', 12, 'dps', ['Frostbolt', 'Fireball']), creatureUnit(CONTENT, c, 12, { id: 'foe' }))).toBe('Fireball');
  });
});
