import { describe, expect, it } from 'vitest';
import type { CreatureDef } from '../../src/content/types.ts';
import { creatureUnit, type Unit } from '../../src/sim/combat/index.ts';
import { modsOf } from '../../src/sim/combat/mods.ts';
import { castTime, categoryCooldownMs } from '../../src/sim/combat/spells.ts';
import { poisonEnchantOf } from '../../src/sim/poisons.ts';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, hero, mate, rankOf } from './helpers/combat.ts';
import { talentSetByName } from './helpers/talents.ts';

/*
 * The talents that reach the new class lines of the talent data (issues #125 and #137): each one is read in a fight (or in the numbers a fight reads) on the spell it improves.
 */

const held = (cls: string, picks: Record<string, number>, role: 'dps' | 'tank' | 'heal' = 'dps', id = 'hero'): Unit => {
  const u = hero(cls, 60, role, [], id, { talentSet: talentSetByName(cls, picks) });
  u.base.spellHit = 100;
  u.dirty = true;
  return u;
};
const auraOf = (u: Unit, id: number) => u.auras.find((a) => a.id === id);

describe('the warrior’s talents on Hamstring, Disarm and Berserker Rage', () => {
  it('Improved Hamstring: a chance, 5 % a rank, of a root on a Hamstring that lands', () => {
    const hamstring = rankOf('Guerrier', 'Hamstring');
    let roots = 0;
    const casts = 600;
    const w = held('Guerrier', { 'Improved Hamstring': 3 }, 'dps');
    const foe = dummy(60);
    const f = fightOf([w], [foe], 5);
    for (let i = 0; i < casts; i++) {
      w.gcdUntil = 0;
      w.pow = 100;
      w.cds.clear();
      w.catCds.clear();
      f.castNow(w, hamstring, foe);
      if (auraOf(foe, 23694)) roots++;
      foe.auras = foe.auras.filter((a) => a.id !== 23694);
      foe.dirty = true;
    }
    expect(roots / casts).toBeGreaterThan(0.1);
    expect(roots / casts).toBeLessThan(0.2);
    // (And none without the talent.)
    const plain = held('Guerrier', {}, 'dps');
    const g = fightOf([plain], [dummy(60)], 5);
    const target = g.foes[0];
    for (let i = 0; i < 100; i++) {
      plain.gcdUntil = 0;
      plain.pow = 100;
      g.castNow(plain, hamstring, target);
      expect(auraOf(target, 23694)).toBeUndefined();
    }
  });

  it('Improved Disarm: 1, 2 or 3 seconds more', () => {
    const disarm = rankOf('Guerrier', 'Disarm');
    const hold = (picks: Record<string, number>): number => {
      const w = held('Guerrier', picks, 'tank');
      w.pow = 100;
      const foe = dummy(60);
      const f = fightOf([w], [foe]);
      f.castNow(w, disarm, foe);
      return auraOf(foe, disarm.id)!.until - f.now;
    };
    expect(hold({})).toBe(10_000);
    expect(hold({ 'Improved Disarm': 3 })).toBe(13_000);
  });

  it('Improved Berserker Rage: 5 or 10 rage with the cast', () => {
    const rage = rankOf('Guerrier', 'Berserker Rage');
    const got = (picks: Record<string, number>): number => {
      const w = held('Guerrier', picks, 'dps');
      w.pow = 0;
      const f = fightOf([w], [dummy(60)]);
      f.castNow(w, rage, w);
      return w.pow;
    };
    expect(got({})).toBe(0);
    expect(got({ 'Improved Berserker Rage': 1 })).toBe(5);
    expect(got({ 'Improved Berserker Rage': 2 })).toBe(10);
  });

  it('Berserker Rage answers a fear: the warrior casts it while held, and the fear goes', () => {
    const w = hero('Guerrier', 60, 'dps', ['Berserker Rage'], 'hero');
    const priest = mate('Prêtre', 60, 'dps', 'Foe', null, [], { side: 'foe', id: 'lock' });
    priest.base.spellHit = 100;
    priest.dirty = true;
    const f = fightOf([w], [priest]);
    f.castNow(priest, rankOf('Prêtre', 'Psychic Scream'), w);
    f.advance(f.now + 4000);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === 'hero' && r.spell === rankOf('Guerrier', 'Berserker Rage').id)).toBe(true);
    expect(w.auras.some((a) => a.kind === 'fear')).toBe(false);
    expect(w.stunnedUntil).toBeLessThanOrEqual(f.now);
  });
});

