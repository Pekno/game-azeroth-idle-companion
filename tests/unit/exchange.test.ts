import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { exchangeBlock, exchangesOf } from '../../src/sim/exchange.ts';
import { Game } from '../../src/sim/game.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { bagPut, itemCount } from '../../src/sim/player.ts';

/*
 * The emissary's class quests that hand items and gold for a piece (World.exchanges, sim/exchange.ts): tier 3 at the Argent Dawn.
 */

const DAWN = 'faction:529';
const WPL = 'zone:28';
/** Dreadnaught Breastplate (the warrior's): a Desecrated Breastplate, 25 Wartorn Plate Scrap, 4 Arcanite Bar, 2 Nexus Crystal. */
const X = 'exchange:9034';
const TOKEN = 'item:22349';
const SCRAP = 'item:22375';
const ARCANITE = 'item:12360';
const NEXUS = 'item:20725';
const PIECE = 'item:22416';

function hero(over: Record<string, unknown> = {}, cls = 'Guerrier'): Game {
  const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', gender: 'm', cls }), level: 60, zone: WPL, gold: 10_000_000, ...over };
  const g = new Game({ content: CONTENT, seed: 3, save });
  g.zone.shop = { t: 0 };
  return g;
}
const give = (g: Game, id: string, n: number) => {
  bagPut(g, instantiate(g.content, id)!, n);
};
const stock = (g: Game) => {
  give(g, TOKEN, 1);
  give(g, SCRAP, 25);
  give(g, ARCANITE, 4);
  give(g, NEXUS, 2);
};

describe('the emissary’s class exchanges', () => {
  it('lists the hero’s class alone, in the dump’s order', () => {
    expect(exchangesOf(hero(), DAWN).map((x) => x.cls)).toEqual(Array(8).fill('Guerrier'));
    expect(exchangesOf(hero({}, 'Mage'), DAWN)[0].reward).toBe('item:22496');
    expect(exchangesOf(hero(), 'faction:59')).toEqual([]);
  });

  it('are refused below Honored, below the level, without the items or the gold, outside the Town and at another faction’s emissary', () => {
    const g = hero({ reputations: { [DAWN]: 8_999 } });
    stock(g);
    expect(exchangeBlock(g, X)).toMatch(/plus de réputation/);
    g.player.reputations[DAWN] = 9_000;
    expect(exchangeBlock(g, X)).toBeNull();
    g.player.level = 59;
    expect(exchangeBlock(g, X)).toMatch(/niveau 60/);
    g.player.level = 60;
    g.zone.shop = null;
    expect(exchangeBlock(g, X)).toMatch(/en ville/);
    g.zone.shop = { t: 0 };
    expect(exchangeBlock(hero({ zone: 'zone:51', reputations: { [DAWN]: 9_000 } }), X)).toMatch(/ne prend pas cela/);
    const poor = hero({ reputations: { [DAWN]: 9_000 } });
    give(poor, TOKEN, 1);
    expect(exchangeBlock(poor, X)).toMatch(/Il te manque/);
    // The rogue's legplates ask gold too.
    const rogue = hero({ reputations: { [DAWN]: 9_000 }, gold: 100 }, 'Voleur');
    const legs = CONTENT.exchanges.find((x) => x.quest === 9078)!;
    for (const i of legs.items) give(rogue, i.item, i.count);
    expect(exchangeBlock(rogue, legs.id)).toMatch(/Il te faut/);
    // Another class's quest is not this hero's.
    expect(exchangeBlock(hero({ reputations: { [DAWN]: 9_000 } }, 'Mage'), X)).toMatch(/ne prend pas cela/);
  });

  it('takes the items and gives the piece, worn or in the bag, once for each token', () => {
    const g = hero({ reputations: { [DAWN]: 9_000 } });
    stock(g);
    g.dispatch({ type: 'exchange', id: X });
    expect(itemCount(g.player, TOKEN)).toBe(0);
    expect(itemCount(g.player, SCRAP)).toBe(0);
    expect(itemCount(g.player, ARCANITE)).toBe(0);
    expect(itemCount(g.player, NEXUS)).toBe(0);
    const owns = (id: string) => itemCount(g.player, id) + Object.values(g.player.equipment).filter((it) => it?.id === id).length;
    expect(owns(PIECE)).toBe(1);
    expect(exchangeBlock(g, X)).toMatch(/Il te manque/);
  });

  it('pays the gold, the quest’s own and the price of the material the world has no source for', () => {
    const g = hero({ reputations: { [DAWN]: 9_000 }, gold: 5_000_000 }, 'Voleur');
    const legs = CONTENT.exchanges.find((x) => x.quest === 9078)!;
    for (const i of legs.items) give(g, i.item, i.count);
    g.dispatch({ type: 'exchange', id: legs.id });
    expect(g.player.gold).toBe(5_000_000 - legs.cost!);
    expect(legs.cost).toBe(1_000_000 + 8 * 2000);
  });
});
