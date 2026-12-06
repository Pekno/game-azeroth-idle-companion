import type { Content } from '../content/types.ts';
import type { Gender } from '../sim/types.ts';

/*
 * The people the game draws from baked character sheets (src/assets/sheets/npcs/<key>.png, the heroes' layout): the
 * Town's, the road's quest giver and the escortee, one sheet per role × race × gender. Pure: the registry
 * (sheets.ts), the bake (tools/bake-models), the tests and the workshop all derive the expected set of keys from here.
 */

/** The roles that have a sheet. */
export const NPC_ROLES = [
  /** The Town's innkeeper (the Inn: food, drink, the hearth). */
  'innkeeper',
  /** The Town's blacksmith (repairs). */
  'blacksmith',
  /** The Town's registrar (the guild's charter, the roster). */
  'registrar',
  /** The Town's emissary (the zones' factions: reputation). */
  'emissary',
  /** The Town's PvP quartermaster, the side's officer (the battlegrounds' rewards: the Intendant tab). */
  'quartermaster',
  /** The Town's stable master (the mounts). */
  'stableMaster',
  /** The Town's flight master (the flights). */
  'flightMaster',
  /** The road's quest giver, in three outfit variants. */
  'questGiver',
  /** The person a hero escorts on the road. */
  'escortee',
  /** The Town's profession trainer (the gathering professions). */
  'professionTrainer',
  /** The Town's general goods merchant (the bags). */
  'merchant',
] as const;
export type NpcRole = (typeof NPC_ROLES)[number];

/** How many outfits a role has: the quest giver's three, one for the others. */
export const NPC_VARIANTS: Record<NpcRole, number> = {
  innkeeper: 1, blacksmith: 1, registrar: 1, emissary: 1, quartermaster: 1, stableMaster: 1, flightMaster: 1, questGiver: 3, escortee: 1,
  professionTrainer: 1, merchant: 1,
};

/** `<role>.<race>.<g>`, or `<role>.<n>.<race>.<g>` for a role with variants (n from 1). */
export const npcSheetKey = (role: NpcRole, race: string, gender: Gender, variant = 1): string =>
  `${role}${NPC_VARIANTS[role] > 1 ? `.${variant}` : ''}.${race}.${gender}`.normalize('NFC');

/** What a sheet's file name must look like. */
export const NPC_KEY_RE = /^[A-Za-z]+(\.\d+)?\.[^.]+\.[mf]$/;

/** The races that wear an NPC sheet: the playable ones, then the content's `npcRaces` (the goblin). */
export function npcRaceIds(content: Pick<Content, 'races' | 'npcRaces'>): string[] {
  return [...content.races.map((r) => r.id), ...content.npcRaces.map((r) => r.id)];
}

/** Every key of every role × variant × race × gender, sorted: the set of sheets the game expects. */
export function npcSheetKeys(raceIds: readonly string[]): string[] {
  const keys: string[] = [];
  for (const role of NPC_ROLES) {
    for (let v = 1; v <= NPC_VARIANTS[role]; v++) {
      for (const race of raceIds) for (const g of ['m', 'f'] as const) keys.push(npcSheetKey(role, race, g, v));
    }
  }
  return keys.sort();
}
