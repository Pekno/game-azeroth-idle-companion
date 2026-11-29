import { describe, expect, it } from 'vitest';
import type { SpellDef } from '../../src/content/types.ts';
import { applyAura, auraKey } from '../../src/sim/combat/auras.ts';
import { coefficient, takenFlat } from '../../src/sim/combat/damage.ts';
import { refresh, type Aura, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, hero } from './helpers/combat.ts';

/*
 * The flat vulnerabilities (a damageTakenFlat aura that adds damage: Judgement of the Crusader, Flame Buffet, Mark of Flames…) are played:
 * on the melee blows through `damageTakenFlat`, on the spells of their schools through `spellTakenFlat` times the spell's coefficient.
 */

const named = (name: string, rank: number): SpellDef => {
  const s = Object.values(CONTENT.spells).find((x) => x.name === name && x.rank === rank);
  if (!s) throw new Error(`no spell ${name} rank ${rank}`);
  return s;
};

const add = (f: Fight, caster: Unit, t: Unit, spell: SpellDef): void => {
  const e = spell.effects.findIndex((x) => x.kind === 'aura' && x.aura === 'damageTakenFlat');
  (f as unknown as { addAura(c: Unit, t: Unit, s: SpellDef, i: number, e: unknown, combo: number): void }).addAura(caster, t, spell, e, spell.effects[e], 0);
};

const strike = (f: Fight, by: Unit, to: Unit, amount: number, school: 'physical' | 'holy', white: boolean): number =>
  (f as unknown as { strike(...a: unknown[]): number }).strike(by, to, amount, school, 0, 'hit', white, false);

describe('flat vulnerabilities', () => {
  it("Judgement of the Crusader's debuff sets the spell and the melee points of holy", () => {
    const p = hero('Paladin', 60, 'dps');
    const t = dummy(60);
    const f = fightOf([p], [t]);
    const j = named('Judgement of the Crusader', 6);
    add(f, p, t, j);
    refresh(t);
    expect(t.stats.spellTakenFlat?.holy).toBe(140);
    expect(t.stats.damageTakenFlat.holy).toBe(140);
  });

  it('a holy spell takes the points times its coefficient on a vulnerable target', () => {
    const p = hero('Paladin', 60, 'dps');
    const clean = dummy(60);
    const t = dummy(60, { id: 'v' });
    const f = fightOf([p], [clean, t]);
    const spell = named('Exorcism', 1);
    const eff = spell.effects.find((e) => e.kind === 'damage') ?? spell.effects[0];
    expect(takenFlat(t, p, spell, eff, 'holy', false)).toBe(0);
    add(f, p, t, named('Judgement of the Crusader', 6));
    refresh(t);
    const extra = takenFlat(t, p, spell, eff, 'holy', false);
    const coef = coefficient(spell, eff, false);
    expect(coef).toBeGreaterThan(0);
    expect(extra).toBeCloseTo(140 * coef, 6);
    expect(takenFlat(clean, p, spell, eff, 'holy', false)).toBe(0);
    // A school the aura does not name is untouched.
    expect(takenFlat(t, p, spell, eff, 'fire', false)).toBe(0);
  });

  it('a positive physical damageTakenFlat adds its points to each white blow', () => {
    const p = hero('Guerrier', 60, 'dps');
    const clean = dummy(60);
    const t = dummy(60, { id: 'v' });
    const f = fightOf([p], [clean, t]);
    const src = named('Judgement of the Crusader', 6);
    const a: Aura = { id: src.id, kind: 'damageTakenFlat', key: auraKey(src, 0, 'damageTakenFlat', 'x'), by: 'x', target: t.id, until: 1e9, amount: 25, school: 'physical', stacks: 1, misc: 1, spell: src, effect: 0 };
    applyAura(t, a);
    refresh(t);
    expect(t.stats.damageTakenFlat.physical).toBe(25);
    expect(t.stats.spellTakenFlat?.physical).toBeUndefined();
    const base = strike(f, p, clean, 100, 'physical', true);
    const more = strike(f, p, t, 100, 'physical', true);
    expect(more - base).toBeCloseTo(25, 6);
  });

  it("Stoneskin's reduction is unchanged", () => {
    const sh = hero('Chaman', 60, 'dps');
    const t = dummy(60);
    const f = fightOf([sh], [t]);
    const s = named('Stoneskin', 6);
    const e = s.effects.findIndex((x) => x.kind === 'aura' && x.aura === 'damageTakenFlat');
    (f as unknown as { addAura(c: Unit, t: Unit, s: SpellDef, i: number, e: unknown, combo: number): void }).addAura(sh, sh, s, e, s.effects[e], 0);
    refresh(sh);
    expect(sh.stats.damageTakenFlat.physical).toBe(-30);
    expect(sh.stats.spellTakenFlat?.physical).toBeUndefined();
  });
});
