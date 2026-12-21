import { describe, expect, it, vi } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { atLokhtos, inTown } from './helpers/quartermaster.ts';
import { loadRoster, sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import {
  canMake,
  castBlock,
  chooseSpec,
  craftActive,
  craftAdd,
  craftCancel,
  craftsOf,
  keptCraft,
  knows,
  learnCraft,
  learnRecipe,
  learnRecipeBlock,
  recipeById,
  recipeOfItem,
  shadeAt,
  skillUpChance,
  specBlock,
  trainRecipe,
  trainRecipeBlock,
  unlearnCraft,
} from '../../src/sim/crafting.ts';
import { Game } from '../../src/sim/game.ts';
import { buyEmissaryRecipe, buyMerchantGood, emissaryRecipeBlock, emissaryRecipes, merchantGoods, merchantRecipes, recipeNews } from '../../src/sim/goods.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { countOf, defaultSave, innSale, isJunk, itemCount } from '../../src/sim/player.ts';
import { learn } from '../../src/sim/professions.ts';
import { closeShop } from '../../src/sim/zone.ts';

/*
 * The crafting professions (sim/crafting.ts, sim/goods.ts), phases 3 and 4 of the reputation work: learning a craft (the two main professions counted with the
 * gatherers), the recipes by their sources, the specializations, a cast on game time that spends the reagents and may raise the skill by its colour, the saved queue
 * played at the Town, what a crafter keeps from the nightly sale, the emissary's recipes and the goods vendor's materials.
 */

vi.setConfig({ testTimeout: 120_000 });

const MIN = 60_000;
const GORGE = 'zone:51';
const THORIUM = 'faction:59';
const ROUGH_STONE = 'item:2835';
const COPPER_BAR = 'item:2840';
const COPPER_ORE = 'item:2770';
const HAMMER = 'item:5956';
const COPPER_BRACERS = 'recipe:2663';
const SHARPENING = 'recipe:2660';
const SMELT_COPPER = 'recipe:2657';
const SMELT_TIN = 'recipe:3304';
const SMELT_DARK_IRON = 'recipe:14891';
const MOONCLOTH = 'recipe:18560';
/** Plans: Wildthorn Mail (Armorsmith), Plans: Dark Iron Sunderer (Weaponsmith). */
const WILDTHORN_ITEM = 'item:12691';
const SUNDERER_ITEM = 'item:11611';
/** Spells that teach the specializations. */
const WEAPONSMITH = 9787;
const ARMORSMITH = 9788;
const MASTER_SWORD = 17039;

function hero(over: Record<string, unknown> = {}, seed = 5): Game {
  const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level: 60, zone: GORGE, gold: 100_000_000, ...over };
  return new Game({ content: CONTENT, seed, save });
}
const atTown = (g: Game): void => {
  g.zone.shop = { t: 0 };
};
const give = (g: Game, id: string, n = 1): void => {
  const it = instantiate(g.content, id)!;
  it.count = n;
  g.player.bag.push(it);
};
/** A level-60 blacksmith at the Town. */
function smith(over: Record<string, unknown> = {}): Game {
  const g = hero(over);
  atTown(g);
  expect(learnCraft(g, 'blacksmithing')).toBe(true);
  return g;
}
const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
/** Plays game time; the window stays where it is. */
const play = (g: Game, ms: number): void => {
  for (let t = 0; t < ms; t += CONFIG.tickMs) g.step(CONFIG.tickMs);
};
/** The queue played out, as long as it takes (a safe bound). */
const playQueue = (g: Game, limit = 60 * MIN): void => {
  for (let t = 0; t < limit && (g.player.craftQueue.length || g.craftCast); t += CONFIG.tickMs) g.step(CONFIG.tickMs);
};

