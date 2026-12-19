import { describe, expect, it } from 'vitest';
import { bigBags, trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT, cloneFlat as cloneContent } from './helpers/no-positions.ts';
import { assertContent, type Content } from '../../src/content/index.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { bagPut, defaultSave, isJunk, xpPoints } from '../../src/sim/player.ts';
import { heroShown } from '../../src/sim/mate-gear.ts';
import { picksOfBuild, talentsByName } from './helpers/talents.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { Rng } from '../../src/sim/rng.ts';
import { bagRoom, carriedTier, fightDamage, mealBill, mealKinds, mealSeconds, outingLength, pickedSale, pickedTier, potionReserve, restock, roadCells, safeSteps, sellable, soloPull, supplyCost, supplyKinds, supplyName, supplyNews, supplyPoints, supplyPrice, supplyRate, supplyShare, tierAt } from '../../src/sim/road.ts';
import type { SimEvent } from '../../src/sim/events.ts';
import { blowHook, blowWear, CLASSIC_SLOTS, repairBill, wornItems, type RepairResult } from '../../src/sim/forge.ts';
import { fitScore, isUpgrade, itemScore, score, type GearQuality } from '../../src/sim/items.ts';
import { durPoints, hasDurability, heroSheet, tierHeal, tierSeconds, wornOut } from '../../src/sim/scale.ts';
import { money, thousands } from '../../src/sim/text.ts';
import { DEFAULT_SETTINGS, DOLL_SLOTS, type ClassId, type Item } from '../../src/sim/types.ts';
import type { Unit } from '../../src/sim/combat/index.ts';
import { currentQuest, questGold, questsFor, questsOpen, farDamage, homeWorn, planQuest, typicalFoe, questXp, rollTrack, stepSeen, stretchOuting, stretchRange, townErrands, type OutingNode, type QuestPlan } from '../../src/sim/zone.ts';
import { holdTask, killPlan, normalMob, taskOf } from './helpers/quests.ts';
import { creatureUnitOf, fightCost } from '../../src/sim/combat/index.ts';
import { foeId, heroUnitOf } from '../../src/sim/combat-party.ts';
import { dollOf } from './helpers/gear.ts';
import { fell } from './helpers/fight.ts';


/*
 * The road: how far an outing goes, the hearthstone, the distance bonus, meals with supplies and
 * the innkeeper's shop.
 */

const MIN = 60_000;
const Z = CONFIG.zone;
const I = Z.inn;

/** A hero made on the creation screen; sent to a zone, they are level 18 (Westfall), in a doll of blues (the engine's fights are the monsters' own). */
const heroGame = (seed: number, cls: ClassId = 'Druide', zone?: string, over: Record<string, unknown> = {}) => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls });
  const g = new Game({ content: CONTENT, seed, save: { ...save, ...(zone ? { zone, level: 18, equipment: dollOf(CONTENT, cls, 18, 'blue') } : {}), ...over } });
  g.settings.invitePolicy = 'none';
  return g;
};

function runUntil(g: Game, done: () => boolean, max = 3 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** The track as it reads: kinds, quests by name and target, rares, flags. */
const shape = (track: OutingNode[]) => track.map((n) => [n.kind, n.plan?.name, n.plan?.quest, n.mob?.id, !!n.done, !!n.failed, !!n.ready]);

describe('outing length', () => {
  it('rolls the same track for a seed (the draws on the zone stream are pinned: the resource nodes come after the rares, so a track is the same but for fights turned into nodes; the next one is shifted by their draws; re-recorded when the quests came with their sides and chains, v120, and again when done-ness went by quest entry: the givers are the hero’s open quests, in the zone’s order; and again in v121, when a quest’s objective stopped being rolled: planQuest draws nothing, and the plan is named by its entry; and again with the quest log, 2026-12-06: a giver names the hero’s first quest that is open and not grey, so the quests move, the steps and their draws do not)', () => {
    const word = (n: OutingNode) => `${n.kind}${n.plan ? `:${n.plan.name}@${n.plan.quest}` : ''}${n.mob ? `:${n.mob.id}` : ''}`;
    const out = [1, 2, 3].map((seed) => rollTrack(heroGame(seed, 'Druide', 'zone:40', { outingSteps: 30 })).map(word).join('|'));
    expect(out).toEqual([
      'fight|fight|quest:Patrolling Westfall@102|objective:Patrolling Westfall@102|fight|fight|fight|quest:Poor Old Blanchy@151|objective:Poor Old Blanchy@151|fight|chest|quest:The Killing Fields@9|objective:The Killing Fields@9|adventurer|quest:Thunderbrew Lager@117|objective:Thunderbrew Lager@117|fight|quest:Red Leather Bandanas@153|objective:Red Leather Bandanas@153|rare:npc:506@40|fight|rare:npc:519@40|fight|quest:Keeper of the Flame@103|objective:Keeper of the Flame@103|adventurer|rare:npc:506@40|rare:npc:1424@40|chest|fight',
      'fight|chest|quest:Patrolling Westfall@102|objective:Patrolling Westfall@102|fight|quest:Poor Old Blanchy@151|objective:Poor Old Blanchy@151|fight|chest|fight|quest:The Killing Fields@9|objective:The Killing Fields@9|node|fight|fight|quest:Thunderbrew Lager@117|objective:Thunderbrew Lager@117|quest:Red Leather Bandanas@153|objective:Red Leather Bandanas@153|fight|fight|node|rare:npc:506@40|quest:Keeper of the Flame@103|objective:Keeper of the Flame@103|fight|fight|adventurer|fight|fight',
      'fight|fight|adventurer|quest:Patrolling Westfall@102|objective:Patrolling Westfall@102|fight|quest:Poor Old Blanchy@151|objective:Poor Old Blanchy@151|fight|quest:The Killing Fields@9|objective:The Killing Fields@9|node|node|fight|quest:Thunderbrew Lager@117|objective:Thunderbrew Lager@117|fight|adventurer|rare:npc:599@40|quest:Red Leather Bandanas@153|objective:Red Leather Bandanas@153|rare:npc:573@40|quest:Keeper of the Flame@103|objective:Keeper of the Flame@103|fight|fight|adventurer|node|chest|fight',
    ]);
  });

  it('is 5 to 30 steps, by 5', () => {
    expect([1, 5, 7, 8, 12, 30, 31, 99].map(outingLength)).toEqual([5, 5, 5, 10, 10, 30, 30, 30]);
  });

  it('a quest giver and its objective every 5 steps, the first step a fight, a chest and a stranger every 10', () => {
    for (const steps of [5, 15, 20, 30]) {
      for (const seed of [1, 2, 3, 4]) {
        const g = heroGame(seed, 'Druide', undefined, { outingSteps: steps });
        const tr = g.zone.track;
        expect(tr).toHaveLength(steps);
        expect(tr[0].kind).toBe('fight');
        const givers = tr.flatMap((n, i) => (n.kind === 'quest' ? [i] : []));
        // (A level-1 hero has fewer quests open than the track has givers: the chains open one part at a time.)
        expect(givers).toHaveLength(Math.min(steps / Z.outing.questEvery, questsOpen(g).length));
        for (const i of givers) expect(tr[i + 1]).toMatchObject({ kind: 'objective', plan: tr[i].plan });
        expect(tr.filter((n) => n.kind === 'chest').length).toBeLessThanOrEqual(Math.ceil(steps / Z.outing.per));
        expect(tr.filter((n) => n.kind === 'adventurer').length).toBeLessThanOrEqual(Math.ceil(steps / Z.outing.per));
      }
    }
  });

  it('the setting applies from the next outing', () => {
    const g = heroGame(2);
    g.dispatch({ type: 'setOutingSteps', steps: 20 });
    expect(g.player.outingSteps).toBe(20);
    expect(g.zone.track).toHaveLength(10);
    Object.assign(g.zone, { outing: 9, task: null });
    g.zone.track[9] = { kind: 'fight' };
    runUntil(g, () => g.zone.phase === 'inn');
    runUntil(g, () => g.zone.phase === 'wait');
    expect(g.zone.track).toHaveLength(20);
  });
});

describe('the bag', () => {
  it('the stone and the supplies take its first slots: Classic’s potions take a cell each, the mana potion for a hero with a mana pool', () => {
    expect(roadCells(heroGame(1, 'Druide'))).toEqual(['hearth', 'food', 'drink', 'potion', 'mana']);
    expect(bagRoom(heroGame(1, 'Druide'))).toBe(CONFIG.player.bagSize - 5);
    expect(roadCells(heroGame(1, 'Guerrier'))).toEqual(['hearth', 'food', 'potion']);
    expect(bagRoom(heroGame(1, 'Guerrier'))).toBe(CONFIG.player.bagSize - 3);
  });

  it('a save with more items than that sells the cheapest on load, as a full bag does', () => {
    const it = (name: string, price: number) => ({ name, quality: 'white', kind: 'ring', slot: 'ring', use: [], level: 1, price, stats: [] });
    const bag = Array.from({ length: 16 }, (_, i) => it(`Anneau ${i}`, 100 + i));
    bag[3] = it('Anneau bon marché', 5);
    const g = heroGame(1, 'Guerrier', undefined, { bag, gold: 0 });
    expect(g.player.bag).toHaveLength(13);
    expect(g.player.bag.map((x) => x.name)).not.toContain('Anneau bon marché');
    expect(g.player.bag.map((x) => x.name)).not.toContain('Anneau 0');
    expect(g.player.bag.map((x) => x.name)).not.toContain('Anneau 1');
    expect(g.player.gold).toBe(5 + 100 + 101);
    expect(chat(g).filter((l) => l.startsWith('Sac plein'))).toHaveLength(3);
  });
});

describe('distance from the inn', () => {
  it('the monsters\' blows grow with every step (the XP does not)', () => {
    expect(Z.far).not.toHaveProperty('xp');
    expect(Z.far.damageFrom).toBe(0);
    const g = heroGame(1);
    expect(farDamage(g.zone, 0)).toBe(1);
    expect(farDamage(g.zone, 10)).toBeCloseTo(1.15, 9);
    expect(farDamage(g.zone, 30)).toBeCloseTo(1.45, 9);
  });

  /** The first fight of a track forced to plain fights, `at` steps from the inn: its damage, and the XP of its kill. */
  const fightAt = (at: number) => {
    const g = heroGame(5, 'Guerrier', 'zone:40', { outingSteps: 30 });
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    g.zone.outing = at;
    runUntil(g, () => g.zone.phase === 'fight');
    // The monsters' blows grow by the distance: a damage-done modifier on each foe (CONFIG.zone.far.damage).
    const dmg = 1 + (g.zone.fight!.combat.units.get(g.zone.fight!.foeIds[0])!.base.damageDone.all ?? 0) / 100;
    const xp0 = xpPoints(g.player);
    runUntil(g, () => g.zone.phase !== 'fight' && g.zone.phase !== 'die');
    return { dmg, xp: xpPoints(g.player) - xp0 };
  };

  it('the same fight further out: the same XP, and harder blows from the first step', () => {
    const near = fightAt(0);
    const mid = fightAt(6);
    const far = fightAt(25);
    expect(mid.xp).toBe(near.xp);
    expect(far.xp).toBe(near.xp);
    expect(mid.dmg).toBeCloseTo(near.dmg * (1 + 6 * Z.far.damage), 9);
    expect(far.dmg).toBeCloseTo(near.dmg * (1 + 25 * Z.far.damage), 9);
    expect(near.dmg).toBe(1);
  });

  it('a quest done further out is worth the same', () => {
    const g = heroGame(3, 'Druide', 'zone:40');
    const plan = killPlan(g, normalMob(g.zoneDef()));
    expect(questXp(g, plan, 7)).toBe(questXp(g, plan, 0));
    expect(questXp(g, plan, 7) % 5).toBe(0);
    Object.assign(g.zone, { track: [{ kind: 'fight' }, { kind: 'fight' }, { kind: 'fight' }, { kind: 'objective', plan }, { kind: 'fight' }], outing: 3, task: null });
    holdTask(g, taskOf(plan), false);
    const before = xpPoints(g.player);
    const expected = questXp(g, plan, 3);
    // (A quest pays the dump's own money and nothing else: this one is given a purse.)
    plan.money = 150;
    runUntil(g, () => g.zone.quests === 1);
    const lines = chat(g);
    expect(lines.some((l) => l.startsWith(`Quête terminée : Essai. +${thousands(expected)} XP et `))).toBe(true);
    // The pack's kills come on top of the quest's XP.
    expect(xpPoints(g.player) - before).toBeGreaterThan(expected);
  });
});

describe('how far the gear holds', () => {
  it('the most steps whose ordinary fight costs at most two thirds of what a meal brings back; gear pushes it out', () => {
    const margin = Z.far.safe.share * Z.rest.eatBelow;
    const holds = (cls: ClassId, quality: GearQuality | null, level: number) => {
      const g = heroGame(1, cls, 'zone:40', { level });
      g.player.equipment = quality ? dollOf(CONTENT, cls, level, quality, g.hero.role) : {};
      const n = safeSteps(g);
      // The last fight of the outing within the margin, the next one over it.
      const k = g.hero.style === 'heal' ? Z.far.safe.selfHeal : 1;
      if (n > 0) expect(fightDamage(g, n - 1) * k).toBeLessThanOrEqual(margin + 1e-9);
      if (n < Z.outing.max) expect(fightDamage(g, n) * k).toBeGreaterThan(margin);
      return n;
    };
    // The estimate is the engine's (combat/estimate.ts fightCost): a hero in better gear holds at least as far, a bare one
    // the least, and a hunter or a rogue in purples at 18 holds the whole road. (The numbers are Phase 5's: they were
    // 0, 14, 25 and 40 steps for a mage at 30; a warrior pulling two holds 0 steps whatever he wears, and the mage with no
    // spell power on a procedural doll never wins by the estimate.)
    for (const cls of ['Chasseur', 'Voleur'] as const) {
      const row = [null, 'green', 'blue', 'purple'].map((q) => holds(cls, q as GearQuality | null, 18));
      expect(row, cls).toEqual([...row].sort((a, b) => a - b));
      expect(row[0], cls).toBe(0);
      expect(row[3], cls).toBe(Z.outing.max);
    }
    // (A rogue in greens already holds the whole road since the estimate prices a flee and a caster's mana: the gear still lowers the fight's cost.)
    const cost = (quality: GearQuality) => {
      const g = heroGame(1, 'Voleur', 'zone:40', { level: 18 });
      g.player.equipment = dollOf(CONTENT, 'Voleur', 18, quality, g.hero.role);
      return fightDamage(g, 0);
    };
    expect(holds('Voleur', 'blue', 18)).toBeGreaterThanOrEqual(holds('Voleur', 'green', 18));
    expect(cost('blue')).toBeLessThan(cost('green'));
  });

  it('the estimate is the engine’s: one solo fight against the zone’s commonest monster, × the distance', () => {
    const g = heroGame(4, 'Guerrier', 'zone:45', { outingSteps: 30, level: 30 });
    g.player.equipment = dollOf(CONTENT, 'Guerrier', 30, 'green', g.hero.role);
    // A tank pulls two (CONFIG.combat.pull.tank); the foe is the zone's commonest at the hero's level.
    expect(soloPull(g)).toBe(CONFIG.combat.pull.tank);
    const { mob, level } = typicalFoe(g);
    const foes = Array.from({ length: soloPull(g) }, (_, i) => creatureUnitOf(CONTENT, mob.id, level, { id: foeId(i), name: mob.name }));
    const hero = heroUnitOf(g);
    expect(fightDamage(g, 0)).toBeCloseTo(100 * fightCost([hero], foes, hero.id), 9);
    expect(fightDamage(g, 12)).toBeCloseTo(fightDamage(g, 0) * farDamage(g.zone, 12), 9);
    // The first fight of the outing really pulls that many.
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    g.zone.outing = 12;
    runUntil(g, () => g.zone.phase === 'fight');
    expect(g.zone.fight!.mobs).toBe(CONFIG.combat.pull.tank);
    // And its monsters hit that much harder (the distance's factor on each one).
    expect(1 + (g.zone.fight!.combat.units.get('foe0')!.base.damageDone.all ?? 0) / 100).toBeCloseTo(farDamage(g.zone, 12), 9);
  });

  it('the estimate counts the hero’s own pet: a hunter at 10 fights behind his beast, a warlock with his demon', () => {
    for (const [cls, level, pet] of [['Chasseur', 10, true], ['Chasseur', 9, false], ['Démoniste', 12, true]] as const) {
      const g = new Game({ content: CONTENT, seed: 4, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: cls === 'Chasseur' ? 'orc' : 'humain', cls }), zone: 'zone:45', level } });
      g.player.equipment = dollOf(CONTENT, cls, level, 'green', g.hero.role);
      const { mob, level: foeLevel } = typicalFoe(g);
      const foes = Array.from({ length: soloPull(g) }, (_, i) => creatureUnitOf(CONTENT, mob.id, foeLevel, { id: foeId(i), name: mob.name }));
      const hero = heroUnitOf(g);
      const alone = 100 * fightCost([hero], foes, hero.id);
      if (pet) expect(fightDamage(g, 0), `${cls} ${level}`).toBeLessThan(alone);
      else expect(fightDamage(g, 0), `${cls} ${level}`).toBeCloseTo(alone, 9);
    }
  });
});

