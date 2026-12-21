import { BASE } from '../../src/content/index.ts';
import { scriptSummonEntries } from './script-summons.ts';
import { RACE_OF_CHR } from '../lib/races.ts';
import type { School, LootRow, LootTable, MobDef, MobRank, MobShape, NodeDef, ObjectDef, QuestDef, QuestReward, QuestSummon, QuestText, ReputationDef, SupplyTier, World, WorldMap, ZoneDef } from '../../src/content/types.ts';
import { durabilityKey } from '../../src/sim/items.ts';
import { questOpensAt } from '../../src/sim/levels.ts';
import type { Hand, Item, ItemKind, MealKind, Quality, SlotKey } from '../../src/sim/types.ts';
import type { Rgba } from '../lib/pixelize.ts';
import type { ImportConfig, ZoneConfig } from './config.ts';
import type { MapsFile } from '../dungeon-maps/floors.ts';
import type { RouteEntries } from '../../src/content/route-steps.ts';
import { buildDungeons, type DungeonInput, type Creature, type InstSpawn, type InstanceRow, type Trigger, type WingReport } from './dungeons.ts';
import { dilate, fitBounds, landMask, toCell, toWorld, type MapFit } from './map-art.ts';
import { buildSets, dropIndex, type SetReport } from './sets.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import { mergeCombat, resistanceLines, resistanceNumbers, SpellBook, Suffixes } from './effects.ts';
import { buildCombat, entryOf, type CombatReport } from './combat.ts';
import { ARMOR_TYPE, WEAPON_KIND, WEAPON_TYPE } from './item-types.ts';
import { readHandTables, type HandTable } from './talents.ts';
import type { RacialHandEntry } from './racials.ts';
import type { BossFile } from './boss-lists.ts';
import { attachSpellGroups } from './spell-groups.ts';
import { expandSpells, SpellParser, type ConjuredItem, type SpellClient } from './spells.ts';
import { lootedItems, planCrafting, type CraftReport } from './crafting.ts';
import { chainQuests, QuestPlanner, sideOfRaces, type ChainResult } from './quests.ts';
import { Cols } from './cols.ts';
import { equipsOf, lookFields } from './looks.ts';
import { summonedStandIn, summonersOf } from './summons.ts';
import { CondFolder, commissionItems, emptyConditions, readConditions, rowItems, settleRows, staticEnv, undroppableGoals, unreferenced, type ConditionsReport } from './loot-conditions.ts';
import type { Table, Value } from './sql.ts';
import { planFlights } from './flights.ts';
import { taxiNodes, zoneFlyers } from './taxi.ts';
import { peopleLookups, stanceLookup, tallyPeople, type Side as PeopleSide } from './people.ts';
import { buildProfessions, lockBook, type ProfessionsReport } from './professions.ts';
import { chestTemplates, type ChestTemplate } from './chests.ts';
import { areaChainOf, innkeeperRule, planPlaces, type PlacesReport } from './places.ts';
import { quartermasters } from './quartermasters.ts';
import { dockZone, planTransports, type DockZone } from './transports.ts';
import { planStarts } from './starts.ts';
import { buildPvp, type PvpClient, type PvpReport } from './pvp.ts';

/*
 * CMaNGOS world tables → the world (src/content/types.ts World, written to src/content/world.json, every section filled
 * in, no id or name: the game lays it over base.json): where each race starts, zones with their monsters weighted by spawns,
 * the monsters' loot tables (references kept as shared tables), the items they drop,
 * the zones' quests (titles, Classic's texts, their givers, and their rewards: the gear given or to choose, the food and
 * drink), the innkeepers' food and drink, a world map raster drawn from spawn positions,
 * the instances' dungeons and raids (dungeons.ts: bosses, packs, loot and a map from their spawns), and the item sets
 * whose pieces drop in those dungeons, with where each piece drops (sets.ts).
 */

/** The schools of the dump's `dmg_type1` (0 physical is left out: a weapon's default). */
const DMG_SCHOOL: Readonly<Record<number, School | undefined>> = { 1: 'holy', 2: 'fire', 3: 'nature', 4: 'frost', 5: 'shadow', 6: 'arcane' };

/** Tables the build reads (lower case). The optional ones are used when present. */
export const TABLES = [
  'creature', 'creature_equip_template', 'creature_movement', 'creature_movement_template', 'creature_template', 'creature_linking', 'creature_linking_template', 'creature_spawn_entry', 'creature_zone', 'game_event_creature',
  'pool_creature', 'pool_creature_template', 'pool_template', 'pool_pool',
  'spawn_group', 'spawn_group_spawn', 'spawn_group_entry',
  'gameobject', 'gameobject_spawn_entry', 'pool_gameobject', 'pool_gameobject_template', 'game_event_gameobject',
  'creature_loot_template', 'gameobject_loot_template', 'skinning_loot_template', 'reference_loot_template', 'item_template', 'npc_trainer', 'npc_vendor', 'npc_vendor_template',
  'quest_template', 'creature_questrelation', 'creature_involvedrelation', 'gameobject_questrelation', 'gameobject_template',
  'quest_poi', 'quest_poi_points', 'game_graveyard_zone', 'world_safe_locs', 'game_tele', 'transports',
  'locales_creature', 'locales_item', 'locales_quest', 'locales_gameobject',
  'instance_template', 'areatrigger_teleport', 'conditions', 'spell_template', 'item_enchantment_template',
  'spell_chain', 'spell_bonus_data', 'spell_threat', 'spell_affect', 'spell_cone', 'spell_scripts', 'spell_script_target', 'spell_proc_event', 'spell_proc_item_enchant', 'spell_pet_auras', 'npc_trainer_template', 'playercreateinfo_spell', 'playercreateinfo', 'player_classlevelstats',
  'player_levelstats', 'pet_levelstats', 'creature_template_spells', 'creature_spell_list', 'creature_spell_list_entry',
  'creature_spell_targeting', 'creature_ai_scripts', 'item_loot_template', 'disenchant_loot_template', 'creature_onkill_reputation', 'creature_immunities', 'dbscripts_on_gossip', 'dbscripts_on_quest_end', 'dbscripts_on_quest_start', 'gossip_menu_option',
  // The quests' objectives (quests.ts): who ends them, the places to find, the creatures with a path, the scripts that finish an event, the odd places an item is found.
  'gameobject_involvedrelation', 'areatrigger_involvedrelation', 'script_waypoint', 'pickpocketing_loot_template', 'fishing_loot_template',
  'dbscripts_on_event', 'dbscripts_on_creature_death', 'dbscripts_on_go_use', 'dbscripts_on_go_template_use', 'dbscripts_on_spell', 'dbscripts_on_relay', 'dbscripts_on_creature_movement',
  // The dungeons' bosses (dungeons.ts `dungeonEncounters`): the creature whose kill credits each of the client's encounters.
  'instance_encounters',
  // Classic's PvP (pvp.ts): the battlegrounds' templates, their events and the objects that belong to each event.
  'battleground_template', 'battleground_events', 'gameobject_battleground', 'creature_battleground',
] as const;

/* ---------- report data ---------- */

export interface MobLine {
  entry: number;
  name: string;
  level: [number, number];
  rank: MobRank;
  points: number;
  weight: number;
  /** A rare's respawn timer in seconds (the mean of its spawn points'), null for the others. */
  respawn: number | null;
  loot: string | null;
}

export interface ZoneReport {
  id: number;
  name: string;
  band: [number, number];
  spawns: number;
  mobs: MobLine[];
  quests: number;
  /**
   * Its reputation faction for each side (the dump's id, null: none) and the factions its quests reward: how many of
   * its quests reward each, and the average they give.
   */
  factions: Record<PeopleSide, number | null>;
  rewards: Array<{ faction: number; quests: number; avg: number }>;
  /** What its quests give and say: their rewards, texts and givers, and the reward items left out. */
  questRewards: QuestTally;
  /** Its resource nodes (mining veins, herb bushes), heaviest first, and how many of its monsters can be skinned. */
  nodes: NodeLine[];
  skinnable: number;
}

/** A zone's node as the report lists it: the lowest entry of its merged templates and the spawn points it covers. */
export interface NodeLine {
  entry: number;
  name: string;
  prof: 'mining' | 'herbalism';
  skill: number;
  weight: number;
  uses: [number, number];
  loot: string;
  points: number;
}

/** What the quest planner (quests.ts) decided: the quests left out and why, the chains, what the kept quests bring into the world. */
export interface QuestsReport {
  /** Every quest of the zones the game cannot play, with its zone (the config's id) and reason. */
  leftOut: Array<{ entry: number; zone: number; name: string; level: number; reason: string }>;
  /** The candidates (every quest of the zones, but the hidden and the gear exchanges) and how many are kept. */
  candidates: number;
  kept: number;
  chains: ChainResult['stats'];
  /** Creatures (quest monsters), objects and items the kept quests added; escortees named by goals. */
  questMobs: number;
  objects: number;
  items: number;
  newItems?: number;
  escortees: number;
}

/** What a zone's quests give and say (the dump's rewards, texts and givers), and the reward items left out by kind. */
export interface QuestTally {
  /** Quests from its subzones (the config's questZones: a starting valley's). */
  subzone: number;
  /** Quests that give gear (given or to choose), and those of them with a choice. */
  gear: number;
  choice: number;
  /** Quests that give food or drink. */
  supplies: number;
  /** Quests with their text (Details), with their giver. */
  text: number;
  giver: number;
  /** Quests whose giver creature wears a character's model (their `giverLook`). */
  giverLook: number;
  /**
   * Reward items left out, by what they are (a consumable that is no food or drink, a bag, a recipe, a quest item…, an
   * item missing from item_template): one per item a quest names.
   */
  dropped: Record<string, number>;
  /**
   * Classic's gates (`questGates`): quests left out for a standing with a faction the world doesn't keep, for another
   * quest of their exclusive group, as a repeatable exchange that gives gear; and those kept that wait for a rank.
   */
  gated: { reputation: number; exclusive: number; exchange: number; waiting: number };
}

export interface BuildReport {
  config: string;
  zones: ZoneReport[];
  labeled: { creatureZone: number; neighbours: number; unlabeled: number };
  /** The resource nodes: their spawn points' own labelling tally (by the same anchors), the templates kept (a skill lock of mining or herbalism). */
  nodes: { labeled: { pools: number; neighbours: number; unlabeled: number }; templates: number; spawns: number };
  /** The gathering professions: the trainers' ranks, the cast times, the spell effects left unmodelled (professions.ts). */
  professions?: ProfessionsReport;
  /** Crafting, the factions' goods and the turn-ins (crafting.ts), and the sources added for them (instance skinning, the Frozen Rune, clams, disenchants). */
  crafting?: CraftReport & { skinTables: number; runes: Array<{ boss: string; n: number }>; repOnKill: { creatures: number; rows: number } };
  /** Zone anchors by kind (labeling without creature_zone), and quest creatures too far from their zone's anchors. */
  anchors: { questMarkers: number; graveyards: number; teleports: number; targets: number; farTargets: number };
  excluded: Record<string, number>;
  skipped: Record<string, number>;
  /** The spells, the creatures' sheets and the level tables (combat.ts). */
  combat?: CombatReport;
  items: { total: number; randomSuffix: number; legendary: number; withEffects: number; effectLines: number; unmappedAuras: Record<number, number>; durable: number; procMissing: string[] };
  /** Innkeepers in the dump (their goods give the supplies). */
  innkeepers: number;
  tables: number;
  /** The loot rows' conditions: counted by what became of them (loot-conditions.ts). */
  conditions: ConditionsReport;
  /** Classic's PvP section (pvp.ts): its counts and what was left out. */
  pvp?: PvpReport;
  /** Where the quests happen (places.ts): the counts and the lists of what has no position. */
  places?: PlacesReport;
  /** The boats and zeppelins (transports.ts): one line each, and what was left out. */
  transports?: string[];
  /** The flight network (flights.ts): the nodes and lines kept, what was left out, the components of each side. */
  flights?: string[];
  missingZones: number[];
  /** Faction templates treated as friendly (deduced from service NPCs, plus the config's). */
  friendlyFactions: number[];
  /**
   * How the world map was laid out: over the client's picture (each continent's bounds, fitted or
   * pinned, and a sample of spawn points as fractional cells, for the check picture) or side by side.
   */
  worldMap?: { mode: 'art' | 'sides'; fits: MapFit[]; dots: Array<[number, number]> };
  /**
   * The instances: each wing's dungeon (or raid), the configured maps with no spawn and the wings left out, the spawns
   * on instance maps, and the loot tables and items the bosses and packs added to the zones'.
   */
  dungeons: { wings: WingReport[]; empty: number[]; skipped: string[]; tables: number; items: number; spawns: number };
  /** Item sets: how many item_template has, and each kept one (a piece drops in a dungeon). */
  sets: { total: number; kept: SetReport[] };
  /**
   * Quests whose ZoneOrSort (> 0) is no zone of the config and no subzone its questZones maps, class and profession
   * quests aside: by that id, the most first, with one of their titles.
   */
  unplacedQuests: Array<{ zone: number; quests: number; sample: string }>;
  /** The quest planner's decisions. */
  quests?: QuestsReport;
  /**
   * The zones' service NPCs by side and race (the client's faction and display tables): the skipped entries by reason
   * (hostile template, a race of the other side, a creature model, no model) and how many were counted. Missing: no client tables.
   */
  people?: { skipped: Record<string, number>; counted: { total: number; both: number } };
}

/* ---------- helpers ---------- */

/** A creature family's body (creature_template.Family, the pet families of Classic). */
const FAMILY_SHAPE: Readonly<Record<number, MobShape>> = {
  1: 'wolf', 2: 'cat', 3: 'spider', 4: 'bear', 5: 'boar', 6: 'lizard', 7: 'bird', 8: 'crab', 9: 'bear', 11: 'raptor', 12: 'raptor',
  15: 'wolf', 16: 'elemental', 17: 'humanoid', 19: 'humanoid', 20: 'scorpion', 21: 'lizard', 23: 'humanoid', 24: 'bird', 25: 'wolf',
  26: 'bird', 27: 'bird',
};
/** A creature type's body, when the family says nothing (CreatureType: 2 dragonkin, 3 demon, 4 elemental, 5 giant, 6 undead, 7 humanoid, 9 mechanical). */
const TYPE_SHAPE: Readonly<Record<number, MobShape>> = { 2: 'lizard', 3: 'humanoid', 4: 'elemental', 5: 'humanoid', 6: 'undead', 7: 'humanoid', 9: 'humanoid', 10: 'humanoid' };
/** What a name says about a body, first match wins (the template's English name). */
const NAME_SHAPE: ReadonlyArray<[RegExp, MobShape]> = [
  [/kobold/i, 'kobold'],
  [/murloc/i, 'murloc'],
  [/ooze|slime|sludge|jelly/i, 'ooze'],
  [/spider|creeper|webwood|tarantula/i, 'spider'],
  [/scorpi/i, 'scorpion'],
  [/crab|crawler/i, 'crab'],
  [/croc|lizard|basilisk|turtle|snapjaw|whelp|drake/i, 'lizard'],
  [/raptor|strider/i, 'raptor'],
  [/vulture|buzzard|condor|hawk|owl|bat\b|harpy|wind serpent|carrion/i, 'bird'],
  [/bear|gorilla|yeti/i, 'bear'],
  [/boar|pig|swine|tusker/i, 'boar'],
  [/goat|ram\b|mountaineer|stag|deer|kodo|plainstrider/i, 'goat'],
  [/\bcat\b|lion|panther|tiger|lynx|prowler/i, 'cat'],
  [/elemental|golem|wisp|spirit/i, 'elemental'],
  [/skeleton|zombie|ghoul|ghost|spectre|banshee|lich/i, 'undead'],
];

/** A monster's body: its family, its type, or its name; a beast none of them place is a wolf. */
export function shapeOf(family: number, type: number, name: string): MobShape {
  if (FAMILY_SHAPE[family]) return FAMILY_SHAPE[family];
  // Humanoids and the undead are told apart by name first (kobolds and murlocs are humanoids).
  if (type === 7 || type === 6 || type === 1 || type === 4) {
    const hint = NAME_SHAPE.find(([re]) => re.test(name));
    if (hint && (type !== 7 || hint[1] === 'kobold' || hint[1] === 'murloc' || hint[1] === 'undead')) return hint[1];
  }
  return TYPE_SHAPE[type] ?? 'wolf';
}

const TYPE_COLORS: Record<number, string[]> = {
  1: ['#7a6a5a', '#8a5a3a', '#6a5a4a', '#9a7a5a', '#5a4a3a'], // beasts
  2: ['#a03a2a', '#7a2a4a', '#b0603a'], // dragonkin
  3: ['#6a3a8a', '#8a3a6a'], // demons
  4: ['#3a6aa0', '#4a8aa0', '#a0603a'], // elementals
  5: ['#8a8070', '#706a60'], // giants
  6: ['#6a7a6a', '#5a6a5a', '#8a8a7a'], // undead
  7: ['#8a4a3a', '#6a5a7a', '#7a6a4a', '#4a6a7a', '#8a7a4a'], // humanoids
  9: ['#7a7a80', '#8a8a70'], // mechanical
};

/** Appends to the list at `key`, creating it. */
function pushTo<K, V>(m: Map<K, V[]>, key: K, v: V): void {
  const list = m.get(key);
  if (list) list.push(v);
  else m.set(key, [v]);
}

/** A stable small hash of a number. */
const hash = (n: number): number => {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
};

const RANKS: Record<number, MobRank | null> = { 0: 'normal', 1: 'elite', 2: 'rareElite', 3: null, 4: 'rare' };
const QUALITY: Quality[] = ['gray', 'white', 'green', 'blue', 'purple', 'purple', 'purple'];
const STATS: Record<number, string> = { 3: 'Agilité', 4: 'Force', 5: 'Intelligence', 6: 'Esprit', 7: 'Endurance' };
/** InventoryType → [slot, grip]. Bags, ammo and quivers have no slot in the game; shirts (4) and tabards (19) sit in the doll's two cosmetic slots. */
const INV_SLOT: Record<number, [SlotKey, Hand?]> = {
  1: ['head'], 2: ['neck'], 3: ['shoulders'], 4: ['shirt'], 5: ['chest'], 6: ['waist'], 7: ['legs'], 8: ['feet'], 9: ['wrist'], 10: ['hands'],
  11: ['ring'], 12: ['trinket'], 13: ['weapon', 'one'], 14: ['offhand'], 15: ['ranged'], 16: ['back'], 17: ['weapon', 'two'],
  19: ['tabard'], 20: ['chest'], 21: ['weapon', 'main'], 22: ['offhand', 'off'], 23: ['offhand'], 25: ['ranged'], 26: ['ranged'], 28: ['ranged'],
};
/**
 * Items whose InventoryType the dump gets wrong. 13699 « Firestone » is a relic (28) in the dump, as nothing else of the family is: the client's own Item table (Item.csv, ID 13699) says 23,
 * held in the off hand, as the Lesser, Greater and Major Firestones (1254, 13700, 13701) are.
 */
const INV_OVERRIDE: Readonly<Record<number, number>> = { 13699: 23 };
/** What a quest reward left out is, by item class (item_template.class), as the report names it. */
const LEFT_OUT: Record<number, string> = {
  0: 'consumables (no food or drink)', 1: 'special bags (soul, herb, enchanting…)', 2: 'weapons without a slot', 4: 'armor without a slot', 5: 'reagents',
  6: 'projectiles', 7: 'trade goods', 9: 'recipes', 11: 'quivers', 12: 'quest items', 13: 'keys', 15: 'misc',
};
/**
 * A general bag: class 1 subclass 0 with cells (`ContainerSlots`). The only containers the game plays (`kind: 'bag'`, worn in a
 * bag slot); the soul, herb and enchanting bags (class 1, subclass 1 to 8) and the quivers and ammo pouches (class 11) hold what
 * the game has no use for (shards, ammo, crafting goods), so they stay plain junk.
 */
const isBag = (t: Cols, r: Value[]): boolean => t.num(r, 'class') === 1 && t.num(r, 'subclass') === 0 && t.num(r, 'ContainerSlots') > 0;
const INV_KIND: Record<number, ItemKind> = {
  2: 'amulet', 3: 'shoulders', 4: 'chest', 5: 'chest', 6: 'belt', 7: 'legs', 8: 'boots', 9: 'bracers', 10: 'gloves', 11: 'ring',
  12: 'trinket', 14: 'shield', 16: 'cloak', 19: 'chest', 20: 'chest', 23: 'offhand', 28: 'trinket',
};

/* ---------- the build ---------- */

/** A point known to lie in a zone, and how much its vote counts. */
interface Seed {
  map: number;
  x: number;
  y: number;
  zone: number;
  w: number;
}

/** Vote weight of each kind of anchor: graveyards and teleports are single, certain points. */
const ANCHOR_WEIGHT = { questMarkers: 1, graveyards: 6, teleports: 6, targets: 1 } as const;

interface Spawn {
  guid: number;
  map: number;
  x: number;
  y: number;
  /** Possible entries and their share of this spawn point. */
  entries: Array<[number, number]>;
  /** Expected share of the time this point is up (pools, spawn groups). */
  share: number;
  /** Its respawn timer, the mean of spawntimesecsmin and spawntimesecsmax (seconds). */
  respawn: number;
  /** The dump's own spawntimesecsmin and spawntimesecsmax (seconds): the world's spawn grid keeps both. */
  respawnRange: [number, number];
  /** The pool it limits it by (`pool:<pool_template entry>` or `group:<spawn group id>`), none when it is in none. */
  pool: string | null;
  /** Its own chance in that pool (the dump's member chance, percent), 0 when none or when it is in a spawn group. */
  poolChance: number;
  /** What the respawn does to a common monster's weight: 1 within cfg.refRespawnSec, less if slower (a rare counts fully). */
  damp: number;
  zone: number | null;
}

/**
 * The world from the dump's tables. `art`: the client's world map picture (tools/lib/world-art.ts), to lay the world map
 * out over it. Throws, with every reason, when the config or the dump can't make a world the game plays: a race of the
 * base without a start zone (or starting in a zone the dump has no monster for), no innkeeper's food and drink from level 1.
 */
export interface ImportClient {
  properties: ClientTable;
  enchantments: ClientTable;
  taxi: ClientTable;
  factions: ClientTable;
  /** Faction.csv: which factions have a reputation and the standing each race starts with (people.ts `stanceLookup`); absent: none has one. */
  reputations?: ClientTable;
  displays: ClientTable;
  displayExtras: ClientTable;
  /** DungeonEncounter.csv: the raids' bosses' Classic order (OrderIndex). */
  encounters?: ClientTable;
  /** The instances' real floors, placed with retail's UiMap tables (local/client/dungeon-maps/maps.json). */
  dungeonMaps?: MapsFile;
  /** Lock.csv: the skill a node asks. */
  locks: ClientTable;
  /** The gathering spells' cast times (SpellMisc → SpellCastTimes) and icons (SpellMisc → ManifestInterfaceData, the files under local/client/icons). */
  spellMisc: ClientTable;
  castTimes: ClientTable;
  manifest: ClientTable;
  hasIcon: (name: string) => boolean;
  /** DurabilityCosts.csv (by item level) and DurabilityQuality.csv (by quality): the Forge's price. */
  durabilityCosts: ClientTable;
  durabilityQuality: ClientTable;
  /** CharStartOutfit.csv: what each race × class × sex is created wearing. */
  startOutfit: ClientTable;
  /** SkillLineAbility.csv (which craft spell belongs to which skill line) and SpellFocusObject.csv (the stations' names). */
  skillAbilities?: ClientTable;
  /** CreatureFamily.csv and CreatureSpellData.csv: the hunter pet families and what each tameable beast knows (hunter-pets.ts). */
  creatureFamilies?: ClientTable;
  creatureSpellData?: ClientTable;
  spellFocus?: ClientTable;
  spells?: SpellClient & { effects: ClientTable; hasIcon: (name: string) => boolean };
  /** Talent.csv, TalentTab.csv and NumTalentsAtLevel.csv: the classes' talent trees (talents.ts). Absent, the world has none. */
  talentTables?: { talents: ClientTable; tabs: ClientTable; numTalents: ClientTable };
  /** The battlegrounds' client tables (pvp.ts). Absent, the world has no `pvp` section. */
  pvp?: PvpClient;
  /** The client's tables for where things are (places.ts): the zones' picture boxes and the area triggers' positions. Absent, the world has no positions. */
  places?: { uiMapAssignments: ClientTable; areaTriggers: ClientTable; areas: ClientTable; terrain: string };
  /** TaxiPathNode.csv: the transports' paths (transports.ts). Absent, the world has no transports. */
  transportPaths?: ClientTable;
  /** TaxiPath.csv: the flight lines (flights.ts, with TaxiNodes and TaxiPathNode). Absent, the world has no flights. */
  taxiPaths?: ClientTable;
}