describe('learning a craft', () => {
  it('is the Town trainer’s, for the rank’s flat price, and the skill starts at 1', () => {
    const g = hero();
    expect(learnCraft(g, 'blacksmithing')).toBe(false);
    expect(said(g).join(' ')).toContain('en ville');
    atTown(g);
    const price = CONTENT.crafting.professions.find((d) => d.id === 'blacksmithing')!.ranks[0].cost;
    const gold = g.player.gold;
    expect(learnCraft(g, 'blacksmithing')).toBe(true);
    expect(g.player.crafts.blacksmithing).toEqual({ skill: 1, max: 75, spec: null });
    expect(g.player.gold).toBe(gold - price);
    expect(craftsOf(g)).toEqual(['blacksmithing']);
  });

  it('counts with the gatherers toward the two main professions, and Smelting counts for none', () => {
    const g = hero();
    atTown(g);
    expect(learn(g, 'mining')).toBe(true);
    expect(learnCraft(g, 'blacksmithing')).toBe(true);
    // Two: Mining and Blacksmithing. A third, of either kind, is refused.
    expect(learn(g, 'herbalism')).toBe(false);
    expect(learnCraft(g, 'tailoring')).toBe(false);
    expect(said(g).filter((t) => t.includes('deux métiers')).length).toBe(2);
    // Smelting came with Mining: no slot of its own.
    expect(craftsOf(g)).toEqual(['blacksmithing', 'smelting']);
    expect(Object.keys(g.player.professions).length + Object.keys(g.player.crafts).length).toBe(2);
    // And the other way round: two crafts leave no room for a gatherer.
    const h = hero();
    atTown(h);
    expect(learnCraft(h, 'blacksmithing') && learnCraft(h, 'tailoring')).toBe(true);
    expect(learn(h, 'mining')).toBe(false);
  });

  it('a craft that is not enabled is not taught, and none of its recipes is usable', () => {
    const g = hero();
    atTown(g);
    // (Every craft is on since Enchanting's phase: the rule is the list's, so Enchanting is taken off it for the test.)
    const saved = CONFIG.crafting.enabled;
    (CONFIG.crafting as { enabled: readonly string[] }).enabled = saved.filter((c) => c !== 'enchanting');
    try {
      expect(learnCraft(g, 'enchanting')).toBe(false);
      g.player.crafts.enchanting = { skill: 1, max: 75, spec: null };
      expect(craftActive(g, 'enchanting')).toBe(false);
      expect(knows(g, CONTENT.crafting.recipes.find((r) => r.craft === 'enchanting' && r.source.kind === 'start')!)).toBe(false);
    } finally {
      (CONFIG.crafting as { enabled: readonly string[] }).enabled = saved;
    }
    // And Enchanting is taught now.
    const h = hero();
    atTown(h);
    expect(learnCraft(h, 'enchanting')).toBe(true);
  });

  it('is forgotten for free, with its skill, its recipes and its queue', () => {
    const g = smith();
    give(g, COPPER_BAR, 4);
    give(g, HAMMER);
    craftAdd(g, COPPER_BRACERS, 2);
    expect(g.player.craftQueue.length).toBe(1);
    const gold = g.player.gold;
    expect(unlearnCraft(g, 'blacksmithing')).toBe(true);
    expect(g.player.gold).toBe(gold);
    expect(g.player.crafts.blacksmithing).toBeUndefined();
    expect(g.player.craftQueue).toEqual([]);
    expect(g.player.recipes).toEqual([]);
  });
});

describe('recipes and where they are learned', () => {
  it('the craft’s start recipes are known with it; a trainer’s row asks the skill, the level and the price; learned once', () => {
    const g = smith();
    expect(knows(g, recipeById(CONTENT, SHARPENING)!)).toBe(true);
    const row = CONTENT.crafting.recipes.find((r) => r.craft === 'blacksmithing' && r.source.kind === 'trainer' && r.source.reqSkill > 20)!;
    expect(knows(g, row)).toBe(false);
    expect(trainRecipeBlock(g, row.id)).toMatch(/Il te faut \d+ en Forge/);
    g.player.crafts.blacksmithing!.skill = 75;
    g.player.crafts.blacksmithing!.max = 75;
    const gold = g.player.gold;
    const src = row.source as { cost: number; level: number; reqSkill: number };
    g.player.crafts.blacksmithing!.skill = Math.max(src.reqSkill, 1);
    expect(trainRecipe(g, row.id)).toBe(true);
    expect(g.player.gold).toBe(gold - src.cost);
    expect(knows(g, row)).toBe(true);
    // Once: the second asks nothing and costs nothing.
    expect(trainRecipe(g, row.id)).toBe(false);
    expect(g.player.gold).toBe(gold - src.cost);
    expect(g.player.recipes.filter((id) => id === row.id).length).toBe(1);
  });

  it('a master teaches free at the Town’s trainer once the skill is there (Smelt Dark Iron at Mining 230)', () => {
    const g = hero();
    atTown(g);
    learn(g, 'mining');
    g.player.professions.mining = { skill: 229, max: 300 };
    expect(trainRecipeBlock(g, SMELT_DARK_IRON)).toMatch(/230/);
    g.player.professions.mining!.skill = 230;
    const gold = g.player.gold;
    expect(trainRecipe(g, SMELT_DARK_IRON)).toBe(true);
    expect(g.player.gold).toBe(gold);
    expect(knows(g, recipeById(CONTENT, SMELT_DARK_IRON)!)).toBe(true);
  });

  it('a recipe item of the bags is learned by a click, once, and is consumed', () => {
    const g = smith();
    const r = CONTENT.crafting.recipes.find((x) => x.craft === 'blacksmithing' && x.source.kind === 'item' && !x.spec && x.skill <= 100)!;
    const item = (r.source as { item: string }).item;
    expect(recipeOfItem(CONTENT, item)).toBe(r);
    give(g, item);
    give(g, item);
    const at = g.player.bag.findIndex((i) => i.id === item);
    g.player.crafts.blacksmithing!.skill = r.skill - 1;
    expect(learnRecipeBlock(g, at)).toMatch(/Il te faut/);
    g.player.crafts.blacksmithing!.skill = r.skill;
    expect(learnRecipe(g, at)).toBe(true);
    expect(g.player.recipes).toEqual([r.id]);
    expect(g.player.bag.filter((i) => i.id === item).length).toBe(1);
    // The second copy teaches nothing new.
    expect(learnRecipe(g, g.player.bag.findIndex((i) => i.id === item))).toBe(false);
    expect(g.player.bag.filter((i) => i.id === item).length).toBe(1);
  });

  it('a recipe of another craft, or of a craft not held, can’t be learned', () => {
    const g = hero();
    const tailor = CONTENT.crafting.recipes.find((x) => x.craft === 'tailoring' && x.source.kind === 'item')!;
    give(g, (tailor.source as { item: string }).item);
    expect(learnRecipeBlock(g, g.player.bag.length - 1)).toMatch(/Couture/);
  });
});

