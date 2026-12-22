import type { Content, DropSource, ItemSetDef, SetPiece } from '../content/types.ts';
import type { Game } from './game.ts';
import { CONFIG } from './config.ts';
import { fitsOwn } from './guild-farm.ts';
import { armorCap, armorRank, fitSlots, roleFit, usableBy } from './items.ts';
import type { ClassId, Item, Player, Role, SlotKey } from './types.ts';
import { SLOTS } from './types.ts';
import { dropsOf } from './wishlist.ts';

/*
 * Item sets (the world's `sets`, the importer's) and the hero's Dungeon Set (« Tenue de donjon »): the blues of the
 * 55-60 dungeons made for their class and spec (the class's eight, or Scholomance's five when the spec doesn't Need the
 * class's: the feral druid's leather), tracked in the character window, wished piece by piece.
 */

/** The set an item belongs to: its own `set`, else its template's (an item from before the sets). */
export function setOf(content: Content, it: Item): ItemSetDef | undefined {
  const id = it.set ?? (it.id ? content.items[it.id]?.set : undefined);
  return id ? content.sets[id] : undefined;
}

/** Every piece of the set is something the class wears, on a slot of its doll. */
function fits(content: Content, s: ItemSetDef, cls: ClassId): boolean {
  return s.pieces.every((pc) => {
    const it = content.items[pc.item];
    return !!it && it.use.includes(cls) && fitSlots(it, content, cls, CONFIG.levels.max).length > 0;
  });
}

/** How well a set suits a class's spec at the level cap: its pieces' mean fit (items.ts roleFit: a set is made for a spec by its stats' share, as the gear score reads it). */
export const setFit = (content: Content, s: ItemSetDef, cls: ClassId, role: Role): number =>
  s.pieces.reduce((n, pc) => n + roleFit(content.items[pc.item], content, cls, role, CONFIG.levels.max), 0) / Math.max(1, s.pieces.length);

const chosen = new WeakMap<Content, Map<string, ItemSetDef | null>>();

/**
 * A spec's Dungeon Set: among the world's sets made for the class (`cls` holds it) whose every piece it wears, first
 * those the spec Needs (their mean fit at the cap is CONFIG.gear.fit.need or more: a feral druid doesn't Need Wildheart's
 * intellect, a restoration one does), then the one with the most pieces; ties go to the one made for the fewest classes
 * (the class's own before a cloth set for three), then to the one with the most pieces that drop somewhere, then to the
 * lowest id. A spec that Needs none gets that order alone: the class's own. Null for a class none is made for.
 */
export function heroSet(content: Content, cls: ClassId, role: Role): ItemSetDef | null {
  let byKey = chosen.get(content);
  if (!byKey) chosen.set(content, (byKey = new Map()));
  const key = `${cls}:${role}`;
  const known = byKey.get(key);
  if (known !== undefined) return known;
  const sourced = (s: ItemSetDef) => s.pieces.filter((p) => p.from.length).length;
  const num = (s: ItemSetDef) => Number(s.id.replace(/\D+/g, '')) || 0;
  const sets = Object.values(content.sets).filter((s) => s.cls?.includes(cls) && fits(content, s, cls));
  const needed = new Map(sets.map((s) => [s, setFit(content, s, cls, role) >= CONFIG.gear.fit.need ? 1 : 0] as const));
  const best =
    sets.sort(
      (a, b) =>
        needed.get(b)! - needed.get(a)! || b.pieces.length - a.pieces.length || a.cls!.length - b.cls!.length || sourced(b) - sourced(a) || num(a) - num(b),
    )[0] ?? null;
  byKey.set(key, best);
  return best;
}

/** The hero's Dungeon Set, their spec's (null for a class none is made for): a respec at the trainer changes it. */
export const gameSet = (g: Game): ItemSetDef | null => heroSet(g.content, g.player.cls, g.player.role);

/** The items of a list of template ids the hero owns: worn or in the bag. */
export function ownedOf(p: Player, ids: Iterable<string>): Set<string> {
  const want = new Set(ids);
  const have = new Set<string>();
  for (const it of [...SLOTS.map((k) => p.equipment[k]), ...p.bag]) if (it?.id && want.has(it.id)) have.add(it.id);
  return have;
}