describe('rare monsters far out', () => {
  it('past step 10 a fight may be the zone\'s rare: one or two in 30 steps, none in 10, none without one in reach', () => {
    let rares = 0;
    const seeds = 40;
    for (let seed = 1; seed <= seeds; seed++) {
      const g = heroGame(seed, 'Druide', 'zone:40', { outingSteps: 30 });
      g.zone.track.forEach((n, i) => {
        if (n.kind !== 'rare') return;
        rares++;
        expect(i).toBeGreaterThan(Z.far.rare.from);
        expect(['rare', 'rareElite']).toContain(n.mob?.rank);
      });
      expect(heroGame(seed, 'Druide', 'zone:40').zone.track.some((n) => n.kind === 'rare')).toBe(false);
      // At 30 Westfall's rares (12-26) are out of reach.
      expect(heroGame(seed, 'Druide', 'zone:40', { outingSteps: 30, level: 30 }).zone.track.some((n) => n.kind === 'rare')).toBe(false);
    }
    expect(rares / seeds).toBeGreaterThan(0.8);
    expect(rares / seeds).toBeLessThan(2.5);
  });

  it('the group gets ready, meets the rare alone, and it drops its table once, like any monster: no prize', () => {
    // Sergeant Brashclaw (18) with a table of one sure item: the kill's single roll is the only one (no extra, no prize).
    const content = cloneContent();
    content.lootTables['test:rare'] = { rows: [{ chance: 100, item: 'item:2589' }] };
    content.zones.find((z) => z.id === 'zone:40')!.mobs.find((m) => m.name === 'Sergeant Brashclaw')!.loot = 'test:rare';
    // (A hunter: his pet holds the rare. A warrior of 18 dies to it on the engine's fights.)
    const save = trainedSave(content, { name: 'Testeur', race: 'nain', cls: 'Chasseur' });
    const g = new Game({ content: assertContent(content), seed: 2, save: { ...save, zone: 'zone:40', level: 18, outingSteps: 30, equipment: dollOf(content, 'Chasseur', 18, 'blue') } });
    g.settings.invitePolicy = 'none';
    const mob = g.zoneDef().mobs.find((m) => m.name === 'Sergeant Brashclaw')!;
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    g.zone.track[21] = { kind: 'rare', mob };
    g.zone.outing = 21;
    g.group[0].hp = 70;

    runUntil(g, () => g.zone.phase === 'rest');
    runUntil(g, () => g.zone.phase === 'fight');
    expect(g.zone.fight).toMatchObject({ rareNode: true, mobs: 1, rank: 'rare', name: mob.name });
    // Its drop waits in the loot window with the rest of the corpse: one Linen Cloth, in one row, with no prize.
    runUntil(g, () => !!g.loot);
    const items = g.loot!.rows.flatMap((r) => (r.kind === 'item' ? [r] : []));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ count: 1, it: { id: 'item:2589' } });
    expect(items[0]).not.toHaveProperty('prize');
    // The step done, and its loot window taken (« Tout ramasser » when its time is up).
    runUntil(g, () => g.zone.outing === 22 && !g.loot);
    const lines = chat(g);
    expect(lines.some((l) => l.startsWith(`Tu te prépares avant d’affronter ${mob.name}`))).toBe(true);
    expect(lines.some((l) => l.startsWith(`Un monstre rare rôde : ${mob.name} !`))).toBe(true);
    expect(lines.some((l) => l.includes('le butin de'))).toBe(false);
    expect(g.zone.track[21].done).toBe(true);
  });
});

describe('meals and supplies', () => {
  /** A hero who just won a fight, low on life (and on mana, `mana`), with `food` (and `drink`) left; `setup` before the fight. */
  const lowAfterFight = (food: number, hearthWhenOut = true, cls: ClassId = 'Guerrier', setup?: (g: Game) => void, drink = 0, mana = 100) => {
    const g = heroGame(5, cls, undefined, { supplies: { food, drink }, hearthWhenOut });
    setup?.(g);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    runUntil(g, () => g.zone.phase === 'die');
    // 1 %, not 20: the loot window now regenerates the time stood (issue #31), which would lift 20 % past the rest floor.
    g.group[0].hp = 1;
    g.group[0].mana = mana;
    chat(g);
    // Past the loot window too (its time up, the rule takes it all).
    runUntil(g, () => g.zone.phase !== 'die' && g.zone.phase !== 'loot');
    return g;
  };
  const second = (g: Game, s: number) => {
    for (let t = 0; t < s * 1000; t += CONFIG.tickMs) g.step();
  };

  it('a meal eats one food: its points come back at its tier’s rate (Classic’s × mealK), the natural rest on top', () => {
    const g = lowAfterFight(3);
    expect(g.zone.phase).toBe('rest');
    const tier = carriedTier(g, 'food');
    expect(tier.name).toBe(supplyName(CONTENT, 'food', 1));
    expect(g.player.supplies.food).toBe(2);
    expect(chat(g).some((l) => l.includes(`${tier.name} (encore 2)`))).toBe(true);
    // A level-1 warrior has 60 life: the bread's 61 points in 18 s, × mealK, a second; the natural 4 % on top.
    const rate = supplyRate(g, 'food', tier);
    expect(rate).toBeCloseTo((61 / 18 / heroSheet(g.content, g.player).life) * 100 * Z.rest.mealK, 6);
    expect(g.zone.meal.food.rate).toBe(rate);
    expect(g.zone.meal.food.left).toBeCloseTo(supplyShare(g, 'food', tier), 6);
    const hp = g.group[0].hp;
    second(g, 1);
    expect(g.group[0].hp).toBeCloseTo(hp + rate + Z.rest.natural, 6);
  });

  it('a unit gives back its points, no more: a second one when the first won’t take the hero over 80 %, then the natural rest', () => {
    // +200 Endurance: ≈ 1 900 life, the bread's 61 points ≈ 3 % of it.
    const g = lowAfterFight(3, true, 'Guerrier', (x) => {
      x.player.equipment.chest = { name: 'Plastron d’essai', quality: 'green', kind: 'chest', slot: 'chest', use: ['Guerrier'], level: 1, price: 10, stats: [{ stat: 'Endurance', v: 200 }] };
      x.player.autoEquip = false;
    });
    const tier = carriedTier(g, 'food');
    const share = supplyShare(g, 'food', tier);
    expect(share).toBeLessThan(5);
    expect(g.player.supplies.food).toBe(1);
    expect(g.zone.meal.food.left).toBeCloseTo(2 * share, 6);
    expect(chat(g).some((l) => l.includes(`${tier.name} ×2 (encore 1)`))).toBe(true);
    // Its points come back at the tier's rate, Classic's 18 s a unit (mealK 1): 5 s later the meal has given 5 s of them, and is not over.
    const rate = g.zone.meal.food.rate;
    second(g, 5);
    expect(g.zone.phase).toBe('rest');
    expect(g.zone.meal.food.left).toBeCloseTo(2 * share - 5 * rate, 6);
  });

  it('a hero who spends mana drinks the same way, against their mana; the meal’s length goes with the tier', () => {
    const g = lowAfterFight(3, true, 'Prêtre', undefined, 3, 10);
    const tier = carriedTier(g, 'drink');
    expect(g.player.supplies.drink).toBe(2);
    const rate = supplyRate(g, 'drink', tier);
    expect(rate).toBeCloseTo((151 / 18 / heroSheet(g.content, g.player).mana!) * 100 * Z.rest.mealK, 6);
    expect(g.zone.meal.drink).toMatchObject({ rate });
    const mana = g.group[0].mana;
    second(g, 1);
    expect(g.group[0].mana).toBeCloseTo(mana + rate + Z.rest.natural, 6);
    // A higher tier for a level-20 hero: a quicker meal than the stale bread.
    const vet = heroGame(5, 'Druide', 'zone:40');
    const best = carriedTier(vet, 'food');
    expect(best.level).toBe(15);
    expect(mealSeconds(vet, 'food', best)).toBeLessThan(mealSeconds(vet, 'food', CONTENT.supplies.food[0]) * 0.7);
  });

  it('with nothing left: the slow rest, or the hearthstone home', () => {
    const slow = lowAfterFight(0, false);
    expect(slow.zone.phase).toBe('rest');
    expect(slow.zone.meal.food.left).toBe(0);
    const hp = slow.group[0].hp;
    for (let t = 0; t < 1000; t += CONFIG.tickMs) slow.step();
    expect(slow.group[0].hp).toBeCloseTo(hp + Z.rest.natural, 6);

    const home = lowAfterFight(0, true);
    expect(home.zone.phase).toBe('inn');
    expect(chat(home).some((l) => l.startsWith('Plus de provisions'))).toBe(true);
  });

  it('only a hero who spends mana drinks, and buys drinks', () => {
    const warrior = heroGame(6, 'Guerrier', undefined, { supplies: { food: 0, drink: 0 }, gold: 1000 });
    const priest = heroGame(6, 'Prêtre', undefined, { supplies: { food: 0, drink: 0 }, gold: 1000 });
    for (const g of [warrior, priest]) {
      Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - CONFIG.tickMs, shopDone: false });
      g.step();
    }
    // (The merchant sells no potion below level 3, nor a mana potion below 14: a level-1 hero buys none.)
    expect(warrior.player.supplies).toEqual({ food: 5, drink: 0, potion: 0, mana: 0 });
    expect(priest.player.supplies).toEqual({ food: 5, drink: 5, potion: 0, mana: 0 });
  });

  it('before an objective, the group eats to full, with supplies', () => {
    const g = heroGame(7, 'Druide', 'zone:40');
    const plan = killPlan(g, normalMob(g.zoneDef()));
    Object.assign(g.zone, { track: [{ kind: 'objective', plan }, { kind: 'fight' }], outing: 0, task: null });
    holdTask(g, taskOf(plan, [], { ready: false }), false);
    // (Under the meal's floor of the objective: the walk's regeneration brings a 95 % hero back to full on its own.)
    g.group[0].hp = 60;
    const food = g.player.supplies.food;
    runUntil(g, () => g.zone.phase === 'rest');
    expect(g.player.supplies.food).toBe(food - 1);
    expect(chat(g).some((l) => l.startsWith('Tu te prépares avant d’abattre'))).toBe(true);
  });
});