describe('specializations', () => {
  it('ask the skill and the level, are one choice a craft, and gate the recipes that ask them', () => {
    const g = smith({ level: 39 });
    g.player.crafts.blacksmithing!.skill = 200;
    g.player.crafts.blacksmithing!.max = 225;
    expect(specBlock(g, 'blacksmithing', ARMORSMITH)).toMatch(/niveau 40/);
    g.player.level = 40;
    g.player.crafts.blacksmithing!.skill = 199;
    expect(specBlock(g, 'blacksmithing', ARMORSMITH)).toMatch(/200/);
    g.player.crafts.blacksmithing!.skill = 200;
    // The Armorsmith's plans are refused before the choice, and learned after it; the Weaponsmith's never.
    give(g, WILDTHORN_ITEM);
    give(g, SUNDERER_ITEM);
    const wild = recipeById(CONTENT, 'recipe:16650')!;
    expect(wild.spec).toBe(ARMORSMITH);
    g.player.crafts.blacksmithing!.skill = 270;
    g.player.crafts.blacksmithing!.max = 300;
    expect(learnRecipeBlock(g, g.player.bag.findIndex((i) => i.id === WILDTHORN_ITEM))).toMatch(/Armorsmith/);
    expect(chooseSpec(g, 'blacksmithing', ARMORSMITH)).toBe(true);
    expect(g.player.crafts.blacksmithing!.spec).toBe(ARMORSMITH);
    expect(learnRecipeBlock(g, g.player.bag.findIndex((i) => i.id === WILDTHORN_ITEM))).toBeNull();
    expect(learnRecipeBlock(g, g.player.bag.findIndex((i) => i.id === SUNDERER_ITEM))).toMatch(/Weaponsmith/);
    // One choice: no second one.
    expect(specBlock(g, 'blacksmithing', WEAPONSMITH)).toMatch(/déjà choisi/);
  });

  it('a Master Swordsmith needs Weaponsmith first, and knows the Weaponsmith’s recipes too', () => {
    const g = smith();
    g.player.crafts.blacksmithing = { skill: 260, max: 300, spec: null };
    expect(specBlock(g, 'blacksmithing', MASTER_SWORD)).toMatch(/Weaponsmith/);
    expect(chooseSpec(g, 'blacksmithing', WEAPONSMITH)).toBe(true);
    give(g, SUNDERER_ITEM);
    g.player.crafts.blacksmithing!.skill = 280;
    expect(chooseSpec(g, 'blacksmithing', MASTER_SWORD)).toBe(true);
    expect(g.player.crafts.blacksmithing!.spec).toBe(MASTER_SWORD);
    // The master's recipes include the Weaponsmith's.
    expect(learnRecipeBlock(g, g.player.bag.findIndex((i) => i.id === SUNDERER_ITEM))).toBeNull();
  });

  it('are lost with the craft', () => {
    const g = smith();
    g.player.crafts.blacksmithing = { skill: 220, max: 225, spec: ARMORSMITH };
    unlearnCraft(g, 'blacksmithing');
    learnCraft(g, 'blacksmithing');
    expect(g.player.crafts.blacksmithing!.spec).toBeNull();
  });
});

