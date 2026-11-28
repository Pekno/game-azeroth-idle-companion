import { describe, expect, it } from 'vitest';
import { beastId } from '../../src/sim/pet.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Rng } from '../../src/sim/rng.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { mindHold, newFight, petRotation, petUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONTENT, game } from './helpers/content.ts';
import { RACE_OF, dummy, fightOf, mate } from './helpers/combat.ts';

/*
 * A damage dealer minds its threat (threat.ts mindHold, CONFIG.combat.threat.mind): it waits for the tank before its first blow, then keeps
 * under a share of the tank's threat on the foe, both set by its Maitrise; a pet minds with its owner's. Never in PvP, on the dummy, for a
 * tank or a healer, or with no tank beside it.
 */

const M = CONFIG.combat.threat.mind;
const LEVEL = 30;

/** A boss-like foe: a mountain of life, a real blow every two seconds. */
const boss = (): Unit => dummy(LEVEL, { hp: 1e8, dmg: [60, 90], id: 'boss' });

/** A tank warrior and a mage of the given Maitrise (undefined: none, a unit that never minds). */
// (The tank's name draws its gear: a tank whose threat the 0.3 below keeps under the mage's, as the rules ask; Pawn's sum moved the draw of the old name.)
function group(mastery: number | undefined, seed = 1, o: { minding?: boolean; noTank?: boolean } = {}) {
  const tank = mate('Guerrier', LEVEL, o.noTank ? 'dps' : 'tank', 'Bouclier', null, undefined, { id: 'tank' });
  const mage = mate('Mage', LEVEL, 'dps', 'Mage', null, undefined, { id: 'mage' });
  mage.mastery = mastery;
  // (A tank who makes little threat, so the mage gets near the cap and the rule shows: the stance's multiplier, the flat Sunders stay.)
  tank.base.threatMult = tank.stats.threatMult = 0.3;
  const foe = boss();
  const f = newFight({ content: CONTENT, rng: new Rng(seed), party: [tank, mage], foes: [foe], log: true, logMax: 1_000_000, ...(o.minding === false ? { minding: false } : {}) });
  return { tank, mage, foe, f };
}

const BLOWS = new Set(['hit', 'crit', 'miss', 'dodge', 'parry', 'block', 'glance', 'crush', 'resist', 'periodic']);

/** When a unit first struck (a blow, a spell, a tick; not a buff) in the log, ms; Infinity when it did not. */
const firstAct = (f: Fight, id: string): number => f.log.find((r) => r.by === id && BLOWS.has(r.kind))?.t ?? Infinity;

describe('the opening wait', () => {
  it('holds a damage dealer for its Maitrise’s time with a tank beside it: longer for a better player', () => {
    const low = group(0);
    low.f.run(6000);
    const high = group(100);
    high.f.run(6000);
    expect(firstAct(high.f, 'mage')).toBeGreaterThanOrEqual(M.openMs[1]);
    expect(firstAct(low.f, 'mage')).toBeGreaterThanOrEqual(M.openMs[0]);
    expect(firstAct(low.f, 'mage')).toBeLessThan(M.openMs[1]);
  });

  it('is a pure function of Maitrise: the same wait whatever the seed', () => {
    const t = [1, 2, 3].map((s) => { const g = group(50, s); return mindHold(g.mage, g.foe, g.f); });
    expect(new Set(t).size).toBe(1);
    expect(t[0]).toBeCloseTo((M.openMs[0] + M.openMs[1]) / 2, 6);
  });

  it('is not there with no tank, for a unit with no Maitrise, on the dummy’s and the players’ fights (minding off)', () => {
    for (const g of [group(100, 1, { noTank: true }), group(undefined), group(100, 1, { minding: false })]) {
      g.f.run(1500);
      expect(firstAct(g.f, 'mage')).toBeLessThan(M.openMs[0] + 600);
    }
  });

  it('is not there against an enemy player', () => {
    const tank = mate('Guerrier', LEVEL, 'tank', 'Tank', null, undefined, { id: 'tank' });
    const mage = mate('Mage', LEVEL, 'dps', 'Mage', null, undefined, { id: 'mage' });
    mage.mastery = 100;
    const foe = mate('Guerrier', LEVEL, 'tank', 'Ennemi', null, undefined, { side: 'foe', id: 'ennemi' });
    const f = fightOf([tank, mage], [foe]);
    expect(mindHold(mage, foe, f)).toBe(f.now);
  });

  it('never holds a tank or a healer', () => {
    const g = group(100);
    const heal = mate('Prêtre', LEVEL, 'heal', 'Soigneur', null, undefined, { id: 'heal' });
    heal.mastery = 100;
    g.tank.mastery = 100;
    expect(mindHold(g.tank, g.foe, g.f)).toBe(g.f.now);
    expect(mindHold(heal, g.foe, g.f)).toBe(g.f.now);
  });

  it('gives a foe that joins later its own wait', () => {
    const g = group(100);
    g.f.run(8000);
    const late = dummy(LEVEL, { hp: 1e8, dmg: [60, 90], id: 'late' });
    g.f.addFoe(late);
    expect(mindHold(g.mage, late, g.f)).toBeCloseTo(g.f.now + M.openMs[1], 6);
  });
});

