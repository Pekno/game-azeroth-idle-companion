import { describe, expect, it } from 'vitest';
import { creatureUnit, highestKnown, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { morphOf } from '../../src/sim/combat/auras.ts';
import { diminish, drCategoryOf, isPvp } from '../../src/sim/combat/diminishing.ts';
import { creatureNamed, fightOf, hero, mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';

/* Diminishing returns (#11): a player's Polymorph on another player is capped at 15 s and shortened by each landing, once per cast. */

const L = 30;
const POLY = highestKnown(CONTENT, 'Mage', 'Polymorph', null, L)!;
const TIGER = creatureNamed('Young Stranglethorn Tiger');

const lay = (f: Fight, by: Unit, to: Unit): void => {
  f.layAuras(by, POLY, to);
};
/** The seconds the sheep on `u` has left, 0 with none. */
const left = (f: Fight, u: Unit): number => {
  const a = u.auras.find((x) => x.kind === 'stun' && x.spell.morph);
  return a ? (a.until - f.now) / 1000 : 0;
};
const setup = (): { f: Fight; m: Unit; p: Unit } => {
  const m = hero('Mage', L, 'dps', ['Polymorph'], 'm');
  const p = mate('Guerrier', L, 'dps', 'Gank', null, undefined, { side: 'foe', id: 'p1' });
  const other = mate('Guerrier', L, 'dps', 'Autre', null, undefined, { side: 'foe', id: 'p2' });
  return { f: fightOf([m], [p, other], 1), m, p };
};

describe('diminishing returns: Polymorph', () => {
  it('is registered for Polymorph alone', () => {
    expect(drCategoryOf(POLY)).toBe('polymorph');
    const stun = Object.values(CONTENT.spells).find((s) => !s.morph && s.effects.some((e) => e.kind === 'aura' && e.aura === 'stun'))!;
    expect(drCategoryOf(stun)).toBeNull();
  });

  it('a player on a player of the other side only', () => {
    const { m, p } = setup();
    const c = creatureUnit(CONTENT, { ...TIGER, dmg: [10, 12] }, L, { id: 'c' });
    expect(isPvp(m, p)).toBe(true);
    expect(isPvp(p, m)).toBe(true);
    expect(isPvp(c, m)).toBe(false);
    expect(isPvp(m, c)).toBe(false);
    expect(isPvp(m, hero('Mage', L, 'dps', ['Polymorph'], 'm2'))).toBe(false);
  });

  it('lasts 15 s on an enemy player, then 7.5, 3.75, then it is immune; one count per cast', () => {
    const { f, m, p } = setup();
    const got: number[] = [];
    for (let i = 0; i < 4; i++) {
      lay(f, m, p);
      got.push(left(f, p));
      expect(p.auras.filter((a) => a.spell.morph && a.kind === 'stun').length).toBeLessThanOrEqual(1);
      for (const a of [...p.auras]) if (a.spell.morph) (f as unknown as { endAura: (...x: unknown[]) => void }).endAura(p, a);
    }
    expect(got).toEqual([15, 7.5, 3.75, 0]);
    expect(morphOf(p)).toBeNull();
    expect(f.log.some((r) => r.kind === 'immune' && r.to === p.id && r.spell === POLY.id)).toBe(true);
  });

  it('is back to full after 15 s without one', () => {
    const { f, m, p } = setup();
    lay(f, m, p);
    for (const a of [...p.auras]) if (a.spell.morph) (f as unknown as { endAura: (...x: unknown[]) => void }).endAura(p, a);
    expect(diminish(p, 'polymorph', 50000, f.now + 14000, 'x')).toBe(7500);
    expect(diminish(p, 'polymorph', 50000, f.now + 40000, 'y')).toBe(15000);
  });

  it('a creature\'s Polymorph on the hero and a mage\'s on a creature keep the spell\'s own duration', () => {
    const m = hero('Mage', L, 'dps', ['Polymorph'], 'm');
    const c = creatureUnit(CONTENT, { ...TIGER, dmg: [10, 12] }, L, { id: 'c' });
    const f = fightOf([m], [c], 1);
    lay(f, m, c);
    const own = left(f, c);
    expect(own).toBeGreaterThan(15);
    const h = hero('Guerrier', L, 'tank', undefined, 'h');
    const f2 = fightOf([h], [c], 1);
    lay(f2, c, h);
    expect(left(f2, h)).toBeGreaterThan(15);
  });
});