describe('a cast', () => {
  it('spends the reagents across partial stacks, takes the recipe’s cast time on game time, and gives the product', () => {
    const g = smith();
    atTown(g);
    // Four bars in three stacks (1 + 2 + 1), the hammer carried: two copies of the bracers need 2 + 2.
    give(g, COPPER_BAR, 1);
    give(g, COPPER_BAR, 2);
    give(g, COPPER_BAR, 1);
    give(g, HAMMER);
    const r = recipeById(CONTENT, COPPER_BRACERS)!;
    expect(canMake(g, r)).toBe(2);
    expect(craftAdd(g, COPPER_BRACERS, 2)).toBe(true);
    // Not yet at the cast time: nothing spent, the cast under way.
    play(g, r.castMs - 100);
    expect(itemCount(g.player, COPPER_BAR)).toBe(4);
    expect(g.craftCast?.recipe).toBe(COPPER_BRACERS);
    play(g, 200);
    expect(itemCount(g.player, COPPER_BAR)).toBe(2);
    expect(g.player.craftQueue[0].n).toBe(1);
    playQueue(g);
    expect(itemCount(g.player, COPPER_BAR)).toBe(0);
    expect(g.player.craftQueue).toEqual([]);
    const made = g.player.bag.filter((i) => i.id === r.product!.item).concat(Object.values(g.player.equipment).filter((i) => i?.id === r.product!.item) as never);
    expect(made.length).toBeGreaterThan(0);
    expect(g.lootLog.some((e) => e.how === 'Fabrication')).toBe(true);
  });

  it('needs the tools carried at each cast, and says so', () => {
    const g = smith();
    atTown(g);
    give(g, COPPER_BAR, 4);
    expect(castBlock(g, COPPER_BRACERS)).toMatch(/Blacksmith Hammer/);
    craftAdd(g, COPPER_BRACERS, 1);
    g.takeEvents();
    play(g, 100);
    expect(g.craftCast).toBeNull();
    expect(g.player.craftQueue).toEqual([]);
    expect(said(g).join(' ')).toMatch(/Blacksmith Hammer/);
    expect(itemCount(g.player, COPPER_BAR)).toBe(4);
    // With the hammer, it casts.
    give(g, HAMMER);
    expect(castBlock(g, COPPER_BRACERS)).toBeNull();
    // The hammer gone between two casts: the second is refused.
    craftAdd(g, COPPER_BRACERS, 2);
    play(g, 100);
    g.player.bag = g.player.bag.filter((i) => i.id !== HAMMER);
    playQueue(g);
    expect(itemCount(g.player, COPPER_BAR)).toBe(4);
    expect(g.player.craftQueue).toEqual([]);
  });

  it('a full bag casts nothing and says why', () => {
    const g = smith();
    atTown(g);
    give(g, COPPER_BAR, 4);
    give(g, HAMMER);
    // Fill every other cell with different things so the product has no room (the bars' own cell is freed only by the second copy).
    const junk = Object.values(CONTENT.items).filter((i) => i.kind === 'junk' && !i.slot && (i.stack ?? 1) === 1).slice(0, 200);
    for (const j of junk) if (g.player.bag.length < 200) g.player.bag.push(instantiate(g.content, j.id!)!);
    const room = () => (g.player.bag.length);
    expect(room()).toBeGreaterThan(40);
    // The bag is over its room: a cast would leave no cell for the bracers.
    craftAdd(g, COPPER_BRACERS, 1);
    expect(castBlock(g, COPPER_BRACERS)).toMatch(/plein/);
  });

  it('a skill point by the colour: 100 % orange, 75 % yellow, 25 % green, none gray (one draw on rng.craft, none when gray)', () => {
    const r = recipeById(CONTENT, COPPER_BRACERS)!;
    expect([r.skill, r.yellow, r.green, r.gray]).toEqual([1, 20, 40, 60]);
    expect([shadeAt(19, r), shadeAt(20, r), shadeAt(40, r), shadeAt(60, r)]).toEqual(['orange', 'yellow', 'green', 'gray']);
    expect(['orange', 'yellow', 'green', 'gray'].map((s) => skillUpChance(s as never))).toEqual([1000, 750, 250, 0]);
    const run = (skill: number, draw: number): { rose: boolean; draws: number } => {
      const g = smith();
      atTown(g);
      g.player.crafts.blacksmithing = { skill, max: 75, spec: null };
      give(g, COPPER_BAR, 2);
      give(g, HAMMER);
      let draws = 0;
      (g.rng as { craft: unknown }).craft = { int: () => (draws++, draw) };
      craftAdd(g, COPPER_BRACERS, 1);
      playQueue(g);
      return { rose: g.player.crafts.blacksmithing!.skill === skill + 1, draws };
    };
    expect(run(10, 999)).toEqual({ rose: true, draws: 1 });
    expect(run(30, 749)).toEqual({ rose: true, draws: 1 });
    expect(run(30, 750)).toEqual({ rose: false, draws: 1 });
    expect(run(50, 249)).toEqual({ rose: true, draws: 1 });
    expect(run(50, 250)).toEqual({ rose: false, draws: 1 });
    expect(run(60, 0)).toEqual({ rose: false, draws: 0 });
    // Never past the rank’s cap.
    const g = smith();
    atTown(g);
    g.player.crafts.blacksmithing = { skill: 75, max: 75, spec: null };
    expect(shadeAt(75, r)).toBe('gray');
  });

  it('Smelting raises the Mining skill, and stops at its cap', () => {
    const g = hero();
    atTown(g);
    learn(g, 'mining');
    give(g, COPPER_ORE, 3);
    (g.rng as { craft: unknown }).craft = { int: () => 0 };
    craftAdd(g, SMELT_COPPER, 3);
    playQueue(g);
    expect(g.player.professions.mining!.skill).toBe(4);
    expect(itemCount(g.player, COPPER_BAR)).toBe(3);
    g.player.professions.mining = { skill: 75, max: 75 };
    give(g, COPPER_ORE, 1);
    craftAdd(g, SMELT_COPPER, 1);
    playQueue(g);
    expect(g.player.professions.mining!.skill).toBe(75);
  });

  it('a recipe with a cooldown starts it on game time and is cast once a time', () => {
    const g = hero();
    atTown(g);
    learnCraft(g, 'tailoring');
    g.player.crafts.tailoring = { skill: 260, max: 300, spec: null };
    g.player.recipes.push(MOONCLOTH);
    const r = recipeById(CONTENT, MOONCLOTH)!;
    give(g, r.reagents[0].item, 6);
    expect(craftAdd(g, MOONCLOTH, 3)).toBe(true);
    expect(g.player.craftQueue[0].n).toBe(1);
    playQueue(g);
    expect(g.player.craftCds[MOONCLOTH]).toBe(r.cooldownMs);
    expect(castBlock(g, MOONCLOTH)).toMatch(/recharge/);
    play(g, 10 * MIN);
    expect(g.player.craftCds[MOONCLOTH]).toBe(r.cooldownMs! - 10 * MIN - 0);
  });
});

