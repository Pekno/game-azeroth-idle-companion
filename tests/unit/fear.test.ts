import { describe, expect, it } from 'vitest';
import type { CreatureDef, SpellDef } from '../../src/content/types.ts';
import { conditionOf, creatureUnit, focusFoe, pickTarget, type Resolved, type Unit } from '../../src/sim/combat/index.ts';
import { creatureNamed, fightOf, hero, mate, rankOf } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The `fear` condition (#139): Fear goes to the strongest foe that is not the focus, with two foes or more, no tank in the caster's
 * group and no Fear of its own up. Fear is not in the world before the import: the spell here is a synthetic one, an aura of fear on a foe.
 */

const L = 30;
const TIGER = creatureNamed('Young Stranglethorn Tiger');
const PANTHER = creatureNamed('Young Panther');
const foe = (id: string, c: CreatureDef = TIGER, o: Partial<CreatureDef> = {}): Unit => creatureUnit(CONTENT, { ...c, dmg: [10, 12], ...o }, L, { id });
const FEAR: SpellDef = {
  ...rankOf('Démoniste', 'Shadow Bolt'), id: 9_900_001, name: 'Fear', line: 'Fear', durationMs: 10_000,
  effects: [{ kind: 'aura', aura: 'fear', target: 'enemy', min: 0, max: 0, perLevel: 0, mech: 5 }],
};
const entry: Resolved = { line: 'Fear', spell: FEAR, cond: conditionOf(FEAR) };
const lock = (id = 'lock'): Unit => hero('Démoniste', L, 'dps', ['Shadow Bolt'], id);
const aim = (u: Unit): Unit | null => (u.rotation = [entry], null);

describe('the fear condition', () => {
  it('is given to Fear alone: not to Death Coil (it has damage), nor to Psychic Scream (an area)', () => {
    expect(entry.cond).toBe('fear');
    expect(conditionOf(rankOf('Démoniste', 'Death Coil'))).not.toBe('fear');
    expect(conditionOf(rankOf('Prêtre', 'Psychic Scream'))).not.toBe('fear');
  });

  it('has no target with a single monster, and none with a tank in the group', () => {
    const w = lock();
    aim(w);
    expect(pickTarget(w, entry, fightOf([w], [foe('a')]))).toBeNull();
    const tank = mate('Guerrier', L, 'tank', 'Tank');
    expect(pickTarget(w, entry, fightOf([w, tank], [foe('a'), foe('b')]))).toBeNull();
  });

  it('goes to the strongest monster that is not the focus', () => {
    const w = lock();
    aim(w);
    const a = foe('a');
    const b = foe('b', PANTHER, { hp: [5000, 5000] });
    const c = foe('c', TIGER, { hp: [100, 100] });
    const f = fightOf([w], [a, b, c]);
    const t = pickTarget(w, entry, f);
    const others = [a, b, c].filter((x) => x !== focusFoe(f));
    expect(t).toBe(others.reduce((x, y) => (y.stats.hpMax > x.stats.hpMax ? y : x)));
    expect(t).not.toBe(focusFoe(f));
  });

  it('skips a monster already feared, one immune to fear, and cannot be cast twice', () => {
    const w = lock();
    aim(w);
    const a = foe('a');
    const b = foe('b', PANTHER);
    const c = foe('c', PANTHER, { mechImmune: 1 << 4 });
    const f = fightOf([w], [a, b, c]);
    expect(pickTarget(w, entry, f)).toBe(b);
    b.auras.push({ kind: 'fear', spell: FEAR, by: w.id, until: f.now + 10_000 } as never);
    expect(pickTarget(w, entry, f)).toBeNull();
  });

  it('an enemy-player warlock picks among the party players', () => {
    const w = mate('Démoniste', L, 'dps', 'Foe', null, ['Shadow Bolt'], { side: 'foe' });
    w.rotation = [entry];
    const p1 = hero('Mage', L, 'dps', ['Frostbolt'], 'p1');
    const p2 = mate('Mage', L, 'dps', 'Mate', null, ['Frostbolt']);
    const f = fightOf([p1, p2], [w, foe('x')]);
    const t = pickTarget(w, entry, f);
    expect(t === p1 || t === p2).toBe(true);
  });
});
