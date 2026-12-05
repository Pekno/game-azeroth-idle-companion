import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { heroRank, isMark, rankAllows, rankTitle } from './honor.ts';
import { canWear } from './items.ts';
import { atUniqueLimit, heldCount, heroSide, UNIQUE_WHY } from './loot-conditions.ts';
import { instantiate } from './loot-table.ts';
import { buffOf } from './buffs.ts';
import { goodRankId, lotsFit } from './goods.ts';
import { addBag, addLoot, isUp, ME, itemCount, removeItems, times } from './player.ts';
import { pricedFor } from './rep.ts';
import { diplomacyK } from './racial-world.ts';
import { factionById, factionClosed, factionPoints, gainReputation, ofName, reached, type FactionRankId } from './reputation.ts';
import { bagRoom } from './road.ts';
import { money, msg, thousands } from './text.ts';
import type { Item } from './types.ts';
import type { FactionGood, PvpFactionDef, PvpTurnIn, RankGood } from '../content/types.ts';

/*
 * The PvP quartermaster (issue #243): the rank gear of `content.pvp.rankGoods` for the dump's gold price (no discount, no honor spent, as in Classic before 2.0),
 * each piece at the rank the dump asks. The hero's CURRENT rank is asked at each purchase and each equip (honor.ts rankAllows): a rank lost leaves a worn piece
 * on, and a copy in the bag waits for the rank back. One quartermaster for the five of the dump, in every Town.
 */