describe('the paladin’s talents on Righteous Fury and Blessing of Protection', () => {
  it('Improved Righteous Fury adds to the threat of the aura, 16, 33 and 50 percent', () => {
    const fury = rankOf('Paladin', 'Righteous Fury');
    const amount = (picks: Record<string, number>): number => {
      const p = held('Paladin', picks, 'tank');
      const f = fightOf([p], [dummy(60)]);
      f.castNow(p, fury, p);
      return auraOf(p, fury.id)!.amount;
    };
    expect(amount({})).toBe(60);
    expect(amount({ 'Improved Righteous Fury': 3 })).toBeCloseTo(90, 5);
    expect(hero('Paladin', 60, 'tank', []).stats.threatMult).toBe(1);
  });

  it('Guardian’s Favor shortens the cooldown of Blessing of Protection by one or two minutes', () => {
    const bop = rankOf('Paladin', 'Blessing of Protection');
    const p = held('Paladin', {}, 'dps');
    expect(categoryCooldownMs(p, bop)).toBe(300_000);
    expect(categoryCooldownMs(held('Paladin', { "Guardian's Favor": 2 }), bop)).toBe(180_000);
    expect(categoryCooldownMs(held('Paladin', { "Guardian's Favor": 1 }), bop)).toBe(240_000);
  });
});

describe('the mage’s talents on the wards and Amplify and Dampen Magic', () => {
  it('Magic Attunement: 25 or 50 percent more points of Amplify and Dampen Magic', () => {
    const amplify = rankOf('Mage', 'Amplify Magic');
    const dampen = rankOf('Mage', 'Dampen Magic');
    const flat = (picks: Record<string, number>, spell: typeof amplify): number => {
      const m = held('Mage', picks);
      const ally = mate('Guerrier', 60, 'tank', 'Ally');
      const f = fightOf([m, ally], [dummy(60)]);
      f.castNow(m, spell, ally);
      return ally.stats.healTakenFlat ?? 0;
    };
    expect(flat({}, amplify)).toBe(150);
    expect(flat({ 'Magic Attunement': 2 }, amplify)).toBe(225);
    expect(flat({ 'Magic Attunement': 2 }, dampen)).toBe(-270);
  });

  it('Frost Warding raises the armor of the Frost Armor line by 15 or 30 percent and Improved Fire Ward leaves the Fire Ward’s absorb alone', () => {
    const frostArmor = rankOf('Mage', 'Frost Armor');
    expect(modsOf(held('Mage', { 'Frost Warding': 2 }), frostArmor).ptsPct).toBe(30);
    expect(modsOf(held('Mage', { 'Frost Warding': 2 }), rankOf('Mage', 'Frost Ward')).ptsPct).toBe(0);
    const fireWard = rankOf('Mage', 'Fire Ward');
    const amount = (picks: Record<string, number>): number => {
      const m = held('Mage', picks);
      const f = fightOf([m], [dummy(60)]);
      f.castNow(m, fireWard, m);
      return m.auras.find((a) => a.kind === 'absorb')!.amount;
    };
    expect(amount({ 'Improved Fire Ward': 2 })).toBe(amount({}));
  });

  it('Improved Mana Shield is a modifier of op 27 on the Mana Shield alone', () => {
    const u = held('Mage', { 'Improved Mana Shield': 2 });
    expect(modsOf(u, rankOf('Mage', 'Mana Shield')).multiplePct).toBe(-20);
    expect(modsOf(u, rankOf('Mage', 'Fire Ward')).multiplePct).toBe(0);
  });
});

describe('the priest’s Improved Mana Burn and the druid’s Improved Tranquility', () => {
  it('Improved Mana Burn takes 0.25 or 0.5 s off the cast', () => {
    const burn = rankOf('Prêtre', 'Mana Burn');
    expect(castTime(held('Prêtre', {}), burn)).toBe(3000);
    expect(castTime(held('Prêtre', { 'Improved Mana Burn': 2 }), burn)).toBe(2500);
  });

  it('Improved Tranquility takes half or all of the threat of the spell', () => {
    const tranq = rankOf('Druide', 'Tranquility');
    expect(modsOf(held('Druide', {}), tranq).threatPct).toBe(0);
    expect(modsOf(held('Druide', { 'Improved Tranquility': 2 }), tranq).threatPct).toBe(-100);
  });

  it('Tranquility heals the whole party over its channel', () => {
    const druid = hero('Druide', 60, 'heal', []);
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    const dps = mate('Mage', 60, 'dps', 'Dps');
    tank.hp = 0.3 * tank.stats.hpMax;
    dps.hp = 0.3 * dps.stats.hpMax;
    const f = fightOf([druid, tank, dps], [dummy(60)]);
    const before = [tank.hp, dps.hp];
    f.castNow(druid, rankOf('Druide', 'Tranquility'), druid);
    f.advance(f.now + 10_500);
    expect(tank.hp).toBeGreaterThan(before[0]);
    expect(dps.hp).toBeGreaterThan(before[1]);
  });
});

describe('the rogue’s Vile Poisons on Deadly Poison', () => {
  it('adds to the dot and the proc spell of the poison, 4 to 20 percent', () => {
    const proc = poisonEnchantOf(CONTENT, rankOf('Voleur', 'Deadly Poison'))!.proc;
    expect(modsOf(held('Voleur', { 'Vile Poisons': 5 }), proc).dotPct).toBe(20);
    expect(modsOf(held('Voleur', {}), proc).dotPct).toBe(0);
  });

  it('stacks up to five on the foe, each one adding its tick', () => {
    const e = poisonEnchantOf(CONTENT, rankOf('Voleur', 'Deadly Poison'))!;
    const rogue = mate('Voleur', 60, 'dps', 'Rogue', null, []);
    rogue.poisons = { main: e };
    const foe = dummy(60);
    const f = fightOf([rogue], [foe], 9);
    let most = 0;
    for (let t = 0; t < 40; t++) {
      f.advance(f.now + 1000);
      most = Math.max(most, auraOf(foe, e.proc.id)?.stacks ?? 0);
    }
    expect(most).toBeGreaterThanOrEqual(3);
    expect(most).toBeLessThanOrEqual(5);
  });
});