/** The pieces of a set the hero owns: worn or in the bag (by template id). */
export const ownedPieces = (p: Player, s: ItemSetDef): Set<string> =>
  ownedOf(p, s.pieces.map((x) => x.item));

/** A complement of the Dungeon Set: a 55-60 dungeon blue for a slot, with its fit and its best chance per run. */
export interface WishPick {
  slot: SlotKey;
  item: string;
  fit: number;
  /** Per run, the best over the dungeons the random queue offers a level-60 hero. */
  chance: number;
}

/** A spec's whole wishlist object: the set pieces it keeps, the ones a better blue replaced, the complements, the slots nothing serves. */
export interface HeroWish {
  set: ItemSetDef | null;
  kept: SetPiece[];
  dropped: SetPiece[];
  extras: WishPick[];
  empty: SlotKey[];
}

const wishes = new WeakMap<Content, Map<string, HeroWish>>();

/**
 * A spec's Dungeon Set completed (« Tenue de donjon » and its « Compléments »): the pool is Classic's own blues (or
 * better) of the dungeons the random queue offers a level-60 hero (`fitsOwn`), made for the class, of the class's
 * heaviest armor (a cloak is always cloth). Each set piece stays unless a pool item fits its slot STRICTLY better by
 * `roleFit` (a tie keeps the piece); every other slot takes the best pool item (fit, then the best chance per run, then
 * the lowest id), or stays empty: nothing is invented. A two-hander leaves the off hand out.
 * Set bonuses: nothing in the sim reads them (`grep -rn "setOf\|\.sets\[" src/sim` shows only this file), so a swap gives none up.
 */
export function heroWish(content: Content, cls: ClassId, role: Role): HeroWish {
  let byKey = wishes.get(content);
  if (!byKey) wishes.set(content, (byKey = new Map()));
  const key = `${cls}:${role}`;
  const known = byKey.get(key);
  if (known) return known;

  const max = CONFIG.levels.max;
  const cap = armorCap(content, cls, max);
  const set = heroSet(content, cls, role);
  const own = new Set(set?.pieces.map((x) => x.item));
  const num = (id: string) => Number(id.replace(/\D+/g, '')) || 0;
  const pool: Array<{ it: Item; id: string; fit: number; chance: number; slots: SlotKey[] }> = [];
  for (const [id, it] of Object.entries(content.items)) {
    if (own.has(id) || (it.quality !== 'blue' && it.quality !== 'purple')) continue;
    if (!usableBy(it, cls) || (it.req ?? 0) > max) continue;
    const slots = fitSlots(it, content, cls, max).filter((k) => SLOTS.includes(k));
    if (!slots.length) continue;
    const rank = armorRank(it.type);
    if (rank >= 0 && it.slot !== 'back' && rank !== cap) continue;
    const chances = dropsOf(content, id).filter((x) => fitsOwn(x.dungeon, max)).map((x) => x.chance);
    if (!chances.length) continue;
    pool.push({ it, id, fit: roleFit(it, content, cls, role, max), chance: Math.max(...chances), slots });
  }
  pool.sort((a, b) => b.fit - a.fit || b.chance - a.chance || num(a.id) - num(b.id));

  const taken = new Set<string>();
  const filled = new Set<SlotKey>();
  const best = (slot: SlotKey) => pool.find((x) => !taken.has(x.id) && x.slots.includes(slot));
  const kept: SetPiece[] = [];
  const dropped: SetPiece[] = [];
  const extras: WishPick[] = [];
  let twoHand = false;
  const take = (slot: SlotKey, x: (typeof pool)[number]) => {
    taken.add(x.id);
    filled.add(slot);
    extras.push({ slot, item: x.id, fit: x.fit, chance: x.chance });
    if (slot === 'weapon' && x.it.hand === 'two') twoHand = true;
  };
  for (const pc of set?.pieces ?? []) {
    const it = content.items[pc.item];
    const slots = fitSlots(it, content, cls, max);
    const slot = slots.find((k) => !filled.has(k)) ?? slots[0];
    const top = best(slot);
    if (top && top.fit > roleFit(it, content, cls, role, max)) {
      dropped.push(pc);
      take(slot, top);
    } else {
      kept.push(pc);
      filled.add(slot);
      if (slot === 'weapon' && it.hand === 'two') twoHand = true;
    }
  }
  const empty: SlotKey[] = [];
  for (const slot of SLOTS) {
    if (filled.has(slot)) continue;
    if (slot === 'offhand' && twoHand) continue;
    const x = best(slot);
    if (x) take(slot, x);
    else empty.push(slot);
  }
  const out: HeroWish = { set, kept, dropped, extras, empty };
  byKey.set(key, out);
  return out;
}

