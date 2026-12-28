import { pl, tr } from '../i18n/index.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { instantiate } from './loot-table.ts';
import { ME, addLoot, bagPut, worth } from './player.ts';
import { pricedFor } from './rep.ts';
import { stat } from './stats.ts';
import { money, msg } from './text.ts';
import type { Item } from './types.ts';

/*
 * The bags (Classic's bag slots, CONFIG.bags): the backpack (CONFIG.player.bagSize cells) is joined by `slots` bags worn
 * beside it, each adding its own cells (`Item.slots`) to the room for the bag's items (road.ts bagRoom). A bag is looted,
 * rewarded by a few quests or bought at the Town's goods vendor (World.merchant); a bigger one takes the place of the
 * smallest worn (« Équiper les améliorations » wears it at once, even into a full bag; the bag it replaces goes into the
 * bag as junk, for the innkeeper). There is no taking one off, so the room never shrinks. Nothing here draws from a random
 * stream.
 */

/** A bag: an item of kind `bag` with its cells (soul, herb and enchanting bags and quivers are plain loot, kind `junk`). */
export const isBag = (it: Item): it is Item & { slots: number } => it.kind === 'bag' && it.slots !== undefined;

/** The bags worn, in slot order. */
export const wornBags = (g: Game): Item[] => g.player.bags.filter((b): b is Item => !!b);

/** The cells the worn bags add to the backpack's. */
export const bagCells = (g: Game): number => g.player.bags.reduce((n, b) => n + (b?.slots ?? 0), 0);

/**
 * How many cells wearing `it` would add: its own less those of the smallest bag worn (the one it would replace), all of
 * them while a slot is empty. Null for what is not a bag; 0 when the game has no bag slots (CONFIG.bags.slots).
 */
export function bagGain(g: Game, it: Item): number | null {
  if (!isBag(it)) return null;
  const bags = g.player.bags;
  if (!bags.length) return 0;
  return it.slots - Math.min(...bags.map((b) => b?.slots ?? 0));
}

/** It is a bag that would add cells: worn at once by « Équiper les améliorations », kept by the loot window, never junk. */
export const bagUp = (g: Game, it: Item): boolean => (bagGain(g, it) ?? 0) > 0;

/**
 * Puts a bag on: in the first empty slot, else in place of the smallest worn (`it` leaves the bag if it was there). The
 * bag replaced goes into the bag (a bigger bag was worn: it always fits) and is returned; null when a slot was empty, or
 * when `it` would add nothing (a bag no bigger than the worn ones is not worn). Said in the chat unless `quiet`, and
 * announced by a `bagWorn` event.
 */
export function wearBag(g: Game, it: Item, quiet = false): Item | null {
  const gain = bagGain(g, it);
  if (!gain || gain <= 0) return null;
  const p = g.player;
  let at = p.bags.indexOf(null);
  if (at < 0) at = p.bags.reduce((low, b, k) => (b!.slots! < p.bags[low]!.slots! ? k : low), 0);
  const old = p.bags[at];
  const i = p.bag.indexOf(it);
  if (i >= 0) p.bag.splice(i, 1);
  // (Its cell was the bag's: a worn bag has none.)
  delete it.cell;
  p.bags[at] = it;
  if (old) bagPut(g, old);
  if (!quiet) g.say(msg`Tu équipes ${it} : +${gain} emplacement${pl(gain)} (${CONFIG.player.bagSize + bagCells(g)} en tout).`, 'dim', 'loot');
  g.emit({ type: 'bagWorn', item: it });
  g.touch('inventory', 'save', 'hud');
  return old;
}

/* ---------- the goods vendor, at the Town ---------- */

/** A bag the vendor sells: its world item (the template, not to be changed) and the price the hero pays for it. */
export interface MerchantBag {
  id: string;
  item: Item;
  price: number;
}

/** The vendor's bags, fewest cells first (World.merchant), each at the hero's price. */
export const merchantBags = (g: Game): MerchantBag[] => g.content.merchant.bags.map((b) => ({ id: b.item, item: g.content.items[b.item], price: pricedFor(g, b.price) }));

/** A bag's price as the hero pays it here: the world's, at their reputation rank's rate like every purchase at the Town (0: not sold here). */
export const bagPrice = (g: Game, id: string): number => merchantBags(g).find((b) => b.id === id)?.price ?? 0;

/** The vendor is at the Town: his sales only happen while the Town window is open, like the innkeeper's. */
const TOWN = tr('Le marchand est en ville : passe la nuit à l’auberge.');