/** What the build is told besides the dump: the written boss lists (index.ts reads the folder) and how strict the bosses' check is. */
export interface BuildOptions {
  /** Hears what the dungeon pass is given (the workshop's pack preview builds a dungeon of it on its own; it may throw to stop the build there). */
  onDungeonInput?: (input: DungeonInput) => void;
  /** The hand-edited dungeon and raid routes (tools/import-cmangos/routes.json). */
  routes?: RouteEntries;
  bossFiles?: readonly BossFile[];
  /** Report the bosses with no cast source and the lists' failures instead of failing the build. */
  lenientBosses?: boolean;
  /** The classes' hand tables for the talents the gate cannot classify (`tools/import-cmangos/talents/<class>.json`). */
  talentFiles?: ReadonlyArray<{ file: string; data: unknown }>;
  /** The racials' hand table (`tools/import-cmangos/racials.json`): what the talents' gate cannot place of a racial. */
  racialHand?: Record<string, RacialHandEntry | string>;
  /** Hears the hand-table entries the unclassified talents need (`--write-pending`), before the build fails. */
  onUnclassified?: (entries: Record<string, HandTable>, report: string) => void;
}

/**
 * The world, built until its quests are playable: a quest whose loot goal no row can drop (the rows' conditions name an item or a quest the
 * world doesn't have, which only the finished world shows: loot-conditions.ts) is handed to the next build as `blocked`, and the planner
 * leaves it out like any quest the game can't play (its reason in quests-excluded.txt, its chain by the planner's own rules). It stops when
 * a build has none left (and the items no row can drop are no source for a recipe or a turn-in either: `noDrop`); each round is a whole build (≈ 10 s), and the quests only ever go, so it ends.
 */
export function buildWorld(tables: Map<string, Table>, cfg: ImportConfig, configFrom = '', art: Rgba | null = null, client?: ImportClient, opts: BuildOptions = {}): { world: World; report: BuildReport } {
  const blocked = new Map<number, { why: string; quest: string; name: string; item: string }>();
  const noDrop = new Set<number>();
  for (let round = 1; ; round++) {
    const out = buildOnce(tables, cfg, configFrom, art, client, opts, new Map([...blocked].map(([q, b]) => [q, b.why])), noDrop);
    const cr = out.report.conditions;
    cr.rounds = round;
    cr.blocked = [...blocked.values()].map((b) => ({ quest: b.quest, name: b.name, item: b.item, why: b.why }));
    const fresh = cr.undroppable.filter((u) => !blocked.has(Number(u.quest.slice('quest:'.length))));
    const lost = cr.lost.map((l) => Number(l.id.slice('item:'.length))).filter((e) => !noDrop.has(e));
    if (!fresh.length && !lost.length) return out;
    if (round >= 8) throw new Error(`The quests and recipes whose items cannot drop are still changing after ${round} builds: ${[...fresh.map((u) => u.quest), ...lost.map((e) => `item:${e}`)].join(', ')}`);
    for (const u of fresh) {
      const cause = cr.why[u.item];
      blocked.set(Number(u.quest.slice('quest:'.length)), { quest: u.quest, name: u.name, item: u.item, why: `its item can't drop: ${cause ?? "no row of its monsters' or objects' tables is left"}` });
    }
    for (const e of lost) noDrop.add(e);
  }
}

