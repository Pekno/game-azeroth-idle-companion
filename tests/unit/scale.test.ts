import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { makeItem } from '../../src/sim/items.ts';
import { recordsSince } from '../../src/sim/combat-log.ts';
import { gainXP, xpPoints } from '../../src/sim/player.ts';
import { supplyPrice } from '../../src/sim/road.ts';
import { Rng } from '../../src/sim/rng.ts';
import {
  chestCoins, curve, eliteCoins, hasMana, heroSheet, itemArmor, itemPrice, mobXp, questLevelK, questMoney, questXpBase,
  durOf, durPoints, hasDurability, itemRepairCost, repairCost, roundQuestXp, staminaLife, tierHeal, tierSeconds, xpToLevel,
} from '../../src/sim/scale.ts';
import { ensureGear, mateLife, personUnit } from '../../src/sim/mate-gear.ts';
import { thousands } from '../../src/sim/text.ts';
import type { Item, Player, Quality } from '../../src/sim/types.ts';
import { questXpOf } from '../../tools/import-cmangos/build.ts';

/*
 * The genre's numbers: what a level costs, what a kill and a quest give, life and mana, coins and
 * prices, and how big the blows come out in a fight. The bands are Classic's (WoWWiki, and what the
 * classic-db dump measures), so a player reads a lot and a little the way they do there.
 */

const player = (cls: string, race: string, level: number, over: Partial<Player> = {}): Player => {
  const g = new Game({ content: CONTENT, seed: 1, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls }), level } });
  return Object.assign(g.player, over);
};

describe('XP', () => {
  it('a level costs what WoWWiki says', () => {
    const table: Record<number, number> = { 1: 400, 2: 900, 10: 7600, 16: 16000, 20: 23200, 29: 44300, 30: 47400, 31: 50800, 40: 90700, 59: 209800 };
    for (const [l, xp] of Object.entries(table)) expect(xpToLevel(Number(l)), `level ${l}`).toBe(xp);
  });

  it('a kill is CMaNGOS’s XP::Gain: 45 + 5 × the level at the same level, no share, no multiplier', () => {
    // (BaseGain, Formulas.h: (5 L + 45) × (20 + gap) / 20 above, × (zero difference + gap) / zero difference under, 0 when gray.)
    expect(mobXp(1, 1)).toBe(50);
    expect(mobXp(10, 10)).toBe(95);
    expect(mobXp(20, 20)).toBe(145);
    expect(mobXp(59, 59)).toBe(340);
    expect(mobXp(20, 22)).toBeCloseTo(145 * 1.1, 9);
    // The gap above counts to 4 levels.
    expect(mobXp(20, 24)).toBeCloseTo(145 * 1.2, 9);
    expect(mobXp(20, 30)).toBeCloseTo(145 * 1.2, 9);
    // Under: a gray one (hero 20: level 13 and below) gives nothing; a green one a part (zero difference 11 at 20).
    expect(mobXp(20, 13)).toBe(0);
    expect(mobXp(20, 18)).toBeCloseTo(145 * (1 - 2 / 11), 9);
    expect(mobXp(20, 10)).toBe(0);
  });

  it('an elite pays twice, 2.5 times inside an instance; the creature’s ExperienceMultiplier scales it, 0 gives none', () => {
    expect(mobXp(10, 10, true)).toBe(190);
    expect(mobXp(10, 10, true, 1, true)).toBe(237.5);
    expect(mobXp(10, 10, false, 1, true)).toBe(95);
    expect(mobXp(10, 10, false, 0.5)).toBe(47.5);
    expect(mobXp(10, 10, true, 0)).toBe(0);
  });

  it('the genre’s pace multipliers are gone: no XP share, no coins share, no gear share', () => {
    const S = CONFIG.scale as Record<string, unknown>;
    expect(S.xp).not.toHaveProperty('share');
    expect(S.coins).not.toHaveProperty('share');
    expect(S).not.toHaveProperty('loot');
    expect(CONFIG.zone).not.toHaveProperty('rare');
    expect(CONFIG.zone.far).not.toHaveProperty('xp');
    expect(CONFIG.queue).not.toHaveProperty('randomBonus');
    expect(CONFIG.dungeon).not.toHaveProperty('xp');
  });

  it('a group’s XP rate is Classic’s (XP::xp_in_group_rate): 1 for 1 and 2 members, 1.166 for 3, 1.3 for 4, 1.4 for 5', () => {
    const rate = CONFIG.zone.xpGroupRate;
    expect([1, 2].map((n) => rate[n])).toEqual([1, 1]);
    expect([rate[3], rate[4], rate[5]]).toEqual([1.166, 1.3, 1.4]);
  });

    it('quests: their level\'s XP, less and less past 5 levels over it, never under 10 %; rounded like the game\'s', () => {
    expect(questXpBase(10)).toBe(550);
    expect(questXpBase(12)).toBeCloseTo(550 + (2 * (870 - 550)) / 5, 9);
    expect([15, 16, 17, 18, 19, 25].map((h) => questLevelK(h, 10))).toEqual([1, 0.8, 0.6, 0.4, 0.2, 0.1]);
    expect([97, 333, 777, 1234].map(roundQuestXp)).toEqual([95, 330, 775, 1250]);
  });

  it('the world\'s quest XP is the core\'s: its top-level money over 0.6', () => {
    expect(questXpOf(600, 20)).toBe(1000);
    expect(questXpOf(600, 61)).toBe(500);
    expect(questXpOf(0, 20)).toBe(0);
  });

  it('gains count in points and carry over the levels', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' }) });
    gainXP(g, 300);
    expect(g.player.level).toBe(1);
    expect(xpPoints(g.player)).toBe(300);
    // 100 to finish level 1, 900 for level 2, and 50 into level 3.
    gainXP(g, 1050);
    expect(g.player.level).toBe(3);
    expect(xpPoints(g.player)).toBe(50);
    expect(thousands(xpToLevel(20))).toBe('23\u00a0200');
  });
});

