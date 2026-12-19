import { existsSync, readFileSync } from 'node:fs';
import type { CityId, CraftId, ProfessionId } from '../../src/content/types.ts';
import type { CraftConfig } from './crafting.ts';
import type { RacialConfig } from './racials.ts';

/*
 * What to import and how to map it onto the game: the committed config.json, with the CMaNGOS ids and level bands of the
 * zones and instances, their English names (the game shows them: they end up in src/content/world.json), the reputation
 * factions and their names, and the mapping rules. `--config <file>` lays a file's keys over it.
 */

export interface ZoneConfig {
  /** Zone id (AreaTable), as in creature_zone and quest_template.ZoneOrSort. */
  id: number;
  /** Map (continent) id: 0 and 1 for the two continents. */
  map: number;
  minLevel: number;
  maxLevel: number;
  /** Shown in the game; "Zone <id>" when empty. */
  name?: string;
  /** The zone's Town (its inn and its forge), the Town window's title; the inn's name when empty. */
  town?: string;
}

/**
 * A part of an instance entered by its own door (an instance with four doors has four): a dungeon of its own.
 * The instance's spawns go to the wing whose entrance is nearest along the spawns (a walk from spawn to spawn).
 */
export interface WingConfig {
  /** areatrigger_teleport ids entering it; the first one is its entrance. */
  triggers?: number[];
  /** An entrance inside the instance, [x, y, z], for a part no door enters (the upper part of a spire). */
  entrance?: [number, number, number];
  /**
   * Boxes [x0, x1, y0, y1, z0, z1] (yards) it claims: the spawns inside them are its only, the others go to the wings
   * without boxes (two parts stacked in one map, the upper one reached from inside).
   */
  areas?: Array<[number, number, number, number, number, number]>;
  /**
   * The floor (its UiMap id, or a Classic floor's synthetic one: dungeon-maps/index.ts CLASSIC_FLOORS) every point of the
   * wing is drawn on, for a wing the WMO groups don't tell apart from the others (Upper Blackrock Spire: its groups are
   * shared with the lower floors' rows).
   */
  floor?: number;
  /**
   * Instead of `floor`, the wing's floors by height, lowest first: a point goes to the first whose `below` is over its
   * height (the last one has none). Upper Blackrock Spire: Dragonspire Hall, the Hall of Binding and the Rookery, then
   * the top (the client's UpperBlackrockSpire1-2 and BlackrockSpire7 pictures, all on Blackrock Spire's frame).
   */
  floors?: Array<{ map: number; below?: number }>;
  /** Its name, after the instance's (« <instance> – <wing> »). */
  name?: string;
  /** Its levels (else the instance's for a lone wing, its elites' otherwise), players, entrance zone. */
  minLevel?: number;
  maxLevel?: number;
  size?: number;
  zone?: number;
  /** Creature entries pinned as its bosses, left out of them, and its last one (as on the instance). */
  bosses?: number[];
  notBosses?: number[];
  last?: number;
}

/** An instance map to import as dungeons (one per wing) or a raid. */
export interface DungeonConfig {
  /** Map id (instance_template.map). */
  map: number;
  minLevel: number;
  maxLevel: number;
  /** Zone id of its entrance (else the zone around instance_template's ghost entrance). */
  zone?: number;
  raid?: boolean;
  /** Players (5 for a dungeon, instance_template.maxPlayers for a raid, when missing). */
  size?: number;
  /** Its name (else its entrance trigger's). */
  name?: string;
  /**
   * Bosses: a dungeon's are the client's encounters of its map, when it lists any (dungeons.ts `dungeonEncounters`;
   * `bosses` then only puts an unspawned one in a wing, and must be one of them). Otherwise every elite spawned once (not
   * a rare's spawn point) within 3 levels of the wing's top elite, with a loot table, and every rank 3 one with a table.
   * `bosses` pins entries (an unspawned, scripted one goes to the end of the route), `notBosses` leaves generic single
   * spawns out, `last` is where the route ends (the highest level, farthest from the entrance, by default).
   */
  bosses?: number[];
  notBosses?: number[];
  last?: number;
  /**
   * Where the script of a pinned boss no spawn of the dump holds summons it: creature entry (as a string) -> [x, y, z]
   * in world yards, from CMaNGOS's own script (the source file in config.json's `//summoned`). A summoned boss takes the
   * client's Encounter Journal place on the instance's floors first (retail's JournalEncounter, in maps.json); this is
   * for the bosses the journal lacks. A summoned boss with neither stops the import.
   */
  summoned?: Record<string, [number, number, number]>;
  /**
   * Encounters by the client's DungeonEncounter name: their creature entries, in the order they are fought. A raid's names its
   * encounters of several bosses; a dungeon's (whose bosses are its encounters, dungeons.ts `dungeonEncounters`) also the ones
   * the dump credits to no fighter or names otherwise (Ring of Law, Kirtonos), an empty list leaving one out.
   */
  encounters?: Record<string, number[]>;
  /**
   * Encounters (by the client's name) whose creatures are drawn, one per run, as Classic's script draws them (the Ring of Law's
   * six, the Edge of Madness's four; issue #233): the instance's `draws`. The route needs the first of each only.
   */
  draws?: string[];
  /** Its wings, when the default (one per entrance trigger, triggers landing within 60 yards merged) is wrong. */
  wings?: WingConfig[];
}