const R = CONFIG.reputation;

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
  // The lowest rank of an item first, as `itemRank` reads it.
  for (const good of [...(g.content.pvp?.rankGoods ?? [])].sort((a, b) => a.rank - b.rank)) {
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

/* ---------- the Marks' turn-ins ---------- */

/** The same offer twice in the dump (a quest per race): one key. */
const sameOffer = (t: PvpTurnIn): string => JSON.stringify([t.items, t.rep, t.money ?? 0, t.repeatable]);

/** The Marks' quests the hero can hand in: his side's, his level's, every item a Mark of a battleground of the world, the dump's copies of one offer as one; a non-repeatable one gone once done. */
export function markTurnIns(g: Game): PvpTurnIn[] {
  const side = heroSide(g);
  const lv = g.player.level;
  const seen = new Set<string>();
  const out: PvpTurnIn[] = [];
  const all = g.content.pvp?.turnIns ?? [];
  // A done offer stays done through its copies: the keys of what `marksDone` holds are skipped too.
  const done = new Set(all.filter((t) => !t.repeatable && g.player.marksDone.includes(t.id)).map(sameOffer));
  for (const t of all) {
    if (t.side !== side || lv < t.minLevel || (t.maxLevel !== undefined && lv > t.maxLevel)) continue;
    if (!t.items.length || !t.items.every((i) => isMark(g.content, i.item))) continue;
    const key = sameOffer(t);
    if (!t.repeatable && (g.player.marksDone.includes(t.id) || done.has(key))) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

/** How many times the bags hold what the quest asks. */
export const markHeld = (g: Game, t: PvpTurnIn): number => Math.min(...t.items.map((i) => Math.floor(itemCount(g.player, i.item) / i.count)));

/** What one hand-in pays in reputation, by faction (the hero's side's, open ones): the quest's value × Diplomacy. */
export function markPays(g: Game, t: PvpTurnIn): Array<{ faction: string; points: number }> {
  const k = diplomacyK(g);
  return t.rep.flatMap((r) => (factionById(g, r.faction) && !factionClosed(g, r.faction) ? [{ faction: r.faction, points: Math.round(r.value * k) }] : []));
}

const markName = (g: Game, id: string): string => g.content.items[id]?.name ?? id;

/** « 3 × Arathi Basin Mark of Honor » (what a quest asks, `times` times). */
export const markAsk = (g: Game, t: PvpTurnIn, times = 1): string => t.items.map((i) => `${i.count * times} × ${markName(g, i.item)}`).join(', ');

/** Why a hand-in can't be done now (null: it can): not offered, done, the Town, the Marks, every faction already Exalté. */
export function markBlock(g: Game, id: string): string | null {
  const t = markTurnIns(g).find((x) => x.id === id);
  if (!t) return 'L’intendant ne prend pas cela.';
  if (!g.zone.shop) return 'L’intendant est en ville : passe la nuit à l’auberge.';
  const held = markHeld(g, t);
  if (held < 1) {
    const lack = Math.max(...t.items.map((i) => i.count - itemCount(g.player, i.item)));
    return `Il te manque ${lack} marque${lack > 1 ? 's' : ''}.`;
  }
  const pays = markPays(g, t);
  if (pays.length && pays.every((p) => factionPoints(g, p.faction) >= CONFIG.reputation.max)) return 'Tu es déjà Exalté : rien à gagner ici.';
  return null;
}

/**
 * « Remettre » (the `markTurnIn` command, at the Town): `n` times the quest as far as the bags hold the Marks (a non-repeatable one once), its reputation to each faction
 * (× Diplomacy) and its gold, one chat line. No honor. Returns how many times it was handed in.
 */
export function markTurnIn(g: Game, id: string, n = 1): number {
  const why = markBlock(g, id);
  if (why) {
    g.say(why, 'red');
    return 0;
  }
  const t = markTurnIns(g).find((x) => x.id === id)!;
  const want = Math.max(1, Math.floor(Number.isFinite(n) ? n : 1));
  const times = t.repeatable ? Math.min(want, markHeld(g, t)) : 1;
  for (const i of t.items) removeItems(g.player, i.item, i.count * times);
  if (!t.repeatable) g.player.marksDone.push(t.id);
  const got = markPays(g, t)
    .map((p) => ({ faction: p.faction, got: gainReputation(g, p.faction, p.points * times) }))
    .filter((x) => x.got > 0);
  const gold = (t.money ?? 0) * times;
  g.player.gold += gold;
  const pays = [...got.map((x) => `+${thousands(x.got)} réputation auprès ${ofName(factionById(g, x.faction)!.name)}`), ...(gold > 0 ? [money(gold)] : [])];
  g.say(`Tu remets ${markAsk(g, t, times)} à l’intendant${pays.length ? ` : ${pays.join(', ')}` : ''}.`, 'gold', 'loot');
  g.touch('inventory', 'hud', 'save', 'shop');
  return times;
}

/* ---------- the news ---------- */

/**
 * What the quartermaster has new for the hero, once a session for each key (zone/inn.ts openShop opens the Town window for it): the rank goods the hero can buy now
 * (the rank reached, the gold, the room: everything but the Town) and the Marks' quests the bags can pay. Null: nothing.
 */
export function quartermasterNews(g: Game): string | null {
  const buy = rankOffers(g).map((r) => r.good.item);
  const turn = turnInOffers(g).map((t) => t.id);
  return buy.length || turn.length ? `quartermaster:${buy.join(',')}|${turn.join(',')}` : null;
}

/** The rank goods the hero can buy now, the Town aside: the rank reached, the gold, the room, not held, and an upgrade. */
export function rankOffers(g: Game): RankRow[] {
  return rankShop(g).filter((r) => heroRank(g.player) >= r.rank && g.player.gold >= r.price && !atUniqueLimit(g, r.good.item) && g.player.bag.length < bagRoom(g) && heldCount(g.player, r.good.item) === 0 && isUp(g, r.item));
}

/** The Marks' quests the bags can pay now, the Town aside. */
export function turnInOffers(g: Game): PvpTurnIn[] {
  return markTurnIns(g).filter((t) => markHeld(g, t) >= 1 && !markPays(g, t).every((p) => factionPoints(g, p.faction) >= CONFIG.reputation.max));
}

/** The Marks of Honor the bags hold, all battlegrounds together. */
export const marksHeld = (g: Game): number => (g.content.pvp?.battlegrounds ?? []).reduce((n, b) => n + itemCount(g.player, b.mark), 0);

/* ---------- the battleground factions' goods at the emissary ---------- */

/** The battleground faction of the hero's side whose goods the emissary of this zone sells (CONFIG.bg.officers), or null. */
export function bgFactionHere(g: Game): PvpFactionDef | null {
  const side = heroSide(g);
  const zone = g.zoneDef().id;
  for (const f of Object.values(g.content.pvp?.factions ?? {})) {
    if (f.side === side && CONFIG.bg.officers[f.id] === zone && f.goods.length) return f;
  }
  return null;
}

/** One of a battleground faction's goods: the dump's row, its item, its rank, a lot and the price the hero pays for it. */
export interface BgGood {
  good: FactionGood;
  item: Item;
  rank: FactionRankId;
  /** Items in a lot (CONFIG.reputation.lots, 1 when the world and the docs give none). */
  lot: number;
  /** Copper a lot, at the hero's reputation rate. */
  price: number;
  /** A wearable piece the hero's class cannot wear (shown greyed, never sold to him). */
  other: boolean;
}

/** What the faction's goods the game can use: a wearable piece (any class's) or an item with a buff; by rank then price then name. */
export function bgGoods(g: Game, f: PvpFactionDef): BgGood[] {
  const out: BgGood[] = [];
  for (const good of f.goods) {
    const item = g.content.items[good.item];
    if (!item || (!item.slot && !buffOf(g.content, good.item))) continue;
    const other = !!item.slot && !canWear(item, g.content, g.player.cls, CONFIG.levels.max, g.player.talents);
    out.push({ good, item: { ...item }, rank: goodRankId(good.rank), lot: R.lots[good.item] ?? 1, price: pricedFor(g, good.price), other });
  }
  return out.sort((a, b) => a.good.rank - b.good.rank || a.good.price - b.good.price || (a.item.name < b.item.name ? -1 : a.item.name > b.item.name ? 1 : 0));
}

/** Why a battleground faction's good can't be bought now (null: it can): the faction here, the good, the class, the standing, the Town, the gold, Unique, the room. */
export function bgGoodBlock(g: Game, itemId: string, n = 1): string | null {
  const f = bgFactionHere(g);
  if (!f) return 'Aucune faction de champ de bataille n’a d’émissaire ici.';
  const bg = bgGoods(g, f).find((x) => x.good.item === itemId);
  if (!bg) return 'L’émissaire ne vend pas cela.';
  if (bg.other) return 'Ta classe ne peut pas porter cela.';
  if (!reached(g, f.id, bg.rank)) return `Il faut être ${R.ranks.find((r) => r.id === bg.rank)!.name} auprès ${ofName(f.name)}.`;
  if (!g.zone.shop) return 'L’émissaire de la faction est en ville : passe la nuit à l’auberge.';
  if (g.player.gold < bg.price) return `Il te faut ${money(bg.price)}.`;
  if (atUniqueLimit(g, itemId, bg.lot * Math.max(1, n))) return UNIQUE_WHY;
  if (lotsFit(g, itemId, bg.lot) < 1) return 'Ton sac est plein.';
  return null;
}

/** « Acheter » a battleground faction's good (the `buyBgGood` command, at the Town): `n` lots as far as the gold and the room go; a piece of gear goes to the bag and is worn when an upgrade. */
export function buyBgGood(g: Game, itemId: string, n = 1): boolean {
  const why = bgGoodBlock(g, itemId, n);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const f = bgFactionHere(g)!;
  const bg = bgGoods(g, f).find((x) => x.good.item === itemId)!;
  const gear = !!bg.item.slot;
  const want = gear ? 1 : Math.max(1, Math.floor(Number.isFinite(n) ? n : 1));
  const left = bg.item.unique === undefined ? Infinity : Math.floor(Math.max(0, bg.item.unique - heldCount(g.player, itemId)) / bg.lot);
  const lots = Math.max(1, Math.min(want, Math.floor(g.player.gold / bg.price), lotsFit(g, itemId, bg.lot), left));
  const it = instantiate(g.content, itemId)!;
  if (!gear) it.count = lots * bg.lot;
  g.player.gold -= lots * bg.price;
  g.say(msg`Tu achètes ${it}${times(it)} à l’émissaire ${ofName(f.name)} (${money(lots * bg.price)}).`, gear ? 'gold' : 'dim', 'loot');
  addBag(g, it, !gear);
  if (gear) addLoot(g, it, ME, 'Émissaire');
  g.touch('inventory', 'hud', 'save', 'shop');
  return true;
}