describe('the hearthstone', () => {
  it('in mid-outing: home from that step; the quest in hand comes back next time', () => {
    const g = heroGame(8);
    const zd = g.zoneDef();
    const quest = currentQuest(g, zd)!;
    const plan = planQuest(g, quest);
    g.zone.track = [{ kind: 'fight' }, { kind: 'quest', plan }, { kind: 'objective', plan }, ...Array.from({ length: 7 }, () => ({ kind: 'fight' as const }))];
    // Used while the giver hands out the quest: home once they're done talking.
    runUntil(g, () => g.zone.event?.kind === 'quest');
    expect(g.dispatch({ type: 'hearth' })).toBe(true);
    expect(g.zone.hearth).toBe(true);
    runUntil(g, () => g.zone.phase === 'inn');
    expect(g.zone.outing).toBe(2);
    expect(g.zone.task).toBeNull();
    expect(chat(g).some((l) => /^Tu utilises ta pierre de foyer pour rentrer à .* \(étape 2\/10\)\.$/.test(l))).toBe(true);
    runUntil(g, () => g.zone.phase === 'wait');
    expect(g.zone.outing).toBe(0);
    expect(g.player.questsDone).toEqual([]);
    expect(g.zone.track.find((n) => n.kind === 'quest')!.plan!.name).toBe(plan.name);
  });

  it('used during a fight: home once it is won', () => {
    const g = heroGame(14);
    runUntil(g, () => g.zone.phase === 'come');
    const k = g.zone.outing;
    g.dispatch({ type: 'hearth' });
    expect(chat(g).some((l) => l.includes('après ce combat'))).toBe(true);
    expect(g.zone.phase).toBe('come');
    runUntil(g, () => g.zone.phase === 'inn');
    expect(g.zone.outing).toBe(k + 1);
  });

  it('used again it is put away; refused on the way to the inn, to another zone, in a dungeon', () => {
    const g = heroGame(9);
    expect(g.dispatch({ type: 'hearth' })).toBe(true);
    expect(g.dispatch({ type: 'hearth' })).toBe(true);
    expect(g.zone.hearth).toBe(false);
    g.zone.phase = 'inn';
    expect(g.dispatch({ type: 'hearth' })).toBe(false);
    g.zone.phase = 'wait';
    g.dispatch({ type: 'travel', zoneId: 'zone:40' });
    expect(g.dispatch({ type: 'hearth' })).toBe(false);
    g.mode = 'dungeon';
    expect(g.dispatch({ type: 'hearth' })).toBe(false);
  });

  it('used while a ghost: home on the resurrection, without the meal', () => {
    const g = heroGame(10);
    Object.assign(g.zone, { phase: 'dead', t: 0, outing: 4 });
    g.group[0].hp = 0;
    g.dispatch({ type: 'hearth' });
    const food = g.player.supplies.food;
    runUntil(g, () => g.zone.phase !== 'dead');
    expect(g.zone.phase).toBe('inn');
    expect(g.player.supplies.food).toBe(food);
  });
});

