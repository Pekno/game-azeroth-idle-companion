import { describe, expect, it } from 'vitest';
import type { SpellDef } from '../../src/content/types.ts';
import { applyAura, auraKey, findSimilar } from '../../src/sim/combat/auras.ts';
import { creatureUnit, refresh, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONTENT } from './helpers/content.ts';
import { creatureNamed, dummy, fightOf, hero, rankOf } from './helpers/combat.ts';

/*
 * Stacking the way CMaNGOS plays it (Unit::AddSpellAuraHolder, SpellStacking), on the real world's spells: the stacks of one aura, the
 * shared stack and its last caster, a stack per caster, the dots of two casters, similar debuffs, a stronger copy, the spell groups.
 */

const put = (f: Fight, caster: Unit, t: Unit, spell: SpellDef, idx = 0, combo = 0): void => {
  const e = spell.effects[idx];
  if (e.kind !== 'aura') throw new Error('not an aura effect');
  (f as unknown as { addAura(c: Unit, t: Unit, s: SpellDef, i: number, e: unknown, combo: number): void }).addAura(caster, t, spell, idx, e, combo);
};
const on = (t: Unit, spell: SpellDef) => t.auras.filter((a) => a.spell === spell);
const setup = (...party: Unit[]) => {
  const t = dummy(60);
  return { f: fightOf(party, [t]), t };
};
const named = (name: string, rank: number): SpellDef => {
  const s = Object.values(CONTENT.spells).find((x) => x.name === name && x.rank === rank);
  if (!s) throw new Error(`no spell ${name} rank ${rank}`);
  return s;
};

describe('stacks and casters', () => {
  it('two warriors build one Sunder Armor to 5 stacks, and the last to add owns it', () => {
    const w1 = hero('Guerrier', 60, 'tank', undefined, 'w1');
    const w2 = hero('Guerrier', 60, 'dps', undefined, 'w2');
    const { f, t } = setup(w1, w2);
    const sunder = rankOf('Guerrier', 'Sunder Armor');
    expect(sunder.effects.find((e) => e.kind === 'aura')).toMatchObject({ aura: 'armor', stacks: 5 });
    const armor0 = t.stats.armor;
    put(f, w1, t, sunder);
    put(f, w2, t, sunder);
    put(f, w1, t, sunder);
    expect(on(t, sunder)).toHaveLength(1);
    expect(on(t, sunder)[0]).toMatchObject({ stacks: 3, by: 'w1' });
    put(f, w2, t, sunder);
    expect(on(t, sunder)[0]).toMatchObject({ stacks: 4, by: 'w2' });
    for (let i = 0; i < 4; i++) put(f, w1, t, sunder);
    expect(on(t, sunder)).toHaveLength(1);
    expect(on(t, sunder)[0].stacks).toBe(5);
    refresh(t);
    expect(t.stats.armor).toBeLessThan(armor0);
  });

  it('two warlocks\' Corruption tick separately on one target', () => {
    const a = hero('Démoniste', 60, 'dps', undefined, 'a');
    const b = hero('Démoniste', 60, 'dps', undefined, 'b');
    const { f, t } = setup(a, b);
    const corr = rankOf('Démoniste', 'Corruption');
    put(f, a, t, corr);
    put(f, b, t, corr);
    put(f, a, t, corr);
    const dots = on(t, corr);
    expect(dots.map((d) => d.by).sort()).toEqual(['a', 'b']);
    expect(dots.every((d) => d.stacks === 1)).toBe(true);
    f.advance(9000);
    const ticks = (id: string) => f.log.filter((r) => r.by === id && r.spell === corr.id && r.kind === 'periodic').length;
    expect(ticks('a')).toBeGreaterThan(0);
    expect(ticks('b')).toBeGreaterThan(0);
  });

  it('Curse of Agony is a stack per caster, and a caster\'s own refreshes', () => {
    const a = hero('Démoniste', 60, 'dps', undefined, 'a');
    const b = hero('Démoniste', 60, 'dps', undefined, 'b');
    const { f, t } = setup(a, b);
    const coa = rankOf('Démoniste', 'Curse of Agony');
    expect(coa.perCaster).toBe(true);
    put(f, a, t, coa);
    put(f, b, t, coa);
    put(f, a, t, coa);
    expect(on(t, coa).map((x) => x.by).sort()).toEqual(['a', 'b']);
  });

  it('a boss\'s Mortal Wound reaches 10 stacks on the tank, then no more', () => {
    const tank = hero('Guerrier', 60, 'tank', undefined, 'tank');
    const boss = creatureUnit(CONTENT, creatureNamed('Kurinnaxx'), 63, { id: 'boss', name: 'Kurinnaxx' });
    const f = fightOf([tank], [boss]);
    const mw = CONTENT.spells[25646];
    for (let i = 0; i < 14; i++) put(f, boss, tank, mw);
    expect(on(tank, mw)).toHaveLength(1);
    expect(on(tank, mw)[0].stacks).toBe(10);
  });

  it('the Captains\' Sunder Armor takes 20 stacks, Flame Buffet 50 and Acid Spit 99', () => {
    const tank = hero('Guerrier', 60, 'tank', undefined, 'tank');
    const boss = creatureUnit(CONTENT, creatureNamed('Princess Huhuran'), 63, { id: 'boss', name: 'Huhuran' });
    const f = fightOf([tank], [boss]);
    for (const [id, cap] of [[24317, 20], [23341, 50], [26050, 99]] as const) {
      const sp = CONTENT.spells[id];
      const idx = sp.effects.findIndex((e) => e.kind === 'aura');
      for (let i = 0; i < cap + 5; i++) put(f, boss, tank, sp, idx);
      const mine = tank.auras.filter((a) => a.spell === sp);
      expect(mine).toHaveLength(1);
      expect(mine[0].stacks).toBe(cap);
    }
  });
});