/** Zones an achievement names: ids (« zone:12 »), or all those of a continent (the zones' `map`), only the ones with a rare if `rares`. */
export type AchZonesConfig = string[] | { continent: number; rares?: boolean };

/** What earns an achievement, as the config writes it: AchCrit (src/content/types.ts) with names where the world has indexes and groups where it has lists. */
export type AchCritConfig =
  | { t: 'level' | 'gold' | 'quests' | 'exalted' | 'profession' | 'hk'; n: number }
  | { t: 'mount'; tier: 1 | 2 }
  | { t: 'tabard' }
  | { t: 'explore'; zone: string }
  | { t: 'lore' | 'rare'; zones: AchZonesConfig }
  | { t: 'rares'; zone: string }
  /** Each boss by its name in the instance's `bosses` (the importer resolves it to its index, and fails when it isn't there). */
  | { t: 'boss'; of: Array<{ inst: string; boss: string }> }
  | { t: 'exaltedWith'; factions: string[] }
  /** Achievement ids, or every entry whose `group` is this one. */
  | { t: 'meta'; of: string[] | { group: string } };

/**
 * An achievement of the list. `id` a number is a row of the client's retail Achievement table (title, description,
 * points, icon and series come from it; the optional fields below override them, only where the retail row describes
 * content after Classic, each with a `//` reason); `id` a string (« ach:<slug> ») is one the config makes, which
 * carries everything.
 */
export interface AchievementEntryConfig {
  '//'?: string;
  id: number | string;
  cat: 'general' | 'quests' | 'exploration' | 'dungeons' | 'reputation';
  sub?: 'ek' | 'kalimdor';
  /** A FactionDef id of the base: only that side sees it. */
  side?: string;
  /** What a meta's `{ group }` gathers. */
  group?: string;
  title?: string;
  desc?: string;
  /** Icon name (Interface/Icons, lower case, no extension), its PNG in <client root>/icons. */
  icon?: string;
  points?: number;
  /** The series, for one the config makes (a retail one has its Supercedes). */
  after?: string;
  /** Listed at the end of its category, after the generated ones (a meta of the « <Zone> Rares »). */
  last?: boolean;
  crit: AchCritConfig;
}

/**
 * The achievements, from the client's retail tables (Achievement-retail.csv, Achievement_Category-retail.csv, the
 * manifest, the icon PNGs under worldMapArt.root, local/client). An Explore achievement is made per world zone, by the
 * retail title « Explore <zone name> » in the `categories`; a rares one for each zone with a rare.
 */
export interface AchievementsConfig {
  '//'?: string;
  /** Exploration's `sub`, by continent (map id). */
  subs: Record<string, 'ek' | 'kalimdor'>;
  explore: {
    /** Retail category id → continent (map id) of the Explore achievements. */
    categories: Record<string, number>;
    /**
     * By zone id: the retail row to take instead of the one titled by the zone's name (`retail`), with fields to
     * override, or (`id` « ach:<slug> ») an achievement to make where retail has none.
     */
    overrides: Record<string, { '//'?: string; retail?: number; id?: string; title?: string; desc?: string; icon?: string; points?: number }>;
  };
  /** The « <Zone> Rares » achievement of each zone with a rare (id « ach:rares:<zone id> », the icon of the zone's Explore one); `{zone}` is the zone's name. */
  zoneRares: { title: string; desc: string; points: number };
  entries: AchievementEntryConfig[];
}