describe('life, mana and stats', () => {
  it('a human warrior has the dump’s life and Stamina: 60 at level 1, 449 at 20, ≈ 2 600 at 60; a mage less, with mana', () => {
    // Classic's own tables: the class's base life plus the race's Stamina (the first 20 points 1 each, the others 10).
    for (const level of [1, 20, 60]) {
      const sheet = heroSheet(CONTENT, player('Guerrier', 'humain', level, { equipment: {} }));
      const sta = CONTENT.raceStats.humain.Guerrier[level - 1].sta;
      expect(sheet.stats.sta, `level ${level}`).toBe(sta);
      expect(sheet.life, `level ${level}`).toBe(CONTENT.classLevels.Guerrier[level - 1].hp + staminaLife(sta));
    }
    expect(heroSheet(CONTENT, player('Guerrier', 'humain', 1, { equipment: {} })).life).toBe(60);
    expect(Math.abs(heroSheet(CONTENT, player('Guerrier', 'humain', 20, { equipment: {} })).life / 449 - 1)).toBeLessThan(0.05);
    const w60 = heroSheet(CONTENT, player('Guerrier', 'humain', 60, { equipment: {} }));
    expect(Math.abs(w60.life / 2600 - 1)).toBeLessThan(0.05);
    expect(w60.mana).toBeNull();
    const m60 = heroSheet(CONTENT, player('Mage', 'humain', 60, { equipment: {} }));
    expect(m60.life).toBeLessThan(w60.life * 0.7);
    expect(m60.mana).toBeGreaterThan(2500);
  });

  it('only a class with a power of its own has no mana: the warrior and the rogue, not the druid', () => {
    for (const [cls, def] of Object.entries(CONTENT.classes)) expect(hasMana(CONTENT, cls), cls).toBe(!def.hero?.power);
    expect(hasMana(CONTENT, 'Druide')).toBe(true);
    expect(hasMana(CONTENT, 'Guerrier') || hasMana(CONTENT, 'Voleur')).toBe(false);
  });

  it('Stamina gives life (10 a point past 20), the gear\'s stats count, Agility gives armor', () => {
    expect([10, 20, 30].map(staminaLife)).toEqual([10, 20, 120]);
    const bare = heroSheet(CONTENT, player('Guerrier', 'humain', 20, { equipment: {} }));
    const ring = { name: 'Anneau', quality: 'green' as const, kind: 'ring' as const, slot: 'ring' as const, use: [], level: 20, price: 100, armor: 30, stats: [{ stat: 'Endurance', v: 5 }, { stat: 'Agilité', v: 4 }] };
    const worn = heroSheet(CONTENT, player('Guerrier', 'humain', 20, { equipment: { ring } }));
    expect(worn.life - bare.life).toBe(50);
    expect(worn.gear.sta).toBe(5);
    expect(worn.armor - bare.armor).toBe(30 + 4 * CONFIG.scale.armorPerAgi);
    // Races start apart: a dwarf has more Stamina than a gnome.
    expect(heroSheet(CONTENT, player('Guerrier', 'nain', 20, { equipment: {} })).stats.sta).toBeGreaterThan(heroSheet(CONTENT, player('Guerrier', 'gnome', 20, { equipment: {} })).stats.sta);
  });

  it('teammates have their class\'s life at the hero\'s level, with the Stamina of the items they wear', () => {
    const tank = { name: 'Brom', cls: 'Guerrier', race: 'nain', role: 'tank' as const };
    expect(mateLife(CONTENT, tank, 20)).toBeGreaterThan(heroSheet(CONTENT, player('Guerrier', 'nain', 20, { equipment: {} })).life);
    expect(mateLife(CONTENT, { name: 'Zim', cls: 'Mage', race: 'gnome', role: 'dps' }, 20)).toBeLessThan(mateLife(CONTENT, tank, 20));
  });

  it('the HUD\'s estimate of a teammate\'s life is the fight unit\'s: the same real sheet', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) });
    const m = { ...g.group[0], name: 'Kalith', me: undefined, cls: 'Prêtre', race: 'humain', role: 'heal' as const, level: 33 };
    const gear = ensureGear(g, m);
    const u = personUnit(CONTENT, { name: m.name, cls: m.cls, race: m.race, role: m.role, level: 33, rotation: [] }, gear);
    expect(mateLife(CONTENT, m, 33)).toBe(u.base.hpMax);
  });

});