describe('the cap', () => {
  const sample = (g: ReturnType<typeof group>, to: number, step = 250, from = 0): { ratio: number; pulled: boolean } => {
    let ratio = 0;
    let pulled = false;
    for (let t = step; t <= to && !g.f.over; t += step) {
      g.f.run(t);
      const tt = g.foe.threat.get('tank') ?? 0;
      if (tt > 0 && t >= from) ratio = Math.max(ratio, (g.foe.threat.get('mage') ?? 0) / tt);
      if (g.foe.target === 'mage') pulled = true;
    }
    return { ratio, pulled };
  };

  it('holds a good player’s threat near the cap, under what a worse player reaches', () => {
    const good = sample(group(100), 30000, 250, 6000);
    const free = sample(group(undefined), 30000, 250, 6000);
    expect(good.ratio).toBeLessThan(free.ratio);
    expect(good.ratio).toBeLessThan(M.cap.ranged[0]);
  });

  it('lets a poor player pull the boss more often than a good one, over seeds', () => {
    let low = 0;
    let high = 0;
    for (let s = 1; s <= 12; s++) {
      const a = sample(group(0, s), 30000); const b = sample(group(100, s), 30000); if (a.pulled) low++; if (b.pulled) high++;
    }
    expect(low).toBeGreaterThan(high);
    expect(high).toBeLessThanOrEqual(2);
  });

  it('does not apply when the tank holds no threat on the foe (no deadlock)', () => {
    const g = group(100);
    g.f.run(M.openMs[1] + 100);
    g.foe.threat.set('mage', 1e6);
    g.foe.threat.delete('tank');
    expect(mindHold(g.mage, g.foe, g.f)).toBe(g.f.now);
    g.foe.threat.set('tank', 1);
    expect(mindHold(g.mage, g.foe, g.f)).toBe(g.f.now + M.pollMs);
  });
});

describe('a damage pet', () => {
  it('minds with its owner’s Maitrise, and compares with the tank’s threat', () => {
    const h = heroUnitOf(game(1, { cls: 'Chasseur', race: RACE_OF.Chasseur, level: LEVEL }));
    h.mastery = 100;
    const c = beastId(CONTENT, RACE_OF.Chasseur)!;
    const pet = petUnit(CONTENT, h, c, LEVEL, undefined, petRotation(CONTENT, c, LEVEL));
    pet.role = 'dps';
    const tank = mate('Guerrier', LEVEL, 'tank', 'Tank', null, undefined, { id: 'tank' });
    const foe = boss();
    const f = newFight({ content: CONTENT, rng: new Rng(1), party: [h, pet, tank], foes: [foe], log: true, logMax: 1_000_000 });
    expect(mindHold(pet, foe, f)).toBeCloseTo(M.openMs[1], 6);
    f.run(6000);
    expect(firstAct(f, pet.id)).toBeGreaterThanOrEqual(M.openMs[1]);
    // A tank pet is never held.
    pet.role = 'tank';
    expect(mindHold(pet, foe, f)).toBe(f.now);
  });
});