describe('the queue and the Town', () => {
  it('is added from anywhere, waits away from the Town, and plays when the window is open, which stays open while a cast runs', () => {
    const g = smith();
    closeShop(g);
    give(g, COPPER_BAR, 2);
    give(g, HAMMER);
    craftAdd(g, COPPER_BRACERS, 1);
    // Away from the Town window nothing casts.
    play(g, 30_000);
    expect(g.craftCast).toBeNull();
    expect(itemCount(g.player, COPPER_BAR)).toBe(2);
    // The window open: the cast begins, and the countdown does not close it while it runs.
    atTown(g);
    play(g, 3000);
    expect(g.craftCast).not.toBeNull();
    expect(g.zone.shop).not.toBeNull();
    expect(g.zone.shop!.t).toBe(0);
    playQueue(g);
    expect(g.player.craftQueue).toEqual([]);
    // Then the window counts down as usual.
    play(g, CONFIG.zone.inn.shopMs + 200);
    expect(g.zone.shop).toBeNull();
  });

  it('opens the Town window on the night by itself when it holds a cast that can begin, and not for one that can’t', () => {
    const run = (withMaterials: boolean): Game => {
      const g = smith({ settings: { ...defaultSave(CONTENT).settings, innShop: false, autoTravel: false } });
      closeShop(g);
      if (withMaterials) {
        give(g, COPPER_BAR, 2);
        give(g, HAMMER);
      }
      craftAdd(g, COPPER_BRACERS, 1);
      g.dispatch({ type: 'hearth' });
      for (let t = 0; t < 40_000 && !g.zone.shop; t += CONFIG.tickMs) g.step(CONFIG.tickMs);
      return g;
    };
    const yes = run(true);
    expect(yes.zone.shop?.crafting).toBe(true);
    play(yes, 12_000);
    expect(yes.player.craftQueue).toEqual([]);
    const no = run(false);
    expect(no.zone.shop?.crafting).toBeFalsy();
  });

  it('is cancelled by entry or whole, and a closed window drops the cast with nothing spent', () => {
    const g = smith();
    atTown(g);
    give(g, COPPER_BAR, 4);
    give(g, HAMMER);
    craftAdd(g, COPPER_BRACERS, 2);
    craftAdd(g, SHARPENING, 1);
    expect(g.player.craftQueue.length).toBe(2);
    play(g, 100);
    expect(g.craftCast).not.toBeNull();
    closeShop(g);
    expect(g.craftCast).toBeNull();
    expect(itemCount(g.player, COPPER_BAR)).toBe(4);
    expect(craftCancel(g, 0)).toBe(true);
    expect(g.player.craftQueue.map((e) => e.recipe)).toEqual([SHARPENING]);
    expect(craftCancel(g, null)).toBe(true);
    expect(g.player.craftQueue).toEqual([]);
    expect(craftCancel(g, 3)).toBe(false);
  });

  it('survives a save and a load, and resumes at the Town', () => {
    const g = smith();
    atTown(g);
    give(g, COPPER_BAR, 4);
    give(g, HAMMER);
    craftAdd(g, COPPER_BRACERS, 2);
    play(g, 200);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    const back = sanitizeV4(saved, defaultSave(CONTENT), CONTENT);
    expect(back.craftQueue).toEqual([{ recipe: COPPER_BRACERS, n: 2 }]);
    expect(back.crafts.blacksmithing).toEqual(g.player.crafts.blacksmithing);
    const h = new Game({ content: CONTENT, seed: 9, save: back });
    expect(h.player.craftQueue).toEqual([{ recipe: COPPER_BRACERS, n: 2 }]);
    expect(h.craftCast).toBeNull();
    atTown(h);
    playQueue(h);
    expect(h.player.craftQueue).toEqual([]);
    expect(itemCount(h.player, COPPER_BAR)).toBe(0);
  });

  it('a journal of crafts replays to the same game', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level: 60, zone: GORGE, gold: 100_000_000 };
    const init = { content: CONTENT, seed: 12, save };
    const g = new Game(init);
    g.zone.shop = { t: 0 };
    g.dispatch({ type: 'learnCraft', craft: 'blacksmithing' });
    const bar = instantiate(CONTENT, COPPER_BAR)!;
    bar.count = 6;
    g.player.bag.push(bar, instantiate(CONTENT, HAMMER)!);
    g.dispatch({ type: 'craft', recipe: COPPER_BRACERS, n: 3 });
    for (let t = 0; t < 40_000; t += CONFIG.tickMs) g.step(CONFIG.tickMs);
    const ticks = g.tick;
    // The same session replayed from its seed, its save and its journal (the two bag edits above are the test's: made again).
    const again = new Game(init);
    again.zone.shop = { t: 0 };
    again.player.bag.push(instantiate(CONTENT, instantiate(CONTENT, COPPER_BAR)!.id!)!, instantiate(CONTENT, HAMMER)!);
    again.player.bag[0].count = 6;
    let j = 0;
    for (let t = 0; t < ticks; t++) {
      while (j < g.journal.length && g.journal[j].tick === again.tick) again.dispatch(g.journal[j++].cmd);
      again.step(CONFIG.tickMs);
    }
    expect(fingerprint(again)).toBe(fingerprint(g));
    expect(fingerprint(g)).toContain('Copper Bracers');
    expect(replay).toBeDefined();
  });
});