function buildOnce(tables: Map<string, Table>, cfg: ImportConfig, configFrom: string, art: Rgba | null, client: ImportClient | undefined, opts: BuildOptions, blocked: ReadonlyMap<number, string>, noDrop: ReadonlySet<number>): { world: World; report: BuildReport } {
  // Every race of the base starts in a zone of the config (whether the world keeps that zone is checked once it is built).
  const races = BASE.races.map((r) => r.id);
  const misstart = [
    ...races.filter((r) => cfg.raceStart?.[r] === undefined).map((r) => `raceStart: no start zone for the race "${r}" (every race of base.json needs one)`),
    ...Object.keys(cfg.raceStart ?? {}).filter((r) => !races.includes(r)).map((r) => `raceStart.${r}: no such race in base.json (${races.join(', ')})`),
    ...Object.entries(cfg.raceStart ?? {}).filter(([, z]) => !cfg.zones.some((c) => c.id === z)).map(([r, z]) => `raceStart.${r}: zone ${z} is not one of the config's zones`),
  ];
  if (misstart.length) throw new Error(misstart.join('\n'));
  const T = (name: string) => new Cols(tables.get(name));
  const report: BuildReport = {
    config: configFrom,
    zones: [],
    labeled: { creatureZone: 0, neighbours: 0, unlabeled: 0 },
    nodes: { labeled: { pools: 0, neighbours: 0, unlabeled: 0 }, templates: 0, spawns: 0 },
    innkeepers: 0,
    anchors: { questMarkers: 0, graveyards: 0, teleports: 0, targets: 0, farTargets: 0 },
    excluded: {},
    skipped: {},
    items: { total: 0, randomSuffix: 0, legendary: 0, withEffects: 0, effectLines: 0, unmappedAuras: {}, durable: 0, procMissing: [] },
    tables: 0,
    conditions: emptyConditions(),
    missingZones: [],
    friendlyFactions: [],
    dungeons: { wings: [], empty: [], skipped: [], tables: 0, items: 0, spawns: 0 },
    sets: { total: 0, kept: [] },
    unplacedQuests: [],
  };
  const skip = (why: string, n = 1) => (report.skipped[why] = (report.skipped[why] ?? 0) + n);
  const zoneCfg = new Map(cfg.zones.map((z) => [z.id, z]));
  const maps = new Set(cfg.zones.map((z) => z.map));
  // Instance maps: their spawns make dungeons, apart from the zones (they never vote for a zone).
  const instMaps = new Set((cfg.dungeons ?? []).map((d) => d.map).filter((m) => !maps.has(m)));
  const packClasses = Object.values(cfg.classes);

  /* --- locales --- */
  const loc = (t: Cols, key: string, col: string): Map<number, string> => {
    const out = new Map<number, string>();
    if (!cfg.locale) return out;
    const c = `${col}_loc${cfg.locale}`;
    if (!t.has(c)) return out;
    for (const r of t.rows) {
      const s = t.str(r, c).trim();
      if (s) out.set(t.num(r, key), s);
    }
    return out;
  };
  const creatureNames = loc(T('locales_creature'), 'entry', 'name');
  const itemNames = loc(T('locales_item'), 'entry', 'name');
  const questTitles = loc(T('locales_quest'), 'entry', 'Title');
  const questTexts = { details: loc(T('locales_quest'), 'entry', 'Details'), objectives: loc(T('locales_quest'), 'entry', 'Objectives'), reward: loc(T('locales_quest'), 'entry', 'OfferRewardText') };
  const objectNames = loc(T('locales_gameobject'), 'entry', 'name');

  /* --- creature templates: who is a monster to fight --- */
  const ct = T('creature_template');
  // The client's CreatureDisplayInfo id of a template: its first non-zero ModelId (0 when it has none).
  const displayOf = (r: Value[]): number => [1, 2, 3, 4].map((i) => ct.num(r, `ModelId${i}`)).find((d) => d > 0) ?? 0;
  // The looks of a template: its models and its weapons (creature_equip_template through EquipmentTemplateId; the per-spawn creature.equipment_id is left out).
  const equips = equipsOf(T('creature_equip_template'));
  const looksOf = (r: Value[]) => lookFields(r, equips, ct, cfg.invisibleDisplays ?? []);
  const templates = new Map<number, Value[]>();
  for (const r of ct.rows) templates.set(ct.num(r, 'Entry'), r);
  // The client's faction and display tables: a creature's race and sex (null without them).
  const lookups = client ? peopleLookups(client.factions, client.displays, client.displayExtras) : null;
  // Who a faction's creatures attack on sight and whether they answer a call for help (null without the client's tables).
  const stanceOf = client ? stanceLookup(client.factions, client.reputations) : null;
  // The dump can't tell friend from foe (that is in the client's faction tables), so: a faction is friendly when
  // service NPCs (vendors, quest givers, trainers… anything but plain gossip) are a real share of it. Monster
  // factions also have a few scripted quest NPCs, hence the thresholds.
  const service = new Map<number, number>();
  const looting = new Map<number, number>();
  for (const r of ct.rows) {
    const f = ct.num(r, 'Faction');
    if (ct.num(r, 'NpcFlags') & ~1) service.set(f, (service.get(f) ?? 0) + 1);
    else if (ct.num(r, 'LootId') || ct.num(r, 'MaxLootGold')) looting.set(f, (looting.get(f) ?? 0) + 1);
  }
  const excludeFactions = new Set(cfg.excludeFactions);
  for (const [f, n] of service) if (n >= 3 && n >= 0.5 * (looting.get(f) ?? 0) && !cfg.keepFactions.includes(f)) excludeFactions.add(f);
  report.friendlyFactions = [...excludeFactions].sort((a, b) => a - b);
  const why = (entry: number): string | null => {
    const r = templates.get(entry);
    if (!r) return 'no template';
    if (cfg.include.includes(entry)) return null;
    if (cfg.exclude.includes(entry)) return 'excluded by config';
    if (ct.num(r, 'NpcFlags')) return 'NPC (vendor, quest giver, trainer…)';
    if ([8, 11, 12, 13].includes(ct.num(r, 'CreatureType'))) return 'critter or totem';
    if (ct.num(r, 'UnitFlags') & cfg.unitFlagsExclude) return 'not attackable';
    if (ct.num(r, 'ExtraFlags') & cfg.extraFlagsExclude) return 'invisible or gives no XP';
    if (excludeFactions.has(ct.num(r, 'Faction'))) return 'friendly faction';
    if (RANKS[ct.num(r, 'Rank')] === null) return 'world boss';
    if (!ct.num(r, 'LootId') && !ct.num(r, 'MaxLootGold')) return 'no loot';
    return null;
  };
  const hostile = new Map<number, string | null>();
  const isHostile = (e: number) => {
    if (!hostile.has(e)) {
      const w = why(e);
      hostile.set(e, w);
      if (w) report.excluded[w] = (report.excluded[w] ?? 0) + 1;
    }
    return hostile.get(e) === null;
  };

  /* --- spawn points: entries, pools, spawn groups, respawn (creatures, then the resource nodes' objects) --- */
  const cr = T('creature');
  const go = T('gameobject');
  /** Spawn points an event brings (a holiday, a world event) and no one else: left out. */
  const eventOnlyOf = (table: string): Set<number> => {
    const t = T(table);
    const out = new Set<number>();
    for (const r of t.rows) if (t.num(r, 'event') > 0) out.add(t.num(r, 'guid'));
    return out;
  };
  const eventOnly = eventOnlyOf('game_event_creature');
  const goEventOnly = eventOnlyOf('game_event_gameobject');
  /** The entries of the spawn points with no fixed one (`id` 0). */
  const entriesOf = (table: string): Map<number, number[]> => {
    const t = T(table);
    const out = new Map<number, number[]>();
    for (const r of t.rows) pushTo(out, t.num(r, 'guid'), t.num(r, 'entry'));
    return out;
  };
  const spawnEntries = entriesOf('creature_spawn_entry');
  const goSpawnEntries = entriesOf('gameobject_spawn_entry');

  // Spawn groups: how many of the group's points are up, and the entries of points with no fixed entry.
  const sg = T('spawn_group');
  const sgs = T('spawn_group_spawn');
  const sge = T('spawn_group_entry');
  const groupMax = new Map<number, number>();
  for (const r of sg.rows) groupMax.set(sg.num(r, 'Id'), sg.num(r, 'MaxCount'));
  const groupOf = new Map<number, { id: number; chance: number }>();
  const groupSize = new Map<number, number>();
  for (const r of sgs.rows) {
    const id = sgs.num(r, 'Id');
    groupOf.set(sgs.num(r, 'Guid'), { id, chance: sgs.num(r, 'Chance') });
    groupSize.set(id, (groupSize.get(id) ?? 0) + 1);
  }
  const groupEntries = new Map<number, Array<[number, number]>>();
  for (const r of sge.rows) pushTo(groupEntries, sge.num(r, 'Id'), [sge.num(r, 'Entry'), sge.num(r, 'Chance')]);

  // Pools: members (spawn points, all spawns of a template, child pools) and how many are up at once. The creatures' pools
  // and the objects' share their mother pools (pool_template, pool_pool), so every member is counted before any share is.
  type PoolOf = { ofGuid: Map<number, { pool: number; chance: number }>; ofEntry: Map<number, { pool: number; chance: number }> };
  const poolsOf = (byGuid: Cols, byTemplate: Cols): PoolOf => {
    const ofGuid = new Map<number, { pool: number; chance: number }>();
    for (const r of byGuid.rows) ofGuid.set(byGuid.num(r, 'guid'), { pool: byGuid.num(r, 'pool_entry'), chance: byGuid.num(r, 'chance') });
    const ofEntry = new Map<number, { pool: number; chance: number }>();
    for (const r of byTemplate.rows) ofEntry.set(byTemplate.num(r, 'id'), { pool: byTemplate.num(r, 'pool_entry'), chance: byTemplate.num(r, 'chance') });
    return { ofGuid, ofEntry };
  };
  const creaturePools = poolsOf(T('pool_creature'), T('pool_creature_template'));
  const objectPools = poolsOf(T('pool_gameobject'), T('pool_gameobject_template'));
  const pt = T('pool_template');
  const pp = T('pool_pool');
  const poolMax = new Map<number, number>();
  for (const r of pt.rows) poolMax.set(pt.num(r, 'entry'), pt.num(r, 'max_limit'));
  const poolParent = new Map<number, { pool: number; chance: number }>();
  for (const r of pp.rows) poolParent.set(pp.num(r, 'pool_id'), { pool: pp.num(r, 'mother_pool'), chance: pp.num(r, 'chance') });
  const members = new Map<number, number[]>(); // pool → member chances
  const addMember = (pool: number, chance: number) => pushTo(members, pool, chance);
  for (const [pools, spawnRows] of [[creaturePools, cr], [objectPools, go]] as const) {
    for (const { pool, chance } of pools.ofGuid.values()) addMember(pool, chance);
    const entryCount = new Map<number, number>();
    for (const r of spawnRows.rows) {
      const e = spawnRows.num(r, 'id');
      if (e) entryCount.set(e, (entryCount.get(e) ?? 0) + 1);
    }
    for (const [entry, { pool, chance }] of pools.ofEntry) for (let k = 0; k < (entryCount.get(entry) ?? 0); k++) addMember(pool, chance);
  }
  for (const { pool, chance } of poolParent.values()) addMember(pool, chance);

  /** Chance a member of `pool` is up: explicit chances share one slot, the rest share what is left. */
  const memberShare = (pool: number, chance: number, depth = 0): number => {
    const m = members.get(pool) ?? [chance];
    const explicit = m.filter((c) => c > 0);
    const even = m.length - explicit.length;
    const limit = (poolMax.get(pool) ?? 0) > 0 ? Math.min(poolMax.get(pool)!, m.length) : m.length;
    const sumExplicit = Math.min(1, explicit.reduce((s, c) => s + c, 0) / 100);
    const own = chance > 0 ? chance / 100 : even ? Math.min(1, Math.max(0, limit - sumExplicit) / even) : 0;
    const parent = poolParent.get(pool);
    return parent && depth < 8 ? own * memberShare(parent.pool, parent.chance, depth + 1) : own;
  };

  /* --- the resource nodes: the gameobject templates of type 3 (chests) whose lock is a mining or herbalism skill lock --- */
  const got = T('gameobject_template');
  const gatherLock = lockBook(client?.locks, cfg.professions);
  /** A node's template, read once: what a spawn of its entry is. */
  interface NodeTemplate {
    entry: number;
    name: string;
    prof: 'mining' | 'herbalism';
    display: number;
    size: number;
    skill: number;
    lock: number;
    loot: number;
    uses: [number, number];
  }
  const nodeTemplates = new Map<number, NodeTemplate>();
  // A herbalism-locked object whose table gives quest items only (Gloom Weed, a Beached Sea Creature) is a quest's, not a resource node.
  const gobLoot = T('gameobject_loot_template');
  const everyoneGets = new Set<number>();
  for (const r of gobLoot.rows) if (gobLoot.num(r, 'ChanceOrQuestChance') >= 0) everyoneGets.add(gobLoot.num(r, 'entry'));
  for (const r of got.rows) {
    if (got.num(r, 'type') !== 3) continue;
    const lock = gatherLock.get(got.num(r, 'data0'));
    if (!lock) continue;
    const entry = got.num(r, 'entry');
    const loot = got.num(r, 'data1');
    const display = got.num(r, 'displayId');
    if (loot <= 0 || display <= 0) {
      skip('nodes without a loot table or a model (displayId 0), left out');
      continue;
    }
    if (!everyoneGets.has(loot)) {
      skip('skill-locked objects whose table gives quest items only (quest objects, not nodes), left out');
      continue;
    }
    // data4 / data5: how many times it can be opened (a chest of 0 is opened once).
    const lo = Math.max(1, got.num(r, 'data4'));
    nodeTemplates.set(entry, {
      entry,
      name: (objectNames.get(entry) ?? got.str(r, 'name')).trim(),
      prof: lock.prof,
      display,
      size: got.num(r, 'size') > 0 ? got.num(r, 'size') : 1,
      skill: lock.skill,
      lock: got.num(r, 'data0'),
      loot,
      uses: [lo, Math.max(lo, got.num(r, 'data5'))],
    });
  }

  report.nodes.templates = nodeTemplates.size;
  const spawns: Spawn[] = [];
  /** The nodes' spawn points (the objects whose entry is a node template). */
  const nodeSpawns: Spawn[] = [];
  /** Spawn points on the instance maps: their likeliest creature and the share of the time they are up (no respawn damping). */
  const instSpawns: InstSpawn[] = [];
  /**
   * The spawn points of a table (`creature` or `gameobject`): their entries (a fixed one, the table of entries, a creature
   * spawn group's), the share of the time each is up (pools, spawn groups) and its respawn damping. Event-only points are
   * left out; creatures on an instance map go to the dungeons' list. `keep` picks the points an object table keeps.
   */
  const readSpawns = (t: Cols, kind: 'creature' | 'object', fixed: Map<number, number[]>, off: Set<number>, pools: PoolOf, out: Spawn[], keep: (entries: Array<[number, number]>) => boolean = () => true): void => {
    const creature = kind === 'creature';
    for (const r of t.rows) {
      const guid = t.num(r, 'guid');
      const map = t.num(r, 'map');
      const inst = creature && instMaps.has(map);
      if ((!maps.has(map) && !inst) || off.has(guid)) continue;
      let entries: Array<[number, number]>;
      const id = t.num(r, 'id');
      const group = creature ? groupOf.get(guid) : undefined;
      if (id) entries = [[id, 1]];
      else if (fixed.has(guid)) entries = fixed.get(guid)!.map((e, _, all) => [e, 1 / all.length]);
      else if (group && groupEntries.has(group.id)) {
        const list = groupEntries.get(group.id)!;
        const total = list.reduce((s, [, c]) => s + c, 0);
        entries = list.map(([e, c]) => [e, total > 0 ? c / total : 1 / list.length]);
      } else {
        if (creature && !inst) skip('spawn point with no entry');
        continue;
      }
      if (!keep(entries)) continue;
      let share = 1;
      const inPool = pools.ofGuid.get(guid) ?? (id ? pools.ofEntry.get(id) : undefined);
      if (inPool) share *= memberShare(inPool.pool, inPool.chance);
      if (group) {
        const max = groupMax.get(group.id) ?? 0;
        const size = groupSize.get(group.id) ?? 1;
        share *= (max > 0 ? Math.min(1, max / size) : 1) * (group.chance > 0 ? group.chance / 100 : 1);
      }
      if (inst) {
        const [entry] = [...entries].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
        instSpawns.push({ guid, map, x: t.num(r, 'position_x'), y: t.num(r, 'position_y'), z: t.num(r, 'position_z'), entry, share, ...(t.has('MovementType') ? { move: t.num(r, 'MovementType') } : {}) });
        continue;
      }
      const lo = t.has('spawntimesecsmin') ? t.num(r, 'spawntimesecsmin') : t.num(r, 'spawntimesecs');
      const hi = t.has('spawntimesecsmax') ? t.num(r, 'spawntimesecsmax') : lo;
      const respawn = (lo + hi) / 2;
      if (inPool && group) skip('spawn point in a pool and in a spawn group: the pool is kept');
      const pool = inPool ? `pool:${inPool.pool}` : group ? `group:${group.id}` : null;
      const damp = respawn > 0 ? Math.min(1, cfg.refRespawnSec / respawn) : 1;
      out.push({ guid, map, x: t.num(r, 'position_x'), y: t.num(r, 'position_y'), entries, share, respawn, respawnRange: [lo, hi], pool, poolChance: inPool ? inPool.chance : 0, damp, zone: null });
    }
  };
  readSpawns(cr, 'creature', spawnEntries, eventOnly, creaturePools, spawns);
  readSpawns(go, 'object', goSpawnEntries, goEventOnly, objectPools, nodeSpawns, (entries) => entries.some(([e]) => nodeTemplates.has(e)));

  /* --- zones: creature_zone, else anchors and neighbours (the nodes always: the dump has no zone table for objects) --- */
  const cz = T('creature_zone');
  const zoneOfGuid = new Map<number, number>();
  for (const r of cz.rows) zoneOfGuid.set(cz.num(r, 'Guid'), cz.num(r, 'ZoneId'));
  let seedsMemo: Seed[] | undefined;
  const seeds = (): Seed[] => (seedsMemo ??= anchors());
  if (zoneOfGuid.size) {
    for (const s of spawns) {
      const z = zoneOfGuid.get(s.guid);
      if (z !== undefined && zoneCfg.get(z)?.map === s.map) {
        s.zone = z;
        report.labeled.creatureZone++;
      }
    }
  } else {
    // A spawn's level, for the vote: the mean of its possible creatures' level ranges.
    const levelOf = (s: Spawn): number | null => {
      let sum = 0;
      let n = 0;
      for (const [entry, share] of s.entries) {
        const t = templates.get(entry);
        if (!t) continue;
        sum += share * ((ct.num(t, 'MinLevel') + ct.num(t, 'MaxLevel')) / 2);
        n += share;
      }
      return n ? sum / n : null;
    };
    labelByNeighbours(spawns, seeds(), cfg, report.labeled, levelOf);
  }
  // A node's pool names its zone ("Mineral nodes - Westfall - multinodes subzone 5", "Mithril Deposit - Searing Gorge - …"):
  // Classic's own label, read before any guess from the anchors. A node in no pool (or a pool naming no zone of the
  // spawn's map) falls back to the vote below, which has no level to weigh and only the anchors' distance.
  {
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
    // Longest names first ("Swamp of Sorrow" is the label the dump writes for "Swamp of Sorrows").
    const names = cfg.zones
      .filter((z) => z.name?.trim())
      .flatMap((z) => [[norm(z.name!), z] as const, ...(z.name!.endsWith('s') ? [[norm(z.name!.slice(0, -1)), z] as const] : [])])
      .sort((a, b) => b[0].length - a[0].length);
    const zoneIn = (text: string, map: number): number | null => {
      const t = norm(text);
      for (const [n, z] of names) if (z.map === map && t.includes(n)) return z.id;
      return null;
    };
    const poolText = new Map<number, string>();
    for (const r of pt.rows) poolText.set(pt.num(r, 'entry'), pt.str(r, 'description'));
    const guidText = new Map<number, { text: string; pool: number }>();
    const pg = T('pool_gameobject');
    for (const r of pg.rows) guidText.set(pg.num(r, 'guid'), { text: pg.str(r, 'description'), pool: pg.num(r, 'pool_entry') });
    for (const s of nodeSpawns) {
      const at = guidText.get(s.guid);
      if (!at) continue;
      let zone = zoneIn(at.text, s.map);
      for (let pool: number | undefined = at.pool, depth = 0; zone === null && pool !== undefined && depth < 8; depth++) {
        zone = zoneIn(poolText.get(pool) ?? '', s.map);
        pool = poolParent.get(pool)?.pool;
      }
      if (zone !== null) {
        s.zone = zone;
        report.nodes.labeled.pools++;
      }
    }
  }
  // A node has no level: it votes by the anchors alone.
  report.nodes.spawns = nodeSpawns.length;
  labelByNeighbours(nodeSpawns, nodeSpawns.length ? seeds() : [], cfg, report.nodes.labeled, () => null);

  /**
   * Points known to lie in a zone, for labeling without creature_zone:
   * - quest map markers (quest_poi_points). Their area is a world-map id: each one goes to the zone whose
   *   quests use it most, since most quests have their objectives in their own zone;
   * - graveyards serving a single zone;
   * - teleport points named after a zone;
   * - spawns of creatures that only one zone's quests mention (targets, givers, enders), when near one of the
   *   above for that zone: a quest given in town may send you to the other side of the world.
   */
  function anchors(): Seed[] {
    const seeds: Seed[] = [];
    const strong = new Map<number, Seed[]>();
    const add = (p: Omit<Seed, 'w'>, kind: keyof typeof ANCHOR_WEIGHT) => {
      const s = { ...p, w: ANCHOR_WEIGHT[kind] };
      seeds.push(s);
      report.anchors[kind]++;
      if (kind !== 'targets') pushTo(strong, s.zone, s);
    };
    const inZoneMap = (zone: number | undefined, map: number): zone is number => zone !== undefined && zoneCfg.get(zone)?.map === map;
    const qt = T('quest_template');
    const questZone = new Map<number, number>();
    for (const r of qt.rows) {
      const zone = qt.num(r, 'ZoneOrSort');
      if (zone > 0 && zoneCfg.has(zone)) questZone.set(qt.num(r, 'entry'), zone);
    }
    // Quest map markers: learn world-map area → zone, then place every marker point.
    const poi = T('quest_poi');
    const areaVotes = new Map<number, Map<number, number>>();
    for (const r of poi.rows) {
      const zone = questZone.get(poi.num(r, 'questId'));
      if (zone === undefined) continue;
      const v = areaVotes.get(poi.num(r, 'mapAreaId')) ?? new Map<number, number>();
      v.set(zone, (v.get(zone) ?? 0) + 1);
      areaVotes.set(poi.num(r, 'mapAreaId'), v);
    }
    const areaZone = new Map<number, number>();
    for (const [area, v] of areaVotes) {
      const [[zone, n]] = [...v].sort((a, b) => b[1] - a[1]);
      const total = [...v.values()].reduce((s, x) => s + x, 0);
      if (n / total >= 0.5) areaZone.set(area, zone);
    }
    const poiZone = new Map<string, { zone: number; map: number }>();
    for (const r of poi.rows) {
      const zone = areaZone.get(poi.num(r, 'mapAreaId'));
      const map = poi.num(r, 'mapId');
      if (inZoneMap(zone, map)) poiZone.set(`${poi.num(r, 'questId')}:${poi.num(r, 'poiId')}`, { zone, map });
    }
    const pts = T('quest_poi_points');
    for (const r of pts.rows) {
      const at = poiZone.get(`${pts.num(r, 'questId')}:${pts.num(r, 'poiId')}`);
      if (at) add({ map: at.map, x: pts.num(r, 'x'), y: pts.num(r, 'y'), zone: at.zone }, 'questMarkers');
    }
    // Graveyards that serve one zone only.
    const gz = T('game_graveyard_zone');
    const served = new Map<number, Set<number>>();
    for (const r of gz.rows) {
      const zone = gz.num(r, 'ghost_loc');
      if (!zoneCfg.has(zone)) continue;
      const s = served.get(gz.num(r, 'id')) ?? new Set<number>();
      s.add(zone);
      served.set(gz.num(r, 'id'), s);
    }
    const wsl = T('world_safe_locs');
    for (const r of wsl.rows) {
      const zones = served.get(wsl.num(r, 'id'));
      const zone = zones?.size === 1 ? [...zones][0] : undefined;
      if (inZoneMap(zone, wsl.num(r, 'map'))) add({ map: wsl.num(r, 'map'), x: wsl.num(r, 'x'), y: wsl.num(r, 'y'), zone }, 'graveyards');
    }
    // Teleport points named after a zone ("DeadwindPass" for "Deadwind Pass").
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
    const zoneByName = new Map(cfg.zones.filter((z) => z.name?.trim()).map((z) => [norm(z.name!), z.id]));
    const tele = T('game_tele');
    for (const r of tele.rows) {
      const zone = zoneByName.get(norm(tele.str(r, 'name')));
      if (inZoneMap(zone, tele.num(r, 'map'))) add({ map: tele.num(r, 'map'), x: tele.num(r, 'position_x'), y: tele.num(r, 'position_y'), zone }, 'teleports');
    }
    // Quest creatures, checked against the zone's other anchors.
    const votes = new Map<number, Map<number, number>>();
    const vote = (entry: number, zone: number | undefined) => {
      if (zone === undefined || entry <= 0) return;
      const v = votes.get(entry) ?? new Map<number, number>();
      v.set(zone, (v.get(zone) ?? 0) + 1);
      votes.set(entry, v);
    };
    for (const r of qt.rows) for (let k = 1; k <= 4; k++) vote(qt.num(r, `ReqCreatureOrGOId${k}`), questZone.get(qt.num(r, 'entry')));
    for (const name of ['creature_questrelation', 'creature_involvedrelation']) {
      const rel = T(name);
      for (const r of rel.rows) vote(rel.num(r, 'id'), questZone.get(rel.num(r, 'quest')));
    }
    const only = new Map<number, number>();
    for (const [entry, v] of votes) if (v.size === 1) only.set(entry, [...v.keys()][0]);
    const near = (s: Spawn, zone: number) => {
      const list = strong.get(zone);
      return !list || list.some((a) => a.map === s.map && Math.hypot(a.x - s.x, a.y - s.y) <= cfg.label.anchorReach);
    };
    for (const s of spawns) {
      for (const [entry] of s.entries) {
        const zone = only.get(entry);
        if (!inZoneMap(zone, s.map)) continue;
        if (near(s, zone)) add({ map: s.map, x: s.x, y: s.y, zone }, 'targets');
        else report.anchors.farTargets++;
        break;
      }
    }
    return seeds;
  }

  /* --- monsters per zone --- */
  const isRareEntry = (entry: number): boolean => {
    const rank = RANKS[ct.num(templates.get(entry)!, 'Rank')];
    return rank === 'rare' || rank === 'rareElite';
  };
  /**
   * A stray: a creature whose levels lie more than cfg.strayGap beyond the zone's band (a level-60 dragonspawn labeled
   * to a 20-30 zone, a level-7 hound in the Plaguelands: spawns the anchors snatched from an edge, an instance's
   * outdoor side, the Emerald Dream). It stays out of the zone's monsters; as a quest's target it is still read from
   * anyPerZone, since a quest asks for it where Classic puts it. Counted once per zone and creature.
   */
  const strayCache = new Map<string, boolean>();
  const strayOf = (zone: number, entry: number): boolean => {
    if (cfg.strayGap === undefined) return false;
    const key = `${zone}:${entry}`;
    let stray = strayCache.get(key);
    if (stray === undefined) {
      const zc = zoneCfg.get(zone)!;
      const t = templates.get(entry)!;
      const gap = Math.max(zc.minLevel - ct.num(t, 'MaxLevel'), ct.num(t, 'MinLevel') - zc.maxLevel, 0);
      stray = gap > cfg.strayGap && !cfg.include.includes(entry);
      strayCache.set(key, stray);
      if (stray) skip("monsters beyond strayGap levels from their zone's band (per zone), left out of its monsters");
    }
    return stray;
  };
  // `respawn` sums each point's timer × its share, for the mean.
  const perZone = new Map<number, Map<number, { points: number; weight: number; respawn: number }>>();
  /** The same for every creature spawned in the zone, hostile or not (the quests' targets and droppers that are not among its monsters). */
  const anyPerZone = new Map<number, Map<number, { points: number; weight: number; respawn: number }>>();
  const spawnCount = new Map<number, number>();
  for (const s of spawns) {
    if (s.zone === null) continue;
    spawnCount.set(s.zone, (spawnCount.get(s.zone) ?? 0) + 1);
    for (const [entry, share] of s.entries) {
      if (templates.has(entry)) {
        const a = anyPerZone.get(s.zone) ?? new Map();
        const m = a.get(entry) ?? { points: 0, weight: 0, respawn: 0 };
        m.points += share;
        m.weight += share * s.share * (isRareEntry(entry) ? 1 : s.damp);
        m.respawn += share * s.respawn;
        a.set(entry, m);
        anyPerZone.set(s.zone, a);
      }
      if (!isHostile(entry)) continue;
      if (strayOf(s.zone, entry)) continue;
      const z = perZone.get(s.zone) ?? new Map();
      const m = z.get(entry) ?? { points: 0, weight: 0, respawn: 0 };
      m.points += share;
      // A rare's point counts fully while it is up: the sim keeps the rare away for its respawn once killed (MobDef.respawn).
      // A common monster's is damped by its respawn, as the server's would be farmed.
      m.weight += share * s.share * (isRareEntry(entry) ? 1 : s.damp);
      m.respawn += share * s.respawn;
      z.set(entry, m);
      perZone.set(s.zone, z);
    }
  }

  /** The nodes per zone, merged by (name, display, lock, loot, uses): the spawn points they cover and their weight (share × pools × respawn damping). */
  const nodesPer = new Map<number, Map<string, { tpl: NodeTemplate; entries: number[]; points: number; weight: number }>>();
  for (const s of nodeSpawns) {
    if (s.zone === null) continue;
    for (const [entry, share] of s.entries) {
      const tpl = nodeTemplates.get(entry);
      if (!tpl) continue;
      const key = [tpl.name, tpl.display, tpl.lock, tpl.loot, tpl.uses.join('-')].join('|');
      const z = nodesPer.get(s.zone) ?? new Map();
      const m = z.get(key) ?? { tpl, entries: [], points: 0, weight: 0 };
      if (!m.entries.includes(entry)) m.entries.push(entry);
      if (entry < m.tpl.entry) m.tpl = tpl;
      m.points += share;
      m.weight += share * s.share * s.damp;
      z.set(key, m);
      nodesPer.set(s.zone, z);
    }
  }

  const usedLoot = new Set<number>();
  /** The nodes' loot entries (gameobject_loot_template) and the skinnable monsters' (skinning_loot_template) the zones keep. */
  const usedNodeLoot = new Set<number>();
  const usedSkin = new Set<number>();
  // The treasure chests (chests.ts, #545): their loot tables come with the nodes' (`gobject:`), the ones of the templates with a spawn point on the kept maps.
  const allItems = T('item_template');
  const ofQuest = new Set(allItems.rows.filter((r) => allItems.num(r, 'class') === 12 || allItems.num(r, 'startquest') > 0).map((r) => allItems.num(r, 'entry')));
  const chestTpl = client ? chestTemplates(got, gobLoot, client.locks, (e) => objectNames.get(e) ?? '', (e) => ofQuest.has(e), skip) : new Map<number, ChestTemplate>();
  {
    const chestSpawns: Spawn[] = [];
    readSpawns(go, 'object', goSpawnEntries, goEventOnly, objectPools, chestSpawns, (entries) => entries.some(([e]) => chestTpl.has(e)));
    for (const s of chestSpawns) for (const [e] of s.entries) if (chestTpl.has(e)) usedNodeLoot.add(chestTpl.get(e)!.loot);
  }
  const zoneName = (z: ZoneConfig) => (z.name?.trim() ? z.name.trim() : `Zone ${z.id}`);
  const zones: ZoneDef[] = [];
  /** Each node of the world → every template entry merged into it (places.ts writes where it grows). */
  const nodeEntries = new Map<string, number[]>();
  const qt = T('quest_template');
  /** A quest's zone: its ZoneOrSort, or the zone the config's questZones puts that subzone in (a starting valley's). */
  const questZoneOf = (r: Value[]): number => {
    const z = qt.num(r, 'ZoneOrSort');
    return cfg.questZones?.[String(z)] ?? z;
  };
  /** How many of the game's classes a RequiredClasses mask leaves out (0 for no mask). */
  const classesOut = (mask: number): number => (mask ? Object.keys(cfg.classes).filter((n) => !(mask & (1 << (Number(n) - 1)))).length : 0);
  /**
   * Class and profession quests: left out of the zones' lists. A quest every class but one gets is the zone's own, kept for every class: the one class has its own version among the class quests left out
   * (Durotar's Vile Familiars, 792, the Warlock's from his trainer), and without it the quest it opens (Burning Blade Medallion) was offered at level 1 with nothing before it.
   */
  const ownQuest = (r: Value[]) => classesOut(qt.num(r, 'RequiredClasses')) <= 1 && !qt.num(r, 'RequiredSkill');
  const it = T('item_template');
  const itemRows = new Map<number, Value[]>();
  for (const r of it.rows) itemRows.set(it.num(r, 'entry'), r);
  /** The gear the quests give (given or to choose), imported with the loot tables' items. */
  const questItems = new Set<number>();
  /** A quest reward's item: gear (a weapon or armor with a slot on the doll), a general bag, food or drink, or why it is left out. */
  const rewardKind = (id: number): 'gear' | 'bag' | MealKind | { why: string } => {
    const row = itemRows.get(id);
    if (!row) return { why: 'missing from item_template' };
    const cls = it.num(row, 'class');
    if ((cls === 2 || cls === 4) && INV_SLOT[it.num(row, 'InventoryType')]) return 'gear';
    if (isBag(it, row)) return 'bag';
    const supply = cls === 0 ? SUPPLY_CATEGORY[it.num(row, 'spellcategory_1')] : undefined;
    return supply ?? { why: LEFT_OUT[cls] ?? `item class ${cls}` };
  };
  /**
   * A quest's reward, Classic's own: the gear and the general bags given (RewItemId1-4) and to choose one of (RewChoiceItemId1-6; a
   * lone piece to choose is given; the tallies count a bag with the gear), the food and drink given (with their counts) or, when no gear is among the choices, the
   * food to choose (else the drink). Everything else is left out and tallied; `{}` when nothing is left.
   */
  const rewardOf = (r: Value[], tally: QuestTally): QuestReward => {
    const out: QuestReward = {};
    const drop = (why: string) => (tally.dropped[why] = (tally.dropped[why] ?? 0) + 1);
    const supply = (kind: MealKind, n: number) => (out[kind] = (out[kind] ?? 0) + Math.max(1, n));
    const given: string[] = [];
    for (let k = 1; k <= 4; k++) {
      const id = qt.num(r, `RewItemId${k}`);
      if (id <= 0) continue;
      const c = rewardKind(id);
      if (c === 'gear' || c === 'bag') {
        if (!given.includes(`item:${id}`)) given.push(`item:${id}`);
        questItems.add(id);
      } else if (typeof c === 'string') supply(c, qt.num(r, `RewItemCount${k}`));
      else drop(c.why);
    }
    const choices: string[] = [];
    const offered: Array<[MealKind, number]> = [];
    for (let k = 1; k <= 6; k++) {
      const id = qt.num(r, `RewChoiceItemId${k}`);
      if (id <= 0) continue;
      const c = rewardKind(id);
      if (c === 'gear' || c === 'bag') {
        if (!choices.includes(`item:${id}`) && !given.includes(`item:${id}`)) choices.push(`item:${id}`);
        questItems.add(id);
      } else if (typeof c === 'string') offered.push([c, qt.num(r, `RewChoiceItemCount${k}`)]);
      else drop(c.why);
    }
    // Food or drink to choose counts only when no gear (or bag) is offered beside it (the hero takes the item).
    if (offered.length && !choices.length) {
      const [kind, n] = offered.find(([s]) => s === 'food') ?? offered[0];
      supply(kind, n);
    } else for (let k = 0; k < offered.length; k++) drop('food or drink offered beside gear');
    if (choices.length === 1) given.push(choices.pop()!);
    if (given.length) out.items = given;
    if (choices.length) out.choices = choices;
    if (out.items || out.choices) tally.gear++;
    if (out.choices) tally.choice++;
    if (out.food || out.drink) tally.supplies++;
    return out;
  };
  /**
   * A repeatable quest (SpecialFlags 1) that gives gear (or a bag): Classic's token exchanges (the Argent Dawn's armaments for
   * Naxxramas' insignia, the Cenarion Circle's battlegear, the arena's trinket), items the sim never hands the hero.
   */
  const exchange = (r: Value[]): boolean =>
    (qt.num(r, 'SpecialFlags') & 1) !== 0 &&
    [...[1, 2, 3, 4].map((k) => qt.num(r, `RewItemId${k}`)), ...[1, 2, 3, 4, 5, 6].map((k) => qt.num(r, `RewChoiceItemId${k}`))].some((id) => id > 0 && ['gear', 'bag'].includes(rewardKind(id) as string));
  /** Classic's texts of a quest (in the config's locale when it has them), CRLF made LF, trimmed; undefined when none. */
  const textOf = (r: Value[]): QuestText | undefined => {
    const entry = qt.num(r, 'entry');
    const cols = { details: 'Details', objectives: 'Objectives', reward: 'OfferRewardText' } as const;
    const out: QuestText = {};
    for (const k of ['details', 'objectives', 'reward'] as const) {
      const s = (questTexts[k].get(entry) ?? qt.str(r, cols[k])).replace(/\r\n?/g, '\n').trim();
      if (s) out[k] = s;
    }
    return Object.keys(out).length ? out : undefined;
  };
  /**
   * Who gives each quest (the quest frame's title): a creature (creature_questrelation, its name in the locale first),
   * else an object (gameobject_questrelation: a wanted poster, a book), else the item that starts it (item_template.startquest:
   * orders off a body); the lowest entry with a name when several do.
   */
  const givers = new Map<number, string>();
  /** The creature that gives each quest, as the name above picked it (the look of its model, when the client tables are there). */
  const giverEntry = new Map<number, number>();
  /** Who ends each quest (creature_involvedrelation, gameobject_involvedrelation), named by the same rule. */
  const enders = new Map<number, string>();
  const enderEntry = new Map<number, number>();
  const addGivers = (table: string, nameOf: (entry: number) => string, entryOf?: Map<number, number>, into = givers) => {
    const rel = T(table);
    const best = new Map<number, number>();
    for (const row of rel.rows) {
      const quest = rel.num(row, 'quest');
      const entry = rel.num(row, 'id');
      if (into.has(quest) || !nameOf(entry)) continue;
      if (!best.has(quest) || entry < best.get(quest)!) best.set(quest, entry);
    }
    for (const [quest, entry] of best) {
      into.set(quest, nameOf(entry));
      entryOf?.set(quest, entry);
    }
  };
  addGivers('creature_questrelation', (e) => (creatureNames.get(e) ?? (templates.has(e) ? ct.str(templates.get(e)!, 'Name') : '')).trim(), giverEntry);
  const objects = new Map(got.rows.map((r) => [got.num(r, 'entry'), got.str(r, 'name').trim()]));
  addGivers('gameobject_questrelation', (e) => objectNames.get(e) ?? objects.get(e) ?? '');
  const creatureName = (e: number) => (creatureNames.get(e) ?? (templates.has(e) ? ct.str(templates.get(e)!, 'Name') : '')).trim();
  addGivers('creature_involvedrelation', creatureName, enderEntry, enders);
  addGivers('gameobject_involvedrelation', (e) => objectNames.get(e) ?? objects.get(e) ?? '', undefined, enders);
  for (const r of [...it.rows].sort((a, b) => it.num(a, 'entry') - it.num(b, 'entry'))) {
    const quest = it.num(r, 'startquest');
    const name = (itemNames.get(it.num(r, 'entry')) ?? it.str(r, 'name')).trim();
    if (quest > 0 && name && !givers.has(quest)) givers.set(quest, name);
  }
  /** A quest's reputation rewards (RewRepFaction1-5 and RewRepValue1-5): the factions it raises, and by how much. */
  const repRewards = (r: Value[]): Map<number, number> => {
    const out = new Map<number, number>();
    for (let k = 1; k <= 5; k++) {
      const f = qt.num(r, `RewRepFaction${k}`);
      const v = qt.num(r, `RewRepValue${k}`);
      if (f > 0 && v > 0) out.set(f, (out.get(f) ?? 0) + v);
    }
    return out;
  };
  /** The zones' reputation factions, by the dump's faction id: the zones each holds, for either side. */
  const factionZones = new Map<number, string[]>();
  /** One of the other side's cities (the base's `factions[].reputations`): never a zone's for that side. */
  const closedTo = (side: PeopleSide, f: number) => BASE.factions.some((s) => s.id !== side && s.reputations.includes(`faction:${f}`));
  /** Each zone's quests with what the dump's say they reward, for their `rep` once the world's factions are known. */
  const questRewards: Array<{ quests: QuestDef[]; rewards: Array<Map<number, number>> }> = [];
  /** Each zone's quests' gates, by index in its list, for questGates once the world's factions are known. */
  const gates: Array<{ zone: ZoneDef; line: ZoneReport; said: QuestTally; of: QuestGate[] }> = [];
  /** Every zone with its report line and quest tally (the gates only see those with quests). */
  const zoneInfo: Array<{ zone: ZoneDef; line: ZoneReport; said: QuestTally }> = [];
  /** The creature ranks a quest may name (a world boss is an elite). */
  /** The detection range nearly every creature has, in yards (creature_template.Detection's default): a monster's `detect` is written only when it differs. */
  const DETECT_USUAL = 18;
  /** How far a creature's call for help carries unless its template says (CMaNGOS's CreatureFamilyAssistanceRadius): a monster's `call` is written only when it differs. */
  const CALL_USUAL = 10;
  /** creature_template.ExtraFlags: it never attacks on sight; it never calls for help. */
  const EXTRA_NO_AGGRO_ON_SIGHT = 0x2;
  const EXTRA_NO_CALL_ASSIST = 0x800;
  const QUEST_RANKS: Record<number, MobRank> ={ 0: 'normal', 1: 'elite', 2: 'rareElite', 3: 'elite', 4: 'rare' };
  /**
   * One creature as a monster of a zone: its template read once (every monster of the zone and every quest monster of it share this).
   * `quest`: a creature the zone's quests ask for (any rank, loot or not, never counted in the left-out tallies); null when it
   * can't be drawn or fought (no life, no model).
   */
  const mobDefOf = (entry: number, zoneId: number, w: { points: number; weight: number; respawn: number }, quest: boolean): { mob: MobDef; line: MobLine } | null => {
    const note = quest ? () => {} : skip;
    const r = templates.get(entry)!;
    const rank = quest ? (QUEST_RANKS[ct.num(r, 'Rank')] ?? 'normal') : (RANKS[ct.num(r, 'Rank')] ?? 'normal');
    const lootId = ct.num(r, 'LootId');
    const type = ct.num(r, 'CreatureType');
    const palette = TYPE_COLORS[type] ?? TYPE_COLORS[1];
    const minLv = Math.max(1, ct.num(r, 'MinLevel'));
    const level: [number, number] = [minLv, Math.max(minLv, ct.num(r, 'MaxLevel'))];
    const name = creatureNames.get(entry) ?? ct.str(r, 'Name');
    // Its life at its lowest and highest level (multipliers included): a monster the dump gives none is left out.
    const hp0 = ct.num(r, 'MinLevelHealth');
    const hp1 = Math.max(hp0, ct.num(r, 'MaxLevelHealth'));
    if (hp0 <= 0) {
      note('monsters without their life (MinLevelHealth 0), left out');
      return null;
    }
    // A rare's respawn timer, the mean of its spawn points' (whole seconds): how long it stays away once killed.
    const rare = rank === 'rare' || rank === 'rareElite';
    let respawn = rare ? Math.round(w.respawn / Math.max(1e-9, w.points)) : 0;
    if (rare && respawn <= 0) {
      note('rares without a respawn timer, left out');
      if (!quest) return null;
      respawn = 1;
    }
    const display = displayOf(r);
    if (display <= 0) {
      note('monsters without a model (ModelId1-4 all 0), left out');
      return null;
    }
    const { display: _first, ...looksRest } = looksOf(r);
    // How far it notices a hero (creature_template.Detection): written only when it is not Classic's usual, DETECT_USUAL (a dump without the column: the tests' own).
    const detect = ct.has('Detection') ? ct.num(r, 'Detection') : DETECT_USUAL;
    if (!(Number.isInteger(detect) && detect > 0)) throw new Error(`creature ${entry}: Detection ${detect} is not a positive whole number of yards`);
    // Its faction, who it attacks on sight and whether it answers a neighbour's call for help (people.ts `stanceLookup`), and how far its own call carries
    // (creature_template.CallForHelp; 0 with ExtraFlags' NO_CALL_ASSIST): all but the faction written only when not Classic's usual.
    const faction = ct.num(r, 'Faction');
    const extra = ct.num(r, 'ExtraFlags');
    const stance = stanceOf?.(faction);
    if (stanceOf && !stance) throw new Error(`creature ${entry}: its faction template ${faction} is not in FactionTemplate.csv`);
    const aggro = extra & EXTRA_NO_AGGRO_ON_SIGHT ? 'none' : (stance?.aggro ?? 'both');
    const call = extra & EXTRA_NO_CALL_ASSIST ? 0 : ct.num(r, 'CallForHelp') || CALL_USUAL;
    const mob: MobDef = {
      id: `npc:${entry}@${zoneId}`,
      name,
      color: palette[hash(entry) % palette.length],
      display,
      ...looksRest,
      level,
      weight: Math.round(w.weight * 1000) / 1000 || 0.001,
      gold: [ct.num(r, 'MinLootGold'), Math.max(ct.num(r, 'MinLootGold'), ct.num(r, 'MaxLootGold'))],
      hp: [hp0, hp1],
      ...(rank !== 'normal' ? { rank } : {}),
      ...(respawn > 0 ? { respawn } : {}),
      ...(detect !== DETECT_USUAL ? { detect } : {}),
      faction,
      ...(aggro !== 'both' ? { aggro } : {}),
      ...(stance && !stance.assist ? { assist: false as const } : {}),
      ...(call !== CALL_USUAL ? { call } : {}),
      shape: shapeOf(ct.num(r, 'Family'), type, ct.str(r, 'Name')),
      // Its loot table; one with coins only (no LootId) shares the empty table.
      loot: lootId ? `creature:${lootId}` : 'empty',
    };
    if (!quest) {
      if (lootId) usedLoot.add(lootId);
      // Skinnable: a skinning loot table (a shared one serves several creatures).
      const skinId = ct.num(r, 'SkinningLootId');
      if (skinId > 0) {
        mob.skin = `skin:${skinId}`;
        usedSkin.add(skinId);
      }
    }
    return { mob, line: { entry, name, level, rank, points: w.points, weight: w.weight, respawn: mob.respawn ?? null, loot: mob.loot } };
  };
  /** Every zone's monsters, in a pass of their own: the quests are planned over all of them (a zone with none is left out). */
  const zoneBuilt = new Map<number, { mobs: MobDef[]; lines: MobLine[] }>();
  for (const zc of cfg.zones) {
    const found = perZone.get(zc.id);
    if (!found || !found.size) {
      report.missingZones.push(zc.id);
      continue;
    }
    const lines: MobLine[] = [];
    const mobs: MobDef[] = [];
    for (const [entry, w] of [...found].sort((a, b) => b[1].weight - a[1].weight || a[0] - b[0])) {
      if (w.weight <= 0) continue;
      const built = mobDefOf(entry, zc.id, w, false);
      if (!built) continue;
      mobs.push(built.mob);
      lines.push(built.line);
    }
    if (!mobs.some((m) => m.rank !== 'elite' && m.rank !== 'rareElite')) {
      report.missingZones.push(zc.id);
      continue;
    }
    zoneBuilt.set(zc.id, { mobs, lines });
  }

  /* --- the quests: what each asks, and which of them the game can play (quests.ts) --- */
  /** A zone's quest rows, in the order they open to a hero (levels.ts questOpensAt: MinLevel, and not red), then in level order (class and profession quests left out). */
  const opens = (r: Value[]) => questOpensAt({ level: qt.num(r, 'QuestLevel'), minLevel: qt.num(r, 'MinLevel') });
  const questRowsOf = (zone: number): Value[][] =>
    qt.rows
      .filter((r) => questZoneOf(r) === zone && ownQuest(r))
      .sort((a, b) => opens(a) - opens(b) || qt.num(a, 'QuestLevel') - qt.num(b, 'QuestLevel') || qt.num(a, 'entry') - qt.num(b, 'entry'));
  const titleOf = (r: Value[]): string => (questTitles.get(qt.num(r, 'entry')) ?? qt.str(r, 'Title')).trim();
  // Every quest of the zones is a candidate, but the hidden ones (excludeQuests) and the repeatable gear exchanges.
  const candidates = new Map<number, number>();
  for (const zc of cfg.zones) {
    if (!zoneBuilt.has(zc.id)) continue;
    for (const r of questRowsOf(zc.id)) {
      const entry = qt.num(r, 'entry');
      if (!titleOf(r) || cfg.excludeQuests?.includes(entry) || exchange(r)) continue;
      candidates.set(entry, zc.id);
    }
  }
  const creatureZones = new Map<number, Set<number>>();
  for (const s of spawns) {
    if (s.zone === null) continue;
    for (const [entry] of s.entries) (creatureZones.get(entry) ?? creatureZones.set(entry, new Set()).get(entry)!).add(s.zone);
  }
  const creatureAnywhere = new Set<number>();
  for (const r of cr.rows) {
    const id = cr.num(r, 'id');
    if (id) creatureAnywhere.add(id);
    for (const e of spawnEntries.get(cr.num(r, 'guid')) ?? []) creatureAnywhere.add(e);
    const g = groupOf.get(cr.num(r, 'guid'));
    for (const [e] of g ? (groupEntries.get(g.id) ?? []) : []) creatureAnywhere.add(e);
  }
  // A creature the world can draw: a model and a life, not invisible. A quest names it, so it is fought (or used) whatever its faction: Stormwind's
  // soldiers are the Horde's targets, which no faction table here can tell (the quests' side keeps each to its own hero).
  const questMobOk = (entry: number): boolean => {
    const r = templates.get(entry);
    if (!r || cfg.exclude.includes(entry)) return false;
    return displayOf(r) > 0 && ct.num(r, 'MinLevelHealth') > 0 && !(ct.num(r, 'ExtraFlags') & 128);
  };
  const objectRows = new Map<number, Value[]>(got.rows.map((r) => [got.num(r, 'entry'), r]));
  // The loot conditions (#168): the dump's table, folded for what holds whatever the world keeps (a skill line the game has no profession for, a
  // player aura, a PvP rank…), so a row that can never drop adds no item to the world and no quest asks for it.
  const rawConds = readConditions(T('conditions'));
  const skillLines = new Map<number, string>();
  for (const [id, p] of [...Object.entries(cfg.professions ?? {}), ...Object.entries(cfg.crafting ?? {})]) if (id !== 'smelting' && !skillLines.has(p.skill)) skillLines.set(p.skill, id);
  const commission = commissionItems(it);
  const staticFold = new CondFolder(rawConds, staticEnv(skillLines, new Set(cfg.zones.map((z) => z.id)), commission));
  // The conditions loot rows use, and those of them never met whatever the world keeps.
  const neverMet = new Set<number>();
  for (const name of ['creature_loot_template', 'gameobject_loot_template', 'skinning_loot_template', 'reference_loot_template', 'item_loot_template', 'disenchant_loot_template', 'pickpocketing_loot_template', 'fishing_loot_template']) {
    const t = T(name);
    for (const r of t.rows) {
      const c = t.num(r, 'condition_id');
      if (c && !neverMet.has(c) && staticFold.fold(c).folded === false) neverMet.add(c);
    }
  }
  const planner = new QuestPlanner({
    T,
    qt,
    ct,
    it,
    got,
    templates,
    itemRows,
    candidates,
    creatureZones,
    creatureInstance: new Set(instSpawns.map((s) => s.entry)),
    creatureAnywhere,
    mobOk: questMobOk,
    objectOk: (entry) => (objectRows.has(entry) ? got.num(objectRows.get(entry)!, 'displayId') > 0 : false),
    seasonal: new Set([...rawConds].filter(([, c]) => [12, 26].includes(c.type)).map(([e]) => e)),
    neverMet,
    blocked,
    mobId: (entry, zone) => `npc:${entry}@${zone}`,
  });
  // Who summons the creatures with no spawn point that the quests name or loot from.
  planner.setSummoners(summonersOf(T, itemRows, planner.candidateCreatures()));
  // The objects the quests name or loot from, where they stand (the dump has no zone table for objects: the anchors label them, as the nodes).
  const wantedObjects = planner.candidateObjects();
  const questObjectSpawns: Spawn[] = [];
  readSpawns(go, 'object', goSpawnEntries, goEventOnly, objectPools, questObjectSpawns, (entries) => entries.some(([e]) => wantedObjects.has(e)));
  labelByNeighbours(questObjectSpawns, questObjectSpawns.length ? seeds() : [], cfg, { neighbours: 0, unlabeled: 0 }, () => null);
  const objectZones = new Map<number, Set<number>>();
  for (const s of questObjectSpawns) {
    if (s.zone === null) continue;
    for (const [entry] of s.entries) (objectZones.get(entry) ?? objectZones.set(entry, new Set()).get(entry)!).add(s.zone);
  }
  const objectAnywhere = new Set<number>();
  for (const r of go.rows) {
    if (go.num(r, 'id')) objectAnywhere.add(go.num(r, 'id'));
    for (const e of goSpawnEntries.get(go.num(r, 'guid')) ?? []) objectAnywhere.add(e);
  }
  planner.setObjects(objectZones, objectAnywhere);
  const plans = planner.run();

  for (const zc of cfg.zones) {
    const built = zoneBuilt.get(zc.id);
    if (!built) continue;
    const { mobs, lines } = built;
    // The zone's quests and its subzones' (the config's questZones), with their texts, givers, enders, rewards and what they ask
    // (quests.ts). A repeatable exchange that gives gear is left out (`exchange`); the other gates wait for the world's factions
    // (questGates); the quests the game can't play are left out with their reason (planner.left).
    const quests: QuestDef[] = [];
    const said: QuestTally = { subzone: 0, gear: 0, choice: 0, supplies: 0, text: 0, giver: 0, giverLook: 0, dropped: {}, gated: { reputation: 0, exclusive: 0, exchange: 0, waiting: 0 } };
    const rewardsOf: Array<Map<number, number>> = [];
    const of: QuestGate[] = [];
    const rows = questRowsOf(zc.id);
    for (const r of rows) {
      const entry = qt.num(r, 'entry');
      const title = titleOf(r);
      if (!title) continue;
      // A hidden quest no one gives (« DND FLAG »): not part of the zone's list.
      if (cfg.excludeQuests?.includes(entry)) {
        skip('quests left out by the config (excludeQuests)');
        continue;
      }
      if (exchange(r)) {
        said.gated.exchange++;
        continue;
      }
      const plan = plans.get(entry);
      if (!plan) continue;
      const lv = qt.num(r, 'QuestLevel');
      const q: QuestDef = lv > 0 ? { id: `quest:${entry}`, name: title, level: lv } : { id: `quest:${entry}`, name: title };
      // Who it is for (RequiredRaces): a side, and the races of it when not all.
      Object.assign(q, sideOfRaces(qt.num(r, 'RequiredRaces')));
      // The level its giver asks (zone.ts questOpen): its rewards ask none, the quest was their gate.
      const min = qt.num(r, 'MinLevel');
      if (min > 1) q.minLevel = min;
      // Its XP as the core gives it (the max-level money over 0.6, Quest::XPValue), and the money it pays (and at 60, in place of XP).
      const xp = questXpOf(qt.num(r, 'RewMoneyMaxLevel'), lv);
      if (xp > 0) q.xp = xp;
      const money = qt.num(r, 'RewOrReqMoney');
      if (money > 0) q.money = money;
      if (qt.num(r, 'RewMoneyMaxLevel') > 0) q.moneyMax = qt.num(r, 'RewMoneyMaxLevel');
      q.reward = rewardOf(r, said);
      const giver = givers.get(entry);
      if (giver) {
        q.giver = giver;
        said.giver++;
        const gEntry = giverEntry.get(entry);
        const gRow = gEntry === undefined ? undefined : templates.get(gEntry);
        const look = gRow && lookups ? lookups.lookOfDisplay(displayOf(gRow)) : null;
        if (look) {
          q.giverLook = look;
          said.giverLook++;
        }
      }
      // Who it is turned in to, when that is not the giver.
      const ender = enders.get(entry);
      if (ender && ender !== giver) {
        q.ender = ender;
        const eEntry = enderEntry.get(entry);
        const eRow = eEntry === undefined ? undefined : templates.get(eEntry);
        const look = eRow && lookups ? lookups.lookOfDisplay(displayOf(eRow)) : null;
        if (look) q.enderLook = look;
      }
      const text = textOf(r);
      if (text) q.text = text;
      if (text?.details) said.text++;
      q.goals = plan.goals;
      if (plan.give) q.give = plan.give;
      if (plan.cost) q.cost = plan.cost;
      if (plan.lines) q.lines = plan.lines;
      if (qt.num(r, 'Type') === 1) q.group = true;
      const sub = qt.num(r, 'ZoneOrSort') !== zc.id;
      if (sub) said.subzone++;
      quests.push(q);
      rewardsOf.push(repRewards(r));
      of.push({ faction: qt.num(r, 'RequiredMinRepFaction'), min: qt.num(r, 'RequiredMinRepValue'), group: qt.num(r, 'ExclusiveGroup'), sub });
    }
    // The zone's faction for each side: the one open to that side the most of its quests reward (at least
    // factionMinQuests of them; on a tie, the lower id), a quest asking a standing aside (a
    // faction's own late quests don't make the zone theirs) and the parts of a chain counting once (their title is the first's: a long chain
    // doesn't outweigh single quests, as before v120 when only the first part of a title was kept). A quest pays every faction it rewards (below).
    const tally = new Map<number, { quests: number; sum: number }>();
    const titles = new Set<string>();
    rewardsOf.forEach((rw, i) => {
      if (titles.has(quests[i].name)) return;
      titles.add(quests[i].name);
      if (!of[i].faction) for (const [f, v] of rw) tally.set(f, { quests: (tally.get(f)?.quests ?? 0) + 1, sum: (tally.get(f)?.sum ?? 0) + v });
    });
    const ranked = [...tally].sort((a, b) => b[1].quests - a[1].quests || a[0] - b[0]);
    const topFor = (side: PeopleSide): number | null => {
      const t = ranked.find(([f]) => !closedTo(side, f));
      return t && t[1].quests >= (cfg.factionMinQuests ?? 3) ? t[0] : null;
    };
    const tops: Record<PeopleSide, number | null> = { alliance: topFor('alliance'), horde: topFor('horde') };
    questRewards.push({ quests, rewards: rewardsOf });
    const zone: ZoneDef = { id: `zone:${zc.id}`, name: zoneName(zc), minLevel: zc.minLevel, maxLevel: zc.maxLevel, map: `zoneMap:${zc.id}`, flyers: { alliance: '', horde: '' }, townRaces: { alliance: {}, horde: {} }, mobs, nodes: [], quests, areas: [] };
    const nodeLines: NodeLine[] = [];
    for (const m of [...(nodesPer.get(zc.id)?.values() ?? [])].sort((a, b) => b.weight - a.weight || a.tpl.entry - b.tpl.entry)) {
      if (m.weight <= 0) continue;
      const t = m.tpl;
      const node: NodeDef = { id: `node:${t.entry}@${zc.id}`, name: t.name, prof: t.prof, display: t.display, size: t.size, skill: t.skill, loot: `gobject:${t.loot}`, weight: Math.round(m.weight * 1000) / 1000 || 0.001, uses: t.uses };
      zone.nodes.push(node);
      nodeEntries.set(node.id, m.entries);
      usedNodeLoot.add(t.loot);
      nodeLines.push({ entry: t.entry, name: t.name, prof: t.prof, skill: t.skill, weight: m.weight, uses: t.uses, loot: node.loot, points: m.points });
    }
    // The Town's name, from the config like the zone's (every town has an innkeeper and a blacksmith).
    if (zc.town?.trim()) zone.town = zc.town.trim();
    for (const side of ['alliance', 'horde'] as const) {
      const top = tops[side];
      if (top === null) continue;
      (zone.factions ??= {})[side] = `faction:${top}`;
      if (!factionZones.get(top)?.includes(zone.id)) factionZones.set(top, [...(factionZones.get(top) ?? []), zone.id]);
    }
    zones.push(zone);
    const line: ZoneReport = {
      id: zc.id, name: zoneName(zc), band: [zc.minLevel, zc.maxLevel], spawns: spawnCount.get(zc.id) ?? 0, mobs: lines, quests: quests.length,
      factions: tops, rewards: ranked.map(([faction, t]) => ({ faction, quests: t.quests, avg: t.sum / t.quests })), questRewards: said,
      nodes: nodeLines, skinnable: mobs.filter((m) => m.skin).length,
    };
    report.zones.push(line);
    zoneInfo.push({ zone, line, said });
    if (of.length) gates.push({ zone, line, said, of });
  }
  // What each quest pays (Classic's: all it rewards, the world's factions only), before questGates moves the lists around.
  for (const { quests, rewards } of questRewards) {
    quests.forEach((q, i) => {
      const kept = [...(rewards[i] ?? [])].filter(([f]) => factionZones.has(f)).sort((a, b) => a[0] - b[0]);
      if (kept.length) q.rep = Object.fromEntries(kept.map(([f, v]) => [`faction:${f}`, v]));
    });
  }
  questGates(gates, new Set(factionZones.keys()));
  /* --- the quests kept: those the game can still play, their chains, the creatures, objects and items they bring --- */
  const entryOfQuest = (q: QuestDef): number => Number(q.id!.slice('quest:'.length));
  const unsay = (said: QuestTally, q: QuestDef, sub: boolean): void => {
    const R = q.reward ?? {};
    if (R.items || R.choices) said.gear--;
    if (R.choices) said.choice--;
    if (R.food || R.drink) said.supplies--;
    if (q.text?.details) said.text--;
    if (q.giver) said.giver--;
    if (q.giverLook) said.giverLook--;
    if (sub) said.subzone--;
  };
  // A quest the gates took out leaves no plan; a plan that needed one (an earlier part's reward) or a faction the world lacks goes too.
  const survivors = new Set(zones.flatMap((z) => z.quests.map(entryOfQuest)));
  for (const q of [...plans.keys()]) if (!survivors.has(q)) plans.delete(q);
  const pruned = new Set(planner.prune(plans, new Set(factionZones.keys())));
  const subOf = new Map<number, boolean>();
  for (const r of qt.rows) subOf.set(qt.num(r, 'entry'), cfg.questZones?.[String(qt.num(r, 'ZoneOrSort'))] !== undefined && qt.num(r, 'ZoneOrSort') !== questZoneOf(r));
  for (const { zone, line, said } of zoneInfo) {
    zone.quests = zone.quests.filter((q) => {
      if (!pruned.has(entryOfQuest(q))) return true;
      unsay(said, q, subOf.get(entryOfQuest(q)) ?? false);
      return false;
    });
    line.quests = zone.quests.length;
  }
  // Chains: each quest's prerequisites, its exclusive group and breadcrumb, and each zone's list in order.
  const keptQuests = new Map<number, number>();
  const orderOf = new Map<number, number[]>();
  const lateQuests = new Set<number>();
  for (const z of zones) {
    const zid = Number(z.id.slice('zone:'.length));
    orderOf.set(zid, z.quests.map(entryOfQuest));
    for (const q of z.quests) {
      keptQuests.set(entryOfQuest(q), zid);
      if (q.minRep) lateQuests.add(entryOfQuest(q));
    }
  }
  const opensOf = new Map(qt.rows.map((r) => [qt.num(r, 'entry'), opens(r)]));
  const chains = chainQuests(qt, keptQuests, planner.left, orderOf, lateQuests, opensOf, new Map([...plans].filter(([, p]) => p.needs?.length).map(([q, p]) => [q, p.needs!] as [number, number[]])));
  for (const z of zones) {
    const zid = Number(z.id.slice('zone:'.length));
    const by = new Map(z.quests.map((q) => [entryOfQuest(q), q]));
    z.quests = chains.order.get(zid)!.map((e) => by.get(e)!);
    for (const q of z.quests) {
      const l = chains.links.get(entryOfQuest(q))!;
      const id = (e: number) => `quest:${e}`;
      if (l.prev) q.prev = l.prev.map(id);
      if (l.prevOne) q.prevOne = l.prevOne.map(id);
      if (l.exclusive) q.exclusive = `x:${l.exclusive}`;
      if (l.breadcrumbFor) q.breadcrumbFor = id(l.breadcrumbFor);
    }
  }
  // What the kept quests bring: the creatures of their goals that are no monster of the zone, the objects, the items, the escortees.
  const questCreatures = new Set<number>();
  const questLoot = new Set<number>();
  const questObjectLoot = new Set<number>();
  const questExtra = new Set<number>();
  const questObjects: Record<string, ObjectDef> = {};
  let questMobCount = 0;
  let escortees = 0;
  for (const z of zones) {
    const zid = Number(z.id.slice('zone:'.length));
    const have = new Set(z.mobs.map((m) => m.id));
    const need = new Set<string>();
    const mob = (id: string) => {
      if (!have.has(id)) need.add(id);
    };
    const item = (id: string) => questExtra.add(Number(id.slice('item:'.length)));
    const object = (id: string) => {
      const entry = Number(id.slice('object:'.length));
      if (questObjects[id]) return;
      const row = objectRows.get(entry);
      if (!row) throw new Error(`quest object ${entry} has no gameobject_template row`);
      const def: ObjectDef = { id, name: (objectNames.get(entry) ?? got.str(row, 'name')).trim(), display: got.num(row, 'displayId'), size: got.num(row, 'size') > 0 ? got.num(row, 'size') : 1 };
      if (got.num(row, 'type') === 3 && got.num(row, 'data1') > 0) {
        def.loot = `gobject:${got.num(row, 'data1')}`;
        questObjectLoot.add(got.num(row, 'data1'));
      }
      questObjects[id] = def;
    };
    // What summons a goal's creature is of the world too: the object used, the item, the creature spoken to.
    const summoner = (s: QuestSummon | undefined) => {
      if (s?.by === 'object') object(s.id!);
      else if (s?.by === 'item') item(s.id!);
      else if (s?.by === 'mob') mob(s.id!);
    };
    for (const q of z.quests) {
      if (q.give) item(q.give.item);
      for (const g of q.goals ?? []) {
        if (g.kind === 'kill' || g.kind === 'use') summoner(g.summon);
        if (g.kind === 'kill') {
          mob(g.target);
          g.credit?.forEach(mob);
        } else if (g.kind === 'loot') {
          item(g.item);
          g.from.forEach((f) => {
            mob(f.mob);
            summoner(f.summon);
          });
        } else if (g.kind === 'gather') {
          item(g.item);
          g.from.forEach((f) => object(f.object));
        } else if (g.kind === 'use') {
          if (g.target) mob(g.target);
          if (g.object) object(g.object);
        } else if (g.kind === 'bring') item(g.item);
        else if (g.kind === 'escort') {
          questCreatures.add(entryOf(g.npc));
          escortees++;
        }
      }
    }
    if (!need.size) continue;
    z.questMobs = [...need].sort((a, b) => entryOf(a) - entryOf(b)).map((id) => {
      const entry = entryOf(id);
      const built = mobDefOf(entry, zid, anyPerZone.get(zid)?.get(entry) ?? summonedStandIn(), true);
      if (!built) throw new Error(`${id}: a quest creature the world cannot draw`);
      questCreatures.add(entry);
      const lootId = ct.num(templates.get(entry)!, 'LootId');
      if (lootId) questLoot.add(lootId);
      // An invisible trigger (the client draws its model as nothing): used, never drawn.
      if ((cfg.invisibleDisplays ?? []).includes(built.mob.display)) built.mob.hidden = true;
      return built.mob;
    });
    questMobCount += z.questMobs.length;
  }
  // The quests' gear, of the quests kept.
  // The reward gear of the quests as they were kept before v120 (the first of each title, the first of an exclusive group, no unkept faction)
  // stays where it was in the item order; the gear of the quests the dedup used to cut is appended after the others (questExtra), so the item
  // order and the procedural items' durability tables don't move.
  questItems.clear();
  for (const zc of cfg.zones) {
    if (!zoneBuilt.has(zc.id)) continue;
    const seenTitles = new Set<string>();
    const heldGroups = new Set<number>();
    const open: number[][] = [];
    const late: Array<{ min: number; ids: number[] }> = [];
    for (const r of questRowsOf(zc.id)) {
      const title = titleOf(r);
      if (!title || seenTitles.has(title) || cfg.excludeQuests?.includes(qt.num(r, 'entry')) || exchange(r)) continue;
      seenTitles.add(title);
      const faction = qt.num(r, 'RequiredMinRepFaction');
      const group = qt.num(r, 'ExclusiveGroup');
      if ((faction && !factionZones.has(faction)) || (group > 0 && heldGroups.has(group))) continue;
      if (group > 0) heldGroups.add(group);
      const ids = [...[1, 2, 3, 4].map((k) => qt.num(r, `RewItemId${k}`)), ...[1, 2, 3, 4, 5, 6].map((k) => qt.num(r, `RewChoiceItemId${k}`))];
      const gear = ids.filter((id) => id > 0 && ['gear', 'bag'].includes(rewardKind(id) as string));
      if (faction && qt.num(r, 'RequiredMinRepValue') > 0) late.push({ min: qt.num(r, 'RequiredMinRepValue'), ids: gear });
      else open.push(gear);
    }
    // (In the order the zone's list had: the quests that ask a standing last, by their points.)
    late.sort((a, b) => a.min - b.min);
    for (const ids of [...open, ...late.map((l) => l.ids)]) for (const id of ids) questItems.add(id);
  }
  for (const z of zones) for (const q of z.quests) for (const id of [...(q.reward?.items ?? []), ...(q.reward?.choices ?? [])]) {
    const e = Number(id.slice('item:'.length));
    if (!questItems.has(e)) questExtra.add(e);
  }
  report.quests = {
    leftOut: [...planner.left].filter(([q]) => candidates.has(q)).map(([entry, reason]) => ({ entry, zone: candidates.get(entry)!, name: titleOf(qt.rows.find((r) => qt.num(r, 'entry') === entry)!), level: qt.num(qt.rows.find((r) => qt.num(r, 'entry') === entry)!, 'QuestLevel'), reason })).sort((a, b) => a.zone - b.zone || a.level - b.level || a.entry - b.entry),
    candidates: candidates.size,
    kept: keptQuests.size,
    chains: chains.stats,
    questMobs: questMobCount,
    objects: Object.keys(questObjects).length,
    items: questExtra.size,
    escortees,
  };

  // The quests no zone of the config takes (dungeons, cities, subzones not mapped), for the report: which ids to map.
  const configZones = new Set(cfg.zones.map((z) => z.id));
  const unplaced = new Map<number, { zone: number; quests: number; sample: string }>();
  for (const r of qt.rows) {
    const zone = questZoneOf(r);
    if (zone <= 0 || configZones.has(zone) || !ownQuest(r)) continue;
    const u = unplaced.get(zone) ?? { zone, quests: 0, sample: (questTitles.get(qt.num(r, 'entry')) ?? qt.str(r, 'Title')).trim() };
    u.quests++;
    unplaced.set(zone, u);
  }
  report.unplacedQuests = [...unplaced.values()].sort((a, b) => b.quests - a.quests || a.zone - b.zone);

  /* --- the instances: dungeons and raids --- */
  // A creature as the dungeon pass sees it: hostile by the zones' rules, except that bosses may talk and give quests
  // (gossip and quest flags), and a boss may start out of reach and friendly (a script wakes it and turns it).
  const dungeonCreature = new Map<number, Creature | undefined>();
  // The creatures CMaNGOS links to a boss to fight together (creature_linking / creature_linking_template, flags `& 3`: aggro on aggro),
  // a chain of links included: they are a boss's adds even with no loot of their own (Garr's Firesworn), so they fit to fight.
  let linkedAdds: Set<number> | null = null;
  const aggroAddEntries = (): Set<number> => {
    if (linkedAdds) return linkedAdds;
    const bosses = new Set<number>();
    for (const e of Object.values(opts.routes ?? {})) for (const p of e.route) if (p.k === 'boss' && p.entry != null) bosses.add(p.entry);
    for (const [e, r] of templates) if (ct.num(r, 'Rank') === 3) bosses.add(e);
    const entryOfGuid = new Map(instSpawns.map((s) => [s.guid, s.entry] as const));
    const lk = T('creature_linking');
    const rows = lk.rows.map((r) => ({ guid: lk.num(r, 'guid'), master: lk.num(r, 'master_guid'), flag: lk.num(r, 'flag') }));
    const tpl = T('creature_linking_template');
    const temps = tpl.rows.map((r) => ({ entry: tpl.num(r, 'entry'), master: tpl.num(r, 'master_entry'), flag: tpl.num(r, 'flag') }));
    const out = new Set<number>();
    for (let pass = 0; pass < 3; pass++) {
      const masters = new Set([...bosses, ...out]);
      for (const l of rows) {
        const m = entryOfGuid.get(l.master);
        const s = entryOfGuid.get(l.guid);
        if (l.flag & 3 && m != null && s != null && masters.has(m)) out.add(s);
      }
      for (const t of temps) if (t.flag & 3 && masters.has(t.master)) out.add(t.entry);
    }
    return (linkedAdds = out);
  };
  const creatureOf = (entry: number): Creature | undefined => {
    if (dungeonCreature.has(entry)) return dungeonCreature.get(entry);
    const r = templates.get(entry);
    let c: Creature | undefined;
    if (r) {
      const fit = (boss: boolean): boolean => {
        if (cfg.include.includes(entry)) return true;
        if (cfg.exclude.includes(entry)) return false;
        if (ct.num(r, 'NpcFlags') & ~3) return false;
        if ([8, 11, 12, 13].includes(ct.num(r, 'CreatureType'))) return false;
        if (!boss && ct.num(r, 'UnitFlags') & cfg.unitFlagsExclude) return false;
        if (ct.num(r, 'ExtraFlags') & cfg.extraFlagsExclude) return false;
        if (!boss && excludeFactions.has(ct.num(r, 'Faction'))) return false;
        return !!(ct.num(r, 'LootId') || ct.num(r, 'MaxLootGold')) || aggroAddEntries().has(entry);
      };
      const type = ct.num(r, 'CreatureType');
      const palette = TYPE_COLORS[type] ?? TYPE_COLORS[1];
      const minLv = Math.max(1, ct.num(r, 'MinLevel'));
      if (!displayOf(r)) skip('dungeon creatures without a model (ModelId1-4 all 0), left out');
      else c = {
        entry,
        name: creatureNames.get(entry) ?? ct.str(r, 'Name'),
        minLevel: minLv,
        maxLevel: Math.max(minLv, ct.num(r, 'MaxLevel')),
        rank: ct.num(r, 'Rank'),
        type,
        lootId: ct.num(r, 'LootId'),
        trash: fit(false),
        talks: ct.num(r, 'NpcFlags') !== 0,
        boss: fit(true),
        look: { shape: shapeOf(ct.num(r, 'Family'), type, ct.str(r, 'Name')), color: palette[hash(entry) % palette.length], ...looksOf(r) },
      };
    }
    dungeonCreature.set(entry, c);
    return c;
  };
  const att = T('areatrigger_teleport');
  const triggers: Trigger[] = att.rows
    .filter((r) => instMaps.has(att.num(r, 'target_map')))
    .map((r) => ({ id: att.num(r, 'id'), name: att.str(r, 'name'), map: att.num(r, 'target_map'), x: att.num(r, 'target_position_x'), y: att.num(r, 'target_position_y'), z: att.num(r, 'target_position_z') }));
  const itp = T('instance_template');
  const instances = new Map<number, InstanceRow>();
  for (const r of itp.rows) {
    const gx = itp.num(r, 'ghostEntranceX');
    const gy = itp.num(r, 'ghostEntranceY');
    instances.set(itp.num(r, 'map'), { map: itp.num(r, 'map'), maxPlayers: itp.num(r, 'maxPlayers'), ghost: gx || gy ? { map: itp.num(r, 'ghostEntranceMap'), x: gx, y: gy } : null });
  }
  // The zone around an instance's ghost entrance: the nearest spawn of a zone the world keeps, within 1500 yards.
  const keptZones = new Set(zones.map((z) => Number(z.id.slice(5))));
  const zoneAt = (map: number, x: number, y: number): number | null => {
    let best: Spawn | null = null;
    let bd = 1500;
    for (const s of spawns) {
      if (s.map !== map || s.zone === null || !keptZones.has(s.zone)) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) [bd, best] = [d, s];
    }
    return best?.zone ?? null;
  };
  if (!client?.dungeonMaps) throw new Error('the instances need the dungeon maps (local/client/dungeon-maps/maps.json): npm run dungeon-maps -- export');
  const linkRows = T('creature_linking');
  const linkTemplates = T('creature_linking_template');
  const ie = T('instance_encounters');
  const credits = new Map(ie.rows.filter((r) => ie.num(r, 'creditType') === 0).map((r) => [ie.num(r, 'entry'), ie.num(r, 'creditEntry')] as const));
  let byName: Map<string, number[]> | null = null;
  const named = (name: string): number[] => {
    if (!byName) {
      byName = new Map();
      for (const [e, r] of templates) {
        const k = ct.str(r, 'Name').toLowerCase();
        byName.set(k, [...(byName.get(k) ?? []), e]);
      }
    }
    return byName.get(name.toLowerCase()) ?? [];
  };
  // The dungeons' patrol paths: creature_movement by spawn guid, creature_movement_template by entry (pathId 0), each ordered by point.
  const pathsOf = (t: Cols, key: string, pathCol?: string): Map<number, Array<{ x: number; y: number; z: number }>> => {
    const rows = new Map<number, Array<{ point: number; x: number; y: number; z: number }>>();
    // A column the table lacks reads as 0, which put every point of every path on one spot: name the gap instead.
    const lacking = [key, 'Point', 'PositionX', 'PositionY', 'PositionZ'].filter((c) => !t.has(c));
    if (t.rows.length && lacking.length) throw new Error(`the waypoint table keyed by ${key} has no ${lacking.join(', ')} column`);
    for (const r of t.rows) {
      if (pathCol && t.has(pathCol) && t.num(r, pathCol) !== 0) continue;
      const k = t.num(r, key);
      const list = rows.get(k) ?? [];
      list.push({ point: t.num(r, 'Point'), x: t.num(r, 'PositionX'), y: t.num(r, 'PositionY'), z: t.num(r, 'PositionZ') });
      rows.set(k, list);
    }
    return new Map([...rows].map(([k, l]) => [k, l.sort((a, b) => a.point - b.point).map(({ x, y, z }) => ({ x, y, z }))] as const));
  };
  const dungeonInput: DungeonInput = {
    paths: { byGuid: pathsOf(T('creature_movement'), 'id'), byEntry: pathsOf(T('creature_movement_template'), 'entry', 'pathId') },
    credits,
    named,
    links: linkRows.rows.map((r) => ({ guid: linkRows.num(r, 'guid'), master: linkRows.num(r, 'master_guid'), flag: linkRows.num(r, 'flag') })),
    linkTemplates: linkTemplates.rows.map((r) => ({ entry: linkTemplates.num(r, 'entry'), map: linkTemplates.num(r, 'map'), master: linkTemplates.num(r, 'master_entry'), range: linkTemplates.num(r, 'search_range'), flag: linkTemplates.num(r, 'flag') })), cfg, spawns: instSpawns, creature: creatureOf, triggers, instances, zoneAt, maps: client.dungeonMaps, encounters: client?.encounters, routes: opts.routes, skinOf: (e) => { const r = templates.get(e); return r ? ct.num(r, 'SkinningLootId') : 0; } };
  opts.onDungeonInput?.(dungeonInput);
  const dj = buildDungeons(dungeonInput);
  report.dungeons = { wings: dj.wings, empty: dj.empty, skipped: dj.skipped, tables: 0, items: 0, spawns: instSpawns.length };

  /* --- loot tables, with their references --- */
  const lootTables: Record<string, LootTable> = { empty: {} };
  const clt = T('creature_loot_template');
  const glt = T('gameobject_loot_template');
  const slt = T('skinning_loot_template');
  const rlt = T('reference_loot_template');
  const byEntry = (t: Cols) => {
    const m = new Map<number, Value[][]>();
    for (const r of t.rows) pushTo(m, t.num(r, 'entry'), r);
    return m;
  };
  // The three kinds of table share the dump's columns and semantics: the creatures' (`creature:`), the nodes' (`gobject:`) and the skinning ones (`skin:`).
  // Beside them, the openable items' (`item:`, item_loot_template: the clams) and the disenchants' (`disenchant:`).
  const ilt = T('item_loot_template');
  const dlt = T('disenchant_loot_template');
  const lootSources = {
    creature: { prefix: 'creature:', t: clt, rows: byEntry(clt) },
    gobject: { prefix: 'gobject:', t: glt, rows: byEntry(glt) },
    skin: { prefix: 'skin:', t: slt, rows: byEntry(slt) },
    item: { prefix: 'item:', t: ilt, rows: byEntry(ilt) },
    disenchant: { prefix: 'disenchant:', t: dlt, rows: byEntry(dlt) },
  };
  const refRows = byEntry(rlt);
  const usedItems = new Set<number>();
  // The items only crafting, the goods and the turn-ins bring (appended after the others, so the world's item order and its durability tables stay what they were).
  const extraItems = new Set<number>();
  let sink = usedItems;
  const pendingRefs: number[] = [];
  // Rows gated by a holiday or a world event (conditions of type 12 and 26) are seasonal: left out, like seasonal spawns.
  const cnd = T('conditions');
  const seasonal = new Set(cnd.rows.filter((r) => [12, 26].includes(cnd.num(r, 'type'))).map((r) => cnd.num(r, 'condition_entry')));
  const condRep = report.conditions;
  const convert = (t: Cols, rows: Value[][]): LootTable => {
    const out: LootTable = {};
    const plain: LootRow[] = [];
    const groups: LootRow[][] = [];
    for (const r of rows) {
      const raw = t.num(r, 'ChanceOrQuestChance');
      const chance = Math.min(100, Math.abs(raw));
      const group = t.num(r, 'groupid');
      const minRef = t.num(r, 'mincountOrRef');
      const max = Math.max(1, t.num(r, 'maxcount'));
      const cid = t.num(r, 'condition_id');
      if (cid) {
        condRep.rows++;
        if (seasonal.has(cid)) {
          skip('seasonal loot rows (a holiday or a world event), left out');
          condRep.seasonal++;
          continue;
        }
        // Never met whatever the world keeps: left out, so it adds no item. The others keep their condition for the pass at the end.
        if (neverMet.has(cid)) {
          const why = staticFold.fold(cid).never.join(', ') || 'settled false';
          condRep.early[why] = (condRep.early[why] ?? 0) + 1;
          continue;
        }
      }
      if (minRef < 0) {
        const ref = -minRef;
        if (!refRows.has(ref)) {
          skip('references to a missing table');
          continue;
        }
        if (chance <= 0) {
          skip('references with a 0 chance');
          continue;
        }
        pendingRefs.push(ref);
        const row: LootRow = { chance, ref: `ref:${ref}` };
        if (max > 1) row.times = max;
        if (group > 0) row.group = group;
        if (cid) row.cond = `cond:${cid}`;
        plain.push(row);
        continue;
      }
      const item = t.num(r, 'item');
      if (!itemRows.has(item)) {
        skip('items missing from item_template');
        continue;
      }
      const row: LootRow = { chance, item: `item:${item}` };
      if (minRef > 1 || max > Math.max(1, minRef)) {
        row.min = Math.max(1, minRef);
        row.max = Math.max(row.min, max);
      }
      if (raw < 0) row.quest = true;
      if (cid) row.cond = `cond:${cid}`;
      if (group > 0) {
        while (groups.length < group) groups.push([]);
        groups[group - 1].push(row);
      } else if (chance <= 0) {
        skip('rows with a 0 chance outside a group');
        continue;
      } else plain.push(row);
      sink.add(item);
    }
    for (const g of groups) {
      const sum = g.reduce((s, r) => s + r.chance, 0);
      if (sum > 100) {
        skip('groups over 100 % (scaled down to 100)');
        for (const r of g) r.chance = (r.chance * 100) / sum;
      }
    }
    if (plain.length) out.rows = plain;
    if (groups.length) out.groups = groups;
    return out;
  };
  const doneRefs = new Set<number>();
  /** The tables of these loot ids (the creatures', by default), then every table they reference. */
  const convertAll = (ids: Iterable<number>, source: keyof typeof lootSources = 'creature') => {
    const { prefix, t, rows } = lootSources[source];
    for (const id of ids) if (!lootTables[`${prefix}${id}`]) lootTables[`${prefix}${id}`] = convert(t, rows.get(id) ?? []);
    while (pendingRefs.length) {
      const ref = pendingRefs.pop()!;
      if (doneRefs.has(ref)) continue;
      doneRefs.add(ref);
      lootTables[`ref:${ref}`] = convert(rlt, refRows.get(ref)!);
    }
  };
  // The zones' first, then what the instances' bosses and packs add.
  convertAll(usedLoot);
  convertAll(usedNodeLoot, 'gobject');
  convertAll(usedSkin, 'skin');
  const zoneTables = Object.keys(lootTables).length;
  const zoneItems = usedItems.size;
  convertAll(dj.lootIds);
  // A chest an encounter leaves (the Four Horsemen Chest): its table is the loot of the last of its bosses on the route (#157).
  // `chestHolder`: each of those bosses → the one that holds the chest (the instance's objects near any of them go to it).
  const chestHolder = new Map<string, string>();
  for (const bc of cfg.bossChests ?? []) {
    const raid = [...dj.dungeons, ...dj.raids].find((d) => d.id === bc.instance);
    const tpl = got.rows.find((r) => got.num(r, 'entry') === bc.object);
    if (!raid || !tpl) {
      skip(`boss chests (${bc.object}) whose instance ${bc.instance} or template the dump lacks, left out`);
      continue;
    }
    const lootId = got.num(tpl, 'data1');
    const holders = raid.bosses.filter((b) => bc.bosses.includes(entryOf(b.id)));
    if (!lootId || !holders.length) throw new Error(`bossChests: object ${bc.object} has no loot table, or none of its bosses (${bc.bosses.join(', ')}) is a boss of ${bc.instance}`);
    const holder = holders[holders.length - 1];
    convertAll([lootId], 'gobject');
    holder.loot = `gobject:${lootId}`;
    for (const b of holders) chestHolder.set(b.id, holder.id);
    for (const w of report.dungeons.wings) for (const b of w.bosses) if (w.id === bc.instance && b.entry === entryOf(holder.id)) b.loot = holder.loot;
  }
  report.dungeons.tables = Object.keys(lootTables).length - zoneTables;
  report.dungeons.items = usedItems.size - zoneItems;
  report.tables = Object.keys(lootTables).length;

  /* --- sources crafting needs: what instance creatures skin into, and what an instance's objects give --- */
  // Skinning loot of the instances' bosses and packs (Core Leather from the Core Hounds, the Scale of Onyxia): recorded on their
  // defs and imported (data only: the sim skins the zones' monsters alone).
  const skinOf = (id: string): number => {
    const row = templates.get(entryOf(id));
    return row ? ct.num(row, 'SkinningLootId') : 0;
  };
  const instanceSkin = new Set<number>();
  for (const d of [...dj.dungeons, ...dj.raids]) {
    for (const b of d.bosses) {
      const s = skinOf(b.id);
      if (s > 0) {
        b.skin = `skin:${s}`;
        instanceSkin.add(s);
      }
    }
    for (const m of d.bosses.flatMap((b) => b.adds ?? [])) {
      const s = skinOf(m.id);
      if (s > 0) {
        m.skin = `skin:${s}`;
        instanceSkin.add(s);
      }
    }
    for (const p of [...d.packs, ...(d.patrols ?? [])]) {
      for (const m of p.mobs) {
        const s = skinOf(m.id);
        if (s > 0) {
          m.skin = `skin:${s}`;
          instanceSkin.add(s);
        }
      }
    }
  }
  sink = extraItems;
  convertAll(instanceSkin, 'skin');
  sink = usedItems;
  // An object of an instance that gives an item (Naxxramas's Frozen Runes: 150 objects, table 18150): a real drop of the
  // instance. Each object's rows go to the loot of the boss whose spawn is nearest to it, so a clear gives as many as the objects.
  const runes: Array<{ boss: string; n: number }> = [];
  for (const od of cfg.instanceObjects ?? []) {
    const raid = [...dj.dungeons, ...dj.raids].find((d) => d.id === od.instance);
    const got = T('gameobject_template');
    const tpl = got.rows.find((r) => got.num(r, 'entry') === od.object);
    // A dump without that instance (a small one) has nothing to hold the object's items: left out, and counted.
    if (!raid || !tpl) {
      skip(`instance objects (${od.object}) whose instance ${od.instance} or template the dump lacks, left out`);
      continue;
    }
    const lootId = got.num(tpl, 'data1');
    const spawnsOf = new Map<string, Array<{ x: number; y: number; z: number }>>();
    for (const b of raid.bosses) {
      const e = entryOf(b.id);
      spawnsOf.set(b.id, instSpawns.filter((s) => s.map === od.map && s.entry === e));
    }
    const objects = go.rows.filter((r) => go.num(r, 'id') === od.object && go.num(r, 'map') === od.map);
    const near = new Map<string, number>();
    for (const o of objects) {
      let best: string | null = null;
      let bd = Infinity;
      for (const b of raid.bosses) {
        for (const s of spawnsOf.get(b.id)!) {
          const d = Math.hypot(s.x - go.num(o, 'position_x'), s.y - go.num(o, 'position_y'), (s.z - go.num(o, 'position_z')) * 2);
          if (d < bd) [bd, best] = [d, b.id];
        }
      }
      // (An object by one of the bosses that share a chest is the chest's: the others have no table of their own.)
      if (best) near.set(chestHolder.get(best) ?? best, (near.get(chestHolder.get(best) ?? best) ?? 0) + 1);
    }
    const rows = glt.rows.filter((r) => glt.num(r, 'entry') === lootId && glt.num(r, 'ChanceOrQuestChance') > 0 && glt.num(r, 'mincountOrRef') > 0 && itemRows.has(glt.num(r, 'item')));
    for (const [bossId, n] of near) {
      const boss = raid.bosses.find((b) => b.id === bossId)!;
      const table = lootTables[boss.loot];
      if (!table || boss.loot === 'empty') throw new Error(`instanceObjects: ${bossId} has no loot table of its own to hold the object's items`);
      for (const r of rows) {
        const item = glt.num(r, 'item');
        const min = Math.max(1, glt.num(r, 'mincountOrRef'));
        const max = Math.max(min, glt.num(r, 'maxcount'));
        // The object is looted at its chance, n of them: each of the boss's kill gives all n at once.
        const row: LootRow = { chance: Math.min(100, glt.num(r, 'ChanceOrQuestChance')), item: `item:${item}`, min: min * n, max: max * n };
        (table.rows ??= []).push(row);
        extraItems.add(item);
      }
      runes.push({ boss: `${boss.name} (${bossId})`, n });
    }
  }

  /* --- item sets: those a piece of which drops in a dungeon, every piece of them imported --- */
  const setPieces = new Map<number, number[]>();
  for (const r of it.rows) {
    const set = it.num(r, 'ItemSet');
    if (set > 0) pushTo(setPieces, set, it.num(r, 'entry'));
  }
  report.sets.total = setPieces.size;
  const where = dropIndex(dj.dungeons, lootTables, new Set([...setPieces.values()].flat().map((e) => `item:${e}`)));
  for (const entries of setPieces.values()) if (entries.some((e) => where.has(`item:${e}`))) for (const e of entries) usedItems.add(e);
  // The quests' gear (given or to choose), like the tables' items.
  for (const e of questItems) usedItems.add(e);
  // The healing and mana potions (the merchant sells some): items of the world (their icon, the looted ones of the lines).
  for (const e of [...(cfg.healingPotions ?? []), ...(cfg.manaPotions ?? [])]) if (itemRows.has(e)) usedItems.add(e);
  // The warlock's stones (the Healthstones, the Firestones, the Spellstones): items of the world, whose use and held spells the combat build brings in.
  for (const e of [...Object.values(cfg.healthstones ?? {}), ...(cfg.stones ?? [])]) {
    // (A missing stone stops the import at the spell that makes it: « creates item … which is neither … », or a Create Healthstone with no effect.)
    if (itemRows.has(e)) usedItems.add(e);
  }
  // And their food and drink: items of the world too (their icon, the ones looted).
  const meals = innSupplies(T, it, itemRows, itemNames, report);
  for (const t of meals ? [...meals.food, ...meals.drink] : []) usedItems.add(Number(t.item!.slice(5)));
  // The general goods vendor's bags: items of the world too (their cells, their icon).
  const bags = merchantBags(T, it, itemRows, skip);
  for (const b of bags) usedItems.add(Number(b.item.slice(5)));

  // The heroes' starting outfits: items of the world too (their icon, their armor and durability).
  const outfits = client ? startOutfitsOf(client.startOutfit, it, itemRows, cfg) : { byPair: {} };
  const outfitOnly = new Set(Object.values(outfits.byPair).flatMap((race) => Object.values(race).flat()).filter((e) => !usedItems.has(e)));
  for (const e of outfitOnly) usedItems.add(e);

  /* --- crafting, the factions' goods and the turn-ins (crafting.ts): what each needs the world to have --- */
  const spellBook = new SpellBook(T('spell_template'));
  let craft: ReturnType<typeof planCrafting> | null = null;
  if (client?.spells && client.skillAbilities && client.spellFocus) {
    const looted = lootedItems(lootTables, Object.keys(lootTables).filter((k) => /^(creature|gobject|skin):/.test(k)));
    // The items a previous build found no row can drop (a condition on what the world lacks) are no source for a recipe or a turn-in.
    for (const e of noDrop) {
      looted.plain.delete(e);
      looted.quest.delete(e);
    }
    craft = planCrafting({
      T,
      it,
      itemRows,
      itemName: (id) => itemNames.get(id) ?? it.str(itemRows.get(id) ?? [], 'name'),
      config: Object.fromEntries(Object.entries(cfg.crafting).filter(([k]) => k !== '//')) as typeof cfg.crafting,
      client: { abilities: client.skillAbilities, enchantments: client.enchantments, castTimes: client.castTimes, focus: client.spellFocus, durations: client.spells.durations },
      factions: new Set(factionZones.keys()),
      dropped: looted.plain,
      questDropped: looted.quest,
      rewarded: questItems,
      questNames: new Set(zones.flatMap((z) => z.quests.map((q) => q.name))),
      have: usedItems,
      spellBook,
      classes: cfg.classes,
      exchangeZones: cfg.exchangeZones,
    });
    for (const e of craft.items) extraItems.add(e);
    // The tables of the containers a reagent comes out of (the clams' pearls) and of the disenchants of the world's gear.
    sink = extraItems;
    convertAll(craft.openEntries.keys(), 'item');
    convertAll(new Set([...craft.disenchantEntries.values()].map((d) => d.entry)), 'disenchant');
    sink = usedItems;
  }
  // The quest creatures' and objects' tables, and their items, last of all (crafting has not counted them as sources: the sim never draws a quest monster in a pull).
  sink = questExtra;
  convertAll(questLoot);
  convertAll(questObjectLoot, 'gobject');
  sink = usedItems;
  report.tables = Object.keys(lootTables).length;
  // They join the others last, in the order they were found; the ones no other source needs are crafting's alone.
  const baseItems = new Set(usedItems);
  for (const e of extraItems) usedItems.add(e);
  // The Hearthstone is an item of the world too (its icon, the bag's stone).
  if (itemRows.has(HEARTHSTONE)) questExtra.add(HEARTHSTONE);
  const questOnly = new Set([...questExtra].filter((e) => !usedItems.has(e)));
  const newQuestItems = questOnly.size;
  for (const e of questExtra) usedItems.add(e);
  // Classic's PvP (pvp.ts): the rank gear, the battleground factions' goods and the marks. Their items join the world last, and like
  // crafting's they are no sample of what a hero finds, so the durability tables leave them out.
  const pvpBuilt = client?.pvp ? buildPvp({ T, it, itemRows, factionNames: cfg.factions, pvpFactions: cfg.pvpFactions, client: client.pvp }) : null;
  const pvpOnly = new Set((pvpBuilt?.items ?? []).filter((e) => !usedItems.has(e)));
  for (const e of pvpOnly) usedItems.add(e);
  if (pvpBuilt) report.pvp = pvpBuilt.report;
  report.quests!.newItems = newQuestItems;
  const craftOnly = new Set([...extraItems].filter((e) => !baseItems.has(e)));

  /* --- items --- */
  const items: Record<string, Item> = {};
  const stones = client
    ? stoneResolver(T('spell_template'), it, itemRows, client.enchantments, ppmOf(T('spell_proc_item_enchant')), new Set([...Object.values(cfg.healthstones ?? {}), ...(cfg.stones ?? [])]))
    : null;
  const suffixBook = client ? new Suffixes(spellBook, T('item_enchantment_template'), client.properties, client.enchantments) : null;
  for (const id of usedItems) {
    const r = itemRows.get(id)!;
    const item = toItem(it, r, id, itemNames.get(id), cfg, packClasses);
    // A conjured stone: what using it casts, and the proc a held one gives the weapon.
    const stone = stones?.(id);
    if (stone?.cast) item.cast = stone.cast;
    if (stone?.heldProc) item.heldProc = stone.heldProc;
    items[item.id!] = item;
    report.items.total++;
    if (item.maxDur) report.items.durable++;
    // Gear's flat resistances, then its spells (equip, use, chance on hit), as the tooltip's lines; its random suffixes below.
    if (item.slot) {
      const spells: Array<{ id: number; trigger: number }> = [];
      for (let k = 1; k <= 5; k++) if (it.num(r, `spellid_${k}`) > 0) spells.push({ id: it.num(r, `spellid_${k}`), trigger: it.num(r, `spelltrigger_${k}`) });
      // A stone's use and its held passive are played (item.cast, item.heldProc), and the tooltip describes them from those: no bare name line.
      if (stone) for (let k = spells.length - 1; k >= 0; k--) if ((spells[k].trigger === 0 && spells[k].id === stone.cast?.spell) || (spells[k].trigger === 1 && spells[k].id === stone.heldBy)) spells.splice(k, 1);
      const { lines: spellLines, unmapped, combat } = spellBook.itemLines(spells);
      // The numbers behind the lines: the equip spells', and the flat resistances of the template.
      const res = resistanceNumbers((col) => it.num(r, col));
      if (Object.keys(res).length) mergeCombat(combat, { resist: res });
      if (Object.keys(combat).length) item.combat = combat;
      const lines = [...resistanceLines((col) => it.num(r, col)), ...spellLines];
      if (lines.length) {
        item.effects = lines;
        report.items.withEffects++;
        report.items.effectLines += lines.length;
      }
      for (const a of unmapped) report.items.unmappedAuras[a] = (report.items.unmappedAuras[a] ?? 0) + 1;
    }
    const prop = it.num(r, 'RandomProperty');
    if (prop) {
      if (!suffixBook) throw new Error(`item ${id} has a RandomProperty (${prop}): the client's ItemRandomProperties and SpellItemEnchantment tables are needed`);
      item.suffixPool = suffixBook.of(prop, id);
      report.items.randomSuffix++;
    }
    if (it.num(r, 'Quality') >= 5) report.items.legendary++;
  }

  const { sets, report: setLines } = buildSets(setPieces, where, items, cfg);
  report.sets.kept = setLines;

  /* --- start zones, the innkeepers' goods, the world map --- */
  const kept = new Set(zones.map((z) => z.id));
  const startZone: Record<string, string> = {};
  const problems: string[] = [];
  for (const [race, z] of Object.entries(cfg.raceStart)) {
    if (kept.has(`zone:${z}`)) startZone[race] = `zone:${z}`;
    else problems.push(`raceStart.${race}: zone ${z} has no monster to fight in the dump, so the world leaves it out`);
  }
  const unlimited = vendorUnlimited(T, it, itemRows);
  const potion = potionLine('potion', T, it, itemRows, itemNames, cfg.healingPotions, unlimited, problems);
  const mana = potionLine('mana', T, it, itemRows, itemNames, cfg.manaPotions, unlimited, problems);
  const supplies = meals && { ...meals, potion, mana };
  if (!supplies) problems.push(`supplies: the ${report.innkeepers} innkeepers' goods (npc_vendor, npc_vendor_template) lack a food or a drink sold from level 1: the world needs both`);
  if (!bags.length) problems.push("merchant.bags: no general bag (class 1, subclass 0) is sold without limit (npc_vendor, npc_vendor_template: maxcount 0): the Town's merchant needs one");
  if (problems.length || !supplies) throw new Error(problems.join('\n'));
  const worldMap = rasterize(spawns.filter((s) => s.zone !== null && kept.has(`zone:${s.zone}`)), cfg, art, report);
  // The zones' reputation factions, named from the config (the client names them: Faction.dbc), else « Faction <id> ».
  const reputations: Record<string, ReputationDef> = {};
  for (const [f, zs] of [...factionZones].sort((a, b) => a[0] - b[0])) {
    const name = cfg.factions?.[String(f)]?.trim();
    reputations[`faction:${f}`] = { id: `faction:${f}`, name: name || `Faction ${f}`, zones: zs };
  }
  // The flight masters' flyers (the client's TaxiNodes): each zone's creature for each side, with its display from the dump.
  const flyers: World['flyers'] = [];
  if (client) {
    const kept2 = new Set(zones.map((z) => Number(z.id.slice(5))));
    const sums = new Map<number, { map: number; x: number; y: number; n: number }>();
    for (const s of spawns) {
      if (s.zone === null || !kept2.has(s.zone)) continue;
      const a = sums.get(s.zone) ?? { map: s.map, x: 0, y: 0, n: 0 };
      a.x += s.x;
      a.y += s.y;
      a.n++;
      sums.set(s.zone, a);
    }
    const anchors = new Map([...sums].map(([z, a]) => [z, { map: a.map, x: a.x / a.n, y: a.y / a.n }]));
    const pick = zoneFlyers(taxiNodes(client.taxi), (n) => zoneAt(n.map, n.x, n.y), anchors);
    const used = new Set<number>();
    for (const z of zones) {
      const f = pick.get(Number(z.id.slice(5)));
      if (!f) throw new Error(`${z.id}: no spawn to anchor its flight master`);
      z.flyers = { alliance: `npc:${f.alliance}`, horde: `npc:${f.horde}` };
      used.add(f.alliance);
      used.add(f.horde);
    }
    for (const entry of [...used].sort((a, b) => a - b)) {
      const row = templates.get(entry);
      const display = row ? displayOf(row) : 0;
      if (!row || !display) throw new Error(`The flyer creature ${entry} (TaxiNodes) has no creature_template with a model in the dump`);
      flyers.push({ id: `npc:${entry}`, name: ct.str(row, 'Name'), display });
    }
    // The zones' real people: their service NPCs by side and race (a race of the side, or a neutral NPC race; a neutral template counts for both sides).
    const sideRaces = (side: PeopleSide) => new Set(BASE.races.filter((r) => r.faction === side).map((r) => r.id));
    const tally = tallyPeople(
      spawns.filter((s): s is Spawn & { zone: number } => s.zone !== null && kept2.has(s.zone)),
      (e) => {
        const row = templates.get(e);
        return row && { npcFlags: ct.num(row, 'NpcFlags'), faction: ct.num(row, 'Faction'), display: displayOf(row) };
      },
      lookups!,
      { alliance: sideRaces('alliance'), horde: sideRaces('horde') },
      new Set(BASE.npcRaces.map((r) => r.id)),
    );
    const sorted = (m: Record<string, number> = {}) => Object.fromEntries(Object.entries(m).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    for (const z of zones) {
      const t = tally.byZone.get(Number(z.id.slice(5)));
      z.townRaces = { alliance: sorted(t?.alliance), horde: sorted(t?.horde) };
    }
    report.people = { skipped: tally.skipped, counted: tally.counted };
  }
  // Where the quests happen, the zones' service NPCs and nodes (places.ts): positions in yards, from the labelled spawn points.
  if (client?.places) {
    if (!cfg.positions) throw new Error('config.positions is missing: places.ts needs its noWay and strays lists (empty ones will do)');
    const goods = new Map<number, number[]>();
    for (const name of ['npc_vendor', 'npc_vendor_template']) {
      const t = T(name);
      for (const r of t.rows) pushTo(goods, (name === 'npc_vendor' ? 1 : -1) * t.num(r, 'entry'), t.num(r, 'item'));
    }
    const supplyItem = (id: number): boolean => {
      const row = itemRows.get(id);
      return !!row && it.num(row, 'class') === 0 && !!SUPPLY_CATEGORY[it.num(row, 'spellcategory_1')];
    };
    report.places = planPlaces({
      cfg: cfg.positions,
      areas: client.places.areas,
      classes: cfg.classes,
      skills: new Map<number, string>([...Object.entries(cfg.professions), ...Object.entries(cfg.crafting).filter(([, c]) => !c.with)].filter(([k]) => k !== '//').map(([id, p]) => [p.skill, id] as [number, string])),
      pools: {
        limit: (k) => (k.startsWith('group:') ? groupMax.get(Number(k.slice(6))) : poolMax.get(Number(k.slice(5)))) ?? 0,
        parent: (k) => {
          const up = k.startsWith('pool:') ? poolParent.get(Number(k.slice(5))) : undefined;
          return up ? `pool:${up.pool}` : null;
        },
        chance: (k) => (k.startsWith('pool:') ? poolParent.get(Number(k.slice(5)))?.chance : undefined) ?? 0,
      },
      zones,
      uiMapAssignments: client.places.uiMapAssignments,
      areaTriggers: client.places.areaTriggers,
      areaChain: areaChainOf(client.places.areas, client.places.terrain),
      factions: client.factions,
      T,
      ct,
      it,
      got,
      creatures: spawns,
      objectSpawnsOf: (wanted) => {
        const out: Spawn[] = [];
        readSpawns(go, 'object', goSpawnEntries, goEventOnly, objectPools, out, (entries) => entries.some(([e]) => wanted.has(e)));
        labelByNeighbours(out, out.length ? seeds() : [], cfg, { neighbours: 0, unlabeled: 0 }, () => null);
        return out;
      },
      nodeEntries,
      chests: chestTpl,
      quartermasters: { of: quartermasters({ goods: craft?.factionGoods ?? {}, turnIns: craft?.turnIns ?? [], T }), factions: Object.keys(reputations), nameOf: (f) => reputations[f]?.name ?? f },
      instanceCreatures: instSpawns,
      instanceNames: new Map((cfg.dungeons ?? []).map((d) => [d.map, d.name ?? `map ${d.map}`] as const)),
      seasonal: new Set([...seasonal, ...neverMet]),
      nameOf: (e) => (creatureNames.get(e) ?? (templates.has(e) ? ct.str(templates.get(e)!, 'Name') : '')).trim(),
      sellsSupplies: (e) => {
        const row = templates.get(e);
        if (!row) return false;
        const tpl = ct.num(row, 'VendorTemplateId');
        return [...(goods.get(e) ?? []), ...(tpl ? (goods.get(-tpl) ?? []) : [])].some(supplyItem);
      },
    });
    // The people who stand inside an instance (a quartermaster in Blackrock Depths): on each dungeon or raid of the map.
    for (const [map, people] of report.places.instancePeople) {
      for (const d of [...dj.dungeons, ...dj.raids]) if (dj.wings.some((w) => w.id === d.id && w.map === map)) d.people = people;
    }
  }
  // The boats and zeppelins (transports.ts, #306): the docks, their sides and the crossing times, from the dump's transports and the client's taxi paths.
  let transports: World['transports'];
  if (client?.places && client.transportPaths) {
    // A dock's zone is the one whose own town stands nearest among the zones whose box holds it (the boxes overlap: Ratchet is the Barrens', inside Durotar's box).
    const dockZones: DockZone[] = zones.flatMap((z) => (z.extent ? [{ id: Number(z.id.slice(5)), map: z.extent.map, box: z.extent.box, spots: [...(z.places?.inns ?? []), ...(z.places?.flights ?? []), ...(z.places?.vendors ?? []), ...(z.places?.graveyards ?? [])].map((p) => p.at) }] : []));
    const planned = planTransports({ templates: T('gameobject_template'), transports: T('transports'), pathNodes: client.transportPaths, taxi: client.taxi, zoneOf: (map, x, y) => dockZone(dockZones, map, x, y) });
    transports = planned.transports;
    report.transports = planned.report.summary;
  }
  // The flight network (flights.ts, #326): the flight masters and the lines between them, from the client's taxi tables and the dump's flight masters.
  let flights: World['flights'];
  if (client?.places && client.transportPaths && client.taxiPaths) {
    // A node is of the zone its master is listed in (places.ts: the ground he stands on, #507), so the network and the zones' marks agree; of none when the world lists him nowhere (Moonglade's).
    const masters = zones.flatMap((z) => (z.places?.flights ?? []).map((f) => ({ entry: f.entry, at: f.at, zone: Number(z.id.slice(5)) })));
    const planned = planFlights({ taxi: client.taxi, paths: client.taxiPaths, pathNodes: client.transportPaths, factions: client.factions, templates: ct, creatures: T('creature'), spawnEntries: T('creature_spawn_entry'), objects: T('gameobject_template'), zoneOf: (entry, x, y) => masters.find((m) => m.entry === entry && Math.hypot(m.at[0] - x, m.at[1] - y) < 2)?.zone ?? null });
    flights = planned.flights;
    report.flights = planned.report.summary;
  }
  // The spells, the creatures' combat sheets, the class spells and the level tables.
  const combat = buildCombat({
    cfg,
    tables: T,
    templates,
    ct,
    entries: [
      ...zones.flatMap((z) => [...z.mobs, ...(z.questMobs ?? [])].map((m) => entryOf(m.id))),
      ...questCreatures,
      // Alterac Valley's generals, captains, marshals and guards (pvp.ts): their sheets are the world's too.
      ...(pvpBuilt?.creatures ?? []),
      ...scriptSummonEntries(cfg.scriptSummons, new Set([...dj.dungeons, ...dj.raids].flatMap((d) => d.bosses.map((b) => entryOf(b.id)))), (e) => { const row = templates.get(e); return !!row && !!displayOf(row); }),
      ...[...dj.dungeons, ...dj.raids].flatMap((d) => [...d.bosses.map((b) => entryOf(b.id)), ...d.bosses.flatMap((b) => (b.adds ?? []).map((m) => entryOf(m.id))), ...[...d.packs, ...(d.patrols ?? [])].flatMap((p) => p.mobs.map((m) => entryOf(m.id)))]),
    ],
    of: { name: (entry, row) => creatureNames.get(entry) ?? ct.str(row, 'Name'), display: displayOf, looks: (r) => { const { display: _x, ...rest } = looksOf(r); return rest; } },
    bosses: { entries: [...dj.dungeons, ...dj.raids].flatMap((d) => d.bosses.map((b) => entryOf(b.id))), files: opts.bossFiles ?? [], lenient: opts.lenientBosses ?? false },
    races: BASE.races,
    client: client?.spells && { ...client.spells, conjured: conjuredResolver(T, it, itemRows, itemNames), soulstone: soulstoneResolver(it, itemRows, cfg.soulstones ?? {}), poison: poisonResolver(T('spell_template'), it, itemRows, client.enchantments), stone: stones ? (id: number) => { const s = stones(id); return s && { item: s.item, spells: s.spells }; } : undefined, healthstones: cfg.healthstones, enchantPpm: ppmLookup(T('spell_proc_item_enchant')) },
    talents: client?.talentTables && { ...client.talentTables, hand: readHandTables(opts.talentFiles ?? [], Object.values(cfg.classes)), onUnclassified: opts.onUnclassified },
    racials: client?.talentTables && cfg.racials ? { config: cfg.racials, hand: opts.racialHand ?? {} } : undefined,
    hunterPets: client?.skillAbilities && client.creatureFamilies && client.creatureSpellData ? { families: client.creatureFamilies, abilities: client.skillAbilities, spellData: client.creatureSpellData } : undefined,
  });
  // What a boss's script says of its pull (BossDef.startHp, BossDef.awayMs), read from its written list.
  for (const d of [...dj.dungeons, ...dj.raids]) for (const b of d.bosses) Object.assign(b, combat.bossFields.get(entryOf(b.id)) ?? {});
  // The gathering professions: the trainers' rows, the client's cast times, and the twelve gathering spells (no modeled effect).
  const gathering = client
    ? buildProfessions({
        trainer: T('npc_trainer'),
        spells: T('spell_template'),
        cfg: cfg.professions,
        client: { spellMisc: client.spellMisc, castTimes: client.castTimes, manifest: client.manifest, hasIcon: client.hasIcon },
      })
    : null;
  if (gathering) {
    report.professions = gathering.report;
    for (const d of gathering.spells) combat.sections.spells[d.id] = d;
  }
  // What a creature's death pays in reputation (creature_onkill_reputation), for the factions the world keeps: positive values only,
  // up to the standing MaxStanding (a rank index, 0 Hated … 7 Exalted).
  const kr = T('creature_onkill_reputation');
  let repCreatures = 0;
  let repRows = 0;
  for (const r of kr.rows) {
    const def = combat.sections.creatures[`npc:${kr.num(r, 'creature_id')}`];
    if (!def) continue;
    const pays = [1, 2]
      .map((i) => ({ faction: kr.num(r, `RewOnKillRepFaction${i}`), value: kr.num(r, `RewOnKillRepValue${i}`), cap: kr.num(r, `MaxStanding${i}`) }))
      .filter((p) => factionZones.has(p.faction) && p.value > 0)
      .map((p) => ({ faction: `faction:${p.faction}`, value: p.value, cap: p.cap }));
    if (!pays.length) continue;
    def.repOnKill = pays;
    repCreatures++;
    repRows += pays.length;
  }
  // The consumables that lay a timed aura: their use spell and the spell that lays the aura, parsed into the world's spells.
  if (craft && client?.spells) {
    const parser = new SpellParser(
      { spells: T('spell_template'), chain: T('spell_chain'), bonus: T('spell_bonus_data'), threat: T('spell_threat'), creatureSpells: T('creature_template_spells'), cone: T('spell_cone'), scripts: T('spell_scripts'), scriptTargets: T('spell_script_target') },
      client.spells,
      cfg.executeLines ?? [],
    );
    const have = new Set(Object.keys(combat.sections.spells).map(Number));
    const parsed: Array<import('../../src/content/types.ts').SpellDef> = [];
    for (const { use, aura } of craft.buffSpells.values()) {
      for (const id of new Set([use, aura])) {
        if (have.has(id) || !parser.has(id)) continue;
        const def = parser.parse(id, { strict: false });
        if (def) parsed.push(def);
      }
    }
    expandSpells(parser, parsed);
    for (const [id, def] of [...parser.parsed].sort((a, b) => a[0] - b[0])) if (!have.has(id)) combat.sections.spells[id] = def;
    // A buff whose aura spell did not parse into something the engine plays is not playable.
    for (const b of Object.values(craft.buffs)) if (b.playable && !combat.sections.spells[b.aura]?.effects.length) b.playable = false;
    craft.report.buffs.playable = Object.values(craft.buffs).filter((b) => b.playable).length;
    craft.report.buffs.unplayable = Object.keys(craft.buffs).length - craft.report.buffs.playable;
  }
  if (craft) report.crafting = { ...craft.report, skinTables: instanceSkin.size, runes, repOnKill: { creatures: repCreatures, rows: repRows } };
  // The disenchants and openables the world keeps (items it has).
  const disenchant: World['disenchant'] = {};
  for (const [id, d] of [...(craft?.disenchantEntries ?? [])].sort((a, b) => a[0] - b[0])) disenchant[`item:${id}`] = { table: `disenchant:${d.entry}`, skill: d.skill };
  const openables: World['openables'] = {};
  for (const e of [...(craft?.openEntries.keys() ?? [])].sort((a, b) => a - b)) openables[`item:${e}`] = `item:${e}`;
  // Where each race starts (starts.ts): the dump's playercreateinfo, once the zones have their extents (a build with no client export has none: no start spot).
  const starts = zones.some((z) => z.extent) ? planStarts({ table: T('playercreateinfo'), raceIds: cfg.raceIds, classes: cfg.classes, startZone, zones }) : null;
  if (starts?.problems.length) throw new Error(starts.problems.join('\n'));
  // Every section, empty ones included (a dump without a raid instance has `raids: []`).
  const world: World = {
    hero: { startZone, ...(cfg.startLevel ? { startLevel: cfg.startLevel } : {}), ...(starts ? { startAt: starts.startAt, ...(Object.keys(starts.startAtClass).length ? { startAtClass: starts.startAtClass } : {}) } : {}) },
    startOutfits: Object.fromEntries(Object.entries(outfits.byPair).map(([race, by]) => [race, Object.fromEntries(Object.entries(by).map(([cls, ids]) => [cls, ids.map((e) => `item:${e}`)]))])),
    zones,
    lootTables,
    conditions: {},
    items,
    suffixes: suffixBook?.defs ?? {},
    suffixPools: suffixBook?.pools ?? {},
    reputations,
    dungeons: dj.dungeons,
    raids: dj.raids,
    sets,
    worldMap,
    supplies,
    merchant: { bags, reagents: craft?.merchant.reagents ?? [], recipes: craft?.merchant.recipes ?? [] },
    achievements: [],
    flyers,
    ...combat.sections,
    spellGroups: attachSpellGroups(combat.sections.spells),
    professions: gathering?.professions ?? [],
    crafting: craft?.crafting ?? { professions: [], recipes: [], enchants: {} },
    factionGoods: craft?.factionGoods ?? {},
    turnIns: craft?.turnIns ?? [],
    exchanges: craft?.exchanges ?? [],
    disenchant,
    openables,
    buffs: craft?.buffs ?? {},
    // The procedural items wear like what drops: a starting outfit's points aren't theirs to take after.
    objects: questObjects,
    hearthstone: hearthstoneOf(it, itemRows, T('spell_template')),
    durability: buildDurability(client, Object.fromEntries(Object.entries(items).filter(([id]) => !outfitOnly.has(Number(id.slice(5))) && !craftOnly.has(Number(id.slice(5))) && !questOnly.has(Number(id.slice(5))) && !pvpOnly.has(Number(id.slice(5))))), report.items.procMissing),
    ...(pvpBuilt ? { pvp: pvpBuilt.pvp } : {}),
    ...(transports ? { transports } : {}),
    ...(flights ? { flights } : {}),
  };
  report.combat = combat.report;
  /* --- the loot conditions, folded for the world as it stands: its items and its kept quests (#168) --- */
  // An item whose every drop row a condition leaves out, and that nothing else mentions (no quest gives, asks or rewards it, no vendor, recipe,
  // set, turn-in, openable or outfit), has no way into the game: it leaves the world, the others keeping their order. What holds an item the
  // world no longer has is then never met, so the fold runs again until nothing more goes. The durability tables above were built from the
  // items before this, so they stay what they were.
  const keptQuestIds = new Set(zones.flatMap((z) => z.quests.map((q) => q.id!)));
  const fromRows = rowItems(lootTables);
  let lostIds: string[] = [];
  for (;;) {
    const fold = new CondFolder(rawConds, { ...staticEnv(skillLines, new Set(cfg.zones.map((z) => z.id)), commission), hasItem: (e) => `item:${e}` in items, hasQuest: (e) => keptQuestIds.has(`quest:${e}`) });
    world.conditions = settleRows(lootTables, fold, report.conditions);
    const left = rowItems(lootTables);
    lostIds = [...fromRows].filter((x) => !left.has(x)).sort();
    const { items: _items, conditions: _conditions, disenchant: _disenchant, ...sections } = world;
    const gone = unreferenced(lostIds.filter((id) => id in items), sections);
    if (!gone.length) break;
    for (const id of gone) {
      const it2 = items[id];
      report.conditions.removed.push({ id, name: it2.name });
      report.items.total--;
      if (it2.maxDur) report.items.durable--;
      if (it2.suffixPool) report.items.randomSuffix--;
      if (it2.effects?.length) {
        report.items.withEffects--;
        report.items.effectLines -= it2.effects.length;
      }
      if (it2.quality === 'purple' && it.num(itemRows.get(Number(id.slice(5)))!, 'Quality') >= 5) report.items.legendary--;
      delete items[id];
      // (A disenchant entry is the world's gear's own: it goes with the item.)
      delete world.disenchant[id];
    }
  }
  report.conditions.lost = lostIds.map((id) => ({ id, name: items[id]?.name ?? report.conditions.removed.find((x) => x.id === id)?.name ?? id, kept: id in items }));
  report.conditions.takenWithValue2 = staticFold.takenWithValue2.size;
  report.conditions.undroppable = undroppableGoals({ zones, lootTables, objects: questObjects });
  return { world, report };
}