describe('a tank pet', () => {
  const lone = (rank: 'normal' | 'elite') => {
    const h = heroUnitOf(game(1, { cls: 'Chasseur', race: RACE_OF.Chasseur, level: LEVEL }));
    h.mastery = 100;
    const c = beastId(CONTENT, RACE_OF.Chasseur)!;
    const pet = petUnit(CONTENT, h, c, LEVEL, undefined, petRotation(CONTENT, c, LEVEL));
    pet.role = 'tank';
    const foe = boss();
    foe.creature = { ...foe.creature!, rank };
    return { h, foe, f: newFight({ content: CONTENT, rng: new Rng(1), party: [h, pet], foes: [foe], log: false }) };
  };

  it('is the tank a damage dealer minds only against an elite or a rare (mind.tankPetsVs): a lone hunter is not held for his pet against a normal monster', () => {
    const n = lone('normal');
    expect(mindHold(n.h, n.foe, n.f)).toBe(n.f.now);
    const e = lone('elite');
    expect(mindHold(e.h, e.foe, e.f)).toBe(M.openMs[1]);
  });
});

describe('the cap has a melee band and a ranged band', () => {
  it('a mage keeps under a share of the tank threat scaled from the 130 % a foe turns at range, a warrior from the 110 % of melee', () => {
    expect(M.cap.ranged[0] / CONFIG.combat.threat.switchAtRange).toBeCloseTo(M.cap.melee[0] / CONFIG.combat.threat.switchAt, 1);
    expect(M.cap.ranged[1] / CONFIG.combat.threat.switchAtRange).toBeCloseTo(M.cap.melee[1] / CONFIG.combat.threat.switchAt, 1);
    // A pro at the cap is held, a mage at the same threat as the melee band's cap is not (his band is higher); the warrior is held at the melee band.
    const g = group(100);
    g.f.run(M.openMs[1] + 100);
    const warrior = mate('Guerrier', LEVEL, 'dps', 'Fureur', null, undefined, { id: 'war' });
    warrior.mastery = 100;
    g.f.addParty(warrior);
    g.foe.target = 'tank';
    g.foe.threat.set('tank', 1000);
    g.foe.threat.set('mage', 1000 * (M.cap.melee[1] + 0.05));
    g.foe.threat.set('war', 1000 * (M.cap.melee[1] + 0.05));
    expect(mindHold(g.mage, g.foe, g.f)).toBe(g.f.now);
    expect(mindHold(warrior, g.foe, g.f)).toBe(g.f.now + M.pollMs);
    g.foe.threat.set('mage', 1000 * (M.cap.ranged[1] + 0.05));
    expect(mindHold(g.mage, g.foe, g.f)).toBe(g.f.now + M.pollMs);
  });
});

describe('the cap guards the tank’s own foe', () => {
  it('does not hold for a foe that is on someone else', () => {
    const g = group(100);
    g.f.run(M.openMs[1] + 100);
    g.foe.threat.set('tank', 100);
    g.foe.threat.set('mage', 1e6);
    g.foe.target = 'tank';
    expect(mindHold(g.mage, g.foe, g.f)).toBe(g.f.now + M.pollMs);
    g.foe.target = 'mage';
    expect(mindHold(g.mage, g.foe, g.f)).toBe(g.f.now);
    g.foe.target = null;
    expect(mindHold(g.mage, g.foe, g.f)).toBe(g.f.now);
  });
});

describe('the tank’s threat filler', () => {
  it('a tank warrior with rage to spare casts Sunder Armor again over its five stacks, each cast adding its flat threat', () => {
    const g = group(undefined);
    const sunders = (): number => g.f.log.filter((r) => r.by === 'tank' && r.kind === 'cast' && CONTENT.spells[r.spell]?.name === 'Sunder Armor').length;
    g.f.run(12000);
    const stacked = sunders();
    const threat = g.foe.threat.get('tank') ?? 0;
    for (let t = 12500; t <= 20000; t += 500) { g.tank.pow = 100; g.f.run(t); }
    expect(sunders()).toBeGreaterThan(Math.max(stacked, 5) + 2);
    expect(g.foe.threat.get('tank') ?? 0).toBeGreaterThan(threat + 200);
  });
});
