import type { ClassId } from '../../sim/types.ts';

export interface RaceDef {
  id: string;
  name: string;
  /** The race name for a heroine, when it differs ("Naine"). */
  nameF?: string;
  /** Faction id (the creation screen's columns). */
  faction: string;
  /** The classes this race can play, the genre's pairs (no night elf mage). Missing: every playable class. */
  classes?: ClassId[];
  desc: string;
  /** The texts of the race's racials (Classic's, in the world's `racials`): `spell` the English name, `short` the label under its icon (14 characters at most), `text` the one-line effect. */
  racials: Array<{ spell: string; short: string; text: string }>;
  /** Its mounts' names at the stables, the first (level 40) and the epic one (level 60). Missing: « Monture », « Monture épique ». */
  mounts?: [string, string];
  /** The CreatureDisplayInfo ids of those two mounts (the client's models, baked into sheets), [first, epic]. */
  mountDisplays: [number, number];
  /** A druid race's bear, cat, travel and Moonkin forms: the display each wears (the client's CreatureDisplayInfo ids). */
  forms?: { bear: number; cat: number; travel?: number; moonkin?: number };
  /** A hunter race's pet (the race's basic beast, a world creature): its English name, its French family and its display (CreatureDisplayInfo id). */
  pet?: { name: string; family: string; display: number };
}

/** A side the races line up under at character creation: zones are open to all, the other side's cities' standing is not. */
export interface FactionDef {
  id: string;
  name: string;
  /** Its cities' reputation factions (keys of the content's `reputations`): a hero of the other side has no standing with them; the rest are open to both. */
  reputations: string[];
}

/**
 * A zone reputation faction (the endgame's second pillar): the zones it holds (each says so: ZoneDef.factions), where its
 * kills earn its reputation and its emissary sells at the Town. Not a FactionDef (the sides), though a side may hold it (FactionDef.reputations).
 */
export interface ReputationDef {
  /** « faction:<id> » (the dump's faction id), its key in the content's `reputations`. */
  id: string;
  /** With its article when it reads with one (« la Garde de l’Aube »): « auprès de la Garde de l’Aube ». */
  name: string;
  zones: string[];
}

export interface HeroDefaults {
  /** Class of a character with no save choice (headless runs, and v1-v3 saves, which were all this class). */
  defaultClass: ClassId;
  defaultRace: string;
  /** Name given to migrated saves, which had none. */
  defaultName: string;
  /** The dice button of the creation screen glues one of each. */
  nameParts: { first: string[]; second: string[] };
}

/** Where the world starts its heroes. */
export interface HeroStart {
  /** Level of a new hero (CONFIG.player.startLevel otherwise). */
  startLevel?: number;
  /** Zone id where each race starts, for every race. */
  startZone: Record<string, string>;
  /**
   * Where each race stands the first time it enters the world, `[x, y]` in yards (x north, y west; the dump's `playercreateinfo`, docs/content/quest-places.md): its starting
   * valley's own spot, inside `startZone`'s extent, not the zone's inn. Missing in a world with no positions.
   */
  startAt?: Record<string, [number, number]>;
  /** The classes whose spot differs from their race's, race id → class id → `[x, y]` (empty in Classic: every class of a race starts together). */
  startAtClass?: Record<string, Record<string, [number, number]>>;
}