/* ---------- the starting outfits ---------- */

/**
 * What each playable race × class is created wearing, the client's CharStartOutfit: the items with a place on the doll
 * (no food, hearthstone or ammo). A shirt is kept: it has its own cosmetic slot, under any chest piece. Both sexes of a pair wear the same, in Classic's table; a difference is an error rather than a guess.
 */
function startOutfitsOf(table: ClientTable, it: Cols, itemRows: Map<number, Value[]>, cfg: ImportConfig): { byPair: Record<string, Record<string, number[]>> } {
  const byPair: Record<string, Record<string, number[]>> = {};
  const races = new Set(BASE.races.map((r) => r.id));
  for (const row of table.rows) {
    const race = RACE_OF_CHR[Number(row.RaceID)];
    const cls = cfg.classes[row.ClassID];
    if (!race || !cls || !races.has(race)) continue;
    const inv = (e: number) => it.num(itemRows.get(e)!, 'InventoryType');
    const ids = row.ItemID.split(',').map(Number).filter(Boolean);
    for (const e of ids) if (!itemRows.has(e)) throw new Error(`CharStartOutfit ${row.ID}: item ${e} is not in item_template`);
    const worn = ids.filter((e) => !!INV_SLOT[inv(e)] && [2, 4].includes(it.num(itemRows.get(e)!, 'class')));
    const had = byPair[race]?.[cls];
    if (had && [...had].sort().join() !== [...worn].sort().join()) throw new Error(`CharStartOutfit: ${race} ${cls} wears different items by sex (${had.join()} / ${worn.join()})`);
    (byPair[race] ??= {})[cls] = worn;
  }
  return { byPair };
}