describe('the innkeeper', () => {
  /** A hero landing at the inn, just before the group is in; « Ouvrir la boutique chaque nuit » on unless said. */
  const atInn = (over: Record<string, unknown> = {}, innShop = true) => {
    // The bag slots full of the biggest bags: the goods vendor has no news, the window stays shut unless the night falls short.
    const g = heroGame(11, 'Druide', undefined, { gold: 100000, bags: bigBags(), ...over });
    g.settings.innShop = innShop;
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    return g;
  };

  it('by default, the window only opens when the restock fell short', () => {
    expect(DEFAULT_SETTINGS.innShop).toBe(false);
    // Enough gold for all of it: the restock alone, and the night goes on.
    const rich = atInn({ supplies: { food: 1, drink: 1 } }, false);
    expect(rich.player.supplies).toEqual({ food: 5, drink: 5, potion: 0, mana: 0 });
    expect(rich.zone.shop).toBeNull();
    const t = rich.zone.t;
    rich.step();
    expect(rich.zone.t).toBeGreaterThan(t);
    // Not enough gold for all of it: the window, to show what is missing.
    const price = supplyPrice(CONTENT, 'food', 1);
    const poor = atInn({ gold: 2 * price, supplies: { food: 0, drink: 0 } }, false);
    expect(poor.player.supplies.food + poor.player.supplies.drink).toBe(2);
    expect(poor.zone.shop).not.toBeNull();
    // Nothing kept for the road (a restock of 0, the player's choice) and none left: no window, the restock was done.
    const none = atInn({ supplies: { food: 0, drink: 3 }, restock: { food: 0, drink: 5, potion: 0, mana: 0 } }, false);
    expect(none.player.supplies).toEqual({ food: 0, drink: 5, potion: 0, mana: 0 });
    expect(none.zone.shop).toBeNull();
    // A restock above 0 that the gold can't buy at all: the window.
    const broke = atInn({ gold: 0, supplies: { food: 0, drink: 5 }, restock: { food: 5, drink: 5 } }, false);
    expect(broke.player.supplies).toEqual({ food: 0, drink: 5, potion: 0, mana: 0 });
    expect(broke.zone.shop).not.toBeNull();
  });

  it('restocks up to the amounts, opens the window, and the night waits for it', () => {
    const g = atInn({ supplies: { food: 1, drink: 4 }, restock: { food: 6, drink: 6, potion: 0, mana: 0 } });
    const price = supplyPrice(g.content, 'food', g.player.level);
    expect(supplyPrice(g.content, 'drink', g.player.level)).toBe(price);
    expect(g.player.supplies).toEqual({ food: 6, drink: 6, potion: 0, mana: 0 });
    expect(g.zone.spent).toBe(7 * price);
    expect(chat(g).some((l) => l.startsWith('Tu achètes à l’aubergiste : 5 × ') && l.includes('2 × '))).toBe(true);
    expect(g.zone.shop).not.toBeNull();
    const t = g.zone.t;
    simulate(g, I.shopMs / 2);
    expect(g.zone.t).toBe(t);
    expect(g.zone.shop).not.toBeNull();
    simulate(g, I.shopMs / 2 + CONFIG.tickMs);
    expect(g.zone.shop).toBeNull();
    expect(g.zone.t).toBeGreaterThan(t);
    runUntil(g, () => g.zone.phase === 'wait');
    expect(g.group[0]).toMatchObject({ hp: 100, mana: 100 });
  });

  it('buying restarts the countdown; « Repartir » closes it; buying is only done there', () => {
    const g = atInn();
    simulate(g, I.shopMs * 0.75);
    const food = g.player.supplies.food;
    const gold = g.player.gold;
    expect(g.dispatch({ type: 'buy', kind: 'food', n: 5 })).toBe(true);
    expect(g.player.supplies.food).toBe(food + 5);
    expect(g.player.gold).toBe(gold - 5 * supplyPrice(g.content, 'food', g.player.level));
    expect(g.zone.shop!.t).toBe(0);
    simulate(g, I.shopMs * 0.75);
    expect(g.zone.shop).not.toBeNull();
    g.dispatch({ type: 'closeShop' });
    expect(g.zone.shop).toBeNull();
    runUntil(g, () => g.zone.phase === 'wait');
    expect(g.dispatch({ type: 'buy', kind: 'food', n: 1 })).toBe(false);
  });

  it('short of gold: buys what it can; capped at the max', () => {
    const price = supplyPrice(CONTENT, 'food', 1);
    const poor = atInn({ gold: 3 * price + 1, supplies: { food: 0, drink: 0 }, restock: { food: 5, drink: 5 } });
    expect(poor.player.supplies.food + poor.player.supplies.drink).toBe(3);
    expect(poor.player.gold).toBe(1);
    expect(chat(poor).some((l) => l.startsWith('Pas assez d’argent'))).toBe(true);
    const full = atInn({ supplies: { food: CONFIG.supplies.max, drink: 0 } });
    expect(full.dispatch({ type: 'buy', kind: 'food', n: 1 })).toBe(false);
  });

  it('with the window off, the restock alone and an unchanged night', () => {
    const g = heroGame(12, 'Druide', undefined, { supplies: { food: 0, drink: 0 }, gold: 1000, bags: bigBags() });
    g.dispatch({ type: 'setInnShop', on: false });
    Object.assign(g.zone, { phase: 'inn', t: 0, shopDone: false });
    simulate(g, I.hearthMs + I.stayMs + I.walkMs + 100);
    expect(g.zone.phase).toBe('wait');
    expect(g.player.supplies).toEqual({ food: 5, drink: 5, potion: 0, mana: 0 });
  });

  it('the night’s restock buys the pick, the best of the hero’s level by default: the old tier carried is taken back first', () => {
    const g = atInn({ level: 5, supplies: { food: 3, drink: 2 }, supplyLevel: { food: 1, drink: 1 } });
    expect(g.player.supplyLevel).toEqual({ food: 5, drink: 5, potion: 3, mana: 5 });
    expect(g.player.supplies).toEqual({ food: 5, drink: 5, potion: 3, mana: 0 });
    const lines = chat(g);
    // A fifth of their price: 3 × 5 pc, 2 × 5 pc.
    expect(lines).toContain(`L’aubergiste te reprend 3 × Tough Hunk of Bread (${money(3)}).`);
    expect(lines).toContain(`L’aubergiste te reprend 2 × Refreshing Spring Water (${money(2)}).`);
    expect(lines.some((l) => l.startsWith('Tu achètes à l’aubergiste : 5 × Freshly Baked Bread, 5 × Ice Cold Milk'))).toBe(true);
  });

  it('a lower tier picked: the night keeps it, the fresh bread carried goes back; a poor hero keeps and tops up what they carry', () => {
    const g = atInn({ level: 5, supplies: { food: 2, drink: 5 }, supplyLevel: { food: 5, drink: 5 }, supplyPick: { food: 1, drink: 0 } });
    expect(g.player.supplyLevel).toEqual({ food: 1, drink: 5, potion: 3, mana: 5 });
    expect(g.player.supplies.food).toBe(5);
    expect(chat(g)).toContain(`L’aubergiste te reprend 2 × Freshly Baked Bread (${money(10)}).`);
    // 5 fresh breads cost 1 pa 25 pc: 30 pc (and the 2 pc back) don't pay for them. The stale bread, topped up for 15 pc.
    const poor = atInn({ level: 5, gold: 30, supplies: { food: 2, drink: 5 }, supplyLevel: { food: 1, drink: 5 } }, false);
    expect(poor.player.supplyLevel.food).toBe(1);
    expect(poor.player.supplies.food).toBe(5);
    expect(poor.player.gold).toBe(15);
  });

  it('« Acheter » on a tier: not above the hero’s level; another tier takes the one carried back and becomes the pick', () => {
    const g = atInn({ level: 5 });
    expect(g.player.supplyLevel.food).toBe(5);
    chat(g);
    expect(g.dispatch({ type: 'buy', kind: 'food', n: 1, level: 15 })).toBe(false);
    expect(chat(g)).toContain('Il faut être niveau 15.');
    const n = g.player.supplies.food;
    expect(g.dispatch({ type: 'buy', kind: 'food', n: 5, level: 1 })).toBe(true);
    expect(g.player).toMatchObject({ supplies: { food: 5 }, supplyLevel: { food: 1 }, supplyPick: { food: 1 } });
    const lines = chat(g);
    expect(lines).toContain(`L’aubergiste te reprend ${n} × Freshly Baked Bread (${money(Math.floor(n * 25 * CONFIG.supplies.sellBack))}).`);
    expect(lines).toContain(`Tu achètes 5 × Tough Hunk of Bread (${money(25)}). L’aubergiste t’en gardera désormais chaque nuit.`);
    // The same tier again: no buy-back, no new pick. The best one back: picked, « Toujours la meilleure » off until set again.
    expect(g.dispatch({ type: 'buy', kind: 'food', n: 1, level: 1 })).toBe(true);
    expect(g.player.supplies.food).toBe(6);
    expect(g.dispatch({ type: 'buy', kind: 'food', n: 1, level: 5 })).toBe(true);
    expect(g.player).toMatchObject({ supplies: { food: 1 }, supplyLevel: { food: 5 }, supplyPick: { food: 5 } });
    expect(g.dispatch({ type: 'pickSupply', kind: 'food', level: 0 })).toBe(true);
    expect(g.dispatch({ type: 'buy', kind: 'food', n: 1, level: 5 })).toBe(true);
    expect(g.player.supplyPick.food).toBe(0);
  });

  it('the night’s pick, set anywhere: a tier up to the hero’s level, or 0 for the best', () => {
    const g = heroGame(15, 'Druide', 'zone:40');
    expect(pickedTier(g, 'food').level).toBe(15);
    expect(g.dispatch({ type: 'pickSupply', kind: 'food', level: 25 })).toBe(false);
    expect(g.dispatch({ type: 'pickSupply', kind: 'food', level: 7 })).toBe(false);
    expect(g.dispatch({ type: 'pickSupply', kind: 'food', level: 5 })).toBe(true);
    expect(pickedTier(g, 'food').level).toBe(5);
    expect(chat(g)).toContain('L’aubergiste te gardera chaque nuit : Freshly Baked Bread.');
    expect(g.dispatch({ type: 'pickSupply', kind: 'food', level: 0 })).toBe(true);
    expect(pickedTier(g, 'food').level).toBe(15);
    // A warrior doesn't drink.
    expect(heroGame(16, 'Guerrier').dispatch({ type: 'pickSupply', kind: 'drink', level: 1 })).toBe(false);
  });

  it('a new tier at the hero’s level opens the window on it, once a session; a pinned pick keeps its tier', () => {
    const g = atInn({ level: 5, supplies: { food: 2, drink: 2 }, supplyLevel: { food: 1, drink: 1 } }, false);
    expect(g.zone.shop?.supplies).toEqual(['food', 'drink']);
    expect(chat(g)).toContain('L’aubergiste a du nouveau à ton niveau : Freshly Baked Bread, Ice Cold Milk.');
    g.dispatch({ type: 'closeShop' });
    runUntil(g, () => g.zone.phase === 'wait');
    // The next night, nothing new: no window.
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    expect(g.zone.shop).toBeNull();
    // The stale bread pinned at level 15: the cornbread is news, the restock keeps the stale bread.
    const pinned = atInn({ level: 15, supplies: { food: 2, drink: 2 }, supplyLevel: { food: 1, drink: 1 }, supplyPick: { food: 1, drink: 0 } }, false);
    expect(pinned.zone.shop?.supplies).toEqual(['food', 'drink']);
    // (The potions' tiers are the merchant's sold ones: Lesser Healing (3) and Lesser Mana (14) at level 15.)
    expect(pinned.player.supplyLevel).toEqual({ food: 1, drink: 15, potion: 3, mana: 14 });
  });

  it('called into a dungeon on the way to the Town: the switch is made there too, the window shut', () => {
    const g = heroGame(17, 'Druide', undefined, { level: 5, gold: 1000, supplies: { food: 1, drink: 1 }, supplyLevel: { food: 1, drink: 1 } });
    Object.assign(g.zone, { phase: 'inn', t: 100, shopDone: false });
    g.takeEvents();
    townErrands(g);
    expect(g.player.supplyLevel).toEqual({ food: 5, drink: 5, potion: 3, mana: 5 });
    expect(g.player.supplies).toEqual({ food: 5, drink: 5, potion: 3, mana: 0 });
    expect(g.zone.shop).toBeNull();
    // No night at the Town: no receipt for the title card.
    expect(g.takeEvents().some((e) => e.type === 'errands')).toBe(false);
  });

  /** The night's `errands` events. */
  const errandsOf = (events: SimEvent[]) => events.flatMap((e) => (e.type === 'errands' ? [e] : []));

  it('the restock says what it bought, per kind, and what it paid', () => {
    const g = heroGame(11, 'Druide', undefined, { gold: 100000, supplies: { food: 1, drink: 4 }, restock: { food: 6, drink: 6, potion: 0, mana: 0 } });
    const price = supplyPrice(g.content, 'food', g.player.level);
    expect(restock(g)).toEqual({
      spent: 7 * price,
      short: false,
      bought: { food: { n: 5, name: supplyName(g.content, 'food', 1) }, drink: { n: 2, name: supplyName(g.content, 'drink', 1) } },
    });
    // Nothing missing: nothing bought.
    expect(restock(g)).toEqual({ spent: 0, short: false, bought: {} });
  });

  it('every night at the Town: the receipt on the window, and an `errands` event once, window or not', () => {
    const g = atInn({ supplies: { food: 1, drink: 4 }, restock: { food: 6, drink: 6, potion: 0, mana: 0 } });
    const price = supplyPrice(g.content, 'food', g.player.level);
    const bought = { food: { n: 5, name: supplyName(g.content, 'food', 1) }, drink: { n: 2, name: supplyName(g.content, 'drink', 1) } };
    expect(g.zone.shop).toMatchObject({ bought, spent: 7 * price, repaired: 0, short: false, repairShort: false });
    const events = g.takeEvents();
    const [e, ...more] = errandsOf(events);
    expect(more).toEqual([]);
    expect(e).toMatchObject({ bought, spent: 7 * price, repaired: 0, short: false, repairShort: false, sold: { n: 0 } });
    // Told before the window opens.
    expect(events.findIndex((x) => x.type === 'errands')).toBeLessThan(events.findIndex((x) => x.type === 'shop'));
    g.dispatch({ type: 'closeShop' });
    runUntil(g, () => g.zone.phase === 'wait');
    expect(errandsOf(g.takeEvents())).toEqual([]);
    // The window shut (nothing asks for it): the event all the same, for the title card.
    const shut = atInn({ supplies: { food: 1, drink: 1 }, restock: { food: 5, drink: 5, potion: 0, mana: 0 } }, false);
    expect(shut.zone.shop).toBeNull();
    expect(errandsOf(shut.takeEvents())).toEqual([expect.objectContaining({ spent: 8 * price, bought: { food: { n: 4, name: bought.food.name }, drink: { n: 4, name: bought.drink.name } } })]);
  });

  it('a tab click (shopTouch) restarts the countdown, and does nothing else; nothing at all with no window', () => {
    const g = atInn();
    simulate(g, I.shopMs * 0.75);
    expect(g.zone.shop!.t).toBeGreaterThan(0);
    const supplies = { ...g.player.supplies };
    const gold = g.player.gold;
    expect(g.dispatch({ type: 'shopTouch' })).toBeUndefined();
    expect(g.zone.shop!.t).toBe(0);
    expect(g.player).toMatchObject({ supplies, gold });
    simulate(g, I.shopMs * 0.75);
    expect(g.zone.shop).not.toBeNull();
    g.dispatch({ type: 'closeShop' });
    const before = fingerprint(g);
    g.dispatch({ type: 'shopTouch' });
    expect(g.zone.shop).toBeNull();
    expect(fingerprint(g)).toBe(before);
  });

  it('names follow the hero level, like the vendor tiers', () => {
    expect(supplyName(CONTENT, 'food', 1)).toBe('Tough Hunk of Bread');
    expect(supplyName(CONTENT, 'food', 14)).toBe('Freshly Baked Bread');
    expect(supplyName(CONTENT, 'drink', 60)).toBe('Morning Glory Dew');
    // The genre's prices: the bread and the water at 5 pc, the cornbread at 1 pa, the cherry pie at 8 pa.
    expect([1, 5, 15, 45].map((l) => supplyPrice(CONTENT, 'food', l))).toEqual([5, 25, 100, 800]);
    expect(supplyPrice(CONTENT, 'drink', 60)).toBe(800);
  });
});

