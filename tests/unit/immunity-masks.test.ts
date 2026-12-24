import { describe, expect, it } from 'vitest';
import type { CreatureDef, SpellDef } from '../../src/content/types.ts';
import { SCHOOLS } from '../../src/content/types.ts';
import { creatureUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { refusesAura, refusesEffect, refusesSpell } from '../../src/sim/combat/immunity.ts';
import { CONTENT } from './helpers/content.ts';
import { fightOf, hero, mate, plainCreature, rankOf } from './helpers/combat.ts';

/*
 * A creature's own masks (issue #134, Creature::IsImmuneToSpell, IsImmuneToSpellEffect and IsImmuneToDamage): MechanicImmuneMask refuses the
 * whole spell whose Mechanic is in it and the one effect whose EffectMechanic is; SchoolImmuneMask refuses the whole spell of those schools and
 * every blow of them. Every creature, bosses included, no side gate; a spell the creature casts on itself is not refused.
 */

const bitOf = (mech: number): number => 1 << (mech - 1);
const schoolBit = (s: string): number => 1 << SCHOOLS.indexOf(s as never);
const withMasks = (mech = 0, school = 0): CreatureDef => ({ ...plainCreature(60), hp: [1e8, 1e8], mechImmune: mech || undefined, schoolImmune: school || undefined });
const foeOf = (c: CreatureDef, id = 'foe'): Unit => creatureUnit(CONTENT, c, 60, { id });
const records = (f: Fight, kind: string, to?: string) => f.log.filter((r) => r.kind === kind && (!to || r.to === to));
const realWith = (test: (c: CreatureDef) => boolean): CreatureDef => {
  const c = Object.values(CONTENT.creatures).find((x) => test(x));
  if (!c) throw new Error('no such creature');
  return { ...c, hp: [1e8, 1e8] };
};
const sideOf = (): undefined => undefined;

const HOJ = rankOf('Paladin', 'Hammer of Justice');
const KIDNEY = rankOf('Voleur', 'Kidney Shot');
const GOUGE = rankOf('Voleur', 'Gouge');
const KICK = CONTENT.spells[1766];
const FROSTBOLT = rankOf('Mage', 'Frostbolt');
const FIREBALL = rankOf('Mage', 'Fireball');

/** Casts `spell` from `caster` at `foe` in a fresh fight and returns it. */
function cast(caster: Unit, foe: Unit, spell: SpellDef, seed = 3, ms = 4000): Fight {
  const f = fightOf([caster], [foe], seed);
  caster.mana = caster.manaMax;
  caster.pow = caster.powMax;
  f.castNow(caster, spell, foe);
  f.advance(f.now + ms);
  return f;
}

describe('a creature MechanicImmuneMask', () => {
  it('refuses Hammer of Justice and Kidney Shot on a stun-immune boss of the world (Darkmaster Gandling), and lays the stun on one that is not', () => {
    const boss = realWith((c) => c.name === 'Darkmaster Gandling' && ((c.mechImmune ?? 0) & bitOf(12)) !== 0);
    for (const [cls, spell] of [['Paladin', HOJ], ['Voleur', KIDNEY]] as const) {
      const u = hero(cls, 60, 'dps', []);
      const foe = foeOf(boss);
      if (cls === 'Voleur') { u.combo = 5; u.comboOn = foe.id; }
      const f = cast(u, foe, spell);
      expect(records(f, 'immune', foe.id).length, spell.name).toBeGreaterThan(0);
      expect(foe.auras.some((a) => a.kind === 'stun'), spell.name).toBe(false);
    }
    const free = foeOf(withMasks());
    cast(hero('Paladin', 60, 'dps', []), free, HOJ);
    expect(free.auras.some((a) => a.kind === 'stun')).toBe(true);
  });

  it('Gouge (mechanic knockout): the whole spell is refused on a knockout-immune creature, its damage too', () => {
    expect(GOUGE.mech).toBe(14);
    const hit = (mask: number): { hp: number; immune: number } => {
      const u = hero('Voleur', 60, 'dps', []);
      const foe = foeOf(withMasks(mask));
      const f = cast(u, foe, GOUGE);
      // (The blows of the spell itself: the white blows of the fight that goes on are another matter.)
      return { hp: f.log.filter((r) => (r.kind === 'hit' || r.kind === 'crit') && r.to === foe.id && r.spell === GOUGE.id).length, immune: records(f, 'immune', foe.id).length };
    };
    const open = hit(0);
    const shut = hit(bitOf(14));
    expect(open.immune).toBe(0);
    expect(shut.immune).toBeGreaterThan(0);
    expect(shut.hp).toBe(0);
    expect(open.hp).toBe(1);
  });

  it('Frostbolt on a snare-immune creature: its damage lands, the slow is refused (the effect mechanic)', () => {
    const slow = FROSTBOLT.effects.find((e) => e.kind === 'aura') as { mech?: number };
    expect(slow.mech).toBe(11);
    const foe = foeOf(withMasks(bitOf(11)));
    // (8 s, not 4: the foe's swings push the Frostbolt back, issue #604.)
    const f = cast(hero('Mage', 60, 'dps', []), foe, FROSTBOLT, 5, 8000);
    expect(records(f, 'immune', foe.id).length).toBeGreaterThan(0);
    expect(foe.auras.some((a) => a.kind === 'slow')).toBe(false);
    expect(foe.hp).toBeLessThan(1e8);
    const free = foeOf(withMasks());
    cast(hero('Mage', 60, 'dps', []), free, FROSTBOLT, 5, 8000);
    expect(free.auras.some((a) => a.kind === 'slow')).toBe(true);
  });

  it('Kick on an interrupt-immune creature: the blow lands, the interrupt is refused', () => {
    const i = KICK.effects.find((e) => e.kind === 'interrupt') as { mech?: number };
    expect(i.mech).toBe(26);
    const bolt = rankOf('Mage', 'Fireball');
    const run = (mask: number): { interrupts: number; immune: number; hp: number } => {
      const u = hero('Voleur', 60, 'dps', []);
      const foe = foeOf(withMasks(mask));
      const f = fightOf([u], [foe], 9);
      f.castNow(foe, bolt, u);
      f.advance(f.now + 300);
      u.pow = u.powMax;
      f.castNow(u, KICK, foe);
      return { interrupts: records(f, 'interrupt', foe.id).length, immune: records(f, 'immune', foe.id).length, hp: foe.hp };
    };
    expect(run(0).interrupts).toBe(1);
    const shut = run(bitOf(26));
    expect(shut.interrupts).toBe(0);
    expect(shut.immune).toBe(1);
    expect(shut.hp).toBeLessThan(1e8);
  });

  it('a cast on itself is not refused, and a caster is never its own holder', () => {
    const c = foeOf(withMasks(bitOf(12) | bitOf(26), schoolBit('fire')));
    const u = hero('Paladin', 60, 'dps', []);
    expect(refusesSpell(c, c, HOJ, sideOf)).toBe(false);
    expect(refusesSpell(c, c, FIREBALL, sideOf)).toBe(false);
    expect(refusesSpell(u, c, HOJ, sideOf)).toBe(true);
    const stun = HOJ.effects.find((e) => e.kind === 'aura' && e.aura === 'stun') as never;
    expect(refusesAura(c, c, HOJ, stun, sideOf)).toBe(false);
    expect(refusesAura(u, c, HOJ, stun, sideOf)).toBe(true);
    const interrupt = KICK.effects.find((e) => e.kind === 'interrupt') as never;
    expect(refusesEffect(c, c, KICK, interrupt)).toBe(false);
    expect(refusesEffect(u, c, KICK, interrupt)).toBe(true);
  });

  it('a spell that goes through immunity is not refused by the masks either', () => {
    const c = foeOf(withMasks(0x3ffffff, 127));
    const u = hero('Mage', 60, 'dps', []);
    const through = Object.values(CONTENT.spells).find((s) => s.ignoresImmunity)!;
    expect(refusesSpell(u, c, through, sideOf)).toBe(false);
  });
});

describe('a creature SchoolImmuneMask', () => {
  it('refuses Fireball whole on a fire-immune elemental of the world (Blazing Elemental, level 45 to 47: the Fire Elemental left the world with the authored instance routes, issue #231), and the same elemental free of the mask takes it', () => {
    const elem = realWith((c) => c.name === 'Blazing Elemental' && ((c.schoolImmune ?? 0) & schoolBit('fire')) !== 0);
    const fire = foeOf(elem);
    // (Steady: the elemental's blows would push the cast past the window, #579.)
    const f = cast(hero('Mage', 60, 'dps', []), fire, { ...FIREBALL, steady: true });
    expect(records(f, 'immune', fire.id).length).toBeGreaterThan(0);
    expect(fire.hp).toBe(1e8);
    // (Frost Armor's Chilled, laid by the elemental's own blows on the mage, is no part of the Fireball.)
    expect(fire.auras.map((a) => a.spell.name).filter((n) => n !== 'Chilled')).toEqual([]);
    const bare = foeOf({ ...elem, schoolImmune: undefined, mechImmune: undefined });
    cast(hero('Mage', 60, 'dps', []), bare, { ...FIREBALL, steady: true });
    expect(bare.hp).toBeLessThan(1e8);
  });

  it('refuses a white blow of the school, and only of it', () => {
    const foe = foeOf(withMasks(0, schoolBit('physical')));
    const f = fightOf([hero('Guerrier', 60, 'dps', [])], [foe], 4);
    f.advance(6000);
    expect(records(f, 'immune', foe.id).length).toBeGreaterThan(0);
    expect(foe.hp).toBe(1e8);
    const other = foeOf(withMasks(0, schoolBit('fire')));
    const g = fightOf([hero('Guerrier', 60, 'dps', [])], [other], 4);
    g.advance(6000);
    expect(records(g, 'immune', other.id).length).toBe(0);
    expect(other.hp).toBeLessThan(1e8);
  });

  it('refuses a dot of the school, and a friend heal of it (no side gate, as in Classic)', () => {
    const c = foeOf(withMasks(0, schoolBit('shadow')));
    const f = cast(hero('Démoniste', 60, 'dps', []), c, rankOf('Démoniste', 'Corruption'));
    expect(c.auras.some((a) => a.kind === 'dot')).toBe(false);
    expect(records(f, 'immune', c.id).length).toBeGreaterThan(0);
    const ally = creatureUnit(CONTENT, withMasks(0, schoolBit('holy')), 60, { id: 'ally', side: 'party' });
    ally.hp = 100;
    const priest = mate('Prêtre', 60, 'heal', 'Anya', null, [], { id: 'priest' });
    const g = fightOf([priest, ally], [foeOf(withMasks())], 2);
    g.castNow(priest, rankOf('Prêtre', 'Flash Heal'), ally);
    g.advance(g.now + 3000);
    expect(records(g, 'heal', ally.id).length).toBe(0);
    expect(records(g, 'immune', ally.id).length).toBeGreaterThan(0);
  });
});