/* ---------- durability ---------- */

/** The qualities' rows of the client's DurabilityQuality: (quality + 1) × 2. */
const DURABILITY_QUALITY_ROW: Partial<Record<Quality, number>> = { gray: 2, white: 4, green: 6, blue: 8, purple: 10 };

/**
 * The client's DurabilityCosts (item level → the 21 weapon subclasses' then the 8 armor subclasses' multipliers) and
 * DurabilityQuality (the float32 as the CSV prints it, which C++ promotes to double), and for each procedural item base × quality
 * (sim/items.ts makeItem: the group's bonus, the faction's item) the median MaxDurability of the world's items of its kind (0 for
 * the kinds that have none) and their most common repair column. A kind the world has no item of at that quality takes the
 * kind's items of every quality; a kind with none at all has no entry and is named in `missing` (the import stops on it: index.ts).
 */
function buildDurability(client: ImportClient | undefined, items: Record<string, Item>, missing: string[]): World['durability'] {
  const empty: World['durability'] = { costs: {}, quality: {} as World['durability']['quality'], proc: {} };
  if (!client) return empty;
  const costs: World['durability']['costs'] = {};
  for (const row of client.durabilityCosts.rows) {
    const mult = [...row.WeaponSubClassCost.split(','), ...row.ArmorSubClassCost.split(',')].map(Number);
    if (mult.length !== 29 || mult.some((n) => !Number.isFinite(n))) throw new Error(`DurabilityCosts ${row.ID}: expected 21 weapon and 8 armor multipliers`);
    costs[Number(row.ID)] = mult;
  }
  const qrows = new Map(client.durabilityQuality.rows.map((r) => [Number(r.ID), Number(r.Data)]));
  const quality = {} as World['durability']['quality'];
  for (const [q, id] of Object.entries(DURABILITY_QUALITY_ROW) as Array<[Quality, number]>) {
    const v = qrows.get(id);
    if (v === undefined || !Number.isFinite(v)) throw new Error(`DurabilityQuality ${id} (${q}) is missing`);
    quality[q] = v;
  }
  const kinds = Object.values(items).filter((i) => i.slot);
  const proc: World['durability']['proc'] = {};
  for (const b of BASE.itemBases) {
    const sameKind = kinds.filter((i) => i.slot === b.slot && i.kind === b.kind && (i.type ?? '') === b.typeLabel && i.hand === b.hand);
    for (const q of ['white', 'green', 'blue', 'purple'] as const) {
      const key = durabilityKey(q, b.slot, b.kind, b.typeLabel, b.hand);
      const at = sameKind.filter((i) => i.quality === q);
      const from = at.length ? at : sameKind;
      if (!from.length) {
        missing.push(key);
        continue;
      }
      const pts = from.map((i) => i.maxDur ?? 0).sort((x, y) => x - y);
      const maxDur = pts[Math.floor(pts.length / 2)];
      const cols = new Map<number, number>();
      for (const i of from) if (i.dcost !== undefined) cols.set(i.dcost, (cols.get(i.dcost) ?? 0) + 1);
      const dcost = maxDur > 0 ? [...cols].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0][0] : 0;
      proc[key] = { maxDur, dcost };
    }
  }
  return { costs, quality, proc };
}

