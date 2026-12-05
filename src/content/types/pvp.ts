import type { RecipeStack } from './crafting.ts';
import type { FactionGood } from './world-data.ts';

/*
 * Classic's PvP as the dump and the client hold it (issue #237): the two battlegrounds, the rank gear and who sells it, the
 * battlegrounds' factions and what they sell, the Marks of Honor and the quests that take them. Data: the sim reads it
 * (honor is #239, the battleground engine #240, the rewards #243); the factions' standing through `sim/reputation.ts`. Nothing here is in `reputations`, `factionGoods` or
 * `turnIns`, which the sim plays: a battleground's faction gets its emissary only when #243 builds it.
 * What the dump does not hold is not here either: the honor of a kill, a match's score rules and its marks are the core's code.
 */

export type PvpSide = 'alliance' | 'horde';

/** A spot of a battleground: `at` in the map's own yards (the dump's x, y), `map` on the zone's picture (0..1 from its left and top). */
export interface PvpSpot {
  at: [number, number];
  map: [number, number];
}

/** A named spot (a graveyard, a base). */
export interface PvpPlace extends PvpSpot {
  /** The dump's id of it (a `world_safe_locs` id for a graveyard, the `battleground_events` event1 for a base). */
  id: number;
  name: string;
  /** The side it is always for (a base's own graveyard, a starting graveyard); absent when it follows who holds the base. */
  side?: PvpSide;
}

/** One of Classic's battlegrounds (`battleground_template`, `BattlemasterList`). */
export interface BattlegroundDef {
  /** « bg:<battleground_template id> ». */
  id: string;
  /** The dump's `battleground_template.id` (2 Warsong Gulch, 3 Arathi Basin). */
  bg: number;
  /** Its map (489, 529) and its area (3277, 3358), which keys its picture (`zoneMap:<area>`, `src/assets/zone-maps/<area>.png`). */
  map: number;
  area: number;
  name: string;
  minLevel: number;
  maxLevel: number;
  /** Players of a side: the least to start and the most. */
  minPlayers: number;
  maxPlayers: number;
  /** The Mark of Honor a match gives (an item of the world). */
  mark: string;
  /** The reputation of each side (« faction:<id> », a key of `WorldPvp.factions`). */
  factions: Record<PvpSide, string>;
  /** Where each side enters. */
  start: Record<PvpSide, PvpSpot>;
  graveyards: PvpPlace[];
  /** The bases to hold (Arathi Basin's five); empty for a battleground with none. */
  nodes: PvpPlace[];
  /** Where each side's flag stands (Warsong Gulch); absent for a battleground with none. */
  flags?: Record<PvpSide, PvpSpot>;
  /** The buffs on the ground (the dump's speed, food and berserk objects). */
  buffs: Array<PvpSpot & { kind: 'speed' | 'food' | 'berserk' }>;
}

/** A piece of rank gear at a PvP quartermaster (`item_template.requiredhonorrank`, `npc_vendor`). */
export interface RankGood {
  /** An item of the world. */
  item: string;
  /** The rank asked, 1 (Private / Scout) to 14 (Grand Marshal / High Warlord): the dump's raw value less 4. */
  rank: number;
  side: PvpSide;
  /** Copper (the dump's BuyPrice). */
  price: number;
  /** The creature that sells it (`creature_template.entry`), a key of `WorldPvp.vendors`. */
  vendor: number;
}

/** Someone who sells or takes PvP things: a quartermaster, a battleground faction's supply officer, the marks' quest ender. */
export interface PvpVendor {
  /** `creature_template.entry`. */
  id: number;
  name: string;
  /** The dump's subname (« Armor Quartermaster »), when it has one. */
  title?: string;
  side: PvpSide;
}

/** A battleground's faction of a side, and what its supply officer sells by standing. */
export interface PvpFactionDef {
  /** « faction:<id> » (the dump's faction id: 509, 510, 889, 890). */
  id: string;
  name: string;
  side: PvpSide;
  /** Its battleground (a `BattlegroundDef.id`). */
  battleground: string;
  /** Its supply officer (a key of `WorldPvp.vendors`); absent when the dump has none (Warsong Gulch's two). */
  vendor?: number;
  /** What it sells: the items the dump asks this faction's standing for and a vendor sells. Empty when none. */
  goods: FactionGood[];
}

/** A quest that takes Marks of Honor (three of one battleground's, or three of each). */
export interface PvpTurnIn {
  /** « pvpturnin:<quest id> ». */
  id: string;
  quest: number;
  name: string;
  side: PvpSide;
  /** The levels it is for (the quest's MinLevel, and its MaxLevel when the dump has one). */
  minLevel: number;
  maxLevel?: number;
  /** The marks it takes. */
  items: RecipeStack[];
  /** Every faction of `WorldPvp.factions` it pays (a faction outside them, Alterac Valley's, is left out). */
  rep: Array<{ faction: string; value: number }>;
  /** Copper it pays, when it does. */
  money?: number;
  /** Whether it can be done again (the dump's repeatable flag). */
  repeatable: boolean;
  /** Who takes it (a key of `WorldPvp.vendors`). */
  ender: number;
}

export interface WorldPvp {
  battlegrounds: BattlegroundDef[];
  vendors: Record<number, PvpVendor>;
  rankGoods: RankGood[];
  factions: Record<string, PvpFactionDef>;
  turnIns: PvpTurnIn[];
}
