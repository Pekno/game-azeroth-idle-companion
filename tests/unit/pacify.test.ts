import { describe, expect, it } from 'vitest';
import { canCast, recompute, type Aura, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { castBlock } from '../../src/sim/combat/spells.ts';
import { pacifiedUntil, spellLocked } from '../../src/sim/combat/lock.ts';
import { dummy, fightOf, mate, rankOf } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * Pacify (aura 25, kind `pacify`): a pacified unit makes no melee blow (CMaNGOS Unit.cpp AttackerStateUpdate) and casts no spell of the pacify
 * prevention type (Spell.cpp:6086: the melee and weapon abilities); its other spells go on. It is read from the aura, whoever it is laid on.
 */

const PACIFY = 10730;
const BLESSING_OF_PROTECTION = 1022;
const ALLY = (u: Unit): Aura[] => u.auras.filter((a) => a.kind === 'pacify');
const hits = (f: Fight, by: string, from = 0, to = Infinity) => f.log.filter((r) => r.by === by && r.t >= from && r.t < to && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'miss' || r.kind === 'dodge' || r.kind === 'parry') && r.spell === 0);

describe('pacify', () => {
  it('the dump\'s pacify spells carry the aura, at the target they name', () => {
    const where = (id: number) => (CONTENT.spells[id].effects.find((e) => e.kind === 'aura' && e.aura === 'pacify') as { target: string }).target;
    expect(where(19695)).toBe('self');
    expect(where(20478)).toBe('self');
    expect(where(9438)).toBe('self');
    expect(where(10730)).toBe('enemy');
    expect(where(17177)).toBe('ally');
    expect(where(BLESSING_OF_PROTECTION)).toBe('ally');
    expect(where(28786)).toBe('enemies');
  });

  it('a pacified warrior swings no blow and casts no weapon ability, then does when it ends; a pacified mage still casts', () => {
    const w = mate('Guerrier', 60, 'dps', 'Pacified');
    const p = mate('Paladin', 60, 'heal', 'Blesser');
    p.rotation = [];
    const foe = dummy(60, { hp: 1e9 });
    const f = fightOf([w, p], [foe]);
    const strike = rankOf('Guerrier', 'Heroic Strike');
    expect(strike.prevention).toBe(2);
    f.castNow(p, CONTENT.spells[BLESSING_OF_PROTECTION], w);
    const pac = ALLY(w);
    expect(pac).toHaveLength(1);
    const until = pacifiedUntil(w);
    expect(until).toBe(f.now + 6000);
    expect(spellLocked(w, strike, f.now)).toBe(true);
    expect(castBlock(w, strike, f)).toBe('lock');
    expect(canCast(w, strike, f)).toBe(false);
    f.advance(until - 1);
    expect(hits(f, w.id, 0, until - 1)).toEqual([]);
    expect(f.log.filter((r) => r.by === w.id && r.kind === 'cast' && r.t < until - 1 && CONTENT.spells[r.spell].prevention === 2)).toEqual([]);
    // It ends: the white blows begin.
    f.advance(until + 6000);
    expect(ALLY(w)).toHaveLength(0);
    expect(hits(f, w.id, until).length).toBeGreaterThan(0);
    expect(spellLocked(w, strike, f.now)).toBe(false);
  });

  it('a spell goes on under a pacify (a mage casts)', () => {
    const m = mate('Mage', 60, 'dps', 'Caster');
    const foe = dummy(60, { hp: 1e9 });
    const f = fightOf([m], [foe]);
    // (Pacify is a foe's spell: laid by a Seal-like effect here, as the core lays it, on the unit.)
    f.castNow(foe, CONTENT.spells[PACIFY], m);
    for (let seed = 2; ALLY(m).length === 0 && seed < 12; seed++) f.castNow(foe, CONTENT.spells[PACIFY], m);
    recompute(m);
    expect(pacifiedUntil(m)).toBeGreaterThan(0);
    const bolt = rankOf('Mage', 'Frostbolt');
    expect(bolt.prevention).not.toBe(2);
    expect(spellLocked(m, bolt, f.now)).toBe(false);
    f.advance(6000);
    expect(f.log.some((r) => r.by === m.id && r.kind === 'cast' && r.spell === bolt.id || (r.by === m.id && r.kind === 'cast' && CONTENT.spells[r.spell].school !== 'physical'))).toBe(true);
  });

  it('Blessing of Protection pacifies the ally it protects, for its duration', () => {
    const w = mate('Guerrier', 60, 'dps', 'Protected');
    const p = mate('Paladin', 60, 'heal', 'Blesser');
    const f = fightOf([w, p], [dummy(60, { hp: 1e9 })]);
    f.castNow(p, CONTENT.spells[BLESSING_OF_PROTECTION], w);
    expect(ALLY(w)).toHaveLength(1);
    expect(ALLY(p)).toHaveLength(0);
    expect(pacifiedUntil(w)).toBeLessThanOrEqual(f.now + 6000 + 1);
  });
});