/* ---------- Classic's quest gates ---------- */

/** What a quest's giver asks besides a level (quest_template): a standing with a faction, a free exclusive group. */
interface QuestGate {
  /** RequiredMinRepFaction (0: none) and RequiredMinRepValue: the faction's points, as the sim counts them (Neutral 0). */
  faction: number;
  min: number;
  /** ExclusiveGroup: > 0, only one quest of the group is offered. */
  group: number;
  /** From one of the zone's subzones (the report's tally). */
  sub: boolean;
}

/**
 * Classic's gates on each zone's list (`gates`: by zone, each quest's, by index), once the world's factions are known
 * (`kept`: the zones' own). A standing with a faction the world doesn't keep (Brood of Nozdormu, which starts Hated;
 * the battlegrounds'; the Wintersaber Trainers) is one the hero never earns: the quest is left out. One with a faction
 * it keeps waits for those points (QuestDef.minRep), last in the list (by the points, then in the list's order), so
 * the zone's other quests don't wait behind it (sim zone.ts questsLeft); none asked under Neutral, where the sim's
 * hero starts. An exclusive group stays whole (QuestDef.exclusive, v120). The tallies (said) follow.
 */
function questGates(gates: ReadonlyArray<{ zone: ZoneDef; line: ZoneReport; said: QuestTally; of: QuestGate[] }>, kept: ReadonlySet<number>): void {
  for (const { zone, line, said, of } of gates) {
    const open: QuestDef[] = [];
    const late: QuestDef[] = [];
    zone.quests.forEach((q, i) => {
      const { faction, min, sub } = of[i];
      const out = faction && !kept.has(faction) ? 'reputation' : null;
      if (out) {
        said.gated[out]++;
        const R = q.reward ?? {};
        if (R.items || R.choices) said.gear--;
        if (R.choices) said.choice--;
        if (R.food || R.drink) said.supplies--;
        if (q.text?.details) said.text--;
        if (q.giver) said.giver--;
        if (q.giverLook) said.giverLook--;
        if (sub) said.subzone--;
        return;
      }
      if (faction && min > 0) {
        q.minRep = { faction: `faction:${faction}`, min };
        said.gated.waiting++;
        late.push(q);
      } else open.push(q);
    });
    late.sort((a, b) => a.minRep!.min - b.minRep!.min);
    zone.quests = [...open, ...late];
    line.quests = zone.quests.length;
  }
}

