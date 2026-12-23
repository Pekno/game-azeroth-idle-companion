import { describe, expect, it } from 'vitest';
import { buildParty } from '../../src/sim/combat-party.ts';
import { retreatKind, retreatKit } from '../../src/sim/combat/retreat.ts';
import { Game } from '../../src/sim/game.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';

/*
 * The retreat kit (#573) of the real classes, every rank known at level 60.
 *
 * Cut: spells the spec names that the kit does not hold, and why.
 * - Wing Clip (hunter), Sprint and Vanish (rogue), Blink (mage), Dash (druid), Ghost Wolf (shaman): no line of the class's `classSpells`,
 *   so no one learns them (Blink's and Dash's spells in the content are not class spells; Blink's carry no move).
 * - Frostbolt, Entangling Roots, Fear: a cast time. Mind Flay: a channel.
 * - Earthbind Totem: a summon, no aura of its own. Crippling Poison: a weapon enchant, no aura of its own.
 * - Travel Form: a shapeshift with no speed aura. Psychic Scream: a fear and a speed on the foes, neither a root, a slow nor a speed on self.
 * - Fade: a flat threat change, not a threat drop.
 */

const everyRank = (cls: ClassId): number[] => CONTENT.classSpells[cls]!.lines.flatMap((l) => l.ranks.map((r) => r.id));
const kit = (cls: ClassId): string[] => retreatKit(CONTENT, cls, everyRank(cls), 60).map((r) => `${r.line}:${retreatKind(r.spell)}`);
const kindOf = (cls: ClassId, line: string): string | null => {
  const ranks = CONTENT.classSpells[cls]!.lines.find((l) => l.line === line)!.ranks;
  return retreatKind(CONTENT.spells[ranks[ranks.length - 1].id]);
};

describe('retreat kit', () => {
  it('lists each class’s instant slows, roots and escapes, roots first', () => {
    expect(kit('Guerrier')).toEqual(['Piercing Howl:slow', 'Hamstring:slow']);
    expect(kit('Mage')).toEqual(['Frost Nova:root', 'Cone of Cold:slow', 'Blast Wave:slow']);
    expect(kit('Chasseur')).toEqual(['Counterattack:root', 'Concussive Shot:slow', 'Feign Death:drop', 'Aspect of the Cheetah:speed']);
    expect(kit('Chaman')).toEqual(['Frost Shock:slow']);
    expect(kit('Démoniste')).toEqual(['Curse of Exhaustion:slow']);
    expect(kit('Voleur')).toEqual([]);
    expect(kit('Prêtre')).toEqual([]);
    expect(kit('Paladin')).toEqual([]);
    expect(kit('Druide')).toEqual([]);
  });

  it('leaves out a spell with a cast time or a channel', () => {
    expect(kindOf('Druide', 'Entangling Roots')).toBeNull();
    expect(kindOf('Mage', 'Frostbolt')).toBeNull();
    expect(kindOf('Prêtre', 'Mind Flay')).toBeNull();
  });

  it('holds only what the level and the known ranks allow', () => {
    const nova = CONTENT.classSpells.Mage!.lines.find((l) => l.line === 'Frost Nova')!.ranks;
    expect(retreatKit(CONTENT, 'Mage', everyRank('Mage'), nova[0].level - 1).map((r) => r.line)).not.toContain('Frost Nova');
    const held = retreatKit(CONTENT, 'Mage', [nova[0].id], 60);
    expect(held.map((r) => r.spell.id)).toEqual([nova[0].id]);
  });
});

describe('the party’s units', () => {
  const mage = (): Game => new Game({ content: CONTENT, seed: 573, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage', role: 'dps' }), level: 30 } });

  it('hold their retreat kit when the pull asks for it', () => {
    const { hero } = buildParty(mage(), null, { retreat: true });
    expect(hero.kit?.map((r) => r.line)).toContain('Frost Nova');
  });

  it('hold a partner’s too, by the ranks their rotation is resolved with', () => {
    const g = mage();
    g.group.push({ name: 'Ami', cls: 'Mage', race: 'humain', gender: 'm', role: 'dps', traits: [], known: [], hp: 100, mana: 100, level: 30 });
    const mate = buildParty(g, null, { retreat: true }).party[1];
    expect(mate.kit?.map((r) => r.line)).toContain('Frost Nova');
  });

  it('hold none otherwise', () => {
    expect(buildParty(mage(), null).hero.kit).toBeUndefined();
  });
});
