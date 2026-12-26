import { describe, expect, it } from 'vitest';
import { CONTENT, game, saveWith } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { buildParty, heroUnitOf } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { rezCastMs, rezCostPct, rezLineOf, rezSpellOf, riseOf } from '../../src/sim/rez.ts';
import type { Unit } from '../../src/sim/combat/types.ts';
import type { ClassId, Mate, Role } from '../../src/sim/types.ts';
import { castCostPct } from '../../src/sim/uses.ts';
import type { SpellDef } from '../../src/content/types.ts';

/* The shared rez module (#618): the line, the rank, the amounts on rising, the cast and the cost, on the real world's spells. */

const mate = (g: Game, cls: ClassId, level: number, role: Role = 'heal'): Mate => {
  const m = newMember(g, g.rng.queue, role, true);
  m.cls = cls;
  m.level = level;
  m.traits = [];
  return m;
};

const unitOf = (g: Game, m: Mate): Unit => buildParty(g, null, { mates: [m], run: true }).party[0];

const rank = (cls: ClassId, line: string, n: number): SpellDef => CONTENT.spells[CONTENT.classSpells[cls].lines.find((l) => l.line === line)!.ranks[n - 1].id];

/** A target with these pools: what riseOf reads. */
const pools = (hpMax: number, manaMax: number): Unit => ({ stats: { hpMax }, manaMax }) as unknown as Unit;

describe('the rez', () => {
  it('the line of each class that raises the fallen, none for the others', () => {
    expect(rezLineOf(CONTENT, 'Prêtre')).toBe('Resurrection');
    expect(rezLineOf(CONTENT, 'Paladin')).toBe('Redemption');
    expect(rezLineOf(CONTENT, 'Chaman')).toBe('Ancestral Spirit');
    expect(rezLineOf(CONTENT, 'Druide')).toBe('Rebirth');
    expect(rezLineOf(CONTENT, 'Mage')).toBeNull();
    expect(rezLineOf(CONTENT, 'Guerrier')).toBeNull();
  });

  it('the highest rank a partner’s level allows', () => {
    const g = game(1);
    expect(rezSpellOf(g, mate(g, 'Prêtre', 9))).toBeNull();
    expect(rezSpellOf(g, mate(g, 'Prêtre', 10))?.id).toBe(rank('Prêtre', 'Resurrection', 1).id);
    expect(rezSpellOf(g, mate(g, 'Prêtre', 60))?.id).toBe(rank('Prêtre', 'Resurrection', 5).id);
    expect(rezSpellOf(g, mate(g, 'Mage', 60, 'dps'))).toBeNull();
  });

  it('the hero raises with the rank they learned, not the one their level allows', () => {
    const first = rank('Prêtre', 'Resurrection', 1);
    const g = new Game({ content: CONTENT, seed: 1, save: saveWith({ cls: 'Prêtre', level: 60, spells: [first.id] }) });
    expect(rezSpellOf(g, meMate(g, 'heal'))?.id).toBe(first.id);
  });

  it('the rank’s fixed amounts over the target’s own pools, capped', () => {
    const one = rank('Prêtre', 'Resurrection', 1);
    const five = rank('Prêtre', 'Resurrection', 5);
    expect(riseOf(pools(400, 500), one)).toEqual({ hp: (100 * 70) / 400, mana: (100 * 135) / 500 });
    expect(riseOf(pools(5000, 4000), five)).toEqual({ hp: (100 * 750) / 5000, mana: (100 * 1000) / 4000 });
    expect(riseOf(pools(50, 60), five)).toEqual({ hp: 100, mana: 100 });
    expect(riseOf(pools(400, 0), one).mana).toBe(100);
  });

  it('a Resurrection takes its own cast, a Rebirth the one out of combat', () => {
    const g = game(1);
    const priest = unitOf(g, mate(g, 'Prêtre', 60));
    const druid = unitOf(g, mate(g, 'Druide', 60));
    const res = rank('Prêtre', 'Resurrection', 5);
    expect(rezCastMs(priest, res)).toBe(res.castMs);
    const rebirth = rank('Druide', 'Rebirth', 5);
    expect(rebirth.castMs).not.toBe(CONFIG.zone.death.rebirthCastMs);
    expect(rezCastMs(druid, rebirth)).toBe(CONFIG.zone.death.rebirthCastMs);
  });

  it('the mana it costs: a partner’s from their unit, the hero’s as their own casts', () => {
    const res = rank('Prêtre', 'Resurrection', 5);
    const g = new Game({ content: CONTENT, seed: 1, save: saveWith({ cls: 'Prêtre', level: 60, spells: null, equipment: dollOf(CONTENT, 'Prêtre', 60, 'green', 'heal') }) });
    const me = meMate(g, 'heal');
    const mine = rezCostPct(g, me, heroUnitOf(g), res);
    expect(mine).toBe(castCostPct(g, res));
    expect(mine).toBeGreaterThan(0);
    expect(mine).toBeLessThan(100);
    const other = mate(g, 'Prêtre', 60);
    const theirs = rezCostPct(g, other, unitOf(g, other), res);
    expect(theirs).toBeGreaterThan(0);
    expect(theirs).toBeLessThan(100);
  });

  it('no class that raises pays more than its pool, at any level it knows the line', () => {
    const g = game(1);
    for (const cls of ['Prêtre', 'Paladin', 'Chaman', 'Druide'] as const) {
      for (let level = 1; level <= 60; level++) {
        const m = mate(g, cls, level);
        const spell = rezSpellOf(g, m);
        if (spell) expect(rezCostPct(g, m, unitOf(g, m), spell), `${cls} ${level}`).toBeLessThan(100);
      }
    }
  });
});