describe('away', () => {
  it('nothing crafts while away, the queue waits, and the catch-up does not hang on it', () => {
    const g = smith();
    closeShop(g);
    give(g, COPPER_BAR, 4);
    give(g, HAMMER);
    craftAdd(g, COPPER_BRACERS, 2);
    const report = catchUp(g, 2 * 60 * MIN);
    expect(report).not.toBeNull();
    expect(g.player.craftQueue).toEqual([{ recipe: COPPER_BRACERS, n: 2 }]);
    expect(g.craftCast).toBeNull();
    // The report names no craft (it lists the gatherers).
    expect(report!.professions.every((p) => ['mining', 'herbalism', 'skinning'].includes(p.id))).toBe(true);
    expect(report!.professions.length).toBe(0);
  });
});

describe('a hero with no craft', () => {
  it('plays exactly as before: the same fingerprint with crafting disabled altogether, with a gatherer too', () => {
    const run = (enabled: readonly string[], seed: number, gather: boolean): Record<string, unknown> => {
      const saved = CONFIG.crafting.enabled;
      (CONFIG.crafting as { enabled: readonly string[] }).enabled = enabled;
      try {
        const g = new Game({ content: CONTENT, seed, save: { ...defaultSave(CONTENT), level: 8, ...(gather ? { professions: { mining: { skill: 1, max: 75 } } } : {}) } });
        simulate(g, 20 * MIN, { acceptInvites: true, ...(gather ? { professions: ['mining' as const] } : {}) });
        return JSON.parse(fingerprint(g));
      } finally {
        (CONFIG.crafting as { enabled: readonly string[] }).enabled = saved;
      }
    };
    for (const seed of [1, 2, 3]) {
      for (const gather of [false, true]) {
        const on = run(['blacksmithing', 'leatherworking', 'tailoring', 'smelting'], seed, gather);
        const off = run([], seed, gather);
        // The guild members' own crafts follow the enabled list: `memberCrafts` is the one key allowed to differ, and it is absent with crafting off.
        expect(off).not.toHaveProperty('memberCrafts');
        const { memberCrafts: _members, ...hero } = on;
        expect(hero).toEqual(off);
      }
    }
    // And no `crafts` key in the fingerprint: it is the one it always was.
    expect(JSON.stringify(run(['blacksmithing'], 1, false))).not.toContain('"crafts"');
  });

  it('keeps no material, and sells the recipe item and the bars at night', () => {
    const g = hero();
    give(g, COPPER_BAR, 4);
    give(g, WILDTHORN_ITEM);
    expect(g.player.bag.every((i) => isJunk(g, i))).toBe(true);
    atTown(g);
    const sale = innSale(g);
    expect(sale.n).toBeGreaterThan(0);
    expect(itemCount(g.player, COPPER_BAR)).toBe(0);
  });
});

describe('what a crafter keeps from the nightly sale', () => {
  it('the reagents and tools of the known recipes that are not gray, and a recipe item still to learn', () => {
    const g = smith();
    give(g, COPPER_BAR, 4);
    give(g, ROUGH_STONE, 3);
    give(g, HAMMER);
    give(g, 'item:2589', 5);
    const plain = Object.values(CONTENT.items).find((i) => i.kind === 'junk' && !(i.id! in {}) && !i.slot && !g.player.bag.some((b) => b.id === i.id) && (i.price ?? 0) > 0)!;
    give(g, plain.id!);
    // A recipe item for a skill a little above the hero's, and one far above it.
    const near = CONTENT.crafting.recipes.find((r) => r.craft === 'blacksmithing' && r.source.kind === 'item' && !r.spec && r.skill > 1 && r.skill <= 70)!;
    const far = CONTENT.crafting.recipes.find((r) => r.craft === 'blacksmithing' && r.source.kind === 'item' && !r.spec && r.skill > 120)!;
    give(g, (near.source as { item: string }).item);
    give(g, (far.source as { item: string }).item);
    const byId = (id: string) => g.player.bag.find((i) => i.id === id)!;
    expect(keptCraft(g, byId(COPPER_BAR))).toBe(true);
    expect(keptCraft(g, byId(ROUGH_STONE))).toBe(true);
    expect(keptCraft(g, byId(HAMMER))).toBe(true);
    expect(isJunk(g, byId(plain.id!))).toBe(true);
    expect(isJunk(g, byId((near.source as { item: string }).item))).toBe(false);
    expect(isJunk(g, byId((far.source as { item: string }).item))).toBe(true);
    const sale = innSale(g);
    expect(sale.n).toBeGreaterThan(0);
    expect(itemCount(g.player, COPPER_BAR)).toBe(4);
    expect(itemCount(g.player, ROUGH_STONE)).toBe(3);
    expect(g.player.bag.some((i) => i.id === (near.source as { item: string }).item)).toBe(true);
    expect(g.player.bag.some((i) => i.id === plain.id)).toBe(false);
  });

  it('a recipe already known is no longer kept, nor is a gray recipe’s reagent', () => {
    const g = smith();
    const r = recipeById(CONTENT, SHARPENING)!;
    give(g, ROUGH_STONE, 2);
    expect(keptCraft(g, g.player.bag.find((i) => i.id === ROUGH_STONE)!)).toBe(true);
    g.player.crafts.blacksmithing = { skill: r.gray, max: 75, spec: null };
    // Rough Stone is still asked by non-gray recipes? Sharpening and the weightstone are gray at 55; the next recipes use other stones.
    const askers = CONTENT.crafting.recipes.filter((x) => x.craft === 'blacksmithing' && x.reagents.some((y) => y.item === ROUGH_STONE) && knows(g, x) && x.gray > r.gray);
    expect(keptCraft(g, g.player.bag.find((i) => i.id === ROUGH_STONE)!)).toBe(askers.length > 0);
  });
});

