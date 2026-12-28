import type { ItemCombat, SlotKey, StatBonus } from '../../sim/types.ts';
import type { ProfessionId, ProfessionRankDef } from './gathering.ts';

/** The six crafting skills: Mining's Smelting rides the Mining skill line. */
export const CRAFTS = ['blacksmithing', 'leatherworking', 'tailoring', 'enchanting', 'alchemy', 'smelting'] as const;
export type CraftId = (typeof CRAFTS)[number];
/** The crafts that take a profession slot of their own (every one but Smelting, which is Mining's). */
export type CraftSkillId = Exclude<CraftId, 'smelting'>;

/** A crafting profession: its skill line, icon, ranks (the trainers' rows, caps 75 / 150 / 225 / 300) and specializations. */
export interface CraftDef {
  id: CraftId;
  name: string;
  /** The client's SkillLine (Blacksmithing 164…, Smelting 186: the Mining line). */
  skill: number;
  icon: string;
  /** Smelting is crafted with, and learned with, this gathering profession (its `ranks` are empty). */
  with?: ProfessionId;
  ranks: ProfessionRankDef[];
  /** The skill each rank allows (75 / 150 / 225 / 300). */
  caps: number[];
  /** The specializations whose recipes are gated: the spell that learns it (a recipe's `spec`) and its name. */
  specs: Array<{ spell: number; name: string }>;
}

/** An item and a count (a reagent, a product); `max` when the count is a range. */
export interface RecipeStack {
  item: string;
  count: number;
  max?: number;
}

/** Where a recipe is learned. `quest`: the reward of a quest of the zones. `item`: from a recipe in the bags, found by the ways in `via`. */
export type RecipeSource =
  | { kind: 'start' }
  | { kind: 'trainer'; cost: number; level: number; reqSkill: number }
  | { kind: 'quest'; quest: number; name: string }
  /** Taught by a scripted teacher (an NPC's gossip option, or a quest's script) the zones do not hold: `quest` is the gate in Classic (not in a kept zone), `reqSkill` the skill asked. The sim stands in for the teacher with the Town's trainer. */
  | { kind: 'master'; npc: number; npcName: string; quest?: number; reqSkill: number }
  | { kind: 'item'; item: string; via: Array<'loot' | 'vendor' | 'quest' | 'faction'> };

/** A recipe: one craft spell of a profession. */
export interface RecipeDef {
  /** « recipe:<craft spell id> ». */
  id: string;
  spell: number;
  /** The spell's. */
  name: string;
  /** Classic's English name when `name` is translated (content/names.ts `enOf`). */
  en?: string;
  craft: CraftId;
  /** What it makes (an Enchanting recipe makes an enchantment instead). */
  product?: RecipeStack;
  enchant?: string;
  reagents: RecipeStack[];
  /** Tools to hold (Blacksmith Hammer, Runed Rods): items. */
  tools?: string[];
  /** The station it is cast at (the client's SpellFocusObject: Forge, Anvil, Cooking Fire…). */
  focus?: string;
  castMs: number;
  cooldownMs?: number;
  /** The skill it is learned at / where it is orange; yellow, green and gray start at the next three. */
  skill: number;
  yellow: number;
  green: number;
  gray: number;
  source: RecipeSource;
  /** The specialization spell (a `CraftDef.specs` entry) that the recipe is gated by. */
  spec?: number;
}

/** An enchantment (SpellItemEnchantment) as the sim would apply it. `unsupported` when it is a proc or something no stat sheet plays. */
export interface EnchantDef {
  /** « enchant:<SpellItemEnchantment id> ». */
  id: string;
  name: string;
  /** The slots it goes on; for a weapon (`slots` has `weapon`) `weapon` says which grips. */
  slots: SlotKey[];
  weapon?: 'one' | 'two' | 'any';
  stats?: StatBonus[];
  combat?: ItemCombat;
  /** Weapon damage added (type 2). */
  damage?: number;
  /** Armor added (type 4, arg 0). */
  armor?: number;
  /** The tooltip lines (French, the importer's). */
  lines: string[];
  unsupported?: string;
}

export interface CraftingData {
  professions: CraftDef[];
  recipes: RecipeDef[];
  enchants: Record<string, EnchantDef>;
}
