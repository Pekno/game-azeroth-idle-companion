import type { NpcRole } from '../assets/npc-sheets.ts';

/*
 * The workshop's English words. Content ids stay as the game has them (French classes, races of the base); the page
 * shows them through these maps, and falls back to the id itself for one a map lacks.
 */

/** The nine playable classes by content id. */
export const CLASS_EN: Readonly<Record<string, string>> = {
  Guerrier: 'Warrior',
  Paladin: 'Paladin',
  Chasseur: 'Hunter',
  Voleur: 'Rogue',
  Prêtre: 'Priest',
  Chaman: 'Shaman',
  Mage: 'Mage',
  Démoniste: 'Warlock',
  Druide: 'Druid',
};

/** The eight playable races by content id, and the goblin (people of the Town, not playable). */
export const RACE_EN: Readonly<Record<string, string>> = {
  humain: 'Human',
  nain: 'Dwarf',
  'elfe-de-la-nuit': 'Night Elf',
  gnome: 'Gnome',
  orc: 'Orc',
  'mort-vivant': 'Undead',
  tauren: 'Tauren',
  troll: 'Troll',
  gobelin: 'Goblin',
};

/** The game people's roles (`NPC_ROLES` of assets/npc-sheets.ts). */
export const NPC_ROLE_EN: Readonly<Record<NpcRole, string>> = {
  innkeeper: 'Innkeeper',
  blacksmith: 'Blacksmith',
  registrar: 'Registrar',
  emissary: 'Emissary',
  quartermaster: 'Quartermaster',
  stableMaster: 'Stable Master',
  flightMaster: 'Flight Master',
  questGiver: 'Quest Giver',
  escortee: 'Escortee',
  professionTrainer: 'Profession Trainer',
  merchant: 'Merchant',
};

/** Ground colors of a few zone scenes, and the night and a dungeon floor: [sky, ground]. */
export const GROUNDS: Readonly<Record<string, readonly [sky: string, ground: string]>> = {
  Forest: ['#0f1a12', '#2f4a2a'],
  Canyon: ['#2a1612', '#593e26'],
  Plains: ['#1a1d14', '#505828'],
  Snow: ['#151b24', '#3d454d'],
  Night: ['#05060a', '#141826'],
  Dungeon: ['#140c0a', '#3a2a22'],
};
export const DEFAULT_GROUND = 'Forest';

export const classLabel = (id: string): string => CLASS_EN[id] ?? id;
export const raceLabel = (id: string): string => RACE_EN[id] ?? id;
export const roleLabel = (role: string): string => NPC_ROLE_EN[role as NpcRole] ?? role;
/** "Troll Mage". */
export const heroLabel = (race: string, cls: string): string => `${raceLabel(race)} ${classLabel(cls)}`;
/** A ground's colors; the default ground's for an unknown name. */
export const groundColors = (name: string): readonly [sky: string, ground: string] => GROUNDS[name] ?? GROUNDS[DEFAULT_GROUND];