/**
 * What a class spell line needs besides its name: spells the trainer tables don't list (`pin`: Taunt, the forms, the
 * warlock's minions, which Classic teaches by quest) and chains that go on under another name (`also`: Ice Armor after
 * Frost Armor, Dire Bear Form after Bear Form).
 */
export interface SpellLineOpts {
  pin?: number[];
  also?: string[];
  /** The level a pinned rank the tables don't list is learned at, when its BaseLevel says 0 (Instant Poison rank 1, a rogue's quest reward). */
  level?: number;
  /** Spells of the line's chain to leave out: Prayer of Spirit shares Divine Spirit's chain (spell_chain says it is its rank 2), and is a line of its own, not a rank of it. */
  exclude?: number[];
  /** The races (ids of base.json) that have the line: a racial spell of Classic (the Dwarf priest's Fear Ward); absent, every race of the class. */
  races?: string[];
}

/** A curated line of a class's spells: [the first spell's English name, Classic's French name, options]. */
export type SpellLineConfig = [string, string] | [string, string, SpellLineOpts];

/**
 * Classic's hunter pets (hunter-pets.ts): the families kept, by creature_template.Family id → [Classic's French name, the family's own
 * active abilities as lines]; `general` the abilities every family learns (Pet - General); `leave` the active abilities of those skill
 * lines left out on purpose, [English name, why]; `statsEntry` the pet_levelstats creature every hunter pet grows by (1).
 */
export interface HunterPetsConfig {
  statsEntry: number;
  general: SpellLineConfig[];
  families: Record<string, [string, SpellLineConfig[]]>;
  leave: Array<[string, string]>;
}

/** A gathering profession: its SkillLine, English name and icon, the trainer's learn spells and the gathering spells of its four ranks. */
export interface ProfessionConfig {
  /** SkillLine id (186 Mining, 182 Herbalism, 393 Skinning): the trainer rows' `reqskill`. */
  skill: number;
  /** English, as the client names it. */
  name: string;
  /** Icon name (Interface/Icons, lower case), its PNG in <client root>/icons. */
  icon: string;
  /** The Lock table's LockType of the nodes it gathers (2 Herbalism, 3 Mining); none: it gathers no node (Skinning). */
  lockType?: number;
  /** The four learn spells of `npc_trainer` (Apprentice to Artisan). */
  learn: number[];
  /** The four gathering spells, one per rank. */
  cast: number[];
}