/* ---------- the Hearthstone ---------- */

/** The Hearthstone's (item 6948) cooldown: its use spell's category cooldown (Classic's hour), the item's own when it sets one. */
function hearthstoneOf(it: Cols, itemRows: Map<number, Value[]>, st: Cols): World['hearthstone'] {
  const row = itemRows.get(HEARTHSTONE);
  if (!row) throw new Error(`The Hearthstone (item ${HEARTHSTONE}) is missing from item_template`);
  const spell = st.rows.find((r) => st.num(r, 'Id') === it.num(row, 'spellid_1'));
  const cooldownMs = Math.max(it.num(row, 'spellcategorycooldown_1'), it.num(row, 'spellcooldown_1'), spell ? st.num(spell, 'CategoryRecoveryTime') : 0, spell ? st.num(spell, 'RecoveryTime') : 0);
  if (cooldownMs <= 0) throw new Error(`The Hearthstone's use spell (${it.num(row, 'spellid_1')}) has no cooldown in the dump`);
  return { item: `item:${HEARTHSTONE}`, cooldownMs };
}
const HEARTHSTONE = 6948;

/* ---------- quest XP ---------- */

/**
 * A quest's full XP as the classic core computes it (Quest::XPValue): the money it pays at the top level
 * instead, over 0.6 (over 1.2 to 6 for quests above level 60). 0 when it has none.
 */
export function questXpOf(rewMoneyMaxLevel: number, questLevel: number): number {
  if (rewMoneyMaxLevel <= 0) return 0;
  const div = questLevel >= 65 ? 6 : questLevel === 64 ? 4.8 : questLevel === 63 ? 3.6 : questLevel === 62 ? 2.4 : questLevel === 61 ? 1.2 : 0.6;
  return Math.round(rewMoneyMaxLevel / div);
}

/* ---------- the innkeepers' food and drink ---------- */

/** An item's spell category when it is eaten or drunk (the client's Food and Drink categories). */
const SUPPLY_CATEGORY: Record<number, MealKind> = { 11: 'food', 59: 'drink' };
/** The aura a food (Food, SPELL_AURA_MOD_REGEN) and a drink (Drink, SPELL_AURA_MOD_POWER_REGEN) cast while eaten. */
const SUPPLY_AURA: Record<MealKind, number> = { food: 84, drink: 85 };
/**
 * The seconds of the Food and Drink spells' durations (SpellDuration.dbc, which the dump doesn't have): 18, 21, 24, 27
 * and 30 s for the innkeepers' tiers. Another index: no heal (the base's curve is used).
 */
const SPELL_DURATION_SEC: Record<number, number> = { 9: 30, 85: 18, 86: 21, 106: 24, 205: 27 };

/**
 * A food's or drink's numbers from its item row: its spell's aura points a tick (EffectBasePoints1 + its dice, at least 1) every
 * tick (its amplitude, else the core's 5 s for these auras) over the spell's duration: 61 life in 18 s for the bread.
 */
function supplyMaker(T: (name: string) => Cols, it: Cols): { healOf: (row: Value[], kind: MealKind) => Pick<SupplyTier, 'heal' | 'seconds'> } {
  const st = T('spell_template');
  const spells = new Map<number, Value[]>(st.rows.map((r) => [st.num(r, 'Id'), r]));
  const healOf = (row: Value[], kind: MealKind): Pick<SupplyTier, 'heal' | 'seconds'> => {
    const sp = spells.get(it.num(row, 'spellid_1'));
    if (!sp || st.num(sp, 'EffectApplyAuraName1') !== SUPPLY_AURA[kind]) return {};
    const seconds = SPELL_DURATION_SEC[st.num(sp, 'DurationIndex')];
    if (!seconds) return {};
    const perTick = st.num(sp, 'EffectBasePoints1') + Math.max(1, st.num(sp, 'EffectBaseDice1'));
    const tick = (st.num(sp, 'EffectAmplitude1') || 5000) / 1000;
    const heal = Math.floor((perTick * seconds) / tick);
    return heal > 0 ? { heal, seconds } : {};
  };
  return { healOf };
}

/** spell_proc_item_enchant as a spell → procs per minute table (the core keys it by the first rank's spell id; the later ranks of an enchant's spell have no row). */
function ppmOf(t: Cols): Map<number, number> {
  return new Map(t.rows.map((r) => [t.num(r, 'entry'), Number(t.get(r, 'ppmRate'))]));
}
const ppmLookup = (t: Cols): ((spell: number) => number | undefined) => {
  const m = ppmOf(t);
  return (spell) => (m.get(spell) || undefined);
};

/**
 * The warlock's conjured stones (the config's `healthstones` and `stones` items): what each does, read from the item's spell slots. `cast`: the spell of its Use slot
 * (spelltrigger 0) with the cooldown the item carries (spellcategory, spellcategorycooldown, spellcooldown). `heldProc`: a stone held in the off hand whose Equip slot (spelltrigger 1) is a
 * periodic trigger (aura 23) of a held-item enchant (effect 92: the Firestone) gives the weapon in the main hand the enchantment's proc (the client's SpellItemEnchantment, type 1,
 * `EffectArg` the spell): CMaNGOS rolls it at the enchantment's `EffectPointsMin` percent, else at the spell_proc_item_enchant ppm, else at Unit::GetWeaponProcChance (weapon speed in
 * seconds × 1.8 percent, the main hand's rule: `perSec` 1.8). `spells` are the world spells the item brings (its cast, its proc). Null for any other item.
 */
function stoneResolver(
  sp: Cols,
  it: Cols,
  itemRows: Map<number, Value[]>,
  enchantments: ClientTable,
  ppm: Map<number, number>,
  stones: ReadonlySet<number>,
): (itemId: number) => { item: string; spells: number[]; cast?: NonNullable<Item['cast']>; heldProc?: NonNullable<Item['heldProc']>; heldBy?: number } | null {
  const rows = new Map<number, Value[]>();
  for (const r of sp.rows) rows.set(sp.num(r, 'Id'), r);
  const enchants = new Map<string, Record<string, string>>();
  for (const r of enchantments.rows) enchants.set(r.ID, r);
  const positive = (n: number): number | undefined => (n > 0 ? n : undefined);
  return (id) => {
    const item = itemRows.get(id);
    if (!item || !stones.has(id)) return null;
    let cast: NonNullable<Item['cast']> | undefined;
    let heldProc: NonNullable<Item['heldProc']> | undefined;
    let heldBy: number | undefined;
    for (let k = 1; k <= 5; k++) {
      const spell = it.num(item, `spellid_${k}`);
      if (spell <= 0) continue;
      const trigger = it.num(item, `spelltrigger_${k}`);
      if (trigger === 0) {
        const category = positive(it.num(item, `spellcategory_${k}`));
        const categoryMs = positive(it.num(item, `spellcategorycooldown_${k}`));
        const cooldownMs = positive(it.num(item, `spellcooldown_${k}`));
        cast = { spell, ...(category ? { category } : {}), ...(categoryMs ? { categoryMs } : {}), ...(cooldownMs ? { cooldownMs } : {}) };
      } else if (trigger === 1) {
        const equip = rows.get(spell);
        for (let j = 1; equip && j <= 3; j++) {
          if (sp.num(equip, `EffectApplyAuraName${j}`) !== 23) continue;
          const effect = rows.get(sp.num(equip, `EffectTriggerSpell${j}`));
          const held = effect && [1, 2, 3].find((i) => sp.num(effect, `Effect${i}`) === 92);
          if (!effect || !held) continue;
          const ench = enchants.get(String(sp.num(effect, `EffectMiscValue${held}`)));
          if (!ench || (ench.Effect ?? '').split(',')[0] !== '1') throw new Error(`stone ${id}: the held enchant of spell ${sp.num(effect, 'Id')} is not a combat proc (SpellItemEnchantment type 1)`);
          const proc = Number((ench.EffectArg ?? '').split(',')[0]);
          if (!rows.has(proc)) throw new Error(`stone ${id}: the enchant's proc spell ${proc} is not in spell_template`);
          const chance = positive(Number((ench.EffectPointsMin ?? '').split(',')[0]));
          const rate = ppm.get(proc);
          heldProc = { spell: proc, ...(chance ? { chance } : rate ? { ppm: rate } : { perSec: 1.8 }) };
          heldBy = spell;
        }
      }
    }
    if (!cast && !heldProc) return null;
    return { item: `item:${id}`, spells: [...(cast ? [cast.spell] : []), ...(heldProc ? [heldProc.spell] : [])], ...(cast ? { cast } : {}), ...(heldProc ? { heldProc, heldBy } : {}) };
  };
}

/** The Soulstone a CREATE_ITEM spell makes: the item's spell, when the config's table (the core's) knows it, what it lets its holder cast, and the item's cooldown; null otherwise. */
function soulstoneResolver(it: Cols, itemRows: Map<number, Value[]>, uses: Readonly<Record<string, number>>): (itemId: number) => { held: number; use: number; category: number; categoryMs: number } | null {
  return (id) => {
    const row = itemRows.get(id);
    const held = row ? it.num(row, 'spellid_1') : 0;
    const use = uses[String(held)];
    return use && row ? { held, use, category: it.num(row, 'spellcategory_1'), categoryMs: it.num(row, 'spellcategorycooldown_1') } : null;
  };
}

/**
 * The weapon poison a CREATE_ITEM spell makes: the item's use spell (spellid_1) is an ENCHANT_ITEM_TEMPORARY (effect 54) whose enchantment, in
 * the client's SpellItemEnchantment, is a combat proc (type 1): `EffectArg` the spell a hit casts, `EffectPointsMin` its chance in percent.
 * Instant Poison's item 6947 → spell 8679 → enchantment 323 → proc spell 8680 at 20 %. Null for any other item.
 */
export function poisonResolver(sp: Cols, it: Cols, itemRows: Map<number, Value[]>, enchantments: ClientTable): (itemId: number) => { spell: number; chance: number } | null {
  const rows = new Map<number, Value[]>();
  for (const r of sp.rows) rows.set(sp.num(r, 'Id'), r);
  const enchants = new Map<string, Record<string, string>>();
  for (const r of enchantments.rows) enchants.set(r.ID, r);
  return (id) => {
    const item = itemRows.get(id);
    const use = item ? rows.get(it.num(item, 'spellid_1')) : undefined;
    if (!use || sp.num(use, 'Effect1') !== 54) return null;
    const ench = enchants.get(String(sp.num(use, 'EffectMiscValue1')));
    if (!ench || (ench.Effect ?? '').split(',')[0] !== '1') return null;
    const spell = Number((ench.EffectArg ?? '').split(',')[0]);
    const chance = Number((ench.EffectPointsMin ?? '').split(',')[0]);
    return spell > 0 && chance > 0 && rows.has(spell) ? { spell, chance } : null;
  };
}

