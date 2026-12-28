import { tr } from '../i18n/index.ts';
import { plainEnchant } from '../content/enchants.ts';
import type { CraftId, EnchantDef, FactionGood, RecipeDef, ReputationDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { learnersOf } from './artisans.ts';
import { craftActive, craftEnabled, craftName, craftsOf, knows, recipeById, recipesOf, specName, specOk, specWhy } from './crafting.ts';
import type { Game } from './game.ts';
import { instantiate } from './loot-table.ts';
import { addBag, addLoot, countOf, itemCount, ME, times } from './player.ts';
import { pricedFor } from './rep.ts';
import { ofName, reached, type FactionRankId } from './reputation.ts';
import { factionsHere, pageOpen, sellingHere } from './emissary.ts';
import { atUniqueLimit, heldCount, UNIQUE_WHY } from './loot-conditions.ts';
import { bagRoom } from './road.ts';
import { money, msg } from './text.ts';
import type { Item } from './types.ts';

/*
 * What the Town sells to a crafter: the faction emissary's recipes (World.factionGoods: every recipe item that asks the faction at a rank, at that rank and its
 * BuyPrice, through the reputation rate like the other goods), and the goods vendor's reagents, tools and recipes (World.merchant: thread, dye, flux, vials, the
 * hammer; the recipes the dump's vendors sell without limit or with a stock). A recipe is bought once each (known, or carried: no second copy); it goes to the
 * bag, where « Apprendre » reads it. Only the enabled crafts' recipes are listed; those of a craft the hero doesn't practice are listed too, greyed with the reason,
 * so a player can see what a rank unlocks. The same emissary sells Argent Dawn's food by the lot (Blessed Sunfruit, its Juice, the Enriched Manna Biscuit: buffs.ts); the Mantles come with Enchanting.
 */

const R = CONFIG.reputation;

/** A rank of the world's ladder (CMaNGOS: 3 Neutral · 4 Friendly · 5 Honored · 6 Revered · 7 Exalted) as the game's rank id. */
export const goodRankId = (rank: number): FactionRankId => R.ranks[Math.max(0, Math.min(R.ranks.length - 1, rank - 3))].id;

/* ---------- the emissary's recipes ---------- */

/** One of the emissary's recipes: its item (the template), its recipe, its rank and the price the hero pays. */
export interface RecipeGood {
  good: FactionGood;
  item: Item;
  recipe: RecipeDef;
  rank: FactionRankId;
  price: number;
}

/** The recipes the faction's emissary sells, of the enabled crafts, by rank then craft then the skill they ask. */
export function emissaryRecipes(g: Game, factionId: string): RecipeGood[] {
  const out: RecipeGood[] = [];
  for (const good of g.content.factionGoods[factionId] ?? []) {
    const recipe = good.recipe ? recipeById(g.content, good.recipe) : undefined;
    const item = g.content.items[good.item];
    if (!recipe || !item || !craftEnabled(recipe.craft) || (!recipe.product && !recipe.enchant)) continue;
    out.push({ good, item: { ...item }, recipe, rank: goodRankId(good.rank), price: pricedFor(g, good.price) });
  }
  const crafts = ['blacksmithing', 'leatherworking', 'tailoring', 'smelting', 'enchanting', 'alchemy'];
  return out.sort((a, b) => a.good.rank - b.good.rank || crafts.indexOf(a.recipe.craft) - crafts.indexOf(b.recipe.craft) || a.recipe.skill - b.recipe.skill || (a.item.name < b.item.name ? -1 : 1));
}

/** The hero knows the recipe, or carries its item (one copy each is all a hero buys). */
const haveRecipe = (g: Game, r: RecipeDef, itemId: string): boolean => knows(g, r) || itemCount(g.player, itemId) > 0;

/** A bag cell is free for a recipe item (they don't stack). */
const hasRoom = (g: Game): boolean => g.player.bag.length < bagRoom(g);

/** The refusals of a quartermaster's page (#516): none stands here, or the one here does not sell it. */
const NO_QUARTERMASTER = tr('Aucune faction n’a d’émissaire ici.');
const NOT_SOLD = tr('L’émissaire ne vend pas cela.');
const IN_TOWN = tr('L’émissaire de la faction est en ville : passe la nuit à l’auberge.');

/** The good (of `list`'s kind) of a faction the quartermaster here sells, with its faction: the first faction in his order that has it. */
function soldHere<T>(g: Game, list: (g: Game, factionId: string) => T[], is: (x: T) => boolean): { f: ReputationDef; x: T } | null {
  for (const f of sellingHere(g)) {
    const x = list(g, f.id).find(is);
    if (x) return { f, x };
  }
  return null;
}

/** Why an emissary's recipe can't be bought now (null: it can): the faction here, its rank, the craft and the specialization, once each, the gold, the room, the Town. */
export function emissaryRecipeBlock(g: Game, itemId: string): string | null {
  if (!factionsHere(g).length) return NO_QUARTERMASTER;
  const sold = soldHere(g, emissaryRecipes, (x) => x.good.item === itemId);
  if (!sold) return NOT_SOLD;
  const { f, x: rg } = sold;
  if (!reached(g, f.id, rg.rank)) return tr`Il faut être ${R.ranks.find((r) => r.id === rg.rank)!.name} auprès ${ofName(f.name)}.`;
  // A guild member who can learn it makes the hero's own craft and specialization no reason to refuse (the plans are handed over: sim/artisans.ts giveRecipe).
  if (!learnersOf(g, rg.recipe, itemId).length) {
    if (!craftActive(g, rg.recipe.craft)) return tr`Il te faut ${craftName(rg.recipe.craft)}.`;
    const spec = specWhy(g, rg.recipe);
    if (spec) return spec;
  }
  if (haveRecipe(g, rg.recipe, itemId)) return knows(g, rg.recipe) ? tr('Tu connais déjà cette recette.') : tr('Tu portes déjà ces plans.');
  if (g.player.gold < rg.price) return tr`Il te faut ${money(rg.price)}.`;
  if (atUniqueLimit(g, itemId)) return UNIQUE_WHY;
  if (!hasRoom(g)) return tr('Ton sac est plein.');
  if (!pageOpen(g)) return IN_TOWN;
  return null;
}

/** « Acheter » an emissary's recipe (the `buyRecipe` command, at the Town): the recipe item goes to the bag, once each. */
export function buyEmissaryRecipe(g: Game, itemId: string): boolean {
  const why = emissaryRecipeBlock(g, itemId);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const { f, x: rg } = soldHere(g, emissaryRecipes, (x) => x.good.item === itemId)!;
  const it = instantiate(g.content, itemId)!;
  g.player.gold -= rg.price;
  g.say(msg`Tu achètes ${it} à l’émissaire ${ofName(f.name)} (${money(rg.price)}).`, 'gold', 'loot');
  addBag(g, it);
  addLoot(g, it, ME, tr('Émissaire'));
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}

/**
 * What the emissary has new for the hero in recipes, once a session for each set (zone.ts openShop opens the Town window for it): the recipes of a craft they
 * practice, whose rank is reached, that they don't know or carry, within their specialization and their gold. The key lists them, so a new rank that opens another
 * one is news again. Null: nothing.
 */
export function recipeNews(g: Game): string | null {
  for (const f of sellingHere(g)) {
    const ids = recipesWaiting(g, f.id);
    if (ids.length) return `recipes:${f.id}:${ids.join(',')}`;
  }
  return null;
}

/** The faction's recipe items in reach (see `recipeNews`), wherever the hero stands: the goals read them away from the quartermaster. */
export const recipesWaiting = (g: Game, factionId: string): string[] =>
  emissaryRecipes(g, factionId)
    .filter((x) => craftActive(g, x.recipe.craft) && reached(g, factionId, x.rank) && !haveRecipe(g, x.recipe, x.good.item) && (!x.recipe.spec || specOk(g, x.recipe)) && g.player.gold >= x.price)
    .map((x) => x.good.item);

/* ---------- the emissary's food ---------- */

/** One of the emissary's foods (Argent Dawn's Blessed Sunfruit, its Juice, the Enriched Manna Biscuit): a lot at the faction's rank and the price the hero pays for it. */
export interface FoodGood {
  good: FactionGood;
  item: Item;
  rank: FactionRankId;
  /** Items in a lot (the dump's BuyCount: CONFIG.reputation.lots). */
  lot: number;
  /** Copper a lot, at the hero's reputation rate. */
  price: number;
}

/** The foods the faction's emissary sells (a good with no recipe and no enchant that CONFIG.reputation.lots gives a lot), by rank then price. */
export function emissaryFood(g: Game, factionId: string): FoodGood[] {
  const out: FoodGood[] = [];
  for (const good of g.content.factionGoods[factionId] ?? []) {
    const lot = R.lots[good.item];
    const item = g.content.items[good.item];
    if (!lot || good.recipe || good.enchant || !item) continue;
    out.push({ good, item: { ...item }, rank: goodRankId(good.rank), lot, price: pricedFor(g, good.price) });
  }
  return out.sort((a, b) => a.good.rank - b.good.rank || (a.item.name < b.item.name ? -1 : 1));
}

/** Why a lot of the emissary's food can't be bought now (null: it can): the faction here, its rank, the Town, the gold, the room for the lot. */
export function emissaryFoodBlock(g: Game, itemId: string): string | null {
  if (!factionsHere(g).length) return NO_QUARTERMASTER;
  const sold = soldHere(g, emissaryFood, (x) => x.good.item === itemId);
  if (!sold) return NOT_SOLD;
  const { f, x: fg } = sold;
  if (!reached(g, f.id, fg.rank)) return tr`Il faut être ${R.ranks.find((r) => r.id === fg.rank)!.name} auprès ${ofName(f.name)}.`;
  if (!pageOpen(g)) return IN_TOWN;
  if (g.player.gold < fg.price) return tr`Il te faut ${money(fg.price)}.`;
  if (atUniqueLimit(g, itemId, fg.lot)) return UNIQUE_WHY;
  if (lotsFit(g, itemId, fg.lot) < 1) return tr('Ton sac est plein.');
  return null;
}

/** « Acheter » a lot of the emissary's food (the `buyFood` command, at the Town): `n` lots as far as the gold and the room go, the stack of the item. */
export function buyEmissaryFood(g: Game, itemId: string, n: number): boolean {
  const why = emissaryFoodBlock(g, itemId);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const { f, x: fg } = soldHere(g, emissaryFood, (x) => x.good.item === itemId)!;
  const want = Math.max(1, Math.floor(Number.isFinite(n) ? n : 1));
  const room = fg.item.unique;
  const left = room === undefined ? Infinity : Math.floor(Math.max(0, room - heldCount(g.player, itemId)) / fg.lot);
  const lots = Math.max(1, Math.min(want, Math.floor(g.player.gold / fg.price), lotsFit(g, itemId, fg.lot), left));
  const it = instantiate(g.content, itemId)!;
  it.count = lots * fg.lot;
  g.player.gold -= lots * fg.price;
  g.say(msg`Tu achètes ${it}${times(it)} à l’émissaire ${ofName(f.name)} (${money(lots * fg.price)}).`, 'dim', 'loot');
  addBag(g, it, true);
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}

/* ---------- the emissary's mantles ---------- */

/** One of the emissary's mantles (Argent Dawn's shoulder enchants): the item, the enchantment it applies, its rank and the price the hero pays. */
export interface MantleGood {
  good: FactionGood;
  item: Item;
  enchant: EnchantDef;
  rank: FactionRankId;
  price: number;
}

/** The mantles the faction's emissary sells (the goods that name a plain enchantment), by rank then price. */
export function emissaryMantles(g: Game, factionId: string): MantleGood[] {
  const out: MantleGood[] = [];
  for (const good of g.content.factionGoods[factionId] ?? []) {
    const enchant = plainEnchant(g.content, good.enchant);
    const item = g.content.items[good.item];
    if (!enchant || !item) continue;
    out.push({ good, item: { ...item }, enchant, rank: goodRankId(good.rank), price: pricedFor(g, good.price) });
  }
  return out.sort((a, b) => a.good.rank - b.good.rank || a.good.price - b.good.price || (a.item.name < b.item.name ? -1 : 1));
}

/** Why an emissary's mantle can't be bought now (null: it can): the faction here, its rank, the Town, the gold, a free cell. */
export function emissaryMantleBlock(g: Game, itemId: string): string | null {
  if (!factionsHere(g).length) return NO_QUARTERMASTER;
  const sold = soldHere(g, emissaryMantles, (x) => x.good.item === itemId);
  if (!sold) return NOT_SOLD;
  const { f, x: mg } = sold;
  if (!reached(g, f.id, mg.rank)) return tr`Il faut être ${R.ranks.find((r) => r.id === mg.rank)!.name} auprès ${ofName(f.name)}.`;
  if (!pageOpen(g)) return IN_TOWN;
  if (g.player.gold < mg.price) return tr`Il te faut ${money(mg.price)}.`;
  if (atUniqueLimit(g, itemId)) return UNIQUE_WHY;
  if (lotsFit(g, itemId, 1) < 1) return tr('Ton sac est plein.');
  return null;
}

/** « Acheter » a mantle (the `buyMantle` command, at the Town): it goes to the bag, where « Utiliser » enchants the shoulders. */
export function buyEmissaryMantle(g: Game, itemId: string): boolean {
  const why = emissaryMantleBlock(g, itemId);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const { f, x: mg } = soldHere(g, emissaryMantles, (x) => x.good.item === itemId)!;
  const it = instantiate(g.content, itemId)!;
  g.player.gold -= mg.price;
  g.say(msg`Tu achètes ${it} à l’émissaire ${ofName(f.name)} (${money(mg.price)}).`, 'gold', 'loot');
  addBag(g, it);
  addLoot(g, it, ME, tr('Émissaire'));
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}

/* ---------- the goods vendor's reagents, tools and recipes ---------- */

/** A reagent or a tool of the goods vendor: its lot (a number of items for the price), the crafts it serves. */
export interface MerchantGood {
  item: string;
  /** Copper per lot, at the hero's reputation rate. */
  price: number;
  /** Items in a lot (1 unless the dump sells it by 5). */
  lot: number;
  crafts: CraftId[];
  tool: boolean;
}

/** The reagents and tools the goods vendor sells that a recipe of one of the hero's crafts asks (known or not): thread, dye, flux, the hammer. */
export function merchantGoods(g: Game): MerchantGood[] {
  const crafts = craftsOf(g);
  const uses = new Map<string, { crafts: Set<CraftId>; tool: boolean }>();
  for (const craft of crafts) {
    for (const r of recipesOf(g.content, craft)) {
      for (const x of r.reagents) uses.set(x.item, { crafts: (uses.get(x.item)?.crafts ?? new Set()).add(craft), tool: false });
      for (const t of r.tools ?? []) uses.set(t, { crafts: (uses.get(t)?.crafts ?? new Set()).add(craft), tool: true });
    }
  }
  return g.content.merchant.reagents
    .filter((x) => uses.has(x.item))
    .map((x) => ({ item: x.item, price: pricedFor(g, x.price), lot: x.count ?? 1, crafts: [...uses.get(x.item)!.crafts], tool: uses.get(x.item)!.tool }));
}

/** A recipe of the goods vendor: its item, recipe and the price the hero pays (the vendor's own stock is `limited`: a find, bought once each like the rest). */
export interface MerchantRecipe {
  item: Item;
  recipe: RecipeDef;
  price: number;
  limited: boolean;
}

/** The vendor's recipes of the enabled crafts (every one is listed, the hero's crafts first; a craft not practiced is greyed by its block). */
export function merchantRecipes(g: Game): MerchantRecipe[] {
  const out: MerchantRecipe[] = [];
  for (const m of g.content.merchant.recipes) {
    const recipe = recipeById(g.content, m.recipe);
    const item = g.content.items[m.item];
    if (!recipe || !item || !craftEnabled(recipe.craft) || (!recipe.product && !recipe.enchant)) continue;
    out.push({ item: { ...item }, recipe, price: pricedFor(g, m.price), limited: !!m.limited });
  }
  const mine = new Set(craftsOf(g));
  return out.sort((a, b) => Number(mine.has(b.recipe.craft)) - Number(mine.has(a.recipe.craft)) || a.recipe.craft.localeCompare(b.recipe.craft) || a.recipe.skill - b.recipe.skill);
}

/** Why the goods vendor's item can't be bought now (null: it can): the Town, his stock, the craft, one copy of a tool or a recipe, the gold, the room. */
export function merchantGoodBlock(g: Game, itemId: string): string | null {
  const reagent = merchantGoods(g).find((x) => x.item === itemId);
  const rec = merchantRecipes(g).find((x) => x.item.id === itemId);
  if (!reagent && !rec) return tr('Le marchand ne vend pas cela.');
  if (!g.zone.shop) return tr('Le marchand est en ville : passe la nuit à l’auberge.');
  if (rec) {
    if (!craftActive(g, rec.recipe.craft)) return tr`Il te faut ${craftName(rec.recipe.craft)}.`;
    const spec = specWhy(g, rec.recipe);
    if (spec) return spec;
    if (haveRecipe(g, rec.recipe, itemId)) return knows(g, rec.recipe) ? tr('Tu connais déjà cette recette.') : tr('Tu portes déjà ces plans.');
    if (g.player.gold < rec.price) return tr`Il te faut ${money(rec.price)}.`;
    if (atUniqueLimit(g, itemId)) return UNIQUE_WHY;
    return hasRoom(g) ? null : tr('Ton sac est plein.');
  }
  const x = reagent!;
  if (x.tool && itemCount(g.player, itemId) > 0) return tr('Tu portes déjà cet outil.');
  if (g.player.gold < x.price) return tr`Il te faut ${money(x.price)}.`;
  if (atUniqueLimit(g, itemId, x.lot)) return UNIQUE_WHY;
  return lotsFit(g, itemId, x.lot) > 0 ? null : tr('Ton sac est plein.');
}

/** How many lots of `lot` items of an id the bags have room for. */
export function lotsFit(g: Game, itemId: string, lot: number): number {
  const size = Math.max(1, g.content.items[itemId]?.stack ?? 1);
  const bag = g.player.bag;
  const space = bag.reduce((s, it) => s + (it.id === itemId ? Math.max(0, size - countOf(it)) : 0), 0);
  const free = Math.max(0, bagRoom(g) - bag.length);
  return Math.floor((space + free * size) / lot);
}

/** « Acheter » at the goods vendor (the `buyGood` command, at the Town): `n` lots of a reagent or tool, as far as the gold and the room go; a recipe, once. */
export function buyMerchantGood(g: Game, itemId: string, n: number): boolean {
  const why = merchantGoodBlock(g, itemId);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const rec = merchantRecipes(g).find((x) => x.item.id === itemId);
  if (rec) {
    const it = instantiate(g.content, itemId)!;
    p.gold -= rec.price;
    g.say(msg`Tu achètes ${it} (${money(rec.price)}).`, 'gold', 'loot');
    addBag(g, it);
    addLoot(g, it, ME, tr('Marchand'));
    g.touch('inventory', 'hud', 'save', 'shop');
    return true;
  }
  const x = merchantGoods(g).find((y) => y.item === itemId)!;
  const want = x.tool ? 1 : Math.max(1, Math.floor(Number.isFinite(n) ? n : 1));
  // A Unique item stops at the count the hero can hold.
  const room = g.content.items[itemId]?.unique;
  const left = room === undefined ? Infinity : Math.floor(Math.max(0, room - heldCount(p, itemId)) / x.lot);
  const lots = Math.max(1, Math.min(want, Math.floor(p.gold / x.price), lotsFit(g, itemId, x.lot), left));
  const it = instantiate(g.content, itemId)!;
  const total = lots * x.lot;
  if (total > 1) it.count = total;
  p.gold -= lots * x.price;
  g.say(msg`Tu achètes ${it}${times(it)} (${money(lots * x.price)}).`, 'dim', 'loot');
  addBag(g, it, true);
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}

/** The goods vendor's recipes the hero's crafts can learn from, as a spec's name where one is asked (for the UI's pill). */
export const specOf = (g: Game, r: RecipeDef): string | null => (r.spec ? specName(g.content, r.craft, r.spec) : null);