/** Why a bag can't be bought now (null: it can), the Town apart: not sold here, no bigger than the worn ones, the gold. */
function bagWhy(g: Game, id: string): string | null {
  const b = merchantBags(g).find((x) => x.id === id);
  if (!b) return tr('Le marchand ne vend pas cet objet.');
  if (!bagUp(g, b.item)) return tr('Tes sacs sont déjà aussi grands.');
  if (g.player.gold < b.price) return tr`Il te faut ${money(b.price)}.`;
  return null;
}

/** Why a bag can't be bought now (null: it can): not sold here, no bigger than the worn ones, the gold, the Town. */
export function bagBlock(g: Game, id: string): string | null {
  return bagWhy(g, id) ?? (g.zone.shop ? null : TOWN);
}

/**
 * The purchase itself, the checks made: the gold is paid, the bag is worn at once, whatever « Équiper les améliorations »
 * says, and the bag it replaces is sold back to the vendor on the spot at its sell price. `night`: the automatic purchase of
 * the night (autoBuyBag), said in one line instead of three.
 */
function purchase(g: Game, id: string, night = false): void {
  const p = g.player;
  const price = bagPrice(g, id);
  const it = instantiate(g.content, id)!;
  p.gold -= price;
  g.zone.bagsSpent += price;
  const gain = bagGain(g, it) ?? 0;
  if (!night) g.say(msg`Tu achètes ${it} (${money(price)}).`, 'gold', 'loot');
  const old = wearBag(g, it, night);
  if (old) {
    // wearBag put it in the bag (a copy): the vendor takes it back.
    const k = p.bag.findLastIndex((s) => s.id === old.id && s.name === old.name);
    if (k >= 0) p.bag.splice(k, 1);
    p.gold += worth(old);
    stat(g, 'goldSold', worth(old));
    if (!night) g.say(msg`Le marchand te reprend ${old} (${money(worth(old))}).`, 'faint', 'loot');
  }
  if (night) {
    const back = old ? msg`, il te reprend ${old} (${money(worth(old))})` : [];
    g.say([...msg`Le marchand te vend ${it} (${money(price)}) : +${gain} emplacement${pl(gain)} (${CONFIG.player.bagSize + bagCells(g)} en tout)`, ...back, '.'], 'gold', 'loot');
  }
  addLoot(g, it, ME, tr('Marchand'));
  g.touch('inventory', 'hud', 'save', 'shop');
}

/**
 * « Acheter » at the vendor (the `buyBag` command, at the Town): the bag is worn at once, whatever « Équiper les
 * améliorations » says, and the bag it replaces is sold back to him on the spot at its sell price.
 */
export function buyBag(g: Game, id: string): boolean {
  const why = bagBlock(g, id);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  purchase(g, id);
  return true;
}

/**
 * The night's automatic purchase (« Acheter chaque nuit un plus grand sac », Player.autoBag, issue #27), after the trainer: the
 * biggest bag the vendor sells that adds cells and leaves at least `reserve` in the purse after its price (road.ts
 * potionReserve: the whole gear's repairs and a full meal restock). It needs no Town window: the hero is at the Town for
 * the night. Returns the bag bought, null when the rule is off or nothing fits.
 */
export function autoBuyBag(g: Game, reserve: number): MerchantBag | null {
  if (!g.player.autoBag) return null;
  const best = merchantBags(g)
    .filter((b) => bagUp(g, b.item) && g.player.gold - b.price >= reserve)
    .reduce<MerchantBag | null>((a, b) => (!a || b.item.slots! > a.item.slots! ? b : a), null);
  if (!best) return null;
  purchase(g, best.id, true);
  return best;
}

/**
 * What the vendor has new for the hero tonight, once a session each (zone.ts openShop opens the Town window on its tab
 * for it): the biggest bag that would add cells and that the hero can pay. Null: nothing, and always with « Acheter chaque
 * nuit un plus grand sac » on, which buys it by itself (autoBuyBag).
 */
export function bagsNews(g: Game): string | null {
  if (g.player.autoBag) return null;
  const best = merchantBags(g)
    .filter((b) => bagUp(g, b.item) && g.player.gold >= b.price)
    .reduce<MerchantBag | null>((a, b) => (!a || b.item.slots! > a.item.slots! ? b : a), null);
  return best ? `bag:${best.id}` : null;
}

/** « Acheter chaque nuit un plus grand sac » (the Fournitures tab, the Aventure window's rules; issue #27). */
export function setAutoBag(g: Game, on: boolean): void {
  g.player.autoBag = on;
  g.touch('save', 'inventory', 'shop');
}