/** The hero's wishlist object, their spec's. */
export const gameWish = (g: Game): HeroWish => heroWish(g.content, g.player.cls, g.player.role);

/** Every item the Dungeon Set wishes: the kept pieces, then the complements. */
export const wishItems = (w: HeroWish): string[] => [...w.kept.map((x) => x.item), ...w.extras.map((x) => x.item)];

/**
 * The Dungeon Set is the level cap's goal: the game shows it from 60, or earlier once the hero owns or wishes one of its
 * pieces or complements (a piece won in Scholomance at 58, or wished from a roll frame).
 */
export function showsSet(g: Game): boolean {
  if (g.player.level >= CONFIG.levels.max) return true;
  const w = gameWish(g);
  const ids = [...(w.set?.pieces.map((pc) => pc.item) ?? []), ...w.extras.map((x) => x.item)];
  return ids.length > 0 && (ownedOf(g.player, ids).size > 0 || ids.some((id) => g.player.wishlist.includes(id)));
}

/** How many pieces of a set the hero owns, and of how many (« 3/8 »). */
export const setCount = (p: Player, s: ItemSetDef): [number, number] => [ownedPieces(p, s).size, s.pieces.length];

/** The hero's wishlist object, counted: the kept set pieces owned, and the complements owned, each out of its total. */
export function wishCount(p: Player, w: HeroWish): { set: [number, number]; extras: [number, number] } {
  const have = ownedOf(p, wishItems(w));
  return {
    set: [w.kept.filter((x) => have.has(x.item)).length, w.kept.length],
    extras: [w.extras.filter((x) => have.has(x.item)).length, w.extras.length],
  };
}

/**
 * A piece of the hero's wishlist (the kept Dungeon Set pieces and the complements) the bag keeps, never junk for the
 * innkeeper or a full bag: its first copy, while no copy of it is worn. A second copy is junk like any other item.
 */
export function keptPiece(g: Game, it: Item): boolean {
  if (!it.id || !wishItems(gameWish(g)).includes(it.id)) return false;
  const p = g.player;
  if (SLOTS.some((k) => p.equipment[k] && p.equipment[k] !== it && p.equipment[k]!.id === it.id)) return false;
  const first = p.bag.find((x) => x.id === it.id);
  return !first || first === it;
}

/** A piece or complement of the hero's wishlist they don't own yet (worn or in the bag): the roll policies Need it like an upgrade. */
export function lacksPiece(g: Game, it: Item): boolean {
  return !!it.id && wishItems(gameWish(g)).includes(it.id) && !ownedOf(g.player, [it.id]).has(it.id);
}

/** A piece's sources, the likeliest per kill first. */
export const bestSources = (from: readonly DropSource[]): DropSource[] => [...from].sort((a, b) => b.chance - a.chance);

/** Where a source is, by name: its dungeon, and its boss or pack (« Scholomance », « Darkmaster Gandling »). */
export function sourceNames(content: Content, src: DropSource): { dungeon: string; foe: string } {
  const d = content.dungeons.find((x) => x.id === src.dungeon);
  const foe = src.boss != null ? d?.bosses[src.boss]?.name : d?.packs[src.pack ?? -1]?.name;
  return { dungeon: d?.name ?? src.dungeon, foe: foe ?? '?' };
}