describe('the shaman’s Elemental Weapons on Flametongue Weapon', () => {
  it('raises the fire the weapon adds to each blow, 5, 10 and 15 percent', () => {
    const flametongue = rankOf('Chaman', 'Flametongue Weapon', 1);
    const dmg = (picks: Record<string, number>): number => {
      const s = held('Chaman', picks, 'dps');
      const f = fightOf([s], [dummy(60)]);
      f.castNow(s, flametongue, s);
      return s.enchant!.damagePct;
    };
    expect(dmg({})).toBe(326);
    expect(dmg({ 'Elemental Weapons': 3 })).toBeCloseTo(326 * 1.15, 3);
  });
});

describe('the warlock’s talents on the new lines', () => {
  const lock = (picks: Record<string, number>): Unit => held('Démoniste', picks);

  it('Bane takes 0.4 s a rank off Soul Fire’s cast, and Improved Drain Soul raises the chance of its trigger', () => {
    const soulFire = rankOf('Démoniste', 'Soul Fire');
    expect(castTime(lock({}), soulFire)).toBe(6000);
    expect(castTime(lock({ Bane: 5 }), soulFire)).toBe(4000);
    expect(modsOf(lock({ 'Improved Drain Soul': 2 }), rankOf('Démoniste', 'Drain Soul')).procChance).toBe(100);
    expect(modsOf(lock({}), rankOf('Démoniste', 'Drain Soul')).procChance).toBe(0);
  });

  it('a kill while draining the soul casts the trigger on the caster, with the talent’s chance', () => {
    const play = (picks: Record<string, number>, seed: number): boolean => {
      const u = lock(picks);
      const base = Object.values(CONTENT.creatures)[0];
      const c: CreatureDef = { ...base, level: [60, 60], hp: [200, 200], mana: [0, 0], armor: 0, dmg: [0, 0], ap: 0, speedMs: 2000, dmgK: 1, resist: {}, casts: [] };
      const foe = creatureUnit(CONTENT, c, 60, { id: 'foe', name: 'Foe' });
      const f = fightOf([u], [foe], seed);
      f.castNow(u, rankOf('Démoniste', 'Drain Soul'), foe);
      f.advance(f.now + 16_000);
      return f.log.some((r) => r.kind === 'gain' && r.spell === 18371);
    };
    let sure = 0;
    for (let s = 1; s <= 10; s++) if (play({ 'Improved Drain Soul': 2 }, s)) sure++;
    expect(sure).toBe(10);
    for (let s = 1; s <= 10; s++) expect(play({}, s)).toBe(false);
  });

  it('Improved Health Funnel raises what the pet gains, 10 or 20 percent, and the caster pays the same', () => {
    const funnel = rankOf('Démoniste', 'Health Funnel');
    const run = (picks: Record<string, number>): { gained: number; paid: number } => {
      const u = lock(picks);
      const pet = mate('Guerrier', 60, 'tank', 'Pet', null, [], { id: 'pet' });
      pet.owner = u.id;
      pet.kind = 'pet';
      pet.hp = 1;
      const f = fightOf([u, pet], [dummy(60)]);
      const hp = u.hp;
      f.castNow(u, funnel, pet);
      f.advance(f.now + 3500);
      return { gained: pet.hp - 1, paid: hp - u.hp };
    };
    const base = run({});
    const better = run({ 'Improved Health Funnel': 2 });
    expect(base.paid).toBeGreaterThan(0);
    expect(base.gained).toBeGreaterThan(0);
    expect(better.gained / base.gained).toBeCloseTo(1.2, 1);
    expect(better.paid / base.paid).toBeCloseTo(1.2, 1);
  });

  it('Improved Firestone raises the Firestone Attack’s damage, and Improved Spellstone the Spellstone’s absorb', () => {
    const attack = CONTENT.spells[17933];
    expect(modsOf(lock({ 'Improved Firestone': 2 }), attack).dmgPct).toBe(0);
    expect(modsOf(lock({ 'Improved Firestone': 2 }), attack).ptsPct).toBe(30);
    const stone = CONTENT.spells[128];
    expect(modsOf(lock({ 'Improved Spellstone': 2 }), stone).ptsPct).toBe(30);
    const u = lock({ 'Improved Spellstone': 2 });
    const f = fightOf([u], [dummy(60)]);
    f.castNow(u, stone, u);
    // (Cast by hand here: the engine reads the points through the caster's modifiers.)
    expect(u.auras.find((a) => a.id === 128 && a.kind === 'absorb')?.amount).toBe(520);
  });
});