describe('similar and stronger', () => {
  it('Sunder Armor and Expose Armor exclude each other: the stronger stays, the weaker is blocked', () => {
    const w = hero('Guerrier', 60, 'tank', undefined, 'w');
    const r = hero('Voleur', 60, 'dps', undefined, 'r');
    const { f, t } = setup(w, r);
    const sunder = rankOf('Guerrier', 'Sunder Armor', 1);
    const expose = rankOf('Voleur', 'Expose Armor');
    expect(sunder.prevention).toBe(expose.prevention);
    expect(findSimilar(t, expose, 0)).toBeUndefined();
    put(f, w, t, sunder);
    expect(findSimilar(t, expose, 0)?.spell).toBe(sunder);
    // Expose Armor's top rank is stronger than one Sunder Armor of rank 1: it takes it off.
    put(f, r, t, expose, 0, 5);
    expect(on(t, sunder)).toHaveLength(0);
    expect(on(t, expose)).toHaveLength(1);
    // And a single Sunder Armor of rank 1 now meets the stronger Expose Armor: blocked.
    put(f, w, t, sunder);
    expect(on(t, sunder)).toHaveLength(0);
    expect(on(t, expose)).toHaveLength(1);
  });

  it('a stronger copy of another caster blocks a weaker one of the same aura', () => {
    const t = dummy(60);
    const strong = named('Curse of Weakness', 3);
    const weak = named('Curse of Weakness', 1);
    const mk = (s: SpellDef, by: string, amount: number) => ({ id: s.id, kind: 'meleePower' as const, key: auraKey(s, 0, 'meleePower', by), by, target: t.id, until: 1e6, amount, school: s.school, stacks: 1, misc: 1, spell: s, effect: 0 });
    expect(applyAura(t, mk(strong, 'x', -10)).created).toBe(true);
    const b = applyAura(t, mk(weak, 'y', -3));
    expect(b.blocked).toBe(true);
    expect(t.auras).toHaveLength(1);
    expect(t.auras[0].amount).toBe(-10);
    // The caster's own weaker copy replaces (they chose it), and a stronger copy of another caster takes over.
    expect(applyAura(t, mk(weak, 'x', -3)).blocked).toBeUndefined();
    expect(t.auras[0].amount).toBe(-3);
    expect(applyAura(t, mk(strong, 'y', -10)).blocked).toBeUndefined();
    expect(t.auras[0]).toMatchObject({ amount: -10, by: 'y' });
  });
});

describe('spell groups', () => {
  it('a rule 2 group (the curses) holds one per caster: a warlock\'s second curse takes his first off, another warlock\'s stays', () => {
    const a = hero('Démoniste', 60, 'dps', undefined, 'a');
    const b = hero('Démoniste', 60, 'dps', undefined, 'b');
    const { f, t } = setup(a, b);
    const weak = rankOf('Démoniste', 'Curse of Weakness');
    const tongues = rankOf('Démoniste', 'Curse of the Elements');
    const group = CONTENT.spellGroups.find((g) => g.name === 'Curse');
    expect(group?.rule).toBe('perCaster');
    expect(weak.groups).toContain(group!.id);
    put(f, a, t, weak);
    put(f, a, t, tongues);
    expect(t.auras.filter((x) => x.by === 'a').map((x) => x.spell)).toEqual([tongues]);
    put(f, b, t, weak);
    expect(t.auras.filter((x) => x.by === 'a')).toHaveLength(1);
    expect(t.auras.filter((x) => x.by === 'b').map((x) => x.spell)).toEqual([weak]);
  });

  it('a rule 1 group (a mage\'s armors) holds one per target', () => {
    const m = hero('Mage', 60, 'dps', undefined, 'm');
    const { f } = setup(m);
    const frost = rankOf('Mage', 'Frost Armor');
    const mage = rankOf('Mage', 'Mage Armor');
    const group = CONTENT.spellGroups.find((g) => g.name === 'Mage Armor');
    expect(group?.rule).toBe('unique');
    expect(frost.groups).toContain(group!.id);
    const armors = () => m.auras.filter((x) => x.spell === frost || x.spell === mage).map((x) => x.spell.name);
    put(f, m, m, frost);
    expect(armors().length).toBeGreaterThan(0);
    put(f, m, m, mage);
    expect(new Set(armors())).toEqual(new Set([mage.name]));
  });
});

describe('the rotation', () => {
  it('a warrior casts Sunder Armor again while it is under its 5 stacks (rage permitting)', () => {
    const w = hero('Guerrier', 60, 'tank', undefined, 'w');
    const { f, t } = setup(w);
    f.advance(20_000);
    const s = t.auras.find((a) => a.spell.line === 'Sunder Armor');
    expect(s?.stacks).toBeGreaterThan(1);
  });
});

describe('the rotation and the groups', () => {
  it('a hunter with two stings on his bar keeps one up instead of replacing each with the other', () => {
    const h = hero('Chasseur', 30, 'dps', ['Serpent Sting', 'Scorpid Sting', 'Arcane Shot'], 'h');
    const { f, t } = setup(h);
    f.advance(40_000);
    const stings = f.log.filter((r) => r.kind === 'fade' && r.by === 'h' && /Sting/.test(CONTENT.spells[r.spell]?.name ?? ''));
    expect(new Set(stings.map((r) => CONTENT.spells[r.spell].line)).size).toBeLessThanOrEqual(1);
    expect(t.auras.filter((a) => a.by === 'h' && /Sting/.test(a.spell.name)).length).toBeLessThanOrEqual(1);
  });
});