/** What a CREATE_ITEM spell makes when its item is a food or a drink (the innkeepers' tiers' rules, without a price); null otherwise. */
function conjuredResolver(T: (name: string) => Cols, it: Cols, itemRows: Map<number, Value[]>, names: Map<number, string>): (itemId: number) => ConjuredItem | null {
  const { healOf } = supplyMaker(T, it);
  return (id) => {
    const row = itemRows.get(id);
    const supply = row && SUPPLY_CATEGORY[it.num(row, 'spellcategory_1')];
    if (!row || !supply) return null;
    const tier: SupplyTier = { level: Math.max(1, it.num(row, 'RequiredLevel')), name: names.get(id) ?? it.str(row, 'name') };
    Object.assign(tier, healOf(row, supply));
    return { supply, tier };
  };
}

/**
 * What innkeepers sell to eat and drink: for each level an item asks for, the food and the drink the most of them
 * have (the bread and the water, which nearly all of them sell; ties go to the lowest entry), named in the config's
 * locale, with what one restores and over how long (its spell's Food or Drink aura: `heal`, `seconds`) and its item
 * (`item`: its icon). Null when the
 * dump doesn't give both a food and a drink from level 1 (the world can't be built without them).
 */
function innSupplies(T: (name: string) => Cols, it: Cols, itemRows: Map<number, Value[]>, names: Map<number, string>, report: BuildReport): Record<MealKind, SupplyTier[]> | null {
  const ct = T('creature_template');
  const { healOf } = supplyMaker(T, it);
  const goods = (t: Cols) => {
    const m = new Map<number, number[]>();
    for (const r of t.rows) pushTo(m, t.num(r, 'entry'), t.num(r, 'item'));
    return m;
  };
  const own = goods(T('npc_vendor'));
  const shared = goods(T('npc_vendor_template'));
  const sellers = new Map<number, number>();
  const isInnkeeper = innkeeperRule(T);
  for (const r of ct.rows) {
    if (!isInnkeeper(r)) continue;
    report.innkeepers++;
    const tpl = ct.num(r, 'VendorTemplateId');
    for (const id of new Set([...(own.get(ct.num(r, 'Entry')) ?? []), ...((tpl && shared.get(tpl)) || [])])) sellers.set(id, (sellers.get(id) ?? 0) + 1);
  }
  const best = new Map<string, { id: number; n: number; kind: MealKind; level: number }>();
  for (const [id, n] of sellers) {
    const row = itemRows.get(id);
    const kind = row && SUPPLY_CATEGORY[it.num(row, 'spellcategory_1')];
    if (!kind) continue;
    const level = Math.max(1, it.num(row, 'RequiredLevel'));
    const b = best.get(`${kind}:${level}`);
    if (!b || n > b.n || (n === b.n && id < b.id)) best.set(`${kind}:${level}`, { id, n, kind, level });
  }
  const out: Record<MealKind, SupplyTier[]> = { food: [], drink: [] };
  for (const b of [...best.values()].sort((a, c) => a.level - c.level)) {
    const row = itemRows.get(b.id)!;
    const tier: SupplyTier = { level: b.level, name: names.get(b.id) ?? it.str(row, 'name') };
    // BuyPrice is for a stack of BuyCount (the bread's 25 pc buy 5): the price of one.
    const buy = it.num(row, 'BuyPrice');
    if (buy > 0) tier.price = Math.max(1, Math.round(buy / Math.max(1, it.num(row, 'BuyCount'))));
    Object.assign(tier, healOf(row, b.kind));
    tier.item = `item:${b.id}`;
    out[b.kind].push(tier);
  }
  return out.food[0]?.level === 1 && out.drink[0]?.level === 1 ? out : null;
}

/**
 * What the Town's general goods vendor sells: every general bag (class 1 subclass 0) that a vendor of the dump (npc_vendor,
 * npc_vendor_template) sells without limit (`maxcount` 0: a limited stock is a rare find, not a shop's good), once each, at its price
 * for one (BuyPrice over BuyCount, at least 1 copper), the fewest cells first, then the cheapest, then by entry. A bag no vendor
 * sells that way is not here (a bag with no BuyPrice is skipped, and counted).
 */
function merchantBags(T: (name: string) => Cols, it: Cols, itemRows: Map<number, Value[]>, skip: (why: string) => void): Array<{ item: string; price: number }> {
  const unlimited = new Set<number>();
  for (const name of ['npc_vendor', 'npc_vendor_template']) {
    const t = T(name);
    for (const r of t.rows) if (t.num(r, 'maxcount') === 0) unlimited.add(t.num(r, 'item'));
  }
  const out: Array<{ id: number; slots: number; price: number }> = [];
  for (const id of unlimited) {
    const row = itemRows.get(id);
    if (!row || !isBag(it, row)) continue;
    const buy = it.num(row, 'BuyPrice');
    if (buy <= 0) {
      skip('vendor bags with no BuyPrice, left out');
      continue;
    }
    out.push({ id, slots: it.num(row, 'ContainerSlots'), price: Math.max(1, Math.round(buy / Math.max(1, it.num(row, 'BuyCount')))) });
  }
  out.sort((a, b) => a.slots - b.slots || a.price - b.price || a.id - b.id);
  return out.map((b) => ({ item: `item:${b.id}`, price: b.price }));
}

/** SPELL_EFFECT_HEAL: the effect a healing potion's spell has. */
const SPELL_EFFECT_HEAL = 10;
/** SPELL_EFFECT_ENERGIZE of POWER_MANA (EffectMiscValue1 0): the effect a mana potion's spell has. */
const SPELL_EFFECT_ENERGIZE = 30;

/**
 * The items a vendor of the dump sells without limit (npc_vendor, npc_vendor_template: maxcount 0, no condition, a BuyPrice,
 * no reputation, honor rank or city rank asked): crafting.ts's rule for the merchant's reagents, the potions' `sold`.
 */
function vendorUnlimited(T: (name: string) => Cols, it: Cols, itemRows: Map<number, Value[]>): Set<number> {
  const out = new Set<number>();
  for (const name of ['npc_vendor', 'npc_vendor_template']) {
    const t = T(name);
    for (const r of t.rows) {
      if (t.num(r, 'condition_id') || t.num(r, 'maxcount') !== 0) continue;
      const id = t.num(r, 'item');
      const row = itemRows.get(id);
      if (!row || it.num(row, 'requiredhonorrank') || it.num(row, 'RequiredCityRank') || it.num(row, 'RequiredReputationFaction')) continue;
      if (it.num(row, 'BuyPrice') > 0) out.add(id);
    }
  }
  return out;
}

/**
 * Classic's healing-potion line (the config's `healingPotions`, lowest first, the third supply) or mana-potion line
 * (`manaPotions`, the fourth, issue #27): for each item, its name (the locale's), the level it asks (RequiredLevel, at least 1),
 * its price (BuyPrice for a stack of BuyCount), the cooldown of its spell category (spellcategorycooldown_1), what its spell
 * restores (SPELL_EFFECT_HEAL for life, SPELL_EFFECT_ENERGIZE of mana: EffectBasePoints1 + EffectBaseDice1 to
 * EffectBasePoints1 + EffectDieSides1, the client tooltip's « 70 to 90 »), and `sold` when a vendor of the dump sells it without
 * limit (the Town's merchant sells those). Every gap is a problem named, the build then stops.
 */
function potionLine(kind: 'potion' | 'mana', T: (name: string) => Cols, it: Cols, itemRows: Map<number, Value[]>, names: Map<number, string>, ids: number[] | undefined, unlimited: ReadonlySet<number>, problems: string[]): SupplyTier[] {
  const key = kind === 'potion' ? 'healingPotions' : 'manaPotions';
  if (!ids?.length) {
    problems.push(`supplies.${kind}: the config lists no ${key}`);
    return [];
  }
  const st = T('spell_template');
  const spells = new Map<number, Value[]>(st.rows.map((r) => [st.num(r, 'Id'), r]));
  const out: SupplyTier[] = [];
  for (const id of ids) {
    const row = itemRows.get(id);
    if (!row) {
      problems.push(`${key}: item ${id} is not in item_template`);
      continue;
    }
    const at = `${key}: item ${id} (${it.str(row, 'name')})`;
    const sp = spells.get(it.num(row, 'spellid_1'));
    const fits = !!sp && (kind === 'potion' ? st.num(sp, 'Effect1') === SPELL_EFFECT_HEAL : st.num(sp, 'Effect1') === SPELL_EFFECT_ENERGIZE && st.num(sp, 'EffectMiscValue1') === 0);
    if (!sp || !fits) {
      problems.push(`${at} casts spell ${it.num(row, 'spellid_1')}, which ${sp ? (kind === 'potion' ? 'does not heal' : 'does not give mana') : 'is not in spell_template'}`);
      continue;
    }
    const buy = it.num(row, 'BuyPrice');
    const cooldown = it.num(row, 'spellcategorycooldown_1');
    if (buy <= 0 || cooldown <= 0) {
      problems.push(`${at} has ${buy <= 0 ? 'no BuyPrice' : 'no spell category cooldown'}`);
      continue;
    }
    const base = st.num(sp, 'EffectBasePoints1');
    out.push({
      level: Math.max(1, it.num(row, 'RequiredLevel')),
      name: names.get(id) ?? it.str(row, 'name'),
      price: Math.max(1, Math.round(buy / Math.max(1, it.num(row, 'BuyCount')))),
      heal: base + st.num(sp, 'EffectBaseDice1'),
      healMax: base + Math.max(st.num(sp, 'EffectBaseDice1'), st.num(sp, 'EffectDieSides1')),
      cooldownMs: cooldown,
      item: `item:${id}`,
      ...(unlimited.has(id) ? { sold: true as const } : {}),
    });
  }
  out.sort((a, b) => a.level - b.level);
  for (let i = 1; i < out.length; i++) if (out[i].level === out[i - 1].level) problems.push(`supplies.${kind}: two potions ask level ${out[i].level} (one tier per level)`);
  if (out.length && !out.some((t) => t.sold)) problems.push(`supplies.${kind}: no vendor of the dump sells one of the ${key} without limit: the Town's merchant needs one`);
  return out;
}

/** An item_template row as a game item (stats the game knows; the spells and the random suffixes are added by the caller). */
function toItem(t: Cols, r: Value[], id: number, localName: string | undefined, cfg: ImportConfig, all: string[]): Item {
  const cls = t.num(r, 'class');
  const sub = t.num(r, 'subclass');
  const inv = INV_OVERRIDE[id] ?? t.num(r, 'InventoryType');
  const req = t.num(r, 'RequiredLevel');
  const item: Item = {
    id: `item:${id}`,
    name: localName ?? t.str(r, 'name'),
    quality: QUALITY[t.num(r, 'Quality')] ?? 'white',
    kind: 'junk',
    use: [],
    level: t.num(r, 'ItemLevel'),
    price: t.num(r, 'SellPrice'),
    stats: [],
  };
  if (req > 0) item.req = req;
  // How many a bag slot holds (cloth 20, much vendor trash 5 to 20): what waits there for the innkeeper.
  const stack = t.num(r, 'stackable');
  if (stack > 1) item.stack = stack;
  // Classic's « Unique »: how many of it a character can hold (maxcount, 0 for no limit).
  const unique = t.num(r, 'maxcount');
  if (unique > 0) item.unique = unique;
  const slot = INV_SLOT[inv];
  if (cls === 2) {
    item.kind = WEAPON_KIND[sub] ?? 'sword';
    item.type = WEAPON_TYPE[sub] ?? '';
  } else if (cls === 4) {
    item.kind = inv === 1 ? (sub === 3 || sub === 4 ? 'helm' : 'hood') : inv === 8 ? 'boots' : (INV_KIND[inv] ?? 'trinket');
    item.type = ARMOR_TYPE[sub] ?? '';
  } else if (isBag(t, r)) {
    // A bag has no slot on the doll: it is worn in a bag slot, and holds as many cells as the dump says.
    item.kind = 'bag';
    item.slots = t.num(r, 'ContainerSlots');
  } else item.kind = cls === 12 ? 'quest' : cls === 0 ? 'potion' : cls === 7 && (sub === 5 || sub === 6) ? 'cloth' : 'junk';
  if (slot && (cls === 2 || cls === 4)) {
    item.slot = slot[0];
    if (slot[1]) item.hand = slot[1];
    // Who it is a sensible Need for: the class mask, then weapon skills or the armor type.
    const mask = t.num(r, 'AllowableClass');
    const allowed = mask <= 0 || (mask & 0x7ff) === 0x7ff ? all : Object.entries(cfg.classes).filter(([n]) => mask & (1 << (Number(n) - 1))).map(([, c]) => c);
    let fit: string[];
    if (cls === 2) fit = cfg.weapons[sub] ?? [];
    else if (sub === 6) fit = cfg.shield;
    else if (sub >= 7) fit = cfg.relics[sub] ?? [];
    else if (inv === 23) fit = cfg.holdable;
    else if (sub === 0 || inv === 16) fit = all; // jewelry, trinkets, cloaks
    else fit = [...(cfg.armor[sub] ?? []), ...(req >= 40 ? (cfg.armorFrom40[sub] ?? []) : [])];
    item.use = allowed.filter((c) => fit.includes(c));
    // `use` is who it is made for; `only` is the dump's class lock, who can wear it at all (sim/items.ts canWear).
    if (allowed.length < all.length) item.only = allowed;
  }
  for (let k = 1; k <= 10; k++) {
    const stat = STATS[t.num(r, `stat_type${k}`)];
    const v = t.num(r, `stat_value${k}`);
    if (stat && v > 0) item.stats.push({ stat, v });
  }
  const min = Math.round(t.num(r, 'dmg_min1'));
  const max = Math.round(t.num(r, 'dmg_max1'));
  const delay = t.num(r, 'delay');
  if (max > 0 && delay > 0) {
    item.dmg = { min, max, speed: delay / 1000 };
    // A wand shoots in a school (the dump's dmg_type1: 1 holy, 2 fire, 3 nature, 4 frost, 5 shadow, 6 arcane); every other weapon is physical.
    const school = DMG_SCHOOL[t.num(r, 'dmg_type1')];
    if (school) item.dmg.school = school;
  }
  const armor = t.num(r, 'armor');
  if (armor > 0) item.armor = armor;
  // A shield's block value.
  const block = t.num(r, 'block');
  if (block > 0) item.block = block;
  // Classic's durability: MaxDurability points, repaired by the client's DurabilityCosts column (ItemSubClassToDurabilityMultiplierId).
  const maxDur = t.num(r, 'MaxDurability');
  if (item.slot && maxDur > 0) {
    const dcost = cls === 2 ? sub : sub + 21;
    if (dcost > 28) throw new Error(`item ${id} (${item.name}) has durability but class ${cls} subclass ${sub} has no repair multiplier`);
    item.maxDur = maxDur;
    item.dcost = dcost;
  }
  return item;
}

/* ---------- zone labels from neighbours ---------- */

/** How well a level fits a zone's band: 1 within 2 levels of it, down to 0.05 at 10 levels or more off. */
function levelFit(level: number | null, band: readonly [number, number] | undefined): number {
  if (level === null || !band) return 1;
  const gap = Math.max(band[0] - level, level - band[1], 0);
  return gap <= 2 ? 1 : Math.max(0.05, 1 - (gap - 2) / 8);
}

/**
 * Without creature_zone: every spawn takes the zone with the best score among its k nearest anchors on the same
 * map, within the radius. An anchor's vote = its weight / (1 + distance / 100), times how well the spawn's level
 * fits the zone's band (level-55 ogres between a 35-45 zone and a 55-60 one belong to the latter).
 */
function labelByNeighbours(spawns: Spawn[], seeds: readonly Seed[], cfg: ImportConfig, tally: { neighbours: number; unlabeled: number }, levelOf: (s: Spawn) => number | null): void {
  const band = new Map(cfg.zones.map((z) => [z.id, [z.minLevel, z.maxLevel] as const]));
  const CELL = 250;
  const grid = new Map<string, Seed[]>();
  const key = (map: number, gx: number, gy: number) => `${map}:${gx}:${gy}`;
  for (const s of seeds) pushTo(grid, key(s.map, Math.floor(s.x / CELL), Math.floor(s.y / CELL)), s);
  const { k, radius } = cfg.label;
  const reach = Math.ceil(radius / CELL);
  for (const s of spawns) {
    if (s.zone !== null) continue; // already labeled by Classic's own label (a node's pool)
    const gx = Math.floor(s.x / CELL);
    const gy = Math.floor(s.y / CELL);
    const near: Array<{ d: number; seed: Seed }> = [];
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dy = -reach; dy <= reach; dy++) {
        for (const p of grid.get(key(s.map, gx + dx, gy + dy)) ?? []) {
          const d = Math.hypot(p.x - s.x, p.y - s.y);
          if (d <= radius) near.push({ d, seed: p });
        }
      }
    }
    if (!near.length) {
      tally.unlabeled++;
      continue;
    }
    near.sort((a, b) => a.d - b.d);
    // The k nearest anchors, plus every heavy one in range (a lone graveyard must not be crowded out).
    const voters = near.filter((n, i) => i < k || n.seed.w > 1);
    const level = levelOf(s);
    const votes = new Map<number, number>();
    for (const { d, seed } of voters) {
      const v = (seed.w / (1 + d / 100)) * levelFit(level, band.get(seed.zone));
      votes.set(seed.zone, (votes.get(seed.zone) ?? 0) + v);
    }
    s.zone = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    tally.neighbours++;
  }
}

/* ---------- world map raster ---------- */

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/**
 * The world map's zone grid, north up: in world coordinates x points north and y points west.
 * Each cell takes the zone of the nearest spawn within the radius, else it is sea.
 * - Over the client's world map picture (cfg.worldMapArt, with the picture or pinned bounds), the
 *   grid is the picture's frame: each continent's bounds are fitted to its painted land
 *   (map-art.ts), map 1 in the left half and map 0 in the right one, and cells off that land stay sea.
 * - Otherwise both continents sit side by side (map 1 on the left, map 0 on the right), scaled to fit.
 */
function rasterize(spawns: Spawn[], cfg: ImportConfig, art: Rgba | null, report: BuildReport): WorldMap {
  // A kept zone has spawns, and a world without a zone has failed on its start zones already.
  if (!spawns.length) throw new Error('worldMap: no spawn point in any zone the world keeps');
  const order = [...new Set(spawns.map((s) => s.map))].sort((a, b) => b - a);
  const A = cfg.worldMapArt;
  const pinned = (map: number) => A?.bounds?.[String(map)];
  const onArt = !!A && (!!art || order.every((m) => pinned(m)));
  const { cols, rows, radius } = onArt ? A : cfg.worldMap;
  const half = Math.floor(cols / order.length);
  const span = (i: number): [number, number] => [i * half, i === order.length - 1 ? cols : (i + 1) * half];
  /** Per continent of `order`: the world point at a cell's centre. */
  const pointOf: Array<(c: number, r: number) => { x: number; y: number }> = [];
  const labels: WorldMap['labels'] = [];
  let land: Uint8Array | null = null;
  if (onArt) {
    const mask = art ? landMask(art, cols, rows) : null;
    land = mask && dilate(mask, cols, rows);
    const fits = order.map((map, i): MapFit => {
      const pin = pinned(map);
      if (pin || !mask) return { map, bounds: pin!, iou: null };
      return { map, ...fitBounds(spawns.filter((s) => s.map === map), mask, cols, rows, ...span(i)) };
    });
    for (const f of fits) pointOf.push((c, r) => toWorld(f.bounds, cols, rows, c, r));
    const step = Math.max(1, Math.floor(spawns.length / 6000));
    const dots = spawns.filter((_, k) => k % step === 0).map((s) => toCell(fits[order.indexOf(s.map)].bounds, cols, rows, s.x, s.y));
    report.worldMap = { mode: 'art', fits, dots };
  } else {
    // Bounds without the 0.5 % outliers on each side.
    const bounds = new Map<number, { x0: number; x1: number; y0: number; y1: number }>();
    const pct = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.max(0, Math.floor(p * (xs.length - 1))))];
    for (const map of order) {
      const xs = spawns.filter((s) => s.map === map).map((s) => s.x).sort((a, b) => a - b);
      const ys = spawns.filter((s) => s.map === map).map((s) => s.y).sort((a, b) => a - b);
      bounds.set(map, { x0: pct(xs, 0.005), x1: pct(xs, 0.995), y0: pct(ys, 0.005), y1: pct(ys, 0.995) });
    }
    // One scale for both continents (yards per cell), so their sizes compare.
    const scale = Math.max(...[...bounds.values()].map((b) => Math.max((b.y1 - b.y0) / (half - 2), (b.x1 - b.x0) / (rows - 2))));
    order.forEach((map, i) => {
      const b = bounds.get(map)!;
      const left = i * half + Math.floor((half - (b.y1 - b.y0) / scale) / 2);
      const top = Math.floor((rows - (b.x1 - b.x0) / scale) / 2);
      pointOf.push((c, r) => ({ y: b.y1 - (c - left + 0.5) * scale, x: b.x1 - (r - top + 0.5) * scale }));
      const name = cfg.continents?.[String(map)];
      if (name) labels.push({ text: name, x: i * half + Math.floor(half / 2), y: 1 });
    });
    report.worldMap = { mode: 'sides', fits: [], dots: [] };
  }
  const legend: Record<string, string> = {};
  const charOf = new Map<number, string>();
  for (const s of spawns) {
    if (s.zone === null || charOf.has(s.zone) || charOf.size >= CHARS.length) continue;
    const ch = CHARS[charOf.size];
    charOf.set(s.zone, ch);
    legend[ch] = `zone:${s.zone}`;
  }
  const CELL = radius;
  const grid = new Map<string, Spawn[]>();
  for (const s of spawns) pushTo(grid, `${s.map}:${Math.floor(s.x / CELL)}:${Math.floor(s.y / CELL)}`, s);
  const out: string[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => '.'));
  order.forEach((map, i) => {
    const [c0, c1] = span(i);
    for (let r = 0; r < rows; r++) {
      for (let c = c0; c < c1; c++) {
        if (land && !land[r * cols + c]) continue;
        const { x, y } = pointOf[i](c, r);
        let best: Spawn | null = null;
        let bd = radius;
        const gx = Math.floor(x / CELL);
        const gy = Math.floor(y / CELL);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            for (const s of grid.get(`${map}:${gx + dx}:${gy + dy}`) ?? []) {
              const d = Math.hypot(s.x - x, s.y - y);
              if (d < bd) {
                bd = d;
                best = s;
              }
            }
          }
        }
        if (best?.zone != null) out[r][c] = charOf.get(best.zone) ?? '#';
      }
    }
  });
  // Fill the holes inside the land (lakes, cliffs with no spawn): a sea cell with land on 3 or 4 sides
  // takes its neighbours' most common zone. Coasts barely move.
  for (let pass = 0; pass < 3; pass++) {
    const prev = out.map((r) => r.slice());
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (prev[r][c] !== '.') continue;
        const around = [prev[r - 1]?.[c], prev[r + 1]?.[c], prev[r][c - 1], prev[r][c + 1]].filter((x): x is string => !!x && x !== '.');
        if (around.length < 3) continue;
        const count = new Map<string, number>();
        for (const x of around) count.set(x, (count.get(x) ?? 0) + 1);
        out[r][c] = [...count].sort((a, b) => b[1] - a[1])[0][0];
      }
    }
  }
  // Specks: a zone cell with one other zone on 3 or 4 sides joins it (a stray spawn labeled apart).
  for (let pass = 0; pass < 2; pass++) {
    const prev = out.map((r) => r.slice());
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const own = prev[r][c];
        if (own === '.') continue;
        const count = new Map<string, number>();
        for (const x of [prev[r - 1]?.[c], prev[r + 1]?.[c], prev[r][c - 1], prev[r][c + 1]]) if (x && x !== '.' && x !== own) count.set(x, (count.get(x) ?? 0) + 1);
        const [best] = [...count].sort((a, b) => b[1] - a[1]);
        if (best && best[1] >= 3) out[r][c] = best[0];
      }
    }
  }
  const wm: WorldMap = { legend, rows: out.map((r) => r.join('')) };
  if (labels.length) wm.labels = labels;
  if (onArt) wm.art = A.id;
  return wm;
}
