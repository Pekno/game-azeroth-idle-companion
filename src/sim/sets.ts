import type { Content, DropSource, ItemSetDef } from '../content/types.ts';
import type { Game } from './game.ts';
import { CONFIG } from './config.ts';
import { fitSlots, roleFit } from './items.ts';
import type { ClassId, Item, Player, Role } from './types.ts';
import { SLOTS } from './types.ts';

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
    return !!it && it.use.includes(cls) && fitSlots(it, content, cls).length > 0;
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

/** The pieces of a set the hero owns: worn or in the bag (by template id). */
export function ownedPieces(p: Player, s: ItemSetDef): Set<string> {
  const ids = new Set(s.pieces.map((x) => x.item));
  const have = new Set<string>();
  for (const it of [...SLOTS.map((k) => p.equipment[k]), ...p.bag]) if (it?.id && ids.has(it.id)) have.add(it.id);
  return have;
}

/**
 * The Dungeon Set is the level cap's goal: the game shows it from 60, or earlier once the hero owns or wishes one of its
 * pieces (a piece won in Scholomance at 58, or wished from a roll frame).
 */
export function showsSet(g: Game): boolean {
  if (g.player.level >= CONFIG.levels.max) return true;
  const s = gameSet(g);
  return !!s && (ownedPieces(g.player, s).size > 0 || s.pieces.some((pc) => g.player.wishlist.includes(pc.item)));
}

/** How many pieces of a set the hero owns, and of how many (« 3/8 »). */
export const setCount = (p: Player, s: ItemSetDef): [number, number] => [ownedPieces(p, s).size, s.pieces.length];

/**
 * A piece of the hero's Dungeon Set the bag keeps, never junk for the innkeeper or a full bag: its first copy, while no
 * copy of it is worn. A second copy is junk like any other item.
 */
export function keptPiece(g: Game, it: Item): boolean {
  const s = gameSet(g);
  if (!s || !it.id || !s.pieces.some((pc) => pc.item === it.id)) return false;
  const p = g.player;
  if (SLOTS.some((k) => p.equipment[k] && p.equipment[k] !== it && p.equipment[k]!.id === it.id)) return false;
  const first = p.bag.find((x) => x.id === it.id);
  return !first || first === it;
}

/** A piece of the hero's Dungeon Set they don't own yet (worn or in the bag): the roll policies Need it like an upgrade. */
export function lacksPiece(g: Game, it: Item): boolean {
  const s = gameSet(g);
  return !!s && !!it.id && s.pieces.some((pc) => pc.item === it.id) && !ownedPieces(g.player, s).has(it.id);
}

/** A piece's sources, the likeliest per kill first. */
export const bestSources = (from: readonly DropSource[]): DropSource[] => [...from].sort((a, b) => b.chance - a.chance);

/** Where a source is, by name: its dungeon, and its boss or pack (« Scholomance », « Darkmaster Gandling »). */
export function sourceNames(content: Content, src: DropSource): { dungeon: string; foe: string } {
  const d = content.dungeons.find((x) => x.id === src.dungeon);
  const foe = src.boss != null ? d?.bosses[src.boss]?.name : d?.packs[src.pack ?? -1]?.name;
  return { dungeon: d?.name ?? src.dungeon, foe: foe ?? '?' };
}
