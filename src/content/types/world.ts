import type { ClassId, Item, ItemSuffixDef, SupplyKind } from '../../sim/types.ts';
import type { AchievementDef } from './achievements.ts';
import type { MerchantGoods, SupplyTier, WorldFlyer } from './base.ts';
import type { CraftingData } from './crafting.ts';
import type { DungeonDef, RaidDef } from './dungeons.ts';
import type { FlightNetwork } from './flights.ts';
import type { ProfessionDef } from './gathering.ts';
import type { ItemSetDef } from './item-sets.ts';
import type { ObjectDef } from './monsters.ts';
import type { WorldPvp } from './pvp.ts';
import type { HeroStart, ReputationDef } from './races.ts';
import type { WorldRacials } from './racials.ts';
import type { ClassLevel, ClassSpells, CreatureDef, HunterPets, LevelStats, PetLevel, PetSpells, SpellDef, SpellGroupDef } from './spells.ts';
import type { TalentDef, TalentTab } from './talents.ts';
import type { TransportDef } from './transports.ts';
import type { BuffDef, DurabilityDef, ExchangeDef, FactionGood, TurnInDef } from './world-data.ts';
import type { LootCond, LootTable, WorldMap, ZoneDef } from './zones.ts';

/** The world (src/content/world.json, the CMaNGOS import): where the heroes start and everything they meet there. */
export interface World {
  hero: HeroStart;
  /** What a new hero wears, Classic's (the client's CharStartOutfit): item ids by race, then class. */
  startOutfits: Record<string, Record<string, string[]>>;
  zones: ZoneDef[];
  /** Loot tables by id, and the item templates they drop. */
  lootTables: Record<string, LootTable>;
  /** The loot rows' conditions (`LootRow.cond`), by `cond:<condition_entry>` of the dump, each folded by the importer (#168). */
  conditions: Record<string, LootCond>;
  items: Record<string, Item>;
  /** The random suffixes (« suffix:<ItemRandomProperties id> », each once), and the pools items roll them from (« pool:<RandomProperty> »: [suffix id, weight]). */
  suffixes: Record<string, ItemSuffixDef>;
  suffixPools: Record<string, Array<[string, number]>>;
  /** The zones' reputation factions, by id (« faction:<id> »). */
  reputations: Record<string, ReputationDef>;
  dungeons: DungeonDef[];
  raids: RaidDef[];
  /** The item sets whose pieces drop in its dungeons, by id (« set:185 »), with where each piece drops. */
  sets: Record<string, ItemSetDef>;
  /** The zone map (world map window). */
  worldMap: WorldMap;
  /** The innkeeper's food, drink and healing potions, by tier (the first from level 1). */
  supplies: Record<SupplyKind, SupplyTier[]>;
  /** The Town's general goods vendor (« Fournitures »): the bags it sells without limit (the importer's rule: class 1 subclass 0, `maxcount` 0). */
  merchant: MerchantGoods;
  /** The achievements, in the window's order (the importer: client tables + config `achievements`). */
  achievements: AchievementDef[];
  /** The creatures that carry the flight paths, only those a zone uses (`npc:<entry>`): the English name and the model (CreatureDisplayInfo id). The base's `flyers` gives each its French name. */
  flyers: WorldFlyer[];
  /** Every spell the game plays, by id: the classes' lines (every rank) and what creatures, totems, pets and seals cast. */
  spells: Record<number, SpellDef>;
  /** The spell groups at least one world spell belongs to (the spell's `groups` lists their ids). */
  spellGroups: SpellGroupDef[];
  /** The combat sheet of every creature the world references, by `npc:<entry>`. */
  creatures: Record<string, CreatureDef>;
  /** Each class's curated spells (ids of base.json classes), with the trainers' levels and prices. */
  classSpells: Record<ClassId, ClassSpells>;
  /** The warlock's demons' ability lines by rank, keyed `npc:<entry>`; levels are the real spells' BaseLevel, prices 0 (the dump has no trainer for them). */
  petSpells: Record<string, PetSpells>;
  /** A class's base life and mana per level: 60 entries, index = level − 1. */
  classLevels: Record<ClassId, ClassLevel[]>;
  /** A race's stats per class and level: 60 entries, index = level − 1. */
  raceStats: Record<string, Record<ClassId, LevelStats[]>>;
  /** The pets' stats per level (60 entries, index = level − 1) by creature (`npc:<entry>`): the races' beasts and the warlock's minions. */
  petStats: Record<string, PetLevel[]>;
  /** The three gathering professions (the dump's trainers, the client's cast times). */
  professions: ProfessionDef[];
  /** Classic's durability: what the Forge's price is made of, and the durability of the items the game makes itself. */
  durability: DurabilityDef;
  /** The crafting professions, their recipes and the enchantments the Enchanting recipes and some items give (data only: the sim reads none of it yet). */
  crafting: CraftingData;
  /**
   * What each kept faction's emissary sells, by `faction:<id>`: every item of the dump that asks that faction at a rank, at that rank, with a
   * price. A recipe is listed only when its recipe survived the closure.
   */
  factionGoods: Record<string, FactionGood[]>;
  /** The repeatable quests that pay reputation for items the world has (data only). */
  turnIns: TurnInDef[];
  /** The class quests that hand items and gold for a piece (tier 3's token exchanges at the Argent Dawn's emissary). */
  exchanges: ExchangeDef[];
  /** Disenchanting (data only): per item of the world that has a disenchant table, its table (`disenchant:<id>` in `lootTables`) and the Enchanting skill it asks. */
  disenchant: Record<string, { table: string; skill: number }>;
  /** Openable items (a clam): the item → the loot table (`item:<entry>` in `lootTables`) it opens into. */
  openables: Record<string, string>;
  /** The consumables that lay a timed aura (elixirs, flasks, potions, Blessed Sunfruit), by item. */
  buffs: Record<string, BuffDef>;
  /** The game objects the zones' quests ask for (`object:<entry>`). */
  objects: Record<string, ObjectDef>;
  /** The Hearthstone (Classic's, item 6948): its use spell's cooldown. */
  hearthstone: { item: string; cooldownMs: number };
  /** The classes' talent trees (27, three per class), in class then `order` order. */
  talentTabs: TalentTab[];
  /** Every talent by its client id. */
  talents: Record<number, TalentDef>;
  /** Talent points available at a level: index = level, 0..60 (0 below 10, 1 at 10, 51 at 60). */
  talentPoints: number[];
  /** Classic's racials by base race id (the importer's `buildRacials`). Optional until the import has run: a world without any gives every race none. */
  racials?: WorldRacials;
  /** Classic's hunter pets: the families, their abilities and modifiers, the one growth (the importer's `hunterPets`). Optional until the import has run, as a bare test dump has none. */
  hunterPets?: HunterPets;
  /** Classic's PvP: the two battlegrounds, the rank gear, the battleground factions and the Marks' quests (data only, the importer's `pvp`, issue #237). Optional until the import has run, as a bare test dump has none. */
  pvp?: WorldPvp;
  /** Classic's boats and zeppelins between the continents and the zones: their docks, sides, crossing times and period (the importer's `transports`, issue #306). Data only. Optional until the import has run. */
  transports?: TransportDef[];
  /** Classic's flight network: the flight masters and the lines between them, with their fares and real flight times (the importer's `flights`, issue #326). Data only. Optional until the import has run. */
  flights?: FlightNetwork;
}
