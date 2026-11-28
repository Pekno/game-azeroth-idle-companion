/**
 * The crafting professions (sim/crafting.ts, the owner 2026-11-08: real crafts, hero alone for now). `enabled`: the crafts a hero can learn and
 * whose recipes are usable and shown; Alchemy and Enchanting come with their phases (one line each here). Smelting rides the hero's Mining
 * skill (no ranks, no slot of its own); the others take one of the `professions.max` slots together with the gatherers. `skillUp`: the
 * percent of a point a cast gives by its colour (CMaNGOS SkillGainChance: orange below the recipe's yellow, then yellow, green, gray none).
 * `queue`: entries and copies per entry. `specs` (the dump has no gates for the spells that teach them: they come from quests Classic
 * scripts): the skill and the character level a choice asks, its price, and `needs`, the choice a master specialization comes after
 * (Weaponsmith before a Master Swordsmith, Hammersmith or Axesmith: the master's recipes include the Weaponsmith's). One choice a craft.
 * `keep`: what a hero with a craft keeps from the innkeeper's nightly sale: a recipe item of the craft not yet learned, up to `recipes` of them,
 * for a recipe up to `recipeAhead` skill points above the hero's; the reagents and tools of the known recipes not gray, `stacks` stacks of each.
 */
export const crafting = {
  enabled: ['blacksmithing', 'leatherworking', 'tailoring', 'smelting', 'alchemy', 'enchanting'] as readonly string[],
  /**
   * Disenchanting (Enchanting's own cast, sim/crafting.ts): the client's Disenchant spell 13262 casts in 3 s (SpellCastTimes 14) and is a skill-up line
   * of the Enchanting skill (SkillLineAbility 7316: orange from 1, yellow 20, gray 60, green halfway), so it raises the skill like a recipe by its colour.
   * The skill an item asks (World.disenchant[id].skill) is 0 for every item of this dump and of the client's ItemDisenchantLoot (SkillRequired 0).
   */
  disenchant: { castMs: 3000, skill: 1, yellow: 20, green: 40, gray: 60 },
  skillUp: { orange: 100, yellow: 75, green: 25 },
  queue: { entries: 10, copies: 200 },
  specs: {
    9787: { skill: 200, level: 40, cost: 0 },
    9788: { skill: 200, level: 40, cost: 0 },
    17039: { skill: 250, level: 40, cost: 0, needs: 9787 },
    17040: { skill: 250, level: 40, cost: 0, needs: 9787 },
    17041: { skill: 250, level: 40, cost: 0, needs: 9787 },
    10656: { skill: 225, level: 40, cost: 0 },
    10658: { skill: 225, level: 40, cost: 0 },
    10660: { skill: 225, level: 40, cost: 0 },
  } as Readonly<Record<number, { skill: number; level: number; cost: number; needs?: number }>>,
  keep: { recipes: 3, recipeAhead: 75, stacks: 2 },
} as const;
