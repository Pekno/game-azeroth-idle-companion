import { describe, expect, it } from 'vitest';
import {
  closed, closesAt, creatureUnit, focusTick, refresh, fightCost, manaTick, meleeHunter, petRotation, petUnit, retarget, unitDps, walkInMs, type Fight, type Unit,
} from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, hero, mate, plainCreature } from './helpers/combat.ts';

/*
 * The pets' own rotation (a demon's lines from the dump, at the owner's level), their mana, who the monster goes for, and the
 * hunter's dead zone (range.ts): a monster that has walked into it (walkInMs) puts him in melee.
 */

/** How long `f` takes to walk into the hunter's dead zone. */
const deadZoneMs = (f: Unit, h: Unit): number => walkInMs(f, h, CONFIG.combat.walkIn.deadZone);

const demon = (creature: string, level: number, owner = hero('Démoniste', level, 'dps')) => {
  const u = petUnit(CONTENT, owner, creature, level, `${creature}:pet`, petRotation(CONTENT, creature, level));
  return { owner, u };
};

describe('the demons: their own rotation, their mana', () => {
  it('the rotation is each line at the highest rank of the owner’s level, with the conditions the engine reads', () => {
    expect(petRotation(CONTENT, 'npc:416', 12).map((r) => [r.line, r.spell.id, r.cond])).toEqual([['Blood Pact', 6307, 'buff'], ['Firebolt', 7799, 'always']]);
    expect(petRotation(CONTENT, 'npc:416', 60).map((r) => r.spell.rank)).toEqual([5, 5, 7]);
    expect(petRotation(CONTENT, 'npc:1860', 12).map((r) => [r.line, r.cond])).toEqual([['Torment', 'always']]);
    // (Sacrifice, the dump's player button, comes first: its own condition outranks Torment's, tests/unit/pet-abilities.test.ts.)
    expect(petRotation(CONTENT, 'npc:1860', 20).map((r) => [r.line, r.cond])).toEqual([['Sacrifice', 'sacrifice'], ['Torment', 'always']]);
    expect(petRotation(CONTENT, 'npc:1860', 36).map((r) => [r.line, r.cond])).toEqual([['Sacrifice', 'sacrifice'], ['Torment', 'always'], ['Suffering', 'always']]);
    expect(petRotation(CONTENT, 'npc:1863', 20).map((r) => [r.line, r.cond])).toEqual([['Lash of Pain', 'always']]);
    expect(petRotation(CONTENT, 'npc:417', 40).map((r) => [r.line, r.cond])).toEqual([['Tainted Blood', 'buff'], ['Spell Lock', 'interrupt'], ['Devour Magic', 'devour']]);
    expect(petRotation(CONTENT, 'npc:416', 1).map((r) => r.line)).toEqual(['Firebolt']);
    // The hunter's beasts have Growl and Bite (the bear, the cat and the raptor Claw too), at the rank of the owner's level.
    expect(petRotation(CONTENT, 'npc:2958', 20).map((r) => [r.line, r.spell.id, r.cond])).toEqual([['Growl', 14917, 'always'], ['Bite', 17256, 'always']]);
    expect(petRotation(CONTENT, 'npc:1196', 1).map((r) => r.spell.id)).toEqual([2649, 17253, 16827]);
    expect(petRotation(CONTENT, 'npc:3123', 60).map((r) => r.spell.id)).toEqual([14921, 17261, 3009]);
  });

  it('the Imp casts Firebolt r2 through the party’s decision, pays mana, never swings, and has Blood Pact at the pull', () => {
    const { owner, u: imp } = demon('npc:416', 12);
    expect(imp.autoMelee).toBe(false);
    expect(imp.stats.spellCrit).toBe(CONFIG.combat.creature.crit);
    const d = dummy(12);
    const f = fightOf([owner, imp], [d]);
    expect(imp.ai).toBeUndefined();
    expect(owner.auras.some((a) => a.spell.id === 6307)).toBe(true);
    f.advance(4000);
    expect(imp.meter.bySpell.get(7799)?.n).toBeGreaterThan(0);
    expect(imp.meter.bySpell.has(0)).toBe(false);
    expect(imp.mana).toBeLessThan(imp.manaMax);
    f.advance(30000);
    expect(imp.meter.bySpell.has(0)).toBe(false);
    expect(unitDps(imp, dummy(12))).toBeGreaterThan(0);
  });

  it('a pet regenerates 17 + spirit / 5 mana a tick, five seconds after its last spend', () => {
    const { u: imp } = demon('npc:416', 12);
    imp.mana = 0;
    imp.lastSpendAt = 1000;
    expect(manaTick(imp, 3000)).toBe(0);
    expect(manaTick(imp, 7000)).toBeCloseTo(17 + imp.stats.spi / 5, 6);
    expect(CONFIG.combat.pet.regen).toEqual({ base: 17, perSpirit: 0.2 });
  });

  it('a Voidwalker keeps its monster through Torment’s threat, at 12 and at 30', () => {
    for (const level of [12, 30]) {
      let held = 0;
      let total = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const { owner, u: vw } = demon('npc:1860', level);
        vw.role = 'tank';
        const foe = creatureUnit(CONTENT, plainCreature(level), level, { id: 'foe' });
        const f = fightOf([owner, vw], [foe], seed, false);
        for (let t = 100; t <= 90000 && !f.over; t += 100) {
          f.advance(t);
          if (f.over) break;
          total++;
          if (foe.target === vw.id) held++;
        }
      }
      expect(total).toBeGreaterThan(500);
      expect(held / total, `level ${level}`).toBeGreaterThan(0.8);
    }
  });

  it('the monster goes for a member tank first, then a tank pet, then a damage dealer', () => {
    const { owner, u: vw } = demon('npc:1860', 30);
    vw.role = 'tank';
    const foe = dummy(30);
    fightOf([owner, vw], [foe]);
    expect(foe.target).toBe(vw.id);
    expect(foe.targetSince).toBe(0);
    const tank = mate('Guerrier', 30, 'tank', 'Tank');
    const foe2 = dummy(30);
    fightOf([owner, vw, tank], [foe2]);
    expect(foe2.target).toBe(tank.id);
    const foe3 = dummy(30);
    const { u: imp } = demon('npc:416', 30);
    fightOf([imp, owner], [foe3]);
    expect(foe3.target).toBe(owner.id);
  });
});

