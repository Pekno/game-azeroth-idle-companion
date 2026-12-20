import type { Spot } from './places.ts';

/** Elites wait for the elite quest (a tank); rares are rare spawns, tougher and worth more. */
export type MobRank = 'normal' | 'rare' | 'elite' | 'rareElite';
export const MOB_RANKS: readonly MobRank[] = ['normal', 'rare', 'elite', 'rareElite'];
export const isEliteRank = (r: MobRank | undefined): boolean => r === 'elite' || r === 'rareElite';

/** A monster's body, as the scenes draw it (render/monsters.ts). `beast` is the old four-legged one, drawn as a wolf. */
export const MOB_SHAPES = [
  'beast', 'wolf', 'goat', 'cat', 'bear', 'boar', 'spider', 'scorpion', 'crab', 'lizard', 'raptor', 'bird',
  'humanoid', 'kobold', 'murloc', 'undead', 'elemental', 'ooze',
] as const;
export type MobShape = (typeof MOB_SHAPES)[number];

export interface MobDef {
  /** Unique in the world ("npc:1234" for an imported creature). */
  id: string;
  name: string;
  color: string;
  /** The client's CreatureDisplayInfo id (CMaNGOS ModelId1..4, the first non-zero): the model it wears. */
  display: number;
  /** Every distinct client model of the creature (CMaNGOS ModelId1..4, non-zero, in order, the first equal to `display`); left out when there is only one. */
  displays?: number[];
  /** The main-hand and off-hand item entries of its equipment template (0 for none); left out when both are 0. */
  equip?: [number, number];
  /** Each encounter rolls a level in this range. */
  level: [number, number];
  rank?: MobRank;
  /**
   * How often it shows up in its zone, relative to the others (imported: spawn points damped by respawn time, but a rare's
   * count fully: it is only met while up, sim/rares.ts). 1 if missing.
   */
  weight?: number;
  /**
   * A rare's respawn timer in seconds of game time: once killed, it is away that long (sim/rares.ts). Imported from its
   * spawn points' timers. Required on a rare (rank `rare` or `rareElite`), validated on any monster, read for rares only.
   */
  respawn?: number;
  /**
   * How far it notices a hero of its own level, in yards (CMaNGOS creature_template.Detection, the base of `Unit::GetAttackDistance`: a yard more or less
   * for each level between them, 25 levels at most, never under 5 yards). Written only when it is not Classic's usual 18 (10,253 of the dump's 10,384
   * creatures); missing: 18.
   */
  detect?: number;
  /**
   * Its FactionTemplate id (CMaNGOS creature_template.Faction, the client's FactionTemplate table): a call for help is answered only by a neighbour of the
   * same faction (`Creature::CanAssistTo`). Every imported zone monster has one.
   */
  faction?: number;
  /**
   * The side it attacks on sight when it is not both: `'alliance'` or `'horde'` the one side, `'none'` a neutral creature (a boar, a stag: yellow in the
   * client), which fights only once attacked. From the client's faction tables with CMaNGOS's rules (the importer's people.ts `stanceLookup`), and `'none'`
   * with the creature's NO_AGGRO_ON_SIGHT flag. A faction with a reputation is read at the standing a race starts with. Missing: both sides.
   */
  aggro?: 'alliance' | 'horde' | 'none';
  /** False when its faction never answers a neighbour's call for help (FactionTemplate.Flags without « respond to call for help », or with « flee from » it). Missing: it answers. */
  assist?: false;
  /**
   * How far its own call for help carries, in yards, when it is not Classic's usual 10 (creature_template.CallForHelp; 0: it never calls, the creature's
   * NO_CALL_ASSIST flag). Missing: 10.
   */
  call?: number;
  /** Copper per kill, min and max. */
  gold: [number, number];
  /** Life at its lowest and highest level (scale.ts mobLife). */
  hp: [number, number];
  /** Loot table id. */
  loot: string;
  shape?: MobShape;
  /** The skinning loot table (`skin:<SkinningLootId>`) of a skinnable monster; missing: it can't be skinned. */
  skin?: string;
  /**
   * A quest creature whose model the client draws as nothing (an invisible trigger, the importer's `invisibleDisplays`):
   * only ever a `use` target, never drawn, so no sheet is baked for it.
   */
  hidden?: true;
  /**
   * Where it stands in its zone: the clusters of its spawn points inside the zone's picture (`Spot` `[x, y, r, n]`, yards: types/places.ts, docs/content/quest-places.md),
   * the biggest first. Derived when the content is built from `ZoneDef.spawns` (content/camps.ts), never in world.json.
   * Missing: none of its spawn points lies inside the zone's box (the sim then plays its pulls where the hero stands). Zone monsters only.
   */
  at?: Spot[];
}

/** A game object a quest asks for (a crate, an altar, a book): where the importer found it in the zones. */
export interface ObjectDef {
  /** « object:<entry> ». */
  id: string;
  name: string;
  /** The client's GameObjectDisplayInfo id: the model it wears. */
  display: number;
  /** The dump's size (the model's scale). */
  size: number;
  /** What opening it gives: a loot table of the world (`gobject:<loot entry>`). Missing: it gives nothing (an altar to use). */
  loot?: string;
}
