import type { MobShape } from './monsters.ts';
import type { Person } from './people.ts';

/** A dungeon boss: its loot table, its body and its level. */
export interface BossDef {
  /** Its creature (`npc:<entry>`, a key of the world's `creatures`). */
  id: string;
  name: string;
  /** Loot table id, rolled once a kill (a CMaNGOS boss table already holds the boss's whole drop). */
  loot: string;
  /** Its body in side view. */
  look: MobLook;
  /** Its level, for its XP and its life. */
  level: number;
  /** The skinning loot table (`skin:<SkinningLootId>`) of a skinnable boss (Onyxia's Scale of Onyxia); data only, the sim skins zone monsters alone. */
  skin?: string;
  /** The share of its life it is pulled at, in percent, when its script sets it (Vaelastrasz: 30, boss_vaelastrasz.cpp SetHealth); absent: full. */
  startHp?: number;
  /**
   * How long after the pull it stays away (ms): immune to everything and acting on nobody, as its script keeps it out of reach (Kel'Thuzad's
   * first phase, boss_kelthuzad.cpp; Gothik on his balcony, boss_gothik.cpp); absent: none.
   */
  awayMs?: number;
  /**
   * The monsters that fight beside it (a boss's linked adds, the owner 2026-11-23: « sometimes they have linked adds »): their kinds with each kind's loot table and how many,
   * as a pack's `mobs`. The group pulls the boss with all of them at once; they count for XP, loot, skins and reputation as a pack's kills do, and the fight is won when
   * the boss and every add are down. Absent: the boss alone.
   */
  adds?: Array<{ id: string; loot: string; n: number; skin?: string }>;
}

/** A pack of trash on a dungeon's route (a cluster of the instance's elite spawns, « Gardien × 4 »). */
export interface PackDef {
  name: string;
  /** Its body in side view. */
  look: MobLook;
  /** Its monsters by kind: each kind's loot table and how many there are, every monster rolling its table once when it falls (empty when none has loot). */
  mobs: Array<{
    id: string;
    loot: string;
    n: number;
    skin?: string;
    /** Each monster's spawn on the layout, `n` of them: x, y in LAYOUT_W × LAYOUT_H units, f an index into `layout.floors`; the first ones are the first pulled. Render-only: the sim never reads it. */
    at?: Array<[x: number, y: number, f: number]>;
  }>;
  /** Its level, for its XP. */
  level: number;
  /** A pack of the game's real pulls (issue #231): the group pulls all of it at once, not `CONFIG.dungeon.pull.max` of it (the fight estimate's cost cut still applies). */
  whole?: true;
}

/**
 * A real patrol (issue #37): a patroller of the instance (a CMaNGOS creature walking a waypoint path) with the creatures the dump links to it.
 * It is never pulled by a step; it joins a fight its path passes within `CONFIG.dungeon.incidents.patrol.reach` yards of (sim/run.ts).
 */
export interface PatrolDef extends Omit<PackDef, 'whole' | 'mobs'> {
  /** Its creatures by kind, the walker's kind first (a pack's `mobs` without a spawn on the layout). */
  mobs: Array<{ id: string; loot: string; n: number; skin?: string }>;
  /** Its path on the layout's floors, the spawn first (2 points or more). */
  path: FloorPoint[];
  /** The fights its path passes within the import's scan, in yards: a route node's `t` and `ref` (a raid's drawn-out bosses don't shift them). */
  near: Array<{ t: 'pack' | 'boss'; ref: number; yd: number }>;
}

/**
 * A dungeon map's frame, in its units (the run's coordinates): a floor picture's 1002×668 scaled to 300×200 (its 3:2
 * ratio), the frame every floor of every instance shares.
 */
export const LAYOUT_W = 300;
export const LAYOUT_H = 200;

export type RouteNodeType = 'start' | 'pack' | 'boss' | 'chest';

/** A point of a stored layout on one of its floors. */
export interface FloorPoint {
  x: number;
  y: number;
  /** Its floor: an index into the layout's `floors`. */
  f: number;
}

/** A route node of a stored layout; nodes without a type are the walk's corners (spawn points it passes). */
export interface LayoutNode extends FloorPoint {
  t?: RouteNodeType;
  /** A pack's or a boss's index in the dungeon's `packs` or `bosses`. */
  ref?: number;
  /** The last boss (the end chest follows it). */
  last?: boolean;
}

