import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { heroRank, rankAllows, rankTitle } from './honor.ts';
import { canWear } from './items.ts';
import { atUniqueLimit, heroSide, UNIQUE_WHY } from './loot-conditions.ts';
import { instantiate } from './loot-table.ts';
import { addBag, addLoot, ME } from './player.ts';
import { bagRoom } from './road.ts';
import { money, msg } from './text.ts';
import type { Item } from './types.ts';
import type { RankGood } from '../content/types.ts';

/*
 * The PvP quartermaster (issue #243): the rank gear of `content.pvp.rankGoods` for the dump's gold price (no discount, no honor spent, as in Classic before 2.0),
 * each piece at the rank the dump asks. The hero's CURRENT rank is asked at each purchase and each equip (honor.ts rankAllows): a rank lost leaves a worn piece
 * on, and a copy in the bag waits for the rank back. One quartermaster for the five of the dump, in every Town.
 */

/** One piece for sale: the dump's row, its item (a copy) and the rank it asks. */
export interface RankRow {
  good: RankGood;
  item: Item;
  rank: number;
  price: number;
}

export { rankAllows };

/** What the quartermaster sells the hero: the hero's side's goods whose item the class can wear at the cap, once an item, by rank then price then name. */
export function rankShop(g: Game): RankRow[] {
  const side = heroSide(g);
  const seen = new Set<string>();
  const out: RankRow[] = [];
  for (const good of g.content.pvp?.rankGoods ?? []) {
    const item = g.content.items[good.item];
    if (good.side !== side || seen.has(good.item) || !item?.slot) continue;
    if (!canWear(item, g.content, g.player.cls, CONFIG.levels.max, g.player.talents)) continue;
    seen.add(good.item);
    out.push({ good, item: { ...item }, rank: good.rank, price: good.price });
  }
  return out.sort((a, b) => a.rank - b.rank || a.price - b.price || (a.item.name < b.item.name ? -1 : a.item.name > b.item.name ? 1 : 0));
}

/** Why a rank piece can't be bought now (null: it can): not sold, the rank, the gold, Unique, the room, the Town. */
export function rankBlock(g: Game, itemId: string): string | null {
  const row = rankShop(g).find((r) => r.good.item === itemId);
  if (!row) return 'L’intendant ne vend pas cela.';
  const side = heroSide(g);
  if (heroRank(g.player) < row.rank) return `Grade ${row.rank} requis (${rankTitle(side, row.rank)}).`;
  if (g.player.gold < row.price) return `Il te faut ${money(row.price)}.`;
  if (atUniqueLimit(g, itemId)) return UNIQUE_WHY;
  if (g.player.bag.length >= bagRoom(g)) return 'Ton sac est plein.';
  if (!g.zone.shop) return 'L’intendant est en ville : passe la nuit à l’auberge.';
  return null;
}

/** « Acheter » a rank piece (the `buyRank` command, at the Town): the dump's price, the piece worn at once when it is an upgrade. */
export function buyRank(g: Game, itemId: string): boolean {
  const why = rankBlock(g, itemId);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const row = rankShop(g).find((r) => r.good.item === itemId)!;
  const it = instantiate(g.content, itemId)!;
  g.player.gold -= row.price;
  g.say(msg`Tu achètes ${it} à l’intendant (${money(row.price)}).`, 'gold', 'loot');
  addBag(g, it);
  addLoot(g, it, ME, 'Intendant');
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}
