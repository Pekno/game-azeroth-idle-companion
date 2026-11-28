import { describe, expect, it } from 'vitest';
import type { CreatureDef } from '../../src/content/types.ts';
import { creatureUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONTENT } from './helpers/content.ts';
import { fightOf, hero, rankOf } from './helpers/combat.ts';

/*
 * creature_immunities (Type 0 an effect, Type 1 an aura): Ossirian the Unscarred is immune to ATTACK_ME (114) and MOD_TAUNT (11), so a tank's Taunt does
 * nothing to him, while a creature with neither takes it.
 */

const TAUNT = rankOf('Guerrier', 'Taunt');
const ossirian = (): CreatureDef => ({ ...CONTENT.creatures['npc:15339'], hp: [1e8, 1e8] });
const records = (f: Fight, kind: string, to: string) => f.log.filter((r) => r.kind === kind && r.to === to);

/** A warrior tank Taunts `foe`, which is on `other`; returns the fight. */
function taunt(foe: Unit): { f: Fight; tank: Unit; other: Unit } {
  const tank = hero('Guerrier', 60, 'tank', []);
  const other = hero('Mage', 60, 'dps', []);
  const f = fightOf([tank, other], [foe], 5);
  foe.target = other.id;
  tank.mana = tank.manaMax;
  tank.pow = tank.powMax;
  f.castNow(tank, TAUNT, foe);
  f.advance(f.now + 1500);
  return { f, tank, other };
}

describe('creature_immunities', () => {
  it('the world gives Ossirian the effect and aura immunities of the dump', () => {
    expect(ossirian().effectImmune).toEqual([114]);
    expect(ossirian().auraImmune).toEqual([11]);
    expect(Object.values(CONTENT.creatures).filter((c) => c.auraImmune?.includes(216))).toEqual([]);
  });

  it("a tank's Taunt on Ossirian does nothing: no taunt aura, the foe keeps its target", () => {
    const foe = creatureUnit(CONTENT, ossirian(), 60, { id: 'foe' });
    const { f, other } = taunt(foe);
    expect(records(f, 'immune', foe.id).length).toBeGreaterThan(0);
    expect(foe.target).toBe(other.id);
    expect(foe.auras.some((a) => a.kind === 'taunt')).toBe(false);
  });

  it('the same Taunt lands on a creature with no such immunity, and on Ossirian once the immunities are taken off', () => {
    const plain = creatureUnit(CONTENT, { ...ossirian(), effectImmune: undefined, auraImmune: undefined }, 60, { id: 'foe' });
    const { f, tank } = taunt(plain);
    expect(records(f, 'immune', plain.id).length).toBe(0);
    expect(plain.target === tank.id || plain.auras.some((a) => a.kind === 'taunt')).toBe(true);
  });
});
