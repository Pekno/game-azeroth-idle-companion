import { tr } from '../i18n/index.ts';
import type { ExchangeDef } from '../content/types.ts';
import type { Game } from './game.ts';
import { instantiate } from './loot-table.ts';
import { addBag, addLoot, itemCount, ME, removeItems } from './player.ts';
import { factionPoints, ofName } from './reputation.ts';
import { factionsHere, pageOpen } from './emissary.ts';
import { lotsFit } from './goods.ts';
import { atUniqueLimit, UNIQUE_WHY } from './loot-conditions.ts';
import { money, msg, thousands } from './text.ts';

/*
 * The class quests that hand items for a piece of gear (World.exchanges: Classic's tier 3, the Argent Dawn's armor for a Desecrated token, the Wartorn
 * scraps, crafted materials and gold, asked from Honored). The zone faction's emissary takes them at the Town, once for each piece: the hero's class
 * only, the standing the quest asks, the level the piece asks, what the bags hold and the gold. They pay no reputation.
 */

/** The exchanges a faction's emissary takes from this hero: those of their class, in the dump's order. */
export function exchangesOf(g: Game, factionId: string): ExchangeDef[] {
  return g.content.exchanges.filter((x) => x.faction === factionId && x.cls === g.player.cls);
}

/** How many times the bags hold what the exchange takes. */
export const exchangeHeld = (g: Game, x: ExchangeDef): number => Math.min(...x.items.map((i) => Math.floor(itemCount(g.player, i.item) / i.count)));

const itemName = (g: Game, id: string): string => g.content.items[id]?.name ?? id;

/** « 25 × Wartorn Plate Scrap, 4 × Arcanite Bar » (what an exchange takes from the bags). */
export const exchangeAsk = (g: Game, x: ExchangeDef): string => x.items.map((i) => `${i.count} × ${itemName(g, i.item)}`).join(', ');

/** What the quest asks of the standing is held. */
export const exchangeOffered = (g: Game, x: ExchangeDef): boolean => factionPoints(g, x.faction) >= x.minRep;

/** What an exchange still asks, the Town and the emissary aside (null: nothing): the standing, the level, the items, the gold, a free cell. */
export function exchangeNeed(g: Game, x: ExchangeDef): string | null {
  const f = g.content.reputations[x.faction];
  if (!exchangeOffered(g, x)) return tr`Il faut plus de réputation auprès ${f ? ofName(f.name) : tr('de la faction')} (${thousands(x.minRep)}).`;
  const req = g.content.items[x.reward]?.req ?? 0;
  if (g.player.level < req) return tr`Il faut être niveau ${req}.`;
  if (exchangeHeld(g, x) < 1) return tr`Il te manque : ${exchangeAsk(g, x)}.`;
  if (x.cost && g.player.gold < x.cost) return tr`Il te faut ${money(x.cost)}.`;
  if (atUniqueLimit(g, x.reward)) return UNIQUE_WHY;
  if (lotsFit(g, x.reward, 1) < 1) return tr('Ton sac est plein.');
  return null;
}

/** Why an exchange can't be made now (null: it can), in French: the emissary, the Town, then `exchangeNeed`. */
export function exchangeBlock(g: Game, id: string): string | null {
  const x = g.content.exchanges.find((e) => e.id === id);
  if (!x || x.cls !== g.player.cls) return tr('Cet émissaire ne prend pas cela.');
  const here = factionsHere(g);
  if (!here.length) return tr('Aucune faction n’a d’émissaire ici.');
  if (!here.some((f) => f.id === x.faction)) return tr`L’émissaire d’ici ne prend pas cela.`;
  if (!pageOpen(g)) return tr('L’émissaire de la faction est en ville : passe la nuit à l’auberge.');
  return exchangeNeed(g, x);
}

/**
 * « Échanger » (the `exchange` command, at the Town): takes the items and the gold, gives the piece (to the bag, worn when it is an upgrade like any
 * reward). Returns whether it was done.
 */
export function exchange(g: Game, id: string): boolean {
  const why = exchangeBlock(g, id);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const x = g.content.exchanges.find((e) => e.id === id)!;
  const f = factionsHere(g).find((y) => y.id === x.faction)!;
  for (const i of x.items) removeItems(g.player, i.item, i.count);
  if (x.cost) g.player.gold -= x.cost;
  const it = instantiate(g.content, x.reward, g.rng.loot)!;
  g.say(msg`Tu remets ${exchangeAsk(g, x)}${x.cost ? tr` et ${money(x.cost)}` : ''} à l’émissaire ${ofName(f.name)} : ${it}.`, 'gold', 'loot');
  addBag(g, it);
  addLoot(g, it, ME, tr('Émissaire'));
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}
