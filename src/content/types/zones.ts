import type { ChestDef, NodeDef } from './gathering.ts';
import type { MobDef } from './monsters.ts';
import type { Person } from './people.ts';
import type { ZoneExtent, ZonePlaces } from './places.ts';
import type { QuestDef } from './quests.ts';
import type { ZoneSpawns } from './spawns.ts';

/** A subzone of a zone's map (the client's WorldMapOverlay → AreaTable): what « Explore <zone> » asks to discover. */
export interface ZoneArea {
  /** « area:<AreaTable id> », unique within its zone. */
  id: string;
  /** English, as the client names it. */
  name: string;
}

export interface ZoneDef {
  id: string;
  name: string;
  minLevel: number;
  maxLevel: number;
  /**
   * The inn the hero sleeps at between outings, with its article as it reads after « à »
   * (« l’auberge du Moulin »). Missing: « l’auberge ».
   */
  inn?: string;
  /**
   * The Town the inn stands in, its innkeeper and its blacksmith (every town has both), as a name (« Comté-de-l’Or »):
   * the Town window's title. Missing: the inn's name.
   */
  town?: string;
  /** Asset id of the zone's map picture (world map zoom, minimap, travels); none: drawn ones. */
  map?: string;
  /** Where its map picture lies in the world, in yards (the client's UiMapAssignment; `types/places.ts`). Optional until the import has run (a bare test dump has none). */
  extent?: ZoneExtent;
  /** Its innkeepers, flight masters and food and drink vendors, where they stand (`types/places.ts`). Optional until the import has run. */
  places?: ZonePlaces;
  /**
   * Whose territory the zone is (a FactionDef id of the base): the client's AreaTable FactionGroupMask, 2 Alliance, 4 Horde.
   * Missing: contested (the mask's 0 and 6). PvP steps on the road are frequent in the other side's zones, rarer in
   * contested ones, none in one's own.
   */
  side?: 'alliance' | 'horde';
  /** The reputation faction it belongs to for each side (keys of the content's `reputations`, never the other side's city; a side missing: none): its kills earn it, its Town has its emissary. */
  factions?: Partial<Record<'alliance' | 'horde', string>>;
  /** The subzones of its map, in the client's order (every zone has at least one). */
  areas: ZoneArea[];
  /** The flyer its flight master gives each side (a `World.flyers` id): Classic's, from the client's TaxiNodes. */
  flyers: { alliance: string; horde: string };
  /**
   * The zone's real service NPCs (quest givers, vendors, trainers, innkeepers…) per side, as spawn points by race id (a
   * race of that side, or of `npcRaces`: the goblin). A side with nobody is `{}`. The Town and the quest givers draw their
   * race from it, falling back to the side's races.
   */
  townRaces: Record<'alliance' | 'horde', Record<string, number>>;
  /** The people who serve in it (vendors, trainers, innkeepers, bankers…), one per spawn point (`types/people.ts`). Optional until the import has run. */
  people?: Person[];
  /** The exact spawn points of its monsters and nodes (`types/spawns.ts`); their `at` camps are derived from it at build. Optional until the import has run. */
  spawns?: ZoneSpawns;
  /** Every monster of the zone, elites included (by rank). */
  mobs: MobDef[];
  /** Creatures spawned in the zone that its quests ask for and that are not among its `mobs` (a friendly, a critter, a monster with no loot): same shape and ids, never drawn into the ordinary pulls. */
  questMobs?: MobDef[];
  /** The zone's mining veins and herb bushes, heaviest first (may be empty). */
  nodes: NodeDef[];
  /** The zone's treasure chests (#545), most placed first; where they stand is `spawns.chests`. Optional until the import has run, and missing in a zone with none. */
  chests?: ChestDef[];
  /** Done in order; once all are done they start over. */
  quests: QuestDef[];
}

/**
 * A loot table row, with CMaNGOS loot semantics. Exactly one of `item` and `ref`.
 * Chances are percents. In a group, 0 means an equal share of what the explicit rows leave.
 */
export interface LootRow {
  chance: number;
  /** Item template id. */
  item?: string;
  /** Another table, run `times` times (only its group `group`, 1-based, if set) when the chance passes. */
  ref?: string;
  times?: number;
  group?: number;
  /** How many drop (stacks), 1 if missing. */
  min?: number;
  max?: number;
  /** Only for a hero on its quest: takes its chance but never drops (no quest items yet). */
  quest?: boolean;
  /**
   * The dump's loot condition (a key of the world's `conditions`, `cond:<condition_entry>`): the row is passed over before its
   * roll when the looter doesn't meet it, as CMaNGOS's LootTemplate::Process and LootGroup::Roll do (#168). Missing: none.
   */
  cond?: string;
}

/**
 * A loot condition (CMaNGOS's `conditions`, what the importer couldn't settle at import: a quest the world doesn't keep, an item
 * it doesn't have, a player aura or an instance script are folded away). The looter is the hero (in a group too: the partners
 * model no quests or professions, and a group is one side). Exactly one key per node.
 */
export type LootCond =
  | { all: LootCond[] }
  | { any: LootCond[] }
  | { not: LootCond }
  /** The looter's side (CONDITION_TEAM: 469 Alliance, 67 Horde). */
  | { side: 'alliance' | 'horde' }
  /** The looter's skill in a profession (a gathering ProfessionId or a CraftSkillId), at least `min` (CONDITION_SKILL: the client's SkillLine mapped to the game's ids). */
  | { skill: string; min: number }
  /**
   * The looter holds at least `count` of an item of the world, in the bag or worn (CONDITION_ITEM, CONDITION_ITEM_WITH_BANK: the sim
   * has no bank). The world still folds the Argent Dawn Commission's aura
   * (CONDITION_AD_COMMISSION_AURA) as « holds the commission » (the owner, 16 Nov 2026) until its re-import writes `wears` (#34).
   */
  | { holds: string; count: number }
  /** The looter wears this item in a slot of the doll (CONDITION_AD_COMMISSION_AURA: the commission's aura is the worn trinket's, #34). The bag doesn't count. */
  | { wears: string }
  /** A quest of the world (`quest:<entry>`) rewarded (CONDITION_QUESTREWARDED), taken and not turned in (CONDITION_QUESTTAKEN), or neither (CONDITION_QUEST_NONE). */
  | { quest: string; state: 'rewarded' | 'taken' | 'none' }
  /** The looter is in this zone, dungeon or raid (CONDITION_AREAID: a sub-area is its zone, the sim has no position within one). */
  | { zone: string };

/**
 * The world map: a grid of cells, one char each. '.' is sea, '#' land outside any zone,
 * any other char a zone through `legend`. The view scales it to its window.
 */
export interface WorldMap {
  /** Rows of equal length. */
  rows: string[];
  /** Cell char → zone id. */
  legend: Record<string, string>;
  /** Names written on the map (continents, seas), in cell coordinates. */
  labels?: Array<{ text: string; x: number; y: number }>;
  /**
   * Asset id of a picture the grid is drawn over, its frame matching the grid (the zones are then
   * tinted on it). Without that asset the grid is drawn alone.
   */
  art?: string;
}

export interface LootTable {
  /** Rolled one by one. */
  rows?: LootRow[];
  /** Each group yields at most one of its rows (no `ref` inside groups). */
  groups?: LootRow[][];
}