/**
 * One floor of the instance's real map: the client's picture (`src/assets/dungeon-maps/<map>.webp`), named by retail's
 * UiMap id (tools/dungeon-maps), and its name in the client's floor menu (« Ironclad Cove »).
 */
export interface LayoutFloor {
  map: number;
  name: string;
}

/**
 * A dungeon's or a raid's real map (the CMaNGOS import over the client's floor pictures, placed with retail's UiMap
 * tables): its floors, a route from the entrance (`start`) through every pack and boss to the end chest, walking
 * through the spawns between them, each point on its floor in the LAYOUT_W × LAYOUT_H frame; two route nodes in a row
 * on different floors are a stair (the party changes floor there, no walk between them); the graveyard.
 */
export interface DungeonLayout {
  floors: LayoutFloor[];
  route: LayoutNode[];
  graveyard: FloorPoint;
}

export interface DungeonDef {
  id: string;
  name: string;
  minLevel: number;
  maxLevel: number;
  /** Visual theme id, resolved by the assets. */
  theme: string;
  /** 1 to 40: the client's encounters of its map (Blackrock Depths' 32, with The Seven's seven and the Ring of Law's six drawn). */
  bosses: BossDef[];
  /**
   * Bosses of which one is fought per run, by index in `bosses` (an encounter Classic's script draws: the Ring of Law's six,
   * the Edge of Madness's four). Each group stands at one place; sim/draws.ts picks one per run (a raid's per week).
   */
  draws?: number[][];
  /** The packs its layout's route goes through. */
  packs: PackDef[];
  /** Its real patrols (absent when the import found none). */
  patrols?: PatrolDef[];
  /** Zone id of its entrance. */
  zone?: string;
  /** The wing, for an instance entered by several doors: each wing is a dungeon of its own. */
  wing?: string;
  /** Players the instance is made for (5 when missing). A run is played with that many: the finder fills the seats of CONFIG.dungeon.seats and the hero's five fight beside the others (sim/run.ts `others`). */
  size?: number;
  /** The people who stand inside it and serve (#516: a faction's quartermaster in a dungeon, Lokhtos Darkbargainer in Blackrock Depths), at the dump's own position on the instance's map in whole yards (`at`, x north, y west). Missing: none. */
  people?: Person[];
  /** The map, from the real spawn positions. */
  layout: DungeonLayout;
}

/** A monster's body and color, where only a look is given (a dungeon's packs and bosses). */
export interface MobLook {
  shape: MobShape;
  color: string;
  /** The client's CreatureDisplayInfo id (CMaNGOS ModelId1..4, the first non-zero): the model it wears. */
  display: number;
  /** Every distinct client model of the creature (CMaNGOS ModelId1..4, non-zero, in order, the first equal to `display`); left out when there is only one. */
  displays?: number[];
  /** The main-hand and off-hand item entries of its equipment template (0 for none); left out when both are 0. */
  equip?: [number, number];
}

/** A raid: forty (or twenty) at level 60, a weekly lockout (sim/raid.ts), its bosses on its stored map. */
export interface RaidDef {
  id: string;
  name: string;
  minLevel: number;
  maxLevel: number;
  size: number;
  lockout: 'week';
  /** Zone id of its entrance. */
  zone?: string;
  /** 1 to 20. */
  bosses: BossDef[];
  /**
   * Bosses of which one is fought per run, by index in `bosses` (an encounter Classic's script draws: the Ring of Law's six,
   * the Edge of Madness's four). Each group stands at one place; sim/draws.ts picks one per run (a raid's per week).
   */
  draws?: number[][];
  /** The packs its layout's route goes through. */
  packs: PackDef[];
  /** Its real patrols (absent when the import found none). */
  patrols?: PatrolDef[];
  /** The people who stand inside it and serve (#516: a faction's quartermaster in a dungeon, Lokhtos Darkbargainer in Blackrock Depths), at the dump's own position on the instance's map in whole yards (`at`, x north, y west). Missing: none. */
  people?: Person[];
  /** The map, from the real spawn positions. */
  layout: DungeonLayout;
  theme: string;
}
