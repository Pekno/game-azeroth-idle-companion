import { enOf } from '../content/names.ts';
import { plainEnchant } from '../content/enchants.ts';
import type { Content, EnchantDef, FactionGood, RecipeDef } from '../content/types.ts';
import type { Game } from './game.ts';
import type { Item, SlotKey } from './types.ts';

/*
 * The enchantment on a worn piece (Item.enchant, an id of World.crafting.enchants): its rules and its numbers, pure. Only a plain enchantment is ever applied (the
 * importer marks 34 of the 107 `unsupported`: a proc, an equip spell the stat sheet does not play), and it is read in both channels, beside the item's own numbers:
 * `gearStats` (scale.ts: the stats, the armor) and `gearCombat` (combat/stats.ts: the equip numbers, the resistances, the weapon's damage). A broken piece adds nothing,
 * its enchantment included. The numbers are the world's, never copied onto the item: the id alone is saved, so a re-import moves them.
 */

/** The weapon kinds an Enchant Weapon goes on: the melee ones (a wand, a bow or a gun has no enchantment). */
export const ENCHANTABLE_WEAPONS: ReadonlySet<string> = new Set(['sword', 'axe', 'mace', 'dagger', 'fist', 'polearm', 'staff']);

/** The plain enchantment a piece carries (undefined: none, or one the world does not apply). */
export const enchantOf = (content: Pick<Content, 'crafting'>, it: Pick<Item, 'enchant'> | undefined): EnchantDef | undefined => (it?.enchant ? plainEnchant(content, it.enchant) : undefined);

/** The weapon damage a piece's enchantment adds to both ends of its range. */
export const enchantDamage = (content: Pick<Content, 'crafting'>, it: Pick<Item, 'enchant'> | undefined): number => enchantOf(content, it)?.damage ?? 0;

/** The armor a piece's enchantment adds. */
export const enchantArmor = (content: Pick<Content, 'crafting'>, it: Pick<Item, 'enchant'> | undefined): number => enchantOf(content, it)?.armor ?? 0;

/**
 * What an enchantment does, in lines (French): the importer's own (weapon damage, resistances, spell power…) or, for the plain stat ones (Stamina +1…), whose `lines` it
 * leaves empty (30 of the 73), the stats it adds (« +5 Intelligence »).
 */
export const enchantText = (def: Pick<EnchantDef, 'lines' | 'stats'>): string[] => (def.lines.length ? def.lines : (def.stats ?? []).map((s) => `+${s.v} ${s.stat}`));

/** The enchantment's lines on a piece, green in the tooltip. */
export const enchantLines = (content: Pick<Content, 'crafting'>, it: Pick<Item, 'enchant'> | undefined): string[] => {
  const def = enchantOf(content, it);
  return def ? enchantText(def) : [];
};

/**
 * What a recipe is aimed at, read from its name (« Enchant Boots - Stamina », « Enchant 2H Weapon - Impact »). The world's `EnchantDef.slots` cannot say it: Classic
 * shares one enchantment between recipes of several slots (« Stamina +1 » is the Bracer's, the Boots' and the Shield's), so the importer's slot list is the first
 * recipe's alone (26 of the 94 playable recipes would be wrong by it). The names all follow one pattern; a recipe whose name does not has no aim and no cast.
 */
export interface EnchantAim {
  slot: SlotKey;
  /** For a weapon: `two` (Enchant 2H Weapon) goes on a two-hander alone, `any` on any melee weapon. */
  weapon?: 'any' | 'two';
}

const AIMS: Readonly<Record<string, SlotKey>> = { Bracer: 'wrist', Cloak: 'back', Chest: 'chest', Boots: 'feet', Gloves: 'hands', Shield: 'offhand', Shoulder: 'shoulders' };

/** The aim of an Enchanting recipe (null: its name says none). */
export function recipeAim(r: Pick<RecipeDef, 'name' | 'en'>): EnchantAim | null {
  const m = /^Enchant\s+(.+?)\s+-\s/.exec(enOf(r));
  if (!m) return null;
  if (m[1] === 'Weapon') return { slot: 'weapon', weapon: 'any' };
  if (m[1] === '2H Weapon') return { slot: 'weapon', weapon: 'two' };
  const slot = AIMS[m[1]];
  return slot ? { slot } : null;
}

/**
 * Whether a recipe's enchantment goes on the piece worn in a slot (Classic's rules): an Enchant Weapon on a melee weapon in the main hand or, with dual wield, the off hand,
 * its grip asked (a two-hander's alone, or any); an Enchant Shield on a shield in the off hand; the others on their own slot.
 */
export function aimFits(aim: EnchantAim, slot: SlotKey, it: Pick<Item, 'kind' | 'hand'>): boolean {
  if (aim.slot === 'weapon') {
    if (slot !== 'weapon' && slot !== 'offhand') return false;
    if (!ENCHANTABLE_WEAPONS.has(it.kind)) return false;
    return aim.weapon === 'two' ? it.hand === 'two' : true;
  }
  if (aim.slot === 'offhand') return slot === 'offhand' && it.kind === 'shield';
  return aim.slot === slot;
}

/** The worn slots a recipe's enchantment can go on, in the doll's order. */
export function aimTargets(aim: EnchantAim, equipment: Partial<Record<SlotKey, Item>>, order: readonly SlotKey[]): SlotKey[] {
  return order.filter((k) => equipment[k] && aimFits(aim, k, equipment[k]!));
}

/** The enchantments the emissaries' mantles apply, by mantle item (World.factionGoods entries that name an enchantment). */
const MANTLES = new WeakMap<object, Map<string, { good: FactionGood; faction: string }>>();

/** A mantle of an emissary (Argent Dawn's shoulder enchants): the good and its faction, by item. */
export function mantleOf(content: Pick<Content, 'factionGoods' | 'crafting'>, itemId: string | undefined): { good: FactionGood; faction: string; enchant: EnchantDef } | undefined {
  if (!itemId) return undefined;
  let map = MANTLES.get(content);
  if (!map) {
    map = new Map();
    for (const [faction, goods] of Object.entries(content.factionGoods)) for (const good of goods) if (good.enchant) map.set(good.item, { good, faction });
    MANTLES.set(content, map);
  }
  const m = map.get(itemId);
  const enchant = m && plainEnchant(content, m.good.enchant);
  return m && enchant ? { ...m, enchant } : undefined;
}

/**
 * Puts an enchantment on the piece the hero wears in a slot, replacing the one there. The piece is copied first: what the slot held may be an instance other code
 * still reads (a loot history's, a chat link's), and a shared template is never written to. Returns the enchanted piece.
 */
export function putEnchant(g: Game, slot: SlotKey, def: Pick<EnchantDef, 'id'>): Item {
  const next: Item = { ...g.player.equipment[slot]!, enchant: def.id };
  g.player.equipment[slot] = next;
  g.touch('inventory', 'hud', 'save');
  return next;
}