export interface ImportConfig {
  /** Level of a new hero (the game's default when missing). */
  startLevel?: number;
  /** Race id (base.json) → zone id where it starts: every race of the base needs one, in a zone the world keeps. */
  raceStart: Record<string, number>;
  /** Race id (base.json) → the dump's race number (`playercreateinfo.race`: Classic's 1 human to 8 troll), for where each race starts (starts.ts). */
  raceIds: Record<string, number>;
  zones: ZoneConfig[];
  /**
   * Subzone id → zone id, as quest_template.ZoneOrSort names them: the quests of a subzone that is no zone of its own (a
   * starting valley: Northshire Valley in Elwynn Forest) join that zone's list. Ids only, like the zones.
   */
  questZones?: Record<string, number>;
  /** The instances: dungeons (wing by wing) and raids. */
  dungeons: DungeonConfig[];
  /**
   * Reputation factions (Faction.dbc ids, as quest_template.RewRepFaction1-5 name them) → their names, shown in the game
   * (the dump has only the ids, the client names them); « Faction <id> » when missing or empty.
   */
  factions?: Record<string, string>;
  /**
   * The battlegrounds whose two factions the quests of their zone cannot name (Alterac Valley's quests pay Ironforge, Darnassus, the Horde's
   * cities…): `battleground_template.id` → the faction of each side (Faction.dbc ids, named in `factions`). A battleground not listed takes
   * the one faction its zone's quests pay a side.
   */
  pvpFactions?: Record<string, { alliance: number; horde: number }>;
  /** A zone's faction is the one the most of its quests reward, if at least this many do (3 by default; else none). */
  factionMinQuests?: number;
  /**
   * How their maps are drawn: elites within `radius` yards are one pack, the packs then merged (closest first, Ward's
   * cost) down to `packs` per dungeon and `raidPacks` per raid; `link` yards join spawns on the walk that sends each
   * to its wing (and join two floors on the map's route); `maxBosses` per dungeon (`raidBosses` per raid) are kept.
   * The route's walk between two stops goes over the spawns by hops of `hop` yards at most on one floor, a hop costing
   * its length to the power `hopPower` (more than 1: many short hops through the rooms beat one long jump through a wall).
   * `assist` (10 yards, CMaNGOS's CreatureFamilyAssistanceRadius) is the radius a hand-authored route's step pulls its trash within
   * (routes.json, route-steps.ts), unless the entry sets its own.
   * `patrolScan` (30 yards, issue #37) is how far from a real patrol's path a fight is kept in its `near` list (the sim's `patrol.reach` picks among them).
   */
  dungeonMap: { assist?: number; patrolScan?: number; radius: number; link: number; hop: number; hopPower: number; packs: number; raidPacks: number; maxBosses: number; raidBosses: number };
  /** Names written on the world map, by map id (empty: none). */
  continents?: Record<string, string>;
  /** A spawn point counts 1 if it respawns within this many seconds, less if slower. */
  refRespawnSec: number;
  /**
   * Zone labeling without creature_zone: anchors consulted per spawn and how far (yards); a quest creature
   * only anchors its quest's zone within `anchorReach` of that zone's other anchors.
   */
  label: { k: number; radius: number; anchorReach: number };
  /**
   * A creature whose levels lie more than this many levels beyond its zone's band is a stray (a spawn the anchors
   * labeled to the wrong zone) and is left out of the zone's monsters; a quest can still ask for it. Absent: none.
   */
  strayGap?: number;
  /**
   * Where the quests happen (places.ts, issue #284): the node places nobody can walk to and the copies filed under the wrong zone. The clusters' two numbers
   * (a camp's size, the most clusters a place keeps) are `CAMP_RADIUS` and `MAX_CAMPS` of src/content/camps.ts, read by the importer and by the content's build alike. Absent: the build writes no positions.
   */
  positions?: {
    /** The six capitals (#502): the client's AreaTable id and name of each; the importer checks both. A person standing in a capital carries its `city` and is listed in `zone`, the zone of the world a player enters the capital from (#507). */
    cities: Record<CityId, { area: number; name: string; zone: number }>;
    /** Node places nobody can walk to (#317): the cluster of `node` in `zone` whose centre is within `tolerance` yards (default 2) of `at` is dropped, with the evidence in `why`. An entry that matches nothing is an error. */
    noWay?: Array<{ zone: number; node: string; at: [number, number]; tolerance?: number; why: string }>;
    /** Copies filed under the wrong zone (#317, the owner, 2026-12-14): the places of these `monsters` or `npcs` (creature entries) filed under `zone` are dropped, the client's terrain proving each stands in `of` (an AreaTable id, up through its parents) and not in `zone`; for `nodes` (the template entry of `node:<entry>@<zone>`) only the places the terrain puts in `of` go, the zone's own stay. For a monster `of` is a world zone that already holds it. An entry that matches nothing, or a claim the terrain denies, fails the import. */
    strays?: Array<{ zone: number; of: number; monsters?: number[]; npcs?: number[]; nodes?: number[]; why: string }>;
  };
  /** World map grid, both continents side by side (when worldMapArt is null or can't be used). */
  worldMap: { cols: number; rows: number; radius: number };
  /**
   * The world map laid out over the client's world map picture (the game draws it under the grid), the
   * grid being the picture's frame. Null: side by side, as worldMap says.
   */
  worldMapArt: {
    /** Asset id of the picture, which the game draws under the grid. */
    id: string;
    /** Folder the client's exports are in, the world map tiles under it (local/client; see tools/lib/world-art.ts). */
    root: string;
    cols: number;
    rows: number;
    /** Yards: a cell takes the zone of the nearest spawn this close. */
    radius: number;
    /**
     * By map id, the world rectangle the frame covers, [left, right, top, bottom] in yards; it
     * replaces the bounds fitted to the picture (the build prints those). Needed without the picture.
     */
    bounds: Record<string, readonly [number, number, number, number]>;
  } | null;
  /** The achievements window's list (tools/import-cmangos/achievements.ts). */
  achievements: AchievementsConfig;
  /** The gathering professions (tools/import-cmangos/professions.ts). */
  professions: Record<ProfessionId, ProfessionConfig>;
  /** The crafting professions (tools/import-cmangos/crafting.ts): SkillLine, English name, icon and the four learn spells of npc_trainer (Apprentice to Artisan); Smelting rides the Mining skill. */
  crafting: Record<CraftId, CraftConfig>;
  /** Quests left out of the zones' lists (a hidden quest with no giver: « DND FLAG », entry 9378; the Collector's Edition « Welcome! » gift-voucher quests, 5841, 5842, 5843 and 5847, only box owners had them). */
  excludeQuests?: number[];
  /** The quest zones (ZoneOrSort) whose class quests are token exchanges (3456, Naxxramas: tier 3), planned in crafting.ts. */
  exchangeZones?: number[];
  /**
   * CreatureDisplayInfo ids whose model the client draws as nothing (an invisible trigger: the bake renders no pixel). A
   * quest creature wearing one is `hidden`: used by a quest, never drawn, no sheet baked (7804, Krakle's Thermometer; 12271, Scourge Structure).
   */
  invisibleDisplays?: number[];
  /** Objects of an instance that give items (Naxxramas's Frozen Runes): their loot becomes a drop of the nearest boss. */
  instanceObjects?: Array<{ object: number; map: number; instance: string }>;
  /**
   * A chest an instance's encounter leaves (the Four Horsemen Chest, gameobject 181366, which naxxramas.cpp respawns when the fourth
   * Horseman dies): its `gameobject_loot_template` becomes the `loot` of the last of `bosses` on the instance's route (the others keep
   * theirs, `empty` for the Horsemen, whose creatures have no LootId of their own).
   */
  bossChests?: Array<{ object: number; instance: string; bosses: number[] }>;
  /**
   * Monsters a boss's script summons with it, which no `creature` row holds (so no spawn to link): boss entry → [creature entry, count] pairs,
   * its adds in the world (Majordomo Executus's 4 Flamewaker Elites and 4 Flamewaker Healers, `molten_core.cpp` SpawnMajordomo). The creatures
   * and their loot tables come in with them; the boss's authored adds (routes.json) keep theirs.
   */
  summonedAdds?: Record<string, Array<[number, number]>>;
  /**
   * The creatures a boss's encounter script summons during the fight (src/sim/combat/boss-scripts), which no spawn and no parsed spell brings:
   * boss entry → creature entries. Creatures of the world, never adds at the pull (the script summons them when Classic does).
   */
  scriptSummons?: Record<string, number[]>;
  /**
   * How near its boss (yards, 3D, to the nearest spawn of the boss) an aggro-linked monster must stand to fight beside it as an add, by guid or
   * template link alike (the owner, 2026-11-24): CMaNGOS pulls a linked slave only if it is still alive, and groups clear the far ones as trash first.
   */
  linkedAddRange?: number;
  /** Classic class id → the game's class id (base.json; classes it lacks are left out). */
  classes: Record<string, string>;
  /** The curated spells of each class (game class id → its lines): every rank of each is imported, strictly. */
  classSpells?: Record<string, SpellLineConfig[]>;
  /**
   * The warlock's demons' ability lines (`npc:<entry>` → lines, in rotation priority order; same shape and `pin` / `also`
   * options as classSpells). Resolved from the LEARN_PET_SPELL teach spells (Effect1 = 57) and the creature's own spells.
   */
  petSpells?: Record<string, SpellLineConfig[]>;
  /** Classic's hunter pets: the families, their abilities, the one growth (HunterPetsConfig). Absent: the world has none. */
  hunterPets?: HunterPetsConfig;
  /** Game class id → its trainers' npc_trainer_template entry (the dump numbers them 11, 21, … in class order). */
  trainerTemplates?: Record<string, number>;
  /**
   * Classic's healing-potion line, by item entry, lowest first (Minor Healing Potion to Major Healing Potion): the third
   * supply, drunk in a fight when the hero is nearly dying; the Town's merchant sells the tiers a vendor of the dump sells
   * without limit (`sold`), the others come from loot and Alchemy. Listed because the dump also holds look-alikes a hero must
   * not buy (the Discolored and Combat Healing Potions, the Alterac Valley draughts, healthstones); everything else is read
   * from the dump: the name (locale), RequiredLevel, BuyPrice / BuyCount, the cooldown of the item's spell category, and the
   * heal of its spell (SPELL_EFFECT_HEAL: EffectBasePoints1 + EffectBaseDice1 to + EffectDieSides1). An entry the dump lacks,
   * or whose spell does not heal, stops the import.
   */
  healingPotions?: number[];
  /**
   * Classic's mana-potion line, by item entry, lowest first (Minor Mana Potion to Major Mana Potion, issue #27): the fourth
   * supply, read as the healing line is, its spell giving mana (SPELL_EFFECT_ENERGIZE of POWER_MANA) instead of life.
   */
  manaPotions?: number[];
  /**
   * What each stone's spell lets its holder cast when they fall (a Soulstone item's « Soulstone Resurrection » → its « Use Soulstone »):
   * the core's own table (the aura is a dummy, nothing in the dump links the two).
   */
  soulstones?: Record<string, number>;
  /**
   * Create Healthstone's spells → the item each makes (6201 Minor … 11730 Major): the spell is a script effect (77) with no item of its own, and the
   * core picks the stone by the spell id (mangos-classic Spell::EffectScriptEffect), so the dump has no link. The items are items of the world.
   */
  healthstones?: Record<string, number>;
  /** The Firestones and Spellstones (item entries) the warlock conjures: items of the world (their use and equip spells are read from the dump). */
  stones?: number[];
  /** Spell lines (English names) the fight plays under a target's life threshold (Execute, Hammer of Wrath): the engine's condition. */
  executeLines?: string[];
  /**
   * Classic's racials, by game race id: the passives by [English name, spell id] and the actives by [English name, the spell of each power]; each name is checked against
   * the dump (a mismatch or a missing spell stops the import). Keys starting with `//` are notes (the five left out and why).
   */
  racials?: Record<string, RacialConfig | string>;
  /** Game race id (base.json) → the dump's race id (player_levelstats.race). */
  races?: Record<string, number>;
  /**
   * Item set id (item_template.ItemSet) → the Classic class ids it is made for. The classes' Dungeon Sets have no class
   * mask in the dump (their pieces fit every wearer of their armor): this says whose each one is. A set it doesn't
   * list is for the classes that can use every piece.
   */
  setClasses?: Record<string, number[]>;
  /** Armor subclass (1 cloth, 2 leather, 3 mail, 4 plate) → the classes for whom it is a sensible Need. */
  armor: Record<string, string[]>;
  /** Same, for items that require level 40 or more (mail and plate come at 40). */
  armorFrom40: Record<string, string[]>;
  /** Weapon subclass → the classes that can use it. */
  weapons: Record<string, string[]>;
  shield: string[];
  /** Held in the off hand. */
  holdable: string[];
  /** Relic subclass (7 libram, 8 idol, 9 totem) → the classes. */
  relics: Record<string, string[]>;
  /** Locale index of locales_* tables for names (2 = French); 0 keeps the base names. */
  locale: number;
  /** Creatures left out no matter what (friendly NPCs that slip through), and kept no matter what. */
  exclude: number[];
  include: number[];
  /**
   * Faction templates left out (friendly to the player), on top of those deduced from service NPCs
   * (a faction where vendors, quest givers and trainers are a real share); `keepFactions` overrides that guess.
   */
  excludeFactions: number[];
  keepFactions: number[];
  /** UnitFlags and ExtraFlags bits that make a creature not a monster to fight. */
  unitFlagsExclude: number;
  extraFlagsExclude: number;
}

/** The committed config. */
export const CONFIG_FILE = new URL('./config.json', import.meta.url);
/** Its path, as the report prints it. */
export const CONFIG_PATH = 'tools/import-cmangos/config.json';

/** Windows editors may save with a byte-order mark. */
const readJson = (path: string | URL): unknown => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));

/** The committed config, with the keys of `path` (a file passed with --config) laid over it. */
export function loadConfig(path: string | undefined): { config: ImportConfig; from: string } {
  const base = readJson(CONFIG_FILE) as ImportConfig;
  if (!path) return { config: base, from: CONFIG_PATH };
  if (!existsSync(path)) throw new Error(`No config file at ${path}.`);
  // Missing keys of the file passed fall back to the committed config's.
  return { config: { ...base, ...(readJson(path) as Partial<ImportConfig>) }, from: `${CONFIG_PATH} + ${path}` };
}