describe('the emissary’s recipes', () => {
  const tb = (rep: number, over: Record<string, unknown> = {}): Game => {
    const g = hero({ reputations: { [THORIUM]: rep }, ...over });
    atLokhtos(g, CONTENT);
    return g;
  };

  it('lists the enabled crafts’ recipes at their real rank and price, enchantments included but none of an unsupported one', () => {
    const g = tb(0);
    const list = emissaryRecipes(g, THORIUM);
    expect(list.length).toBeGreaterThan(10);
    expect(list.every((x) => CONFIG.crafting.enabled.includes(x.recipe.craft))).toBe(true);
    expect(list.some((x) => x.recipe.craft === 'enchanting')).toBe(true);
    expect(list.every((x) => !x.recipe.enchant || !CONTENT.crafting.enchants[x.recipe.enchant].unsupported)).toBe(true);
    const first = list[0];
    const good = CONTENT.factionGoods[THORIUM].find((x) => x.item === first.good.item)!;
    expect(first.price).toBe(Math.round(good.price * 1)) ;
    // Sorted by rank.
    expect(list.map((x) => x.good.rank)).toEqual([...list.map((x) => x.good.rank)].sort((a, b) => a - b));
  });

  it('is bought at its rank, with the craft, within the specialization, once, and goes to the bag', () => {
    const g = tb(0, { gold: 100_000_000 });
    const plan = emissaryRecipes(g, THORIUM).find((x) => x.recipe.craft === 'tailoring' && !x.recipe.spec)!;
    const id = plan.good.item;
    expect(emissaryRecipeBlock(g, id)).toMatch(/Il faut être/);
    g.player.reputations[THORIUM] = 42_000;
    // No craft: greyed with the reason.
    expect(emissaryRecipeBlock(g, id)).toMatch(/Il te faut Couture/);
    inTown(g, () => learnCraft(g, 'tailoring'));
    expect(emissaryRecipeBlock(g, id)).toBeNull();
    const gold = g.player.gold;
    expect(buyEmissaryRecipe(g, id)).toBe(true);
    expect(g.player.gold).toBe(gold - plan.price);
    expect(g.player.bag.some((i) => i.id === id)).toBe(true);
    expect(g.lootLog.some((e) => e.how === 'Émissaire')).toBe(true);
    // Carried already: no second one.
    expect(emissaryRecipeBlock(g, id)).toMatch(/déjà/);
    expect(buyEmissaryRecipe(g, id)).toBe(false);
    expect(g.player.gold).toBe(gold - plan.price);
    // Learned: no second one either.
    g.player.crafts.tailoring!.skill = plan.recipe.skill;
    g.player.crafts.tailoring!.max = 300;
    expect(inTown(g, () => learnRecipe(g, g.player.bag.findIndex((i) => i.id === id)))).toBe(true);
    expect(emissaryRecipeBlock(g, id)).toMatch(/connais déjà/);
  });

  it('a specialization the hero did not choose greys it, with the name', () => {
    const g = tb(42_000);
    inTown(g, () => learnCraft(g, 'blacksmithing'));
    g.player.crafts.blacksmithing = { skill: 250, max: 300, spec: WEAPONSMITH };
    const armor = emissaryRecipes(g, THORIUM).find((x) => x.recipe.spec === ARMORSMITH)!;
    expect(emissaryRecipeBlock(g, armor.good.item)).toMatch(/Armorsmith/);
  });

  it('is news once a rank opens one the hero can use and pay, and not before', () => {
    const g = hero({ zone: GORGE, reputations: { [THORIUM]: 0 } });
    atLokhtos(g, CONTENT);
    inTown(g, () => learnCraft(g, 'tailoring'));
    expect(recipeNews(g)).toBeNull();
    g.player.reputations[THORIUM] = 42_000;
    const key = recipeNews(g);
    expect(key).toMatch(/^recipes:faction:59:/);
    g.player.gold = 0;
    expect(recipeNews(g)).toBeNull();
  });
});

