import { describe, expect, it, vi } from 'vitest';
import { cloneContent, trainedSave } from './helpers/content.ts';
import { castBlock, craftAdd, learnCraft, recipeById } from '../../src/sim/crafting.ts';
import { Game } from '../../src/sim/game.ts';
import { buyEmissaryFood, buyEmissaryMantle, emissaryFood, emissaryFoodBlock, emissaryMantleBlock, merchantGoodBlock, buyMerchantGood, merchantGoods } from '../../src/sim/goods.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { UNIQUE_WHY } from '../../src/sim/loot-conditions.ts';
import { itemCount } from '../../src/sim/player.ts';
import type { QuestDef } from '../../src/content/types.ts';
import { rewardBlock } from '../../src/sim/quest-items.ts';

/*
 * Unique past loot (#181): a quest's turn-in, a vendor's item and a craft's product refuse a copy more than the hero can hold (bag and worn),
 * as Classic's client does (« You can't carry any more of those items »).
 */

vi.setConfig({ testTimeout: 120_000 });

const HAMMER = 'item:5956';
const FLUX = 'item:2880';
const COPPER_BAR = 'item:2840';
const COPPER_BRACERS = 'recipe:2663';

function hero(content = cloneContent()): Game {
  const save = { ...trainedSave(content, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level: 60, zone: 'zone:51', gold: 100_000_000 };
  const g = new Game({ content, seed: 5, save });
  g.zone.shop = { t: 0 };
  return g;
}
const give = (g: Game, id: string, n = 1): void => {
  const it = instantiate(g.content, id)!;
  it.count = n;
  g.player.bag.push(it);
};

describe('Unique past the loot', () => {
  it('a vendor refuses a second copy of a Unique item', () => {
    const c = cloneContent();
    c.items[FLUX].unique = 1;
    const g = hero(c);
    learnCraft(g, 'blacksmithing');
    expect(merchantGoods(g).find((x) => x.item === FLUX)?.lot).toBe(1);
    expect(merchantGoodBlock(g, FLUX)).toBeNull();
    // Three asked, one held at most.
    expect(buyMerchantGood(g, FLUX, 3)).toBe(true);
    expect(merchantGoodBlock(g, FLUX)).toBe(UNIQUE_WHY);
    expect(buyMerchantGood(g, FLUX, 1)).toBe(false);
    expect(itemCount(g.player, FLUX)).toBe(1);
  });

  it('a craft refuses to start when its Unique product is held', () => {
    const c = cloneContent();
    const product = recipeById(c, COPPER_BRACERS)!.product!.item;
    c.items[product].unique = 1;
    const g = hero(c);
    learnCraft(g, 'blacksmithing');
    give(g, COPPER_BAR, 4);
    give(g, HAMMER);
    expect(castBlock(g, COPPER_BRACERS)).toBeNull();
    give(g, product);
    expect(castBlock(g, COPPER_BRACERS)).toBe(UNIQUE_WHY);
    craftAdd(g, COPPER_BRACERS, 1);
    for (let i = 0; i < 400; i++) g.step(20);
    expect(g.craftCast).toBeNull();
    expect(itemCount(g.player, COPPER_BAR)).toBe(4);
    expect(g.player.bag.filter((i) => i.id === product)).toHaveLength(1);
  });

  it('a quest whose reward is a held Unique item is refused', () => {
    const c = cloneContent();
    const [a, b] = [recipeById(c, COPPER_BRACERS)!.product!.item, HAMMER];
    c.items[a].unique = 1;
    c.items[b].unique = 1;
    const g = hero(c);
    const def = (reward: object) => ({ reward }) as unknown as QuestDef;
    expect(rewardBlock(g, def({ items: [a], choices: [a, b] }))).toBeNull();
    give(g, a);
    // A fixed Unique item held: refused. Every choice held: refused. One choice left: fine.
    expect(rewardBlock(g, def({ items: [a] }))).toBe(UNIQUE_WHY);
    expect(rewardBlock(g, def({ choices: [a] }))).toBe(UNIQUE_WHY);
    expect(rewardBlock(g, def({ choices: [a, b] }))).toBeNull();
    give(g, b);
    expect(rewardBlock(g, def({ choices: [a, b] }))).toBe(UNIQUE_WHY);
    expect(rewardBlock(g, def({}))).toBeNull();
  });

  const ARGENT = 'faction:529';
  const atEmissary = (c = cloneContent()): Game => {
    const g = hero(c);
    g.player.zone = 'zone:28';
    g.player.reputations[ARGENT] = 42_000;
    g.zone.shop = { t: 0 } as never;
    return g;
  };

  it('the emissary refuses a second Unique mantle', () => {
    const mantle = 'item:18169';
    const c = cloneContent();
    c.items[mantle].unique = 1;
    const g = atEmissary(c);
    expect(emissaryMantleBlock(g, mantle)).toBeNull();
    expect(buyEmissaryMantle(g, mantle)).toBe(true);
    expect(emissaryMantleBlock(g, mantle)).toBe(UNIQUE_WHY);
    expect(buyEmissaryMantle(g, mantle)).toBe(false);
    expect(itemCount(g.player, mantle)).toBe(1);
  });

  it('the emissary refuses a lot of Unique food past the count (a lot of more than one)', () => {
    const food = 'item:13810';
    const c = cloneContent();
    c.items[food].unique = 1;
    const g = atEmissary(c);
    expect(emissaryFood(g, 'faction:529').find((x) => x.good.item === food)!.lot).toBeGreaterThan(1);
    expect(emissaryFoodBlock(g, food)).toBe(UNIQUE_WHY);
  });

  it('the emissary never sells more food than the Unique count, however many lots are asked', () => {
    const food = 'item:13810';
    const c = cloneContent();
    const lot = emissaryFood(atEmissary(c), 'faction:529').find((x) => x.good.item === food)!.lot;
    c.items[food].unique = lot;
    const g = atEmissary(c);
    expect(buyEmissaryFood(g, food, 3)).toBe(true);
    expect(itemCount(g.player, food)).toBe(lot);
    expect(buyEmissaryFood(g, food, 1)).toBe(false);
  });
});