describe('money', () => {
  it('every monster carries its own coins (the world’s); an elite counts four times a humanoid’s of its level', () => {
    expect(CONTENT.zones.every((z) => z.mobs.every((m) => m.gold[0] >= 0 && m.gold[1] >= m.gold[0]))).toBe(true);
    expect(eliteCoins(20)).toBe(29 * CONFIG.scale.coins.elite);
    expect(eliteCoins(60)).toBe(215 * CONFIG.scale.coins.elite);
  });

  it('quests, chests and food cost what they do in the genre', () => {
    expect(questMoney(10)).toBe(330);
    expect(questMoney(50)).toBe(10000);
    expect(chestCoins(10)).toBe(50);
    expect(supplyPrice(CONTENT, 'food', 1)).toBe(5);
    expect(supplyPrice(CONTENT, 'drink', 45)).toBe(800);
  });

  it('food and drink restore what the innkeepers’ do in the genre, over 18 to 30 s; a tier without them takes the curve', () => {
    expect(CONTENT.supplies.food.map((t) => [tierHeal('food', t), tierSeconds(t)])).toEqual([[61, 18], [243, 21], [552, 24], [874, 27], [1392, 30], [2148, 30]]);
    expect(CONTENT.supplies.drink.map((t) => tierHeal('drink', t))).toEqual([151, 436, 835, 1344, 1992, 2934]);
    expect(tierHeal('food', { level: 1, name: 'x' })).toBe(61);
    expect(tierHeal('drink', { level: 20, name: 'x' })).toBe(Math.round((835 + 1344) / 2));
    expect(tierSeconds({ level: 10, name: 'x' })).toBeCloseTo(22.5, 6);
    expect(tierSeconds({ level: 60, name: 'x' })).toBe(30);
  });

  it('the Forge’s price is Classic’s: the points lost × the client’s DurabilityCosts × the quality’s modifier, truncated, the discount truncated, at least 1', () => {
    // Hand-computed from local/client/DurabilityCosts.csv (item level 18: column 23 costs 4, column 22 costs 4; level 60: column 24 costs 55)
    // and DurabilityQuality.csv (green 1, blue 1.25, purple 2.5, gray 0.6000000238418579).
    const gear = (quality: Quality, level: number, dcost: number, maxDur: number, dur?: number): Item => ({
      name: 'x', quality, kind: 'chest', slot: 'chest', use: [], level, price: 1, stats: [], maxDur, dcost, ...(dur === undefined ? {} : { dur }),
    });
    expect(itemRepairCost(CONTENT, gear('green', 18, 23, 100, 50))).toBe(200);
    expect(itemRepairCost(CONTENT, gear('blue', 60, 24, 100, 0))).toBe(6875);
    // 7 points: 481.25 → 481.
    expect(itemRepairCost(CONTENT, gear('blue', 60, 24, 100, 93))).toBe(481);
    // The reputation's discount (or surcharge) is applied to the truncated cost, and truncated: 6875 × 0.9 = 6187.5 → 6187; × 1.4 = 9625.
    expect(itemRepairCost(CONTENT, gear('blue', 60, 24, 100, 0), 0.9)).toBe(6187);
    expect(itemRepairCost(CONTENT, gear('blue', 60, 24, 100, 0), 1.4)).toBe(9625);
    // Gray items wear and are repaired too (0.6): 5 × 0.6 on one point is 3.0000001, not 2.
    expect(itemRepairCost(CONTENT, gear('gray', 20, 22, 30, 29))).toBe(3);
    // A point lost always costs a copper at least (level 1's multiplier 0 on the armor's first column).
    expect(itemRepairCost(CONTENT, gear('white', 1, 21, 20, 19))).toBe(1);
    // Whole gear and what has no durability cost nothing.
    expect(itemRepairCost(CONTENT, gear('blue', 60, 24, 100))).toBe(0);
    expect(itemRepairCost(CONTENT, { ...gear('blue', 60, 24, 100, 0), maxDur: undefined })).toBe(0);
    expect(repairCost(CONTENT, { chest: gear('green', 18, 23, 100, 50), legs: { ...gear('green', 18, 23, 100, 90), slot: 'legs' } })).toBe(200 + 40);
    expect(repairCost(CONTENT, {})).toBe(0);
  });

  it('durability is the dump’s: a real blue chest has Classic’s points, a cloak, a ring and a neck have none, and the fraction reads points over the maximum', () => {
    // The dump's MaxDurability (item_template) and the repair column (armor subclass + 21): Dreamwalker Armor (mail, 120), Robes of the Royal
    // Crown (cloth, 80), and a gray dagger, Threshadon Fang (35).
    const blueChest = CONTENT.items['item:13123'];
    expect([blueChest.maxDur, blueChest.dcost]).toEqual([120, 24]);
    expect([CONTENT.items['item:11924'].maxDur, CONTENT.items['item:11924'].dcost]).toEqual([80, 22]);
    expect([CONTENT.items['item:5516'].maxDur, CONTENT.items['item:5516'].dcost]).toEqual([35, 15]);
    for (const slot of ['back', 'neck', 'ring', 'trinket'] as const) {
      const some = Object.values(CONTENT.items).filter((x) => x.slot === slot);
      expect(some.length).toBeGreaterThan(0);
      expect(some.every((x) => !hasDurability(x))).toBe(true);
    }
    // Gray weapons and armor wear in Classic.
    expect(Object.values(CONTENT.items).some((x) => x.quality === 'gray' && !!x.slot && hasDurability(x))).toBe(true);
    const it: Item = { ...blueChest, dur: 30, maxDur: 120 };
    expect(durOf(it)).toBe(0.25);
    expect(durPoints(it)).toBe(30);
    expect(durOf({ ...it, dur: undefined })).toBe(1);
    expect(durOf({ ...it, maxDur: undefined })).toBe(1);
  });
});