describe('the hunter’s dead zone', () => {
  /** A hunter at a level with a bow in hand (the helper's hero has no gear): a shooter, as a hero wearing a ranged weapon is. */
  const shooterOf = (level: number): Unit => {
    const h = hero('Chasseur', level, 'dps');
    h.base.ranged = { min: 3 * level, max: 5 * level, speedMs: 2300 };
    h.base.rap = h.base.ap;
    h.dirty = true;
    h.autoMelee = false;
    refresh(h);
    return h;
  };
  const raptorId = (u: Unit): number => u.rotation.find((r) => r.line === 'Raptor Strike')!.spell.id;
  const shotIds = (u: Unit): Set<number> => new Set(u.rotation.filter((r) => r.spell.minRange > 0).map((r) => r.spell.id));
  const casts = (f: Fight, id: string, ids: Iterable<number>, from: number, to: number): number => {
    const s = new Set(ids);
    return f.log.filter((r) => r.by === id && r.kind === 'cast' && s.has(r.spell) && r.t >= from && r.t < to).length;
  };
  const whites = (f: Fight, id: string, from: number, to: number): number => f.log.filter((r) => r.by === id && r.spell === 0 && r.t >= from && r.t < to && r.amount !== undefined).length;

  it('a solo hunter shoots until the monster is on him, then fights with his melee weapon and Raptor Strike', () => {
    const h = shooterOf(5);
    expect(h.stats.ranged).toBeTruthy();
    expect(h.stats.mainHand).toBeTruthy();
    const d = dummy(5);
    const f = fightOf([h], [d]);
    const close = deadZoneMs(d, h);
    f.advance(30000);
    const shots = shotIds(h);
    expect(shots.size).toBeGreaterThan(0);
    expect(casts(f, h.id, shots, 0, close)).toBeGreaterThan(0);
    expect(casts(f, h.id, shots, close, 30000)).toBe(0);
    expect(casts(f, h.id, [raptorId(h)], 0, close)).toBe(0);
    expect(casts(f, h.id, [raptorId(h)], close, 30000)).toBeGreaterThan(0);
    // The white blows: the bow's before the dead zone (none of the melee chain), his weapon's after.
    expect(whites(f, h.id, 0, close)).toBeGreaterThan(0);
    expect(whites(f, h.id, close, 30000)).toBeGreaterThan(3);
  });

  it('a hunter with his beast starts with the monster on the beast and shoots; his shots and the beast’s threat trade the monster after that', () => {
    const h = shooterOf(10);
    const beast = petUnit(CONTENT, h, 'npc:2958', 10, 'beast', petRotation(CONTENT, 'npc:2958', 10));
    beast.role = 'tank';
    const d = dummy(10);
    const f = fightOf([h, beast], [d]);
    expect(d.target).toBe(beast.id);
    const close = deadZoneMs(d, h);
    f.advance(close);
    expect(casts(f, h.id, [raptorId(h)], 0, 1e9)).toBe(0);
    expect(casts(f, h.id, shotIds(h), 0, 1e9)).toBeGreaterThan(0);
    // (A monster that turns on him is on him a walk later: how much of a fight that is is the threat's, the beast's Growl, Bite and Claw against his shots: no taunt takes it back, issue #54.)
    let onHim = 0;
    for (let t = close + 50; t <= 20000; t += 50) {
      f.advance(t);
      if (closed(f, h)) onHim++;
    }
    expect(onHim / ((20000 - close) / 50)).toBeLessThan(0.8);
  });

  it('a monster turning on the hunter puts him in melee a walk later, and the beast’s threat, not a taunt, takes it back to the beast', () => {
    const h = shooterOf(10);
    const beast = petUnit(CONTENT, h, 'npc:2958', 10, 'beast', petRotation(CONTENT, 'npc:2958', 10));
    beast.role = 'tank';
    const d = dummy(10);
    const f = fightOf([h, beast], [d]);
    // The hunter's shots out-threaten the beast: the monster turns on him (set by hand, as a long fight would).
    d.threat.set(beast.id, 100);
    d.threat.set(h.id, 400);
    retarget(d, f);
    expect(d.target).toBe(h.id);
    const since = d.targetSince;
    const close = deadZoneMs(d, h);
    f.advance(since + close - 50);
    expect(closed(f, h)).toBe(false);
    f.advance(since + close + 100);
    expect(closed(f, h)).toBe(true);
    f.advance(since + close + 2500);
    expect(casts(f, h.id, [raptorId(h)], since + close, 1e9)).toBeGreaterThan(0);
    // Growl adds its threat (65 at rank 2) and nothing else: the monster stays on the hunter until the beast's blows and Growls pass his threat by 110 %.
    expect(f.log.some((r) => r.by === beast.id && r.kind === 'cast' && r.spell === 0)).toBe(false);
    d.threat.set(beast.id, (d.threat.get(h.id) ?? 0) * 1.2);
    f.advance(f.now + 6000);
    retarget(d, f);
    expect(d.target).toBe(beast.id);
    expect(closed(f, h)).toBe(false);
  });

  it('a monster standing back in ranged mode, after the hunter, never closes on him', () => {
    const h = shooterOf(10);
    const foe = creatureUnit(CONTENT, { ...plainCreature(10), ranged: { main: [], chase: 25, noMelee: true } }, 10, { id: 'caster' });
    const f = fightOf([h], [foe]);
    expect(foe.mode).toBe('ranged');
    expect(foe.target).toBe(h.id);
    let on = 0;
    for (let t = 50; t <= 20000; t += 50) {
      f.advance(t);
      if (closed(f, h)) on++;
      expect(closesAt(f, h)).toBe(Infinity);
    }
    expect(on).toBe(0);
    expect(casts(f, h.id, [raptorId(h)], 0, 1e9)).toBe(0);
    expect(casts(f, h.id, shotIds(h), 0, 1e9)).toBeGreaterThan(0);
    // The same monster walked in (melee mode) closes a walk after the switch, not after the pull.
    const g = fightOf([shooterOf(10)], [creatureUnit(CONTENT, { ...plainCreature(10), ranged: { main: [], chase: 25 } }, 10, { id: 'walker' })]);
    const walker = g.foes[0];
    walker.ranged!.off = true;
    g.advance(4000 + deadZoneMs(walker, g.party[0]));
    expect(walker.mode).toBe('melee');
    expect(closed(g, g.party[0])).toBe(true);
    expect(walker.modeSince).toBeGreaterThan(0);
  });
  const enemyAfterHunter = (cls: string, role: 'dps' | 'heal' | 'tank') => {
    const foe = mate(cls, 10, role, 'Ennemi', null, undefined, { side: 'foe', id: 'foe:0' });
    const f = fightOf([shooterOf(10)], [foe]);
    return { f, foe, h: f.party[0] };
  };
  it.each([['Mage', 'dps'], ['Prêtre', 'heal']] as const)('an enemy %s (%s) after the hunter never closes on him', (cls, role) => {
    const { f, foe, h } = enemyAfterHunter(cls, role);
    expect(foe.target).toBe(h.id);
    for (let t = 50; t <= 20000; t += 50) {
      f.advance(t);
      expect(closed(f, h)).toBe(false);
      expect(closesAt(f, h)).toBe(Infinity);
    }
    expect(casts(f, h.id, [raptorId(h)], 0, 1e9)).toBe(0);
    expect(casts(f, h.id, shotIds(h), 0, 1e9)).toBeGreaterThan(0);
  });
  it('an enemy Guerrier does close on the hunter, at a player’s run', () => {
    const { f, foe, h } = enemyAfterHunter('Guerrier', 'tank');
    expect(foe.target).toBe(h.id);
    // (27 yd at 7 yd/s.)
    expect(deadZoneMs(foe, h)).toBeCloseTo(27_000 / 7, 5);
    f.advance(3800);
    expect(closed(f, h)).toBe(false);
    f.advance(4400);
    expect(closed(f, h)).toBe(true);
  });
  it('a beast runs on 100 focus, Growl costs 15 of it, and 12 come back every 2 s tick (24 per 4 s)', () => {
    const h = shooterOf(20);
    const beast = petUnit(CONTENT, h, 'npc:2958', 20, 'beast', petRotation(CONTENT, 'npc:2958', 20));
    expect([beast.power, beast.pow, beast.powMax, beast.manaMax]).toEqual(['focus', 100, 100, 0]);
    expect(beast.autoMelee).toBe(true);
    // (The demons keep their mana.)
    const { u: vw } = demon('npc:1860', 20);
    expect([vw.power, vw.powMax > 0]).toEqual(['mana', false]);
    const growl = beast.rotation[0].spell;
    expect([growl.power, growl.cost, growl.categoryMs]).toEqual(['focus', 15, 5000]);
    expect(CONFIG.combat.pet.focus).toEqual({ max: 100, perTick: 12 });
    beast.pow = 50;
    expect(focusTick(beast)).toBe(12);
    beast.pow = 95;
    expect(focusTick(beast)).toBe(5);
    expect(focusTick(h)).toBe(0);
  });

  it('the beast casts Growl every 5 s for its threat, first of its lines, pays 15 focus for each, and is paid back', () => {
    const h = shooterOf(20);
    const beast = petUnit(CONTENT, h, 'npc:2958', 20, 'beast', petRotation(CONTENT, 'npc:2958', 20));
    beast.role = 'tank';
    const d = dummy(20);
    const f = fightOf([h, beast], [d]);
    const id = beast.rotation[0].spell.id;
    f.advance(1);
    // Growl (15) and Bite (35) at the pull: 100 - 50.
    expect(beast.pow).toBe(50);
    f.advance(20000);
    const growls = f.log.filter((r) => r.by === beast.id && r.kind === 'cast' && r.spell === id);
    expect(growls.length).toBe(5);
    expect(growls.map((r) => r.t)).toEqual([0, 5000, 10000, 15000, 20000].map((t) => expect.closeTo(t, -2)));
    // Growl is never short of focus: Bite, below it, waits for what is left (a Bite every 10 s costs 3.5 a second, Growl 3, the income is 6).
    const bites = f.log.filter((r) => r.by === beast.id && r.kind === 'cast' && CONTENT.spells[r.spell]?.line === 'Bite').length;
    expect(bites).toBeGreaterThanOrEqual(2);
    expect(beast.pow).toBeGreaterThanOrEqual(0);
    expect(beast.pow).toBeLessThanOrEqual(100);
  });

  it('with Growl and Bite and no taunt the beast holds the monster a quarter to two thirds of a fight at 10, 20 and 40, and the hunter is on his bow the rest of the time he is not in melee', () => {
    const measured: Record<number, { beast: number; melee: number }> = { 10: { beast: 0.63, melee: 0.24 }, 20: { beast: 0.24, melee: 0.6 }, 40: { beast: 0.44, melee: 0.4 } };
    for (const level of [10, 20, 40]) {
      let tot = 0;
      let onBeast = 0;
      let onHim = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const h = shooterOf(level);
        const beast = petUnit(CONTENT, h, 'npc:2958', level, 'beast', petRotation(CONTENT, 'npc:2958', level));
        beast.role = 'tank';
        const d = dummy(level);
        const f = fightOf([h, beast], [d], seed, false);
        for (let t = 50; t <= 20000; t += 50) {
          f.advance(t);
          tot++;
          if (d.target === beast.id) onBeast++;
          if (closed(f, h)) onHim++;
        }
      }
      // Measured (20 seeds, 20 s, the wolf's Growl and Bite): the beast 0.63 / 0.24 / 0.44 of the time, the hunter in melee 0.24 / 0.60 / 0.40
      // (0.69 / 0.32 / 0.46 and 0.23 / 0.58 / 0.44 while every walk took 2 s: he now shoots on for 3.4 s at a monster that turns on him, and keeps more threat.)
      // (with the built-in taunt: 0.90 / 0.83 / 0.64 and 0.01 / 0.03 / 0.09; Growl alone, no taunt: 0.38 / 0.24 / 0.13 and 0.46 / 0.63 / 0.77).
      expect(onBeast / tot, `beast, level ${level}`).toBeGreaterThan(measured[level].beast - 0.05);
      expect(onBeast / tot, `beast, level ${level}`).toBeLessThan(measured[level].beast + 0.05);
      expect(onHim / tot, `hunter closed, level ${level}`).toBeGreaterThan(measured[level].melee - 0.05);
      expect(onHim / tot, `hunter closed, level ${level}`).toBeLessThan(measured[level].melee + 0.05);
    }
  });

  it('the estimate prices a lone hunter in melee, and behind a tank beast with his bow', () => {
    const h = shooterOf(10);
    const beast = petUnit(CONTENT, h, 'npc:2958', 10, 'beast');
    beast.role = 'tank';
    const foes = (): Unit[] => [creatureUnit(CONTENT, plainCreature(10), 10, { id: 'foe0' })];
    expect(meleeHunter([h], h)).toBe(true);
    expect(meleeHunter([h, beast], h)).toBe(false);
    const mage = hero('Mage', 10, 'dps');
    expect(meleeHunter([mage], mage)).toBe(false);
    const melee = unitDps(h, foes()[0], true);
    const ranged = unitDps(h, foes()[0], false);
    expect(melee).toBeGreaterThan(0);
    expect(ranged).toBeGreaterThan(0);
    expect(melee).not.toBeCloseTo(ranged, 1);
    expect(fightCost([h], foes(), h.id)).toBeGreaterThan(fightCost([h, beast], foes(), h.id));
  });
});
