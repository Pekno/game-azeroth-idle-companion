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

/** A tower or bunker of Alterac Valley: its banner is `at`, `id` the dump's `battleground_events.event1`, `side` the team it belongs to at the start (and whose guards and marshal it keeps). */
export type AvTower = PvpPlace & {
  side: PvpSide;
  /** What the dump spawns for the tower while its side holds it (`creature_battleground`, the bowmen): the creature (a key of the world's `creatures`) and how many. */
  guards: Array<{ npc: string; n: number }>;
  /** The marshal or warmaster this tower keeps beside the general (a key of `creatures`). */
  marshal: string;
};

/** Alterac Valley's own parts, `bg:1` alone: what its map has that Arathi Basin's bases and Warsong Gulch's flags do not (the ground troops, the mines and the quests' creatures are not imported). */
export interface AvDef {
  /** The four towers and bunkers of each side. */
  towers: AvTower[];
  /** The seven graveyards that change hands (each an `id` of `BattlegroundDef.graveyards`) and who holds each at the start: `null`, nobody (Snowfall's). */
  graveyards: Array<{ id: number; holder: PvpSide | null }>;
  /** Each side's captain (Balinda Stonehearth, Galvangar), where it stands and its creature. */
  captains: Record<PvpSide, PvpSpot & { npc: string }>;
  /** Each side's general (Vanndar Stormpike, Drek'Thar), where it stands and its creature. */
  generals: Record<PvpSide, PvpSpot & { npc: string }>;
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
  /** Alterac Valley's towers, graveyards, captains and generals (`bg:1` alone; its `nodes` are empty and it has no `flags`). */
  av?: AvDef;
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
  /** Every creature that sells its goods (keys of `WorldPvp.vendors`, sorted), when there are several (Alterac Valley's: one inside, one outside); `vendor` is the lowest. Absent: `vendor` alone. */
  sellers?: number[];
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
