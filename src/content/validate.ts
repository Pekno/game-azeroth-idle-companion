import type { Content } from './types.ts';
import { achievements } from './validate/achievements.ts';
import { barks, claims, drawn, identity, names, tags } from './validate/base.ts';
import { chests } from './validate/chests.ts';
import { classDefs, poisons, postures, restAbility, roleClasses, rotations, totems } from './validate/classes.ts';
import { createContext, isObj } from './validate/context.ts';
import type { Validator } from './validate/context.ts';
import { validateCrafting } from './validate/crafting.ts';
import { combatSheets, creatureDefs } from './validate/creatures.ts';
import { instances } from './validate/dungeons.ts';
import { flights } from './validate/flights.ts';
import { professions } from './validate/gathering.ts';
import { hunterPets } from './validate/hunter-pets.ts';
import { durability, equipEffects, itemBases, itemDefs, merchant, suffixes, supplies } from './validate/items.ts';
import { itemSets } from './validate/item-sets.ts';
import { creatureLooks } from './validate/looks.ts';
import { levelTables } from './validate/levels.ts';
import { lootRows, lootTables } from './validate/loot.ts';
import { lootConditions } from './validate/loot-conditions.ts';
import { people } from './validate/people.ts';
import { places } from './validate/places.ts';
import { pvp } from './validate/pvp.ts';
import { validateQuests } from './validate/quests.ts';
import { racialDefs } from './validate/racials.ts';
import { raidWalls } from './validate/raid-walls.ts';
import { factions, hero, heroStart, races, startOutfits } from './validate/races.ts';
import { reputations } from './validate/reputations.ts';
import { spawns } from './validate/spawns.ts';
import { spellDefs, spellGroups, spellLines } from './validate/spells.ts';
import { validateTalents } from './validate/talents.ts';
import { transports } from './validate/transports.ts';
import { walkGrids } from './validate/walk.ts';
import { flyers, townRaces, worldMap, zoneAreas, zones } from './validate/zones.ts';

/*
 * Schema check for the content (the base and the world). The world comes from an import script, so the engine
 * validates the content once at load instead of trusting it. The checks are in ./validate/<domain>.ts, one validator per block.
 */

/**
 * The validators, in the order they run, which is the order of the messages (tests and the importer's diagnostics read them in
 * that order). The core validators build the shared context (validate/context.ts) for the ones after them and keep their order:
 * a validator reads only what the ones before it publish. A new feature's validator goes at the END, where `crafting` and
 * `quests` already are, in alphabetical order, and reads the context without adding to it.
 */
const VALIDATORS: readonly Validator[] = [
  identity,
  classDefs,
  factions,
  races,
  hero,
  roleClasses,
  names,
  tags,
  itemDefs,
  startOutfits,
  suffixes,
  lootTables,
  combatSheets,
  lootRows,
  reputations,
  zones,
  heroStart,
  worldMap,
  instances,
  itemSets,
  itemBases,
  equipEffects,
  durability,
  restAbility,
  supplies,
  merchant,
  barks,
  claims,
  zoneAreas,
  flyers,
  townRaces,
  drawn,
  achievements,
  spellGroups,
  professions,
  spellDefs,
  creatureDefs,
  spellLines,
  rotations,
  postures,
  totems,
  poisons,
  levelTables,
  validateCrafting,
  lootConditions,
  validateQuests,
  raidWalls,
  validateTalents,
  racialDefs,
  creatureLooks,
  hunterPets,
  places,
  pvp,
  walkGrids,
  transports,
  flights,
  people,
  spawns,
  chests,
];

export function validateContent(raw: unknown): string[] {
  if (!isObj(raw)) return ['content: not an object'];
  const ctx = createContext(raw);
  for (const validate of VALIDATORS) validate(ctx);
  return ctx.errors;
}

/** Validates and returns the content, or throws with every problem found. */
export function assertContent(raw: unknown): Content {
  const errors = validateContent(raw);
  if (errors.length) throw new Error(`Invalid content:\n  ${errors.join('\n  ')}`);
  return raw as Content;
}
