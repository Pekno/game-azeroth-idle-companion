import { describe, expect, it } from 'vitest';
import { coefficient, pointsRange, refresh, spellPreview, type Unit } from '../../src/sim/combat/index.ts';
import { pctMult } from '../../src/sim/combat/damage.ts';
import { castTime } from '../../src/sim/combat/spells.ts';
import { describe as describeSpell } from '../../src/ui/spell-text.ts';
import { hero, rankOf } from './helpers/combat.ts';

/*
 * The tooltip's numbers (sim/combat/preview.ts): a spell through a unit's stats with no roll, against the engine's own
 * terms (Fireball rank 12's 596-760, the weapon's range, a dot's ticks, a heal's power share).
 */

function setBase(u: Unit, patch: Partial<Unit['base']>): void {
  Object.assign(u.base, patch);
  u.dirty = true;
  refresh(u);
}

describe('the spell preview', () => {
  it('Fireball rank 12 at a 60’s stats: 596-760 plus the coefficient of its spell power', () => {
    const fb = rankOf('Mage', 'Fireball');
    const mage = hero('Mage', 60);
    setBase(mage, { sp: 0, spellCrit: 12 });
    const bare = spellPreview(mage, fb);
    const e = fb.effects[0];
    if (e.kind !== 'damage') throw new Error('not a damage effect');
    const [lo, hi] = pointsRange(e, fb, 60);
    expect([lo, hi]).toEqual([596, 760]);
    const k = pctMult(mage.stats.damageDone, 'fire');
    expect(bare.effects[0]).toMatchObject({ kind: 'damage', school: 'fire', periodic: false, min: Math.round(596 * k), max: Math.round(760 * k) });
    expect(bare.crit).toBe(mage.stats.spellCrit);
    expect(bare.castMs).toBe(Math.round(castTime(mage, fb)));
    expect(bare.cost).toBeGreaterThan(0);
    setBase(mage, { sp: 100 });
    const withSp = spellPreview(mage, fb);
    const add = 100 * coefficient(fb, e, false) * k;
    expect(withSp.effects[0].min - bare.effects[0].min).toBeCloseTo(add, 0);
    expect(withSp.effects[0].max - bare.effects[0].max).toBeCloseTo(add, 0);
  });

  it('a weapon blow: the weapon’s range plus attack power over 14 at its speed, then its share of the weapon', () => {
    const w = hero('Guerrier', 60, 'dps', []);
    setBase(w, { mainHand: { min: 80, max: 150, speedMs: 2700 }, ap: 1400 });
    const ms = rankOf('Guerrier', 'Heroic Strike');
    const wp = ms.effects.find((x) => x.kind === 'weapon');
    if (!wp || wp.kind !== 'weapon') throw new Error('no weapon effect');
    const p = spellPreview(w, ms).effects.find((x) => x.kind === 'weapon')!;
    const speed = wp.normalized ? 2.4 : 2.7;
    const k = w.swingK * pctMult(w.stats.damageDone, 'physical');
    expect(p.min).toBe(Math.round(((80 + (1400 / 14) * speed) * k * (wp.pct ?? 100)) / 100 + (wp.flat ?? 0)));
    expect(p.max).toBeGreaterThan(p.min);
    expect(p.school).toBe('physical');
  });

  it('a dot: the points of one tick, the ticks over its duration and the total', () => {
    const corruption = rankOf('Démoniste', 'Corruption');
    const wl = hero('Démoniste', 60);
    const p = spellPreview(wl, corruption).effects.find((x) => x.periodic)!;
    expect(p.kind).toBe('damage');
    expect(p.ticks).toBeGreaterThan(1);
    expect(p.totalMin).toBe(p.min * p.ticks!);
    expect(p.totalMax).toBe(p.max * p.ticks!);
    const dot = corruption.effects.find((x) => x.kind === 'aura' && x.aura === 'dot');
    if (!dot || dot.kind !== 'aura') throw new Error('no dot');
    expect(p.ticks).toBe(Math.floor(corruption.durationMs / (dot.periodMs ?? 1)));
  });

  it('a heal: its points plus the healing power’s share', () => {
    const gh = rankOf('Prêtre', 'Greater Heal');
    const pr = hero('Prêtre', 60, 'heal');
    setBase(pr, { healing: 0 });
    const bare = spellPreview(pr, gh).effects[0];
    setBase(pr, { healing: 200 });
    const more = spellPreview(pr, gh).effects[0];
    expect(bare.kind).toBe('heal');
    expect(more.min).toBeGreaterThan(bare.min);
    const e = gh.effects.find((x) => x.kind === 'heal')!;
    expect(more.min - bare.min).toBeCloseTo(200 * coefficient(gh, e, false), 0);
  });

  it('an absorb: its points at the level plus the healing power’s share, said once in the tooltip and with no crit (issue #160)', () => {
    const pws = rankOf('Prêtre', 'Power Word: Shield', 1);
    const pr = hero('Prêtre', 10, 'heal');
    setBase(pr, { healing: 0 });
    // 44 at its level 6, 0.8 a level to 10.
    expect(spellPreview(pr, pws).effects.find((x) => x.kind === 'absorb')).toMatchObject({ kind: 'absorb', min: 47, max: 47, periodic: false });
    setBase(pr, { healing: 100 });
    const p = spellPreview(pr, pws);
    expect(p.effects.find((x) => x.kind === 'absorb')).toMatchObject({ min: 57, max: 57 });
    const lines = describeSpell(pws, p);
    expect(lines.filter((l) => l.startsWith('Absorbe'))).toEqual(['Absorbe 57 points de dégâts. Dure 30 s.']);
  });

  it('Mana Shield: half the spell power of its school, and the mana each point costs', () => {
    const ms = rankOf('Mage', 'Mana Shield', 1);
    const mage = hero('Mage', 20);
    setBase(mage, { sp: 0 });
    expect(spellPreview(mage, ms).effects.find((x) => x.kind === 'absorb')).toMatchObject({ min: 120, max: 120 });
    setBase(mage, { sp: 100 });
    const p = spellPreview(mage, ms);
    expect(p.effects.find((x) => x.kind === 'absorb')).toMatchObject({ min: 170, max: 170 });
    expect(describeSpell(ms, p)).toContain('Absorbe 170 points de dégâts physiques, au prix de 2 points de mana par point de dégâts absorbé. Dure 60 s.');
  });
});