describe('items', () => {
  const bands = { cloth: [[10, 21], [30, 43], [60, 77]], leather: [[10, 58], [30, 93], [60, 154]], mail: [[10, 113], [30, 198], [60, 321]] } as const;

  it('a green chest\'s armor is the genre\'s, by type (within 15 %)', () => {
    for (const [type, label] of [['cloth', 'Tissu'], ['leather', 'Cuir'], ['mail', 'Mailles']] as const) {
      for (const [lv, want] of bands[type]) {
        const a = itemArmor(label, 1, 'green', lv, false);
        expect(Math.abs(a - want) / want, `${type} ${lv}: ${a}`).toBeLessThan(0.15);
      }
    }
  });

  it('a green one-hander sells for the genre\'s price, other slots for less', () => {
    expect(itemPrice('weapon', false, 'green', 30)).toBe(4600);
    expect(itemPrice('weapon', true, 'green', 30)).toBeGreaterThan(4600);
    expect(itemPrice('ring', false, 'green', 30)).toBeLessThan(itemPrice('chest', false, 'green', 30));
    expect(itemPrice('weapon', false, 'blue', 30)).toBeGreaterThan(4600);
  });

  it('procedural items: the genre\'s DPS at their speed, a stat budget by slot', () => {
    const r = new Rng(5);
    const src = (lv: number) => ({ minLevel: lv - 1, maxLevel: lv + 1, itemSuffixes: ['de l’essai'] });
    let weapons = 0;
    for (let i = 0; i < 400; i++) {
      const it = makeItem(r, CONTENT, 'green', src(29));
      const base = CONTENT.itemBases.find((b) => b.kind === it.kind && b.slot === it.slot)!;
      if (it.dmg && it.slot === 'weapon' && it.hand !== 'two') {
        weapons++;
        const dps = (it.dmg.min + it.dmg.max) / 2 / it.dmg.speed;
        // A level 30 green one-hander: ≈ 15.7 DPS in the genre (a dagger a little less).
        expect(dps, it.name).toBeGreaterThan(12);
        expect(dps, it.name).toBeLessThan(19);
        expect(it.dmg.speed).toBe(base.speed ?? 2.4);
      }
      const sum = it.stats.reduce((s, x) => s + x.v, 0);
      // Rings carry about half a chest's stats.
      if (it.slot === 'ring') expect(sum).toBeLessThanOrEqual(7);
      if (it.slot === 'chest') expect(sum).toBeGreaterThanOrEqual(7);
    }
    expect(weapons).toBeGreaterThan(10);
  });
});