describe('the goods vendor’s reagents and recipes', () => {
  it('sells a crafter the reagents and tools of their crafts only, by the lot, at the reputation rate', () => {
    const none = hero();
    expect(merchantGoods(none)).toEqual([]);
    const g = smith();
    const goods = merchantGoods(g);
    expect(goods.some((x) => x.item === HAMMER && x.tool)).toBe(true);
    // Thread is the tailors’ and the leatherworkers’: a smith is not offered it.
    expect(goods.some((x) => x.item === 'item:2320')).toBe(false);
    const gold = g.player.gold;
    const flux = goods.find((x) => x.item === 'item:2880');
    expect(flux).toBeDefined();
    expect(buyMerchantGood(g, 'item:2880', 3)).toBe(true);
    expect(itemCount(g.player, 'item:2880')).toBe(3);
    expect(g.player.gold).toBe(gold - 3 * flux!.price);
    // A tool once: a second hammer is refused.
    expect(buyMerchantGood(g, HAMMER, 1)).toBe(true);
    expect(buyMerchantGood(g, HAMMER, 1)).toBe(false);
    expect(itemCount(g.player, HAMMER)).toBe(1);
  });

  it('sells its recipes of the enabled crafts once each, to a hero who has the craft', () => {
    const g = smith();
    const list = merchantRecipes(g);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((x) => CONFIG.crafting.enabled.includes(x.recipe.craft))).toBe(true);
    const plan = list.find((x) => x.recipe.craft === 'blacksmithing')!;
    expect(buyMerchantGood(g, plan.item.id!, 1)).toBe(true);
    expect(buyMerchantGood(g, plan.item.id!, 1)).toBe(false);
    expect(countOf(g.player.bag.find((i) => i.id === plan.item.id)!)).toBe(1);
    const tailor = list.find((x) => x.recipe.craft === 'tailoring')!;
    expect(buyMerchantGood(g, tailor.item.id!, 1)).toBe(false);
  });
});

describe('the crafts in the save', () => {
  it('round-trips the crafts, the recipes, the cooldowns and the queue, and drops what is wrong', () => {
    const g = smith();
    g.player.crafts.blacksmithing = { skill: 120, max: 150, spec: ARMORSMITH };
    g.player.recipes.push(SMELT_TIN, MOONCLOTH);
    g.player.craftCds[MOONCLOTH] = 12_345;
    g.player.craftQueue.push({ recipe: SHARPENING, n: 7 });
    const back = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT), CONTENT);
    expect(back.crafts).toEqual({ blacksmithing: { skill: 120, max: 150, spec: ARMORSMITH } });
    expect(back.recipes).toEqual([SMELT_TIN, MOONCLOTH]);
    expect(back.craftCds).toEqual({ [MOONCLOTH]: 12_345 });
    expect(back.craftQueue).toEqual([{ recipe: SHARPENING, n: 7 }]);
    // The player the game builds drops recipes of crafts the hero doesn't hold (Smelt Tin without Mining, Mooncloth without Tailoring).
    const p = new Game({ content: CONTENT, seed: 1, save: back }).player;
    expect(p.recipes).toEqual([]);
    expect(p.craftCds).toEqual({});
    expect(p.craftQueue).toEqual([{ recipe: SHARPENING, n: 7 }]);
    const odd = sanitizeV4(
      { ...toSave(g.player), crafts: { blacksmithing: { skill: 9000, max: 77, spec: 'x' }, tailoring: { skill: 3, max: 75, spec: null }, smelting: { skill: 3, max: 75, spec: null }, alchemy: 'no' }, recipes: ['recipe:1', 'junk', 'recipe:2660', 'recipe:2660'], craftCds: { 'recipe:2660': -5, junk: 4 }, craftQueue: [{ recipe: 'x', n: 1 }, { recipe: 'recipe:2660', n: 99999 }, 5] },
      defaultSave(CONTENT),
      CONTENT,
    );
    expect(Object.keys(odd.crafts).sort()).toEqual(['blacksmithing', 'tailoring']);
    expect(odd.crafts.blacksmithing).toEqual({ skill: 300, max: 300, spec: null });
    expect(odd.recipes).toEqual(['recipe:2660']);
    expect(odd.craftCds).toEqual({});
    expect(odd.craftQueue).toEqual([{ recipe: 'recipe:2660', n: CONFIG.crafting.queue.copies }]);
    // A save from before the crafts has none.
    const old = sanitizeV4({ ...toSave(g.player), crafts: undefined, recipes: undefined, craftCds: undefined, craftQueue: undefined }, defaultSave(CONTENT), CONTENT);
    expect([old.crafts, old.recipes, old.craftCds, old.craftQueue]).toEqual([{}, [], {}, []]);
    expect(loadRoster).toBeDefined();
  });

  it('the gatherers and the crafts together never pass the two main professions in a sanitized save', () => {
    const g = smith();
    const s = sanitizeV4({ ...toSave(g.player), professions: { mining: { skill: 1, max: 75 }, herbalism: { skill: 1, max: 75 } }, crafts: { blacksmithing: { skill: 1, max: 75, spec: null } } }, defaultSave(CONTENT), CONTENT);
    expect(Object.keys(s.professions).length + Object.keys(s.crafts).length).toBeLessThanOrEqual(CONFIG.professions.max);
    expect(s.crafts).toEqual({});
  });
});
