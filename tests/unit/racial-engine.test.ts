import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, mate } from './helpers/combat.ts';
import { refresh, type Unit } from '../../src/sim/combat/index.ts';
import type { SpellDef } from '../../src/content/types.ts';

/* The engine pieces the racials need: a resistance to a mechanic (Hardiness), a damage bonus against a creature type (Beast Slaying), a dispel of root and snare (Escape Artist). */

const spellWith = (pred: (s: SpellDef) => boolean): SpellDef => {
  const s = Object.values(CONTENT.spells).find(pred);
  if (!s) throw new Error('no spell');
  return s;
};
const stunSpell = spellWith((s) => s.effects.some((e) => e.kind === 'aura' && e.aura === 'stun') && (s.mech === 12 || s.effects.some((e) => e.kind === 'aura' && e.mech === 12)) && s.durationMs > 0 && !s.morph);
const rootSpell = spellWith((s) => s.effects.some((e) => e.kind === 'aura' && e.aura === 'root') && s.durationMs > 3000);
/** Lays the spell's first aura of a kind on `t` as `by` (fight.ts addAura), as a landed cast does. */
const lay = (f: unknown, by: Unit, t: Unit, spell: SpellDef, kind: string): void => {
  const idx = spell.effects.findIndex((e) => e.kind === 'aura' && e.aura === kind);
  (f as { addAura(...a: unknown[]): void }).addAura(by, t, spell, idx, spell.effects[idx], 0);
};
const strike = (f: unknown, by: Unit, to: Unit, amount: number): number => (f as { strike(...a: unknown[]): number }).strike(by, to, amount, 'physical', 0, 'hit', true, false);

describe('mechResist', () => {
  it('a 100 % resistance to stun never holds a stun, and writes a resist record; none holds it', () => {
    const foe = mate('Guerrier', 40, 'dps', 'Enemy', null, undefined, { side: 'foe' });
    const holder = mate('Guerrier', 40, 'tank', 'Holder');
    holder.base.mechResist = { 12: 100 };
    refresh(holder);
    const f = fightOf([holder], [foe]);
    for (let i = 0; i < 5; i++) lay(f, foe, holder, stunSpell, 'stun');
    expect(holder.auras.some((a) => a.kind === 'stun')).toBe(false);
    expect(f.log.some((r) => r.kind === 'resist' && r.to === holder.id && r.spell === stunSpell.id)).toBe(true);
    const bare = mate('Guerrier', 40, 'tank', 'Bare');
    const f2 = fightOf([bare], [mate('Guerrier', 40, 'dps', 'Enemy2', null, undefined, { side: 'foe' })]);
    lay(f2, f2.foes[0], bare, stunSpell, 'stun');
    expect(bare.auras.some((a) => a.kind === 'stun')).toBe(true);
  });
});

describe('damageVsType', () => {
  it('a beast-slayer deals its percent more to a beast than to a humanoid', () => {
    const u = mate('Guerrier', 40, 'dps', 'Slayer');
    u.base.damageVs = [{ mask: 1, pct: 50 }];
    refresh(u);
    const beast = dummy(40, { id: 'b' });
    const man = dummy(40, { id: 'h' });
    beast.creature = { ...beast.creature!, ctype: 1 };
    man.creature = { ...man.creature!, ctype: 7 };
    const f = fightOf([u], [beast, man]);
    const hpB = beast.hp;
    const hpH = man.hp;
    strike(f, u, beast, 1000);
    strike(f, u, man, 1000);
    expect(hpB - beast.hp).toBeCloseTo(1500, 3);
    expect(hpH - man.hp).toBeCloseTo(1000, 3);
  });
});

describe('dispel of root', () => {
  it('a dispel of the root mechanic clears a root', () => {
    const foe = mate('Guerrier', 40, 'dps', 'Enemy', null, undefined, { side: 'foe' });
    const holder = mate('Guerrier', 40, 'tank', 'Holder');
    const f = fightOf([holder], [foe]);
    lay(f, foe, holder, rootSpell, 'root');
    expect(holder.auras.some((a) => a.kind === 'root')).toBe(true);
    (f as unknown as { dispel(c: Unit, t: Unit, e: unknown): number }).dispel(holder, holder, { kind: 'dispel', target: 'self', n: 1, mechanic: 'root' });
    expect(holder.auras.some((a) => a.kind === 'root')).toBe(false);
  });
});
