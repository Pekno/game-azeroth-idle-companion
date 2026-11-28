import type { Content, EnchantDef, RecipeDef } from './types.ts';

/*
 * The enchantments (World.crafting.enchants) the sim plays. Of the 107 the importer reads, only the plain ones may ever be applied: the others
 * (`unsupported`: a proc, a spell the stat sheet does not play) stay data. Pure, no DOM: the save's sanitizing and the sim both read it.
 */

/** The client's Disenchant spell (SkillLineAbility 7316): not a recipe of the world, the sim's own entry of the Enchanting tab. */
export const DISENCHANT_SPELL = 13262;
export const DISENCHANT_ID = `recipe:${DISENCHANT_SPELL}`;

/** An enchantment of the world that can be applied (plain), by id; undefined for an unknown or an unsupported one. */
export function plainEnchant(content: Pick<Content, 'crafting'>, id: string | undefined): EnchantDef | undefined {
  const def = id ? content.crafting.enchants[id] : undefined;
  return def && !def.unsupported ? def : undefined;
}

/** A recipe the game plays: an enchanting recipe whose enchantment is unsupported is not learnable, listed or sold (the others always are). */
export const recipeUsable = (content: Pick<Content, 'crafting'>, r: RecipeDef): boolean => !r.enchant || !!plainEnchant(content, r.enchant);