/* ---------- blows ---------- */

/** Hits dealt by the hero and blows taken, from the records of a real zone fight at that level (the engine's, on the screen's ring). */
function realBlows(cls: string, level: number): { hits: number[]; taken: number[] } {
  // (A hero of level 10 or 40 is no new hero: it plays from the zone's inn, not from the valley's starting spot where only level 1 monsters stand, #285, 2026-12-08.)
  const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), startBind: null, level };
  const g = new Game({ content: CONTENT, seed: 5, save, combatLog: true });
  g.settings.invitePolicy = 'none';
  const hits: number[] = [];
  const taken: number[] = [];
  let seq = g.combat.seq;
  for (let n = 0; n < 400_000 && hits.length < 25; n++) {
    g.step();
    for (const r of recordsSince(g.combat, seq)) {
      if ((r.kind !== 'hit' && r.kind !== 'crit') || !r.amount) continue;
      if (r.by === 'hero') hits.push(r.amount);
      if (r.to === 'hero') taken.push(r.amount);
    }
    seq = g.combat.seq;
  }
  return { hits, taken };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('the blows of the records grow with the level', () => {
  // What the engine's blows come to is its formulas' (docs/sim.md): the screen only reads them, so the numbers it shows must
  // grow as the hero does, whoever swings.
  for (const cls of ['Guerrier', 'Mage']) {
    it(`a ${cls.toLowerCase()}'s hits are bigger at 40 than at 10, and the monsters hit back`, () => {
      const low = realBlows(cls, 10);
      const high = realBlows(cls, 40);
      expect(low.hits.length).toBeGreaterThanOrEqual(10);
      expect(high.hits.length).toBeGreaterThanOrEqual(10);
      expect(mean(high.hits)).toBeGreaterThan(mean(low.hits));
      expect(low.taken.length).toBeGreaterThan(0);
      expect(high.taken.length).toBeGreaterThan(0);
    });
  }

  it('the curve helper interpolates its anchors', () => {
    expect(curve([[1, 10], [3, 30]], 2)).toBe(20);
  });
});
