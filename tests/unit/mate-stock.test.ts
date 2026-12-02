import { describe, expect, it } from 'vitest';
import { CONTENT, saveWith } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { dungeonById } from '../../src/content/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { perkK } from '../../src/sim/hero.ts';
import { Game } from '../../src/sim/game.ts';
import { simulate } from '../../src/sim/headless.ts';
import { OFFLINE_PILOT } from '../../src/sim/offline.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { mateBite, mateEats, mateStock } from '../../src/sim/road.ts';
import { createRun, type Run } from '../../src/sim/run.ts';
import { crushRun } from './helpers/fight.ts';
import { toSave } from '../../src/save/migrate.ts';
import { outingSave } from '../../src/sim/resume.ts';
import type { Role } from '../../src/sim/types.ts';

/*
 * Partners and strangers eat and drink by the hero's rules from a stock of their own (issue #16, the owner: « a non player should act as a
 * player, with same costs and no non player specific rules »), and a healer's care between two fights costs their mana.
 */

const MIN = 60_000;
const GAME_MS = CONFIG.tickMs;

function zoneGroup(seed = 3) {
  const g = new Game({ content: CONTENT, seed, save: saveWith({ level: 20, zone: 'zone:40', cls: 'Guerrier' }) });
  const mate = newMember(g, g.rng.queue, 'heal', true);
  mate.level = 20;
  mate.traits = [];
  g.group.push(mate);
  return { g, mate };
}

describe('a partner eats from their own stock', () => {
  it('their stock falls by the units eaten and the hero’s gold and bag do not move', () => {
    const { g, mate } = zoneGroup();
    const gold = g.player.gold;
    const bag = { ...g.player.supplies };
    mate.hp = 30;
    mate.mana = 30;
    mateEats(g, mate, CONFIG.zone.rest.eatBelow);
    const stock = mateStock(mate);
    expect(stock.food).toBeLessThan(CONFIG.supplies.max);
    expect(stock.drink).toBeLessThan(CONFIG.supplies.max);
    expect(g.player.gold).toBe(gold);
    expect(g.player.supplies).toEqual(bag);
    expect(mate.meal!.food.left).toBeGreaterThan(0);
  });

  it('a partner with no stock recovers at the natural rest alone', () => {
    const { g, mate } = zoneGroup();
    mate.hp = 30;
    mate.mana = 30;
    mate.stock = { food: 0, drink: 0 };
    mateEats(g, mate, CONFIG.zone.rest.eatBelow);
    const bite = mateBite(g, mate, 1);
    expect(bite.hp).toBeCloseTo(CONFIG.zone.rest.natural, 6);
    expect(bite.mana).toBeCloseTo(CONFIG.zone.rest.natural, 6);
  });

  it('a partner who eats recovers faster than the natural rest', () => {
    const { g, mate } = zoneGroup();
    mate.hp = 30;
    mate.mana = 30;
    mateEats(g, mate, CONFIG.zone.rest.eatBelow);
    expect(mateBite(g, mate, 1).hp).toBeGreaterThan(CONFIG.zone.rest.natural);
  });

  it('a partner above the threshold eats nothing', () => {
    const { g, mate } = zoneGroup();
    mate.hp = 95;
    mate.mana = 95;
    mateEats(g, mate, CONFIG.zone.rest.eatBelow);
    expect(mateStock(mate)).toEqual({ food: CONFIG.supplies.max, drink: CONFIG.supplies.max });
  });

  it('a resumed save starts every partner full and does not throw', () => {
    const { g } = zoneGroup();
    const again = new Game({ content: CONTENT, seed: 3, save: toSave(g.player, outingSave(g)) });
    for (const m of again.group) expect(mateStock(m)).toEqual({ food: CONFIG.supplies.max, drink: CONFIG.supplies.max });
    expect(() => simulate(again, 5 * MIN, OFFLINE_PILOT)).not.toThrow();
  });

  it('two hours with a group do not stall', () => {
    const { g } = zoneGroup(9);
    const xp = g.player.xp + g.player.level * 1e6;
    simulate(g, 2 * 60 * MIN, OFFLINE_PILOT);
    expect(g.player.xp + g.player.level * 1e6).toBeGreaterThan(xp);
  });
});

describe('the dungeon break', () => {
  function wiped(roles: readonly Role[], food = 5): { g: Game; r: Run } {
    const save = { ...defaultSave(CONTENT), level: 18, zone: 'zone:40', cls: 'Guerrier' as const, role: 'dps' as const, equipment: dollOf(CONTENT, 'Guerrier', 18, 'green', 'dps') };
    const g = new Game({ content: CONTENT, seed: 6, save });
    const mates = [meMate(g, 'dps'), ...roles.map((role) => newMember(g, g.rng.queue, role, true))];
    for (const m of mates) {
      m.traits = [];
      m.level = 18;
    }
    g.run = createRun(g, dungeonById(CONTENT, 'dungeon:36'), 783, mates, false);
    g.run.incidents = [];
    g.mode = 'dungeon';
    const r = g.run;
    g.player.supplies.food = food;
    for (let t = 0; t < 60 * MIN && r.mode !== 'fight'; t += GAME_MS) g.step();
    crushRun(g);
    for (let t = 0; t < 60 * MIN && r.mode !== 'dead'; t += GAME_MS) g.step();
    for (let t = 0; t < 60 * MIN && r.mode !== 'rest'; t += GAME_MS) g.step();
    return { g, r };
  }

  it('with the hero out of food the healer’s mana pays for the care while the hero’s life rises, and the hero ends full', () => {
    const { g, r } = wiped(['tank', 'heal', 'dps', 'dps'], 0);
    const me = r.mates.find((m) => m.me)!;
    const healer = r.mates.find((m) => m.role === 'heal')!;
    // The healer has food and drink of their own: the mana they pay shows against what they drink.
    healer.stock = { food: 0, drink: 0 };
    delete healer.meal;
    me.hp = 50;
    const hp0 = me.hp;
    const m0 = healer.mana;
    g.step();
    // The first tick: the healer's mana grew by less than the natural rest alone gives, the care took the rest.
    expect(r.careK).toBeGreaterThan(0);
    const natural = (CONFIG.zone.rest.natural * perkK(g.hero, 'rest') * GAME_MS) / 1000;
    expect(healer.mana - m0).toBeLessThan(natural - 1e-9);
    // The care took mana: what the healer paid is what the natural rest did not give back.
    expect(natural - (healer.mana - m0)).toBeGreaterThan(0);
    let rose = me.hp > hp0;
    for (let t = 0; t < 5 * MIN && r.mode === 'rest'; t += GAME_MS) {
      g.step();
      if (me.hp > hp0) rose = true;
    }
    expect(rose).toBe(true);
    expect(me.hp).toBeGreaterThanOrEqual(99.5);
    expect(r.mode).toBe('fight');
  });
});