describe('the potions at the merchant', () => {
  const atInn = (over: Record<string, unknown> = {}, innShop = true) => {
    const g = heroGame(11, 'Druide', undefined, { gold: 100000, bags: bigBags(), ...over });
    g.settings.innShop = innShop;
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    return g;
  };
  /** The potion the hero carries, by name, as an item of the world (what a corpse drops). */
  const drop = (id: string): Item => ({ ...CONTENT.items[id] });

  it('the night’s restock buys three of the best potion the merchant sells for the level, at the hero’s price, in a line of the merchant’s own', () => {
    expect(CONFIG.supplies.restock.potion).toBe(3);
    const g = atInn({ level: 5, supplies: { food: 5, drink: 5, potion: 0, mana: 0 }, restock: { food: 5, drink: 5, potion: 3, mana: 0 } });
    expect(g.player.supplies.potion).toBe(3);
    expect(g.player.supplyLevel.potion).toBe(3);
    expect(carriedTier(g, 'potion').name).toBe('Lesser Healing Potion');
    expect(g.zone.spent).toBe(3 * supplyCost(g, 'potion'));
    expect(chat(g).some((l) => l.startsWith('Tu achètes au marchand : 3 × Lesser Healing Potion'))).toBe(true);
    // No restock, no potion: the player's choice.
    const none = atInn({ level: 5, supplies: { food: 5, drink: 5, potion: 0, mana: 0 }, restock: { food: 5, drink: 5, potion: 0, mana: 0 } });
    expect(none.player.supplies.potion).toBe(0);
  });

  it('the night buys them after the Forge, and only with the gold over the reserve (a whole broken gear’s repair and a full restock of the meals)', () => {
    /** A hero at 12, fed, their worn gear at half, with the repair bill, the reserve and a potion's price over it, less `short`. */
    const night = (short: number) => {
      // (The bag slots are full: the goods vendor's news would open the window for the gold this hero has over.)
      const g = heroGame(11, 'Druide', undefined, { level: 12, supplies: { food: 5, drink: 5, potion: 0, mana: 0 }, bags: bigBags() });
      g.player.autoRepair = true;
      for (const it of Object.values(g.player.equipment)) if (it && it.maxDur) it.dur = Math.round(it.maxDur / 2);
      const bill = repairBill(g);
      expect(bill).toBeGreaterThan(0);
      g.player.gold = bill + potionReserve(g) + supplyCost(g, 'potion', pickedTier(g, 'potion')) - short;
      g.settings.innShop = false;
      g.settings.autoTrain = false;
      Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
      runUntil(g, () => g.zone.shopDone);
      return g;
    };
    // Gold for the repairs, the reserve and one potion: the gear whole, one potion, the reserve left in the purse.
    const one = night(0);
    expect(repairBill(one)).toBe(0);
    expect(one.player.supplies.potion).toBe(1);
    expect(one.player.gold).toBe(potionReserve(one));
    // A copper short of it: the repairs still paid in full, no potion, and the Town window stays shut for it.
    const none = night(1);
    expect(repairBill(none)).toBe(0);
    expect(none.player.supplies.potion).toBe(0);
    expect(none.zone.shop).toBeNull();
  });

  /** The world where the merchant sells the healing potion of level 12 too (the shipped one sells only the Lesser: a second sold tier is what a tier switch needs). */
  const twoSold = (): Content => {
    const c = cloneContent();
    c.supplies.potion.find((t) => t.level === 12)!.sold = true;
    return assertContent(c);
  };
  const atInnIn = (content: Content, over: Record<string, unknown> = {}) => {
    const g = new Game({ content, seed: 11, save: { ...trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Druide' }), gold: 100000, bags: bigBags(), ...over } });
    g.settings.invitePolicy = 'none';
    g.settings.innShop = true;
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    return g;
  };

  it('a new sold tier is taken at night with the old one sold back (a fifth of its price) by the merchant, and a pinned pick keeps its tier', () => {
    const c = twoSold();
    const g = atInnIn(c, { level: 12, supplies: { food: 5, drink: 5, potion: 2, mana: 0 }, supplyLevel: { food: 5, drink: 5, potion: 3, mana: 0 } });
    expect(g.player.supplyLevel.potion).toBe(12);
    expect(g.player.supplies.potion).toBe(3);
    expect(chat(g)).toContain(`Le marchand te reprend 2 × Lesser Healing Potion (${money(Math.floor(2 * 100 * CONFIG.supplies.sellBack))}).`);
    const pinned = atInnIn(c, { level: 12, supplies: { food: 5, drink: 5, potion: 0, mana: 0 }, supplyLevel: { food: 5, drink: 5, potion: 3, mana: 0 }, supplyPick: { food: 0, drink: 0, potion: 3, mana: 0 } });
    expect(pinned.player.supplyLevel.potion).toBe(3);
    expect(pinned.player.supplies.potion).toBe(3);
  });

  it('« Acheter »: up to the cap, as far as the gold goes, the tier bought is the one carried and the night’s pick', () => {
    const g = atInnIn(twoSold(), { level: 12, supplies: { food: 5, drink: 5, potion: 3, mana: 0 }, supplyLevel: { food: 5, drink: 5, potion: 12, mana: 0 } });
    simulate(g, I.shopMs * 0.5);
    const gold = g.player.gold;
    const price = supplyCost(g, 'potion');
    expect(price).toBeGreaterThan(0);
    expect(g.dispatch({ type: 'buy', kind: 'potion', n: 5 })).toBe(true);
    expect(g.player.supplies.potion).toBe(8);
    expect(g.player.gold).toBe(gold - 5 * price);
    // Another tier: the carried units go back first (the hero keeps no more than the cap of the new one).
    expect(g.dispatch({ type: 'buy', kind: 'potion', n: 2, level: 3 })).toBe(true);
    expect(g.player.supplyLevel.potion).toBe(3);
    expect(g.player.supplies.potion).toBe(2);
    expect(g.player.supplyPick.potion).toBe(3);
    // A tier above the hero's level is refused; so is the cap.
    expect(g.dispatch({ type: 'buy', kind: 'potion', n: 1, level: 21 })).toBe(false);
    const full = atInnIn(twoSold(), { level: 12, supplies: { food: 5, drink: 5, potion: CONFIG.supplies.max, mana: 0 }, supplyLevel: { food: 5, drink: 5, potion: 12, mana: 0 } });
    expect(full.dispatch({ type: 'buy', kind: 'potion', n: 1 })).toBe(false);
    expect(full.player.supplies.potion).toBe(CONFIG.supplies.max);
  });

  it('« Acheter » refuses a potion the merchant does not sell, with a red line, and keeps the pick to what he sells', () => {
    const g = atInn({ level: 22, supplies: { food: 5, drink: 5, potion: 3, mana: 3 }, supplyLevel: { food: 5, drink: 5, potion: 3, mana: 14 } });
    simulate(g, I.shopMs * 0.5);
    chat(g);
    const gold = g.player.gold;
    expect(g.dispatch({ type: 'buy', kind: 'potion', n: 1, level: 21 })).toBe(false);
    expect(g.dispatch({ type: 'buy', kind: 'mana', n: 1, level: 22 })).toBe(false);
    expect(chat(g)).toEqual(['Le marchand ne vend pas cette potion.', 'Le marchand ne vend pas cette potion.']);
    expect(g.player.gold).toBe(gold);
    expect(g.dispatch({ type: 'pickSupply', kind: 'potion', level: 21 })).toBe(false);
    expect(g.player.supplyPick.potion).toBe(0);
    // What he sells is bought, and the merchant says so.
    expect(g.dispatch({ type: 'buy', kind: 'mana', n: 1, level: 14 })).toBe(true);
    expect(g.player.supplies.mana).toBe(4);
  });

  it('the mana potion is a supply of every hero with a mana pool, the Life Tap warlock included, and takes a bag cell', () => {
    for (const cls of ['Druide', 'Mage', 'Prêtre', 'Paladin', 'Chasseur', 'Chaman', 'Démoniste'] as const) {
      const g = heroGame(1, cls);
      expect(supplyKinds(g), cls).toContain('mana');
      expect(roadCells(g), cls).toContain('mana');
    }
    for (const cls of ['Guerrier', 'Voleur'] as const) expect(supplyKinds(heroGame(1, cls)), cls).not.toContain('mana');
    // A potion is no meal: the meal's kinds stay food and drink.
    expect(mealKinds(heroGame(1, 'Mage'))).toEqual(['food', 'drink']);
  });

  it('the merchant sells a tier only from its level, and below it the night buys nothing and nothing breaks: the healing potion from 3, the mana one from 14', () => {
    expect([2, 3, 13, 14].map((level) => [sellable(CONTENT, 'potion', level)?.level ?? null, sellable(CONTENT, 'mana', level)?.level ?? null])).toEqual([[null, null], [3, null], [3, null], [3, 14]]);
    // Level 2 (a hero who carries no potion): the restock buys none of either, says nothing of them, and the meals are bought as ever.
    const low = atInn({ level: 2, supplies: { food: 0, drink: 0, potion: 0, mana: 0 } });
    expect(low.player.supplies).toEqual({ food: 5, drink: 5, potion: 0, mana: 0 });
    expect(chat(low).some((l) => l.includes('marchand'))).toBe(false);
    expect(pickedSale(low, 'potion')).toBeNull();
    expect(supplyNews(low)).toEqual([]);
    // A tier of the line looted below the merchant's first (Minor Healing, 1): carried, and the night leaves it as it is, topped up by nothing.
    const minor = atInn({ level: 2, supplies: { food: 5, drink: 5, potion: 2, mana: 0 }, supplyLevel: { food: 1, drink: 1, potion: 1, mana: 0 } });
    expect(minor.player.supplies.potion).toBe(2);
    expect(carriedTier(minor, 'potion').name).toBe('Minor Healing Potion');
    // Level 13: the healing potion is bought, the mana one is not yet; level 14: both, in one line of the merchant's, the healing one first.
    const l13 = atInn({ level: 13, supplies: { food: 5, drink: 5, potion: 0, mana: 0 } });
    expect([l13.player.supplies.potion, l13.player.supplies.mana]).toEqual([3, 0]);
    const l14 = atInn({ level: 14, supplies: { food: 5, drink: 5, potion: 0, mana: 0 } });
    expect([l14.player.supplies.potion, l14.player.supplies.mana]).toEqual([3, 3]);
    expect(carriedTier(l14, 'mana').name).toBe('Lesser Mana Potion');
    expect(chat(l14).some((l) => l.startsWith('Tu achètes au marchand : 3 × Lesser Healing Potion, 3 × Lesser Mana Potion'))).toBe(true);
    expect(l14.zone.spent).toBe(3 * supplyCost(l14, 'potion') + 3 * supplyCost(l14, 'mana'));
    // A warrior has no mana pool: no mana potion.
    const warrior = new Game({ content: CONTENT, seed: 4, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 20, gold: 100000, bags: bigBags(), supplies: { food: 5, drink: 0, potion: 0, mana: 0 } } });
    warrior.settings.innShop = true;
    Object.assign(warrior.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(warrior, () => warrior.zone.shopDone);
    expect([warrior.player.supplies.potion, warrior.player.supplies.mana]).toEqual([3, 0]);
  });

  it('the night buys the mana potion after the Forge too, over the same reserve: the healing potion first, then the mana one', () => {
    const night = (short: number) => {
      const g = heroGame(11, 'Druide', undefined, { level: 20, supplies: { food: 5, drink: 5, potion: 0, mana: 0 }, bags: bigBags() });
      g.player.autoRepair = true;
      for (const it of Object.values(g.player.equipment)) if (it && it.maxDur) it.dur = Math.round(it.maxDur / 2);
      const bill = repairBill(g);
      expect(bill).toBeGreaterThan(0);
      g.player.gold = bill + potionReserve(g) + 3 * supplyCost(g, 'potion') + 3 * supplyCost(g, 'mana') - short;
      g.settings.innShop = false;
      g.settings.autoTrain = false;
      Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
      runUntil(g, () => g.zone.shopDone);
      return g;
    };
    const rich = night(0);
    expect(repairBill(rich)).toBe(0);
    expect([rich.player.supplies.potion, rich.player.supplies.mana]).toEqual([3, 3]);
    expect(rich.player.gold).toBe(potionReserve(rich));
    // A copper short of all of it: the Forge was paid in full, the healing potions were bought first, the last mana potion is the one missing.
    const short = night(1);
    expect(repairBill(short)).toBe(0);
    expect([short.player.supplies.potion, short.player.supplies.mana]).toEqual([3, 2]);
  });

  it('a better potion than the tier carried, looted or crafted, waits in the bag and is never junk: the night makes it the tier carried, the lower one sold back, and never tops it up', () => {
    const g = heroGame(3, 'Guerrier', undefined, { level: 25, gold: 100000, bags: bigBags(), supplies: { food: 5, drink: 0, potion: 2, mana: 0 }, supplyLevel: { food: 5, drink: 5, potion: 3, mana: 0 } });
    g.settings.innShop = true;
    g.takeEvents();
    // Two Greater Healing Potions (21) while Lesser (3) ones are carried: in the bag as an item, not in the stack.
    bagPut(g, { ...drop('item:1710'), count: 2 });
    expect(g.player.supplies.potion).toBe(2);
    expect(g.player.bag.map((it) => `${it.name}${it.count ? ` ×${it.count}` : ''}`)).toEqual(['Greater Healing Potion ×2']);
    expect(isJunk(g, g.player.bag[0])).toBe(false);
    // The lower ones (a Minor, carried tier's inferior) and what the hero can't drink yet (Superior, 35) are junk as before.
    bagPut(g, drop('item:118'));
    bagPut(g, drop('item:3928'));
    expect(g.player.bag.filter((it) => isJunk(g, it)).map((it) => it.name)).toEqual(['Minor Healing Potion', 'Superior Healing Potion']);
    // A full bag throws the junk away for loot, never the potion kept for the night.
    expect(g.player.bag.filter((it) => !isJunk(g, it)).map((it) => it.name)).toEqual(['Greater Healing Potion']);
    // The night: the Lesser ones are sold back (a fifth of 100 each), the Greater ones are the tier carried, and nothing tops them up.
    chat(g);
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    const said = chat(g);
    expect(said).toContain(`Le marchand te reprend 2 × Lesser Healing Potion (${money(Math.floor(2 * 100 * CONFIG.supplies.sellBack))}).`);
    expect(said).toContain('Greater Healing Potion ×2 rejoint tes potions (encore 2).');
    expect(g.player.supplyLevel.potion).toBe(21);
    expect(g.player.supplies.potion).toBe(2);
    expect(g.player.bag.some((it) => it.name === 'Greater Healing Potion')).toBe(false);
    expect(said.some((l) => l.includes('Tu achètes au marchand') && l.includes('Healing'))).toBe(false);
    // The junk was sold at the same night, in the same sale.
    expect(g.player.bag.map((it) => it.name)).not.toContain('Minor Healing Potion');
    // Another night, the same: a better tier carried is not sold back for the merchant's Lesser, nor topped up.
    const gold = g.player.gold;
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    expect([g.player.supplyLevel.potion, g.player.supplies.potion]).toEqual([21, 2]);
    expect(chat(g).some((l) => l.includes('Healing Potion'))).toBe(false);
    expect(g.player.gold).toBeGreaterThanOrEqual(gold);
    // Drunk down to none: the night buys the merchant's tier again, three of them.
    g.player.supplies.potion = 0;
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    expect([g.player.supplyLevel.potion, g.player.supplies.potion]).toEqual([3, 3]);
    expect(chat(g).some((l) => l.startsWith('Tu achètes au marchand : 3 × Lesser Healing Potion'))).toBe(true);
  });

  it('a better mana potion is kept the same way, and a hero with no pool takes none into the stack', () => {
    const g = heroGame(3, 'Druide', undefined, { level: 25, bags: bigBags(), supplies: { food: 5, drink: 5, potion: 0, mana: 2 }, supplyLevel: { food: 5, drink: 5, potion: 3, mana: 14 } });
    g.takeEvents();
    // Mana Potion (22) is better than the Lesser (14) carried: in the bag, kept; the Minor (5) is junk.
    bagPut(g, drop('item:3827'));
    bagPut(g, drop('item:2455'));
    expect(g.player.supplies.mana).toBe(2);
    expect(g.player.bag.filter((it) => !isJunk(g, it)).map((it) => it.name)).toEqual(['Mana Potion']);
    // Taken at night; none carried, a looted mana potion becomes the tier carried at once.
    g.player.supplies.mana = 0;
    bagPut(g, drop('item:3385'));
    expect(g.player.supplies.mana).toBe(1);
    expect(g.player.supplyLevel.mana).toBe(14);
    expect(chat(g)).toContain('Lesser Mana Potion rejoint tes potions de mana (encore 1).');
    const warrior = heroGame(3, 'Guerrier', undefined, { level: 25, supplies: { food: 5, drink: 0, potion: 0, mana: 0 } });
    bagPut(warrior, drop('item:3385'));
    expect(warrior.player.supplies.mana).toBe(0);
    expect(warrior.player.bag.map((it) => it.name)).toEqual(['Lesser Mana Potion']);
    expect(isJunk(warrior, warrior.player.bag[0])).toBe(true);
  });

  it('the potions are the merchant’s to say: his news, his line and his name in the chat', () => {
    // A level-3 hero whose Minor Healing is the tier carried: the Lesser is news, said by the merchant (not the innkeeper).
    const g = atInn({ level: 3, supplies: { food: 5, drink: 5, potion: 1, mana: 0 }, supplyLevel: { food: 1, drink: 1, potion: 1, mana: 0 } }, false);
    expect(g.zone.shop?.supplies).toEqual(['potion']);
    expect(chat(g)).toContain('Le marchand a du nouveau à ton niveau : Lesser Healing Potion.');
    // The innkeeper's own news stays his.
    const both = atInn({ level: 5, supplies: { food: 2, drink: 2, potion: 1, mana: 0 }, supplyLevel: { food: 1, drink: 1, potion: 1, mana: 0 } }, false);
    const lines = chat(both);
    expect(lines).toContain('L’aubergiste a du nouveau à ton niveau : Freshly Baked Bread, Ice Cold Milk.');
    expect(lines).toContain('Le marchand a du nouveau à ton niveau : Lesser Healing Potion.');
    // A potion the hero doesn't have the level for is not news: Greater at 20 (carried: the Lesser).
    expect(supplyNews(heroGame(1, 'Guerrier', undefined, { level: 20 }))).toEqual([]);
  });

  it('a meal is measured against the life and the mana as the player frame reads them, talents in (issue #136); none without a mana pool', () => {
    const picked = (cls: ClassId, role: 'dps' | 'tank' | 'heal', k: number) => talentsByName(cls, Object.fromEntries(picksOfBuild(CONTENT.classes[cls].hero!.builds![role]![k]).map((p) => [p.split(':')[0], Number(p.split(':')[1])])));
    // An arcane mage: Arcane Mind raises the pool, so the frame's points are over the bare sheet's.
    const g = heroGame(30, 'Mage', undefined, { level: 60, talents: picked('Mage', 'dps', 1) });
    const shown = heroShown(CONTENT, g.player);
    expect(shown.manaMax).toBeGreaterThan(heroSheet(CONTENT, g.player).mana!);
    expect(supplyPoints(g, 'drink')).toBe(shown.manaMax);
    expect(supplyPoints(g, 'food')).toBe(shown.stats.hpMax);
    const tier = tierAt(CONTENT, 'drink', 45)!;
    expect(supplyShare(g, 'drink', tier)).toBeCloseTo((tierHeal('drink', tier) / shown.manaMax) * 100, 9);
    expect(supplyRate(g, 'drink', tier)).toBeCloseTo((tierHeal('drink', tier) / tierSeconds(tier) / shown.manaMax) * 100 * Z.rest.mealK, 9);
    // The same mage with no talent: a smaller pool, so a larger share.
    const bare = heroGame(30, 'Mage', undefined, { level: 60 });
    expect(supplyShare(bare, 'drink', tier)).toBeGreaterThan(supplyShare(g, 'drink', tier));
    // A hunter's Survivalist raises the life: the food's share is measured against it.
    const hunter = new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Chasseur' }), level: 60, talents: picked('Chasseur', 'dps', 0) } });
    expect(supplyPoints(hunter, 'food')).toBeGreaterThan(heroSheet(CONTENT, hunter.player).life);
    // A class without mana: no mana to measure a drink against.
    expect(supplyPoints(heroGame(31, 'Guerrier'), 'drink')).toBeNull();
    // Classic's eating time: a unit's points come back over its own seconds.
    expect(Z.rest.mealK).toBe(1);
  });

  it('a quest pays the dump’s own money and nothing else: none when the dump pays none (issue #43)', () => {
    const g = heroGame(3, 'Druide', 'zone:40');
    const plan = killPlan(g, normalMob(g.zoneDef()));
    delete plan.money;
    expect(questGold(g, plan)).toBe(0);
    plan.money = 1234;
    expect(questGold(g, plan)).toBe(1234);
    // The level cap's own path is unchanged: the dump's RewMoneyMaxLevel on top.
    plan.money = 0;
    expect(questGold(g, plan)).toBe(0);
  });

  it('a healing potion looted goes to the stack when it is the tier carried (or none is), up to the cap; any other stays in the bag', () => {
    const g = heroGame(3, 'Guerrier', undefined, { level: 5, supplies: { food: 5, drink: 0, potion: 2, mana: 0 }, supplyLevel: { food: 5, drink: 5, potion: 3, mana: 0 } });
    g.takeEvents();
    // The tier carried: one more potion, no bag slot, a line.
    expect(bagPut(g, drop('item:858'))).toBe(0);
    expect(g.player.supplies.potion).toBe(3);
    expect(g.player.bag).toHaveLength(0);
    expect(chat(g)).toContain('Lesser Healing Potion rejoint tes potions (encore 3).');
    // Another tier (Minor, level 1) or one the hero cannot drink yet (Greater, level 21): bag loot, junk for the innkeeper.
    bagPut(g, drop('item:118'));
    bagPut(g, drop('item:1710'));
    expect(g.player.supplies.potion).toBe(3);
    expect(g.player.bag.map((it) => it.name)).toEqual(['Minor Healing Potion', 'Greater Healing Potion']);
    // At the cap: the bag too.
    g.player.supplies.potion = CONFIG.supplies.max;
    bagPut(g, drop('item:858'));
    expect(g.player.supplies.potion).toBe(CONFIG.supplies.max);
    expect(g.player.bag.map((it) => it.name)).toContain('Lesser Healing Potion');
    // None carried: the potion looted is the tier carried from then on.
    g.player.supplies.potion = 0;
    g.player.supplyLevel.potion = 12;
    bagPut(g, drop('item:858'));
    expect(g.player.supplies.potion).toBe(1);
    expect(g.player.supplyLevel.potion).toBe(3);
  });

  it('the balance estimate ignores the potions: a fight costs the same with or without them', () => {
    const a = heroGame(1, 'Guerrier', 'zone:12', { supplies: { food: 5, drink: 0, potion: 0, mana: 0 } });
    const b = heroGame(1, 'Guerrier', 'zone:12', { supplies: { food: 5, drink: 0, potion: 3, mana: 0 } });
    expect(fightDamage(b, 0)).toBe(fightDamage(a, 0));
    expect(safeSteps(b)).toBe(safeSteps(a));
  });
});

describe('durability and the Forge', () => {
  const W = CONFIG.wear;
  /** A green chest of the hero's class: Classic's 100 points, repaired by the cloth column (level 18: 4 a point), worth `price`. */
  const gear = (over: Partial<Item> = {}): Item => ({ name: 'Plastron d’essai', quality: 'green', kind: 'chest', slot: 'chest', use: ['Druide'], level: 18, price: 2000, armor: 100, stats: [{ stat: 'Endurance', v: 10 }], maxDur: 100, dcost: 23, ...over });
  /** A hero in a chest worth `price` (and a ring, a cloak and a book in the off hand), auto-equip off. */
  const geared = (seed: number, over: Record<string, unknown> = {}, chest: Partial<Item> = {}) => {
    const g = heroGame(seed, 'Druide', undefined, over);
    g.player.autoEquip = false;
    const eq = g.player.equipment;
    eq.chest = gear(chest);
    eq.ring = gear({ name: 'Anneau d’essai', kind: 'ring', slot: 'ring', maxDur: undefined, dcost: undefined });
    eq.back = gear({ name: 'Cape d’essai', kind: 'cloak', slot: 'back', maxDur: undefined, dcost: undefined });
    eq.offhand = gear({ name: 'Grimoire d’essai', kind: 'offhand', slot: 'offhand', hand: 'off', maxDur: undefined, dcost: undefined });
    return g;
  };
  /** The wear stream rolls every blow and lands on Classic's slot `at`. */
  const rollsOn = (g: Game, at: number): void => {
    g.rng.wear.chance = () => true;
    g.rng.wear.int = () => at;
  };
  /** The wear stream never rolls. */
  const noWear = (g: Game): void => {
    g.rng.wear.chance = () => false;
  };

  it('the hero’s items have Classic’s durability from the first day: the novice kit has points of its own, and what the game makes itself takes the world’s', () => {
    const g = heroGame(20);
    expect(wornItems(g).length).toBeGreaterThan(0);
    for (const [, it] of wornItems(g)) expect(it.maxDur).toBeGreaterThan(0);
    // Every starting outfit, Classic's own: what has points (Worn Shortsword 20, Worn Dagger 16…) has a repair column and a costs
    // row for its level; the shirts and boots have none (Classic's starting boots have no durability).
    for (const [race, by] of Object.entries(CONTENT.startOutfits)) {
      for (const [cls, ids] of Object.entries(by)) {
        for (const id of ids) {
          const it = CONTENT.items[id];
          if (it.slot === 'weapon') expect(it.maxDur, `${race} ${cls}: ${it.name}`).toBeGreaterThan(0);
          if (it.slot === 'shirt') expect([it.maxDur, it.dcost], `${race} ${cls}: ${it.name}`).toEqual([undefined, undefined]);
          if (it.maxDur) expect(CONTENT.durability.costs[it.level]?.[it.dcost!], `${race} ${cls}: ${it.name}`).toBeDefined();
        }
      }
    }
  });

  it('a blow rolls CONFIG.wear.hitChance, draws one of Classic’s 19 slots, and wears one point of that slot’s item: the shirt, the tabard (worn, no durability), an empty slot and what has no durability wear nothing', () => {
    expect(W).toMatchObject({ hitChance: 0.005, slots: 19, death: 0.1 });
    const g = geared(21);
    const eq = g.player.equipment;
    // The roll misses: no slot is drawn.
    const asked: number[] = [];
    g.rng.wear.chance = (p) => (asked.push(p), false);
    g.rng.wear.int = () => {
      throw new Error('no slot to draw');
    };
    expect(blowWear(g)).toBe(0);
    expect(asked).toEqual([W.hitChance]);
    // It hits: each of the 19 slots in turn.
    g.rng.wear.chance = () => true;
    const drawn: number[] = [];
    for (let at = 0; at < 19; at++) {
      g.rng.wear.int = (n) => (drawn.push(n), at);
      const k = CLASSIC_SLOTS[at];
      const it = k ? eq[k] : undefined;
      const before = JSON.stringify(eq);
      const was = it ? durPoints(it) : 0;
      const cost = blowWear(g);
      if (it && hasDurability(it)) {
        expect(durPoints(it), `slot ${at} (${k})`).toBe(was - 1);
        // Whole, one point costs Classic's price of one point: trunc(1 × 4 × quality).
        if (it === eq.chest) expect(cost).toBe(4);
      } else {
        expect(cost, `slot ${at} (${k})`).toBe(0);
        expect(JSON.stringify(eq), `slot ${at} (${k})`).toBe(before);
      }
    }
    expect(drawn).toEqual(Array(19).fill(19));
    // The chest is Classic's slot 4; the shirt (3) and the tabard (18) are worn but have no durability.
    expect(CLASSIC_SLOTS.indexOf('chest')).toBe(4);
    expect([CLASSIC_SLOTS[3], CLASSIC_SLOTS[18]]).toEqual(['shirt', 'tabard']);
    expect([...CLASSIC_SLOTS].sort()).toEqual([...DOLL_SLOTS].sort());
    // A broken item stays at 0.
    eq.chest!.dur = 0;
    rollsOn(g, 4);
    expect(blowWear(g)).toBe(0);
    expect(eq.chest!.dur).toBe(0);
  });

  it('a blow of the hero’s or at them rolls once each; a mate’s, a pet’s or a foe’s own blows roll nothing', () => {
    const g = geared(21);
    let rolls = 0;
    g.rng.wear.chance = () => (rolls++, false);
    const hook = blowHook(g);
    const u = (id: string) => ({ id }) as Unit;
    hook(u('hero'), u('foe0'));
    expect(rolls).toBe(1);
    hook(u('foe0'), u('hero'));
    expect(rolls).toBe(2);
    // A damage shield, a blow of the hero on the hero: both.
    hook(u('hero'), u('hero'));
    expect(rolls).toBe(4);
    for (const [by, to] of [['m:Bouclidur', 'foe0'], ['foe0', 'm:Bouclidur'], ['pet:hero', 'foe0'], ['foe0', 'pet:hero'], ['foe1', 'foe0']]) hook(u(by), u(to));
    expect(rolls).toBe(4);
    // The bill hears what a hit adds.
    rollsOn(g, 4);
    const heard: number[] = [];
    blowHook(g, (c) => heard.push(c))(u('hero'), u('foe0'));
    expect(heard).toEqual([4]);
  });

  it('the zone’s fights wear nothing in themselves (a won fight costs no durability), and a blow that lands on the chest takes its points; the chat says when it breaks', () => {
    const calm = geared(21);
    noWear(calm);
    calm.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    runUntil(calm, () => calm.zone.phase === 'die');
    runUntil(calm, () => calm.zone.phase !== 'die');
    expect(wornItems(calm).every(([, it]) => it.dur === undefined)).toBe(true);
    // Every blow rolls and lands on the chest.
    const g = geared(21);
    rollsOn(g, 4);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    runUntil(g, () => g.zone.phase === 'die');
    const eq = g.player.equipment;
    expect(eq.chest!.dur).toBeLessThan(100);
    expect(eq.chest!.dur).toBeGreaterThanOrEqual(0);
    expect([eq.ring!.dur, eq.back!.dur, eq.offhand!.dur, eq.weapon!.dur]).toEqual([undefined, undefined, undefined, undefined]);
    // One point left: the next blow breaks it, and the chat says so.
    runUntil(g, () => g.zone.phase !== 'die');
    chat(g);
    eq.chest!.dur = 1;
    runUntil(g, () => g.zone.phase === 'die');
    expect(eq.chest!.dur).toBe(0);
    expect(chat(g).some((l) => l.startsWith('Objet cassé : Plastron d’essai.'))).toBe(true);
  });

  it('a death costs each worn item trunc(10 % of its points), at least 1, once; the chat says what the Forge will ask; no gold goes on the spot', () => {
    const g = geared(22, { gold: 5000 });
    noWear(g);
    const eq = g.player.equipment;
    eq.legs = gear({ name: 'Jambières d’essai', kind: 'legs', slot: 'legs', maxDur: 5 });
    const maxes = wornItems(g).map(([k, it]) => [k, it.maxDur!] as const);
    runUntil(g, () => g.zone.phase === 'fight');
    fell(g, g.group[0]);
    chat(g);
    runUntil(g, () => g.zone.phase === 'dead');
    expect(eq.chest!.dur).toBe(90);
    // 5 points: 10 % is 0, at least 1.
    expect(eq.legs!.dur).toBe(4);
    for (const [k, max] of maxes) expect(durPoints(eq[k]!), k).toBe(max - Math.max(1, Math.trunc(max * W.death)));
    expect(eq.ring!.dur).toBeUndefined();
    expect(g.player.gold).toBe(5000);
    const cost = repairBill(g);
    expect(cost).toBeGreaterThan(0);
    expect(chat(g).filter((l) => l.startsWith('Ton équipement a souffert'))).toEqual([`Ton équipement a souffert : −10 % de durabilité (réparations : ${money(cost)}).`]);
  });

  it('a broken item is dead weight: no score, armor, stats nor damage; an upgrade still compares it whole', () => {
    const g = geared(23);
    const chest = g.player.equipment.chest!;
    const gs = g.gearScore();
    const gk = g.gearK();
    const safe = safeSteps(g);
    const sheet = heroSheet(g.content, g.player);
    chest.dur = 0;
    expect(score(chest)).toBe(0);
    expect(itemScore(chest)).toBeGreaterThan(0);
    expect(g.gearScore()).toBe(gs - fitScore(chest, g.content, g.player.cls, g.player.role, g.player.level));
    expect(g.gearK()).toBeLessThan(gk);
    expect(safeSteps(g)).toBeLessThanOrEqual(safe);
    const broke = heroSheet(g.content, g.player);
    expect(broke.armor).toBe(sheet.armor - 100);
    expect(broke.stats.sta).toBe(sheet.stats.sta - 10);
    expect(broke.life).toBeLessThan(sheet.life);
    // The Forge gives it back: a lesser chest isn't an upgrade, and the broken one isn't junk.
    expect(isUpgrade(g.player, gear({ name: 'Moins bien', level: 10 }), g.content)).toBe(false);
    g.player.equipment.weapon!.dur = 0;
    expect(heroSheet(g.content, g.player).dmg).toBeNull();
    // The HUD's warning: an item broken.
    expect(wornOut(g.player.equipment)).toBe(true);
  });

  it('the Forge repairs each worn item whole when the gold covers all of it, in Classic’s slot order, then the bag; one it cannot pay waits and the next is tried; only at the Town', () => {
    const g = geared(24, { gold: 300 }, { dur: 0 });
    noWear(g);
    const eq = g.player.equipment;
    // The chest (slot 4) at 0 costs 400, the legs (slot 6) at 50 cost 200, a bag chest at 50 costs 200.
    eq.legs = gear({ name: 'Jambières d’essai', kind: 'legs', slot: 'legs', dur: 50 });
    g.player.bag.push(gear({ name: 'Plastron de rechange', dur: 50 }));
    expect(repairBill(g)).toBe(400 + 200 + 200);
    chat(g);
    expect(g.dispatch({ type: 'repair' })).toBe(false);
    expect(chat(g).some((l) => l.startsWith('Le forgeron n’est pas là'))).toBe(true);
    g.zone.shop = { t: 0 };
    const bill = repairBill(g);
    const res = g.dispatch({ type: 'repair' }) as RepairResult;
    // 300: the chest (400) waits, the legs (200) are repaired, the bag's chest (200) lacks 100.
    expect(res).toEqual({ spent: 200, short: true });
    expect(eq.chest!.dur).toBe(0);
    expect(eq.legs!.dur).toBeUndefined();
    expect(g.player.bag[0].dur).toBe(50);
    expect(g.player.gold).toBe(100);
    expect(g.zone.repaired).toBe(200);
    expect(chat(g)).toContain(`Pas assez d’argent pour tout réparer : le forgeron répare Jambières d’essai (${money(200)} sur ${money(bill)}). En attente, faute d’or : Plastron d’essai et Plastron de rechange.`);
    // Rich: everything, the bag too.
    g.player.gold = 100_000;
    expect(g.dispatch({ type: 'repair' })).toMatchObject({ short: false, spent: 600 });
    expect(eq.chest!.dur).toBeUndefined();
    expect(g.player.bag[0].dur).toBeUndefined();
    expect(repairBill(g)).toBe(0);
    // No part repair: a purse of 399 pays nothing for the 400 chest.
    eq.chest!.dur = 0;
    g.player.gold = 399;
    expect(g.dispatch({ type: 'repair' })).toEqual({ spent: 0, short: true });
    expect(eq.chest!.dur).toBe(0);
    expect(g.player.gold).toBe(399);
  });

  it('the wear stream is a stream of its own: the other streams keep their seeds, and a wear roll draws from no other', () => {
    const g = geared(25);
    // Forked last, after gather: the seven forks of the game's seed, in order, and the wear stream is the seventh (the track test above
    // pins the zone stream, the first).
    const root = new Rng(25);
    for (let i = 0; i < 6; i++) root.fork();
    expect(g.rng.wear.next()).toBe(root.fork().next());
    // Rolls only draw from `wear`: the others throw if touched.
    for (const k of ['zone', 'queue', 'guild', 'loot', 'explore', 'gather'] as const) {
      g.rng[k].next = () => {
        throw new Error(`${k} drawn`);
      };
    }
    let hits = 0;
    for (let i = 0; i < 4000; i++) if (blowWear(g) > 0) hits++;
    // 0.5 % of 4000 rolls, of which the chest (1 slot of 19) and the weapon wear: a few, not none.
    expect(hits).toBeGreaterThan(0);
  });

  /** A hero landing at the Town, just before the group is in, the window off unless the night falls short. */
  const atTown = (gold: number, auto = true) => {
    const g = geared(25, { gold, bags: bigBags() }, { price: 1000, dur: 50 });
    g.settings.innShop = false;
    g.dispatch({ type: 'setAutoRepair', on: auto });
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    return g;
  };

  it('each night at the Town: the junk sold, the supplies, then the repairs; short of gold, the window opens by itself', () => {
    const rich = atTown(10_000);
    expect(rich.player.equipment.chest!.dur).toBeUndefined();
    expect(rich.zone.repaired).toBe(200);
    expect(rich.zone.shop).toBeNull();
    expect(chat(rich)).toContain(`Le forgeron répare ton équipement : Plastron d’essai (${money(200)}).`);
    // 100 copper: the chest (200) waits, and the window opens for it.
    const poor = atTown(100);
    expect(poor.zone.shop).toMatchObject({ short: false, repairShort: true, repaired: 0 });
    expect(poor.player.equipment.chest!.dur).toBe(50);
    // « Réparer automatiquement » off: nothing repaired, and no window for it.
    const off = atTown(10_000, false);
    expect(off.player.equipment.chest!.dur).toBe(50);
    expect(off.zone.shop).toBeNull();
    expect(off.player.autoRepair).toBe(false);
  });

  it('a hero whose gold can’t pay both the Forge and the food pays the Forge first; one who can, the food first (issue #187)', () => {
    /** At the Town with no food or drink left and the chest worn: `gold` from the Forge's bill and tonight's food bill. */
    const hungry = (gold: (forge: number, food: number) => number) => {
      const g = geared(25, { bags: bigBags(), supplies: { food: 0, drink: 0 } }, { price: 1000, dur: 50 });
      g.settings.innShop = false;
      g.player.gold = gold(repairBill(g), mealBill(g));
      Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
      runUntil(g, () => g.zone.shopDone);
      return g;
    };
    const forgeLine = `Le forgeron répare ton équipement : Plastron d’essai (${money(200)}).`;
    // Enough for both: all of it paid, the provisions first (the order of 22 Oct 2026).
    const both = hungry((forge, food) => forge + food);
    expect(both.player.equipment.chest!.dur).toBeUndefined();
    expect(both.player.supplies).toMatchObject({ food: 5, drink: 5 });
    const lines = chat(both);
    expect(lines.findIndex((l) => l.startsWith('Tu achètes à l’aubergiste'))).toBeLessThan(lines.indexOf(forgeLine));
    // One copper short of both: the chest is made whole, the food and the drink take what is left.
    const short = hungry((forge, food) => forge + food - 1);
    expect(short.player.equipment.chest!.dur).toBeUndefined();
    expect(short.zone.repaired).toBe(200);
    expect(short.player.supplies.food + short.player.supplies.drink).toBeLessThan(10);
    expect(short.player.gold).toBeLessThan(supplyCost(short, 'drink', carriedTier(short, 'drink')));
    const said = chat(short);
    expect(said.indexOf(forgeLine)).toBeGreaterThanOrEqual(0);
    expect(said.indexOf(forgeLine)).toBeLessThan(said.findIndex((l) => l.startsWith('Pas assez d’argent pour tout')));
    // Short of the Forge's bill itself: the chest waits (the Forge pays a piece whole or not at all), and the gold buys the provisions.
    const broke = hungry((forge) => forge - 1);
    expect(broke.player.equipment.chest!.dur).toBe(50);
    expect(broke.zone.shop).toMatchObject({ repairShort: true, repaired: 0 });
    expect(broke.player.supplies.food + broke.player.supplies.drink).toBeGreaterThan(0);
  });

  it('worn-out gear goes home to the Forge, once the gold can pay for it', () => {
    const g = geared(26, { gold: 10_000 }, { dur: 15 });
    expect(homeWorn(g)).toBe(true);
    chat(g);
    runUntil(g, () => g.zone.phase === 'inn');
    expect(chat(g).some((l) => l.startsWith('Équipement abîmé : tu utilises ta pierre de foyer'))).toBe(true);
    runUntil(g, () => g.zone.phase === 'wait');
    expect(g.player.equipment.chest!.dur).toBeUndefined();
    // Too poor: the group hunts on (else it would go home after every fight).
    const poor = geared(26, { gold: 0 }, { dur: 15 });
    expect(homeWorn(poor)).toBe(false);
    simulate(poor, 20_000);
    expect(poor.zone.phase).not.toBe('inn');
    // Above the threshold, or « Réparer automatiquement » off: no trip.
    expect(homeWorn(geared(26, { gold: 10_000 }, { dur: Math.round((CONFIG.repair.homeBelow + 0.05) * 100) }))).toBe(false);
    const off = geared(26, { gold: 10_000 }, { dur: 15 });
    off.dispatch({ type: 'setAutoRepair', on: false });
    expect(homeWorn(off)).toBe(false);
  });

  it('called into a dungeon on the way to the Town: its business first (the restock, the Forge), the window shut', () => {
    const g = geared(27, { gold: 10_000, supplies: { food: 0, drink: 0 } }, { dur: 15 });
    g.settings.innShop = true;
    runUntil(g, () => g.zone.phase === 'inn');
    // What enterDungeon does before the teleport.
    townErrands(g);
    expect(g.player.equipment.chest!.dur).toBeUndefined();
    expect(g.player.supplies).toEqual({ food: 5, drink: 5, potion: 0, mana: 0 });
    expect(g.zone).toMatchObject({ shop: null, shopDone: true });
    const gold = g.player.gold;
    townErrands(g);
    expect(g.player.gold).toBe(gold);
  });
});

describe('the road replays', () => {
  it('a journal with the hearthstone, the length, the restock and the shop', () => {
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' });
    const g = new Game({ content: CONTENT, seed: 13, save });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    g.dispatch({ type: 'setInnShop', on: true });
    g.dispatch({ type: 'setOutingSteps', steps: 15 });
    g.dispatch({ type: 'setRestock', kind: 'food', n: 8 });
    simulate(g, 20_000);
    g.dispatch({ type: 'hearth' });
    for (let t = 0; t < 2 * MIN && !g.zone.shop; t += CONFIG.tickMs) g.step();
    g.dispatch({ type: 'buy', kind: 'drink', n: 2 });
    g.dispatch({ type: 'buy', kind: 'food', n: 1, level: 1 });
    g.dispatch({ type: 'pickSupply', kind: 'drink', level: 1 });
    g.dispatch({ type: 'closeShop' });
    g.dispatch({ type: 'setHearthWhenOut', on: false });
    simulate(g, 3 * MIN);
    // (The druid drinks what he buys, on the engine's fights: the replay is what is checked.)
    expect(g.player.supplies.drink).toBeGreaterThanOrEqual(0);
    const again = replay({ seed: 13, content: CONTENT, save }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
  });

  it('a journal with the Forge: the night’s repair turned off, « Réparer tout », the repair turned on again', () => {
    // A warrior whose weapon is worn from the start (a blow wears one in about 40: not a thing to wait for), in the save.
    const worn = new Game({ content: CONTENT, seed: 14, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) });
    worn.player.equipment.weapon!.dur = 15;
    // (A quest pays the dump's own money and a level-1 one often none: the hero comes with the gold of the repair.)
    const save = { ...toSave(worn.player), gold: 200 };
    const g = new Game({ content: CONTENT, seed: 14, save });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    g.dispatch({ type: 'setInnShop', on: true });
    g.dispatch({ type: 'setAutoRepair', on: false });
    // (A level-1 warrior pulls two: a fight takes about a minute on the engine.)
    simulate(g, 120_000);
    expect(g.player.equipment.weapon!.dur).toBeLessThanOrEqual(15);
    g.dispatch({ type: 'hearth' });
    for (let t = 0; t < 2 * MIN && !g.zone.shop; t += CONFIG.tickMs) g.step();
    expect(g.player.equipment.weapon!.dur).toBeLessThanOrEqual(15);
    g.dispatch({ type: 'repair' });
    expect(g.player.equipment.weapon!.dur).toBeUndefined();
    g.dispatch({ type: 'closeShop' });
    g.dispatch({ type: 'setAutoRepair', on: true });
    simulate(g, 3 * MIN);
    const again = replay({ seed: 14, content: CONTENT, save }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
    expect(fingerprint(again)).toContain('"forge":[true,');
  });

  it('a journal with tab clicks at the Town (shopTouch): the countdown restarted, replayed exactly', () => {
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' });
    const g = new Game({ content: CONTENT, seed: 13, save });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    g.dispatch({ type: 'setInnShop', on: true });
    simulate(g, 20_000);
    g.dispatch({ type: 'hearth' });
    for (let t = 0; t < 2 * MIN && !g.zone.shop; t += CONFIG.tickMs) g.step();
    expect(g.zone.shop).not.toBeNull();
    simulate(g, I.shopMs * 0.75);
    g.dispatch({ type: 'shopTouch' });
    simulate(g, I.shopMs * 0.75);
    expect(g.zone.shop).not.toBeNull();
    g.dispatch({ type: 'shopTouch' });
    simulate(g, 3 * MIN);
    expect(g.journal.filter((j) => j.cmd.type === 'shopTouch')).toHaveLength(2);
    const again = replay({ seed: 13, content: CONTENT, save }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
  });
});

describe('stretching the outing', () => {
  const O = Z.outing;
  const givers = (g: Game) => g.zone.track.flatMap((n) => (n.kind === 'quest' ? [n.plan!.quest] : []));
  /** The track set by hand (in place, as the sim does): fights, with the given nodes at their steps. */
  const lay = (g: Game, len: number, at: Record<number, OutingNode>): void => {
    g.zone.track.splice(0, g.zone.track.length, ...Array.from({ length: len }, (_, i) => at[i] ?? { kind: 'fight' as const }));
  };
  const giverAt = (g: Game, quest: number): [OutingNode, OutingNode] => {
    const plan: QuestPlan = planQuest(g, questsFor(g, g.zoneDef())[quest]);
    return [{ kind: 'quest', plan }, { kind: 'objective', plan }];
  };

  it('stretched 10 to 15 at step 3: the same first steps, a fight next, no quest twice', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = heroGame(seed);
      const track = g.zone.track;
      runUntil(g, () => g.zone.outing === 3);
      const before = [...track];
      g.takeEvents();
      g.dispatch({ type: 'stretchOuting', steps: 15 });
      expect(g.zone.track).toBe(track);
      expect(track).toHaveLength(15);
      before.forEach((n, i) => expect(track[i]).toBe(n));
      expect(track[10].kind).toBe('fight');
      const ids = givers(g);
      expect(new Set(ids).size).toBe(ids.length);
      // The quest in hand (given or being offered) is not planned again.
      const hand = g.zone.task?.plan.quest;
      if (hand !== undefined && hand >= 0) expect(ids.filter((q) => q === hand).length).toBeLessThanOrEqual(1);
      expect(chat(g)).toContain('Tu pousses la sortie : 15 étapes avant l’auberge, et les prochaines aussi.');
      // Kept for the next outings, as the Aventure window's stepper does.
      expect(g.player.outingSteps).toBe(15);
      expect(rollTrack(g)).toHaveLength(15);
    }
  });

  it('a quest failed this outing is not offered again on the new steps', () => {
    const g = heroGame(3);
    const [q, o] = giverAt(g, 0);
    lay(g, 10, { 2: q, 3: o });
    g.player.questsGiven = [q.plan!.quest];
    g.zone.outing = 5;
    stretchOuting(g, 30);
    expect(givers(g).filter((k) => k === q.plan!.quest)).toHaveLength(1);
  });

  it('stretched to 30, the zone’s rare comes within reach past step 10', () => {
    let rares = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = heroGame(seed, 'Druide', 'zone:40');
      // (Three steps in, taken as laid: the point is the track the stretch adds, not whether this seed's hero survives the three.)
      g.zone.outing = 3;
      stretchOuting(g, 30);
      expect(g.zone.track).toHaveLength(30);
      g.zone.track.forEach((n, i) => {
        if (n.kind !== 'rare') return;
        rares++;
        expect(i).toBeGreaterThan(Z.far.rare.from);
      });
    }
    expect(rares).toBeGreaterThan(0);
  });

  it('stretched at the loot of the last step: the group walks on instead of going home', () => {
    const g = heroGame(2);
    lay(g, 10, {});
    g.zone.outing = 9;
    runUntil(g, () => g.zone.outing === 10);
    expect(g.zone.phase).not.toBe('inn');
    expect(stretchRange(g)).toMatchObject({ lo: 11, hi: O.max });
    expect(stretchOuting(g, 15)).toBe(true);
    runUntil(g, () => g.zone.outing === 11);
    expect(g.zone.phase).not.toBe('inn');
    expect(g.zone.track).toHaveLength(15);
  });

  it('cut 15 to 10 at step 3: a giver left without its objective becomes a fight', () => {
    const g = heroGame(4);
    const [q1, o1] = giverAt(g, 0);
    const [q2, o2] = giverAt(g, 1);
    lay(g, 15, { 5: q1, 6: o1, 9: q2, 10: o2 });
    g.zone.outing = 3;
    const track = g.zone.track;
    g.takeEvents();
    expect(stretchOuting(g, 10)).toBe(true);
    expect(g.zone.track).toBe(track);
    expect(track).toHaveLength(10);
    expect(track[9]).toEqual({ kind: 'fight' });
    expect(track[5]).toBe(q1);
    expect(track[6]).toBe(o1);
    expect(chat(g)).toContain('Tu raccourcis la sortie : 10 étapes avant l’auberge, et les prochaines aussi.');
    expect(g.player.outingSteps).toBe(10);
    // A giver whose objective is the last step stays.
    const h = heroGame(4);
    const [r1, p1] = giverAt(h, 0);
    lay(h, 15, { 8: r1, 9: p1 });
    expect(stretchOuting(h, 10)).toBe(true);
    expect(h.zone.track[8]).toBe(r1);
  });

  it('the step reached and the objective in hand are never cut', () => {
    const g = heroGame(4);
    lay(g, 15, {});
    g.zone.outing = 12;
    expect(stretchRange(g)).toEqual({ lo: 13, hi: O.max });
    g.takeEvents();
    expect(stretchOuting(g, 10)).toBe(true);
    expect(g.zone.track).toHaveLength(13);
    // The next outings take the stepper's nearest length.
    expect(g.player.outingSteps).toBe(outingLength(13));
    expect(chat(g)).toContain(`Tu raccourcis la sortie : 13 étapes avant l’auberge ; les prochaines : ${outingLength(13)}.`);
    // The offer under way: its giver is the current step, its objective the next.
    const h = heroGame(4);
    const [q, o] = giverAt(h, 0);
    lay(h, 15, { 12: q, 13: o });
    h.zone.outing = 12;
    expect(stretchRange(h)).toEqual({ lo: 14, hi: O.max });
    expect(stretchOuting(h, 10)).toBe(true);
    expect(h.zone.track).toHaveLength(14);
    expect(h.zone.track[12]).toBe(q);
    expect(h.zone.track[13]).toBe(o);
    // Never below the minimum.
    const m = heroGame(4);
    expect(stretchOuting(m, 1)).toBe(true);
    expect(m.zone.track).toHaveLength(O.min);
  });

  it('refused at the inn and in flight, a no-op at the same length, clamped to the maximum', () => {
    const g = heroGame(2);
    const track = [...g.zone.track];
    for (const phase of ['inn', 'travel'] as const) {
      g.zone.phase = phase;
      expect(stretchRange(g)).toBeNull();
      expect(stretchOuting(g, 20)).toBe(false);
      expect(g.zone.track).toEqual(track);
    }
    g.zone.phase = 'wait';
    expect(stretchOuting(g, 10)).toBe(false);
    expect(stretchOuting(g, 99)).toBe(true);
    expect(g.zone.track).toHaveLength(O.max);
    expect(stretchOuting(g, 31)).toBe(false);
  });

  it('the steps in view are the current one and a few past it', () => {
    const g = heroGame(2);
    g.zone.outing = 4;
    expect([4, 4 + O.seen, 5 + O.seen].map((i) => stepSeen(g.zone, i))).toEqual([true, true, false]);
  });

  it('a journal with the stretch replays exactly', () => {
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' });
    const g = new Game({ content: CONTENT, seed: 21, save });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    simulate(g, 20_000);
    g.dispatch({ type: 'stretchOuting', steps: 20 });
    simulate(g, 30_000);
    g.dispatch({ type: 'stretchOuting', steps: 10 });
    simulate(g, 20_000);
    expect(g.journal.filter((j) => j.cmd.type === 'stretchOuting')).toHaveLength(2);
    const again = replay({ seed: 21, content: CONTENT, save }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
  });

  it('a stretched track comes back from the save, the step reached kept', () => {
    const g = heroGame(5, 'Druide', 'zone:40');
    runUntil(g, () => g.zone.outing === 3);
    stretchOuting(g, 30);
    const out = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), defaultSave(CONTENT), CONTENT);
    const again = new Game({ content: CONTENT, seed: 99, save: out });
    expect(shape(again.zone.track)).toEqual(shape(g.zone.track));
    expect(again.zone.outing).toBe(g.zone.outing);
    expect(again.zone.track.length).toBeLessThanOrEqual(O.max);
  });
});
