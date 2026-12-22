import type { Role } from '../../sim/types.ts';
import type { ShapeshiftForm } from './spells.ts';

/** What a character fights with, Classic's: mana, the warrior's rage, the rogue's energy. */
export type PowerKind = 'mana' | 'rage' | 'energy' | 'focus';

/*
 * The content is pure data: the base (src/content/base.json: classes, races, item bases, names and barks) and the world
 * (src/content/world.json, the CMaNGOS import: zones, dungeons, raids, loot, items). The engine only knows ids and shapes.
 */

export interface ClassDef {
  color: string;
  /** The level from which it holds a one-hand weapon in the off hand (Classic's Dual Wield); absent: never. */
  dualWield?: number;
  /** Present on the classes the player can pick at character creation. */
  hero?: HeroClassDef;
}

/** What a playable class brings. */
export interface HeroClassDef {
  /** The class name for a heroine, when it differs from the class id ("Guerrière"). */
  nameF?: string;
  desc: string;
  /**
   * Roles the hero can queue for. Not `roleClasses`, which picks strangers' classes:
   * the druid can be a DPS hero even if strangers never roll druid DPS.
   */
  roles: Role[];
  /**
   * The specialization of each role (Classic's talent tree): what the hero is when they play that role. One per entry of
   * `roles`. It values the items (sim/items.ts roleFit).
   */
  specs: Partial<Record<Role, SpecDef>>;
  /**
   * The heaviest armor it wears from level 1 (ARMOR_TYPES: Tissu < Cuir < Mailles < Plaques), and every lighter one:
   * a druid wears leather and cloth, never mail. Shown at creation.
   */
  armor: string;
  /** The heavier armor it learns later, the genre's: mail for the hunter and the shaman, plate for the warrior and the paladin, at 40. */
  armorUp?: { armor: string; level: number };
  /**
   * What the class fights with when it isn't mana, Classic's: the warrior's rage, the rogue's energy (its base mana is
   * then 0). Missing: mana. A druid's bear and cat take rage and energy in their fights (render/power.ts).
   */
  power?: 'rage' | 'energy';
  /**
   * The line names of the class's spells (a line of the world's `classSpells[class]`), in priority order (at most 10), by
   * role: the spec's default rotation, which the action bar and the creation sheet show.
   */
  rotations?: Partial<Record<Role, string[]>>;
  /**
   * For each talent line (a line whose `ClassSpellLine.talent` is set) listed in one of the class's `rotations`: `"push"` lets it
   * push the last line off a full role bar, `"room"` gives it only the slots the other lines leave free (`sim/bar.ts` `rotationOf`).
   */
  talentLines?: Record<string, 'push' | 'room'>;
  /**
   * The suggested talent builds of each role, 1 to 3 variants: an ordered list of picks `"Talent Name:n"` (n points into that
   * talent, whose name is unique within the class), 51 points in all, each prefix a legal set. A person's variant is chosen by
   * their name and they hold the first `talentPoints[level]` points of it (sim/talents.ts npcTalents); the headless pilot spends
   * variant 0 on the hero. Missing: no build, the person has no talents.
   * A variant may carry its own rotation (`{ picks, rotation }`): the priority list of whoever holds that build, in place of the
   * role's (sim/talents.ts buildLines).
   */
  builds?: Partial<Record<Role, BuildDef[]>>;
  /** The default bar of a form that has one of its own (Prowl's openers), in place of its role's rotation; at most 10 lines. */
  formRotations?: Partial<Record<ShapeshiftForm, string[]>>;
  /** The class's one passive choice (a stance, a form, a demon, an aura…), cast once when picked and kept between fights. Missing: none (the priest). */
  posture?: PostureDef;
  /** The class's totems (the shaman's): one pick per element, dropped before each fight. Missing: none. */
  totems?: TotemsDef;
  /** The class's weapon poisons (the rogue's): one pick per hand, applied by a real cast and kept until changed. Missing: none. */
  poisons?: PoisonsDef;
}

/** A class's poisons: the lines (each a spell with a `weaponEnchant` that procs a spell) and the ones each role starts with, in preference order. */
export interface PoisonsDef {
  /** The French word the spellbook's tab shows (« Poisons »). */
  label: string;
  /** Lines of the class's spells, the choices. */
  lines: string[];
  /** Per role, the lines in preference order: the first with a learned rank is the automatic pick of each hand. */
  defaults: Partial<Record<Role, string[]>>;
  /** Per role, the off hand's own list when it differs (Classic's usual pair: Instant Poison on the main hand, Deadly Poison on the off hand); absent: `defaults`. */
  offDefaults?: Partial<Record<Role, string[]>>;
}

/** The totem elements, Classic's SUMMON_TOTEM slots (the shaman's earth, fire, water and air totems: one of each is up at a time). */
export const TOTEM_ELEMENTS = ['earth', 'fire', 'water', 'air'] as const;
export type TotemElement = (typeof TOTEM_ELEMENTS)[number];

/** A class's totems: the lines of each element, and the ones each role starts with. */
export interface TotemsDef {
  /** The French word the spellbook's tab shows (« Totems »). */
  label: string;
  /** Per element, the lines of the class's spells (the totems of that element); every totem line of the class is listed once. */
  elements: Partial<Record<TotemElement, string[]>>;
  /** Per role and element, the lines in preference order: the first with a learned rank is the automatic pick. No entry: none dropped. */
  defaults: Partial<Record<Role, Partial<Record<TotemElement, string[]>>>>;
  /** Per role and element, the preference lists used instead of `defaults` when the unit fights in a group. */
  grouped?: Partial<Record<Role, Partial<Record<TotemElement, string[]>>>>;
  /**
   * Lines that are no pick of their element (listed under it all the same) but a reserve the unit holds once it knows one: dropped over the element's usual totem when its mana
   * runs low (Mana Tide Totem: a 12 s burst on a 5 minute cooldown), the usual one planted again when it ends.
   */
  reserve?: string[];
}

/** The kinds of posture: what the lines of a `PostureDef` are (the spell effects each kind needs are checked by validateContent). */
export const POSTURE_KINDS = ['form', 'stance', 'stealth', 'demon', 'aura', 'aspect', 'armor', 'imbue'] as const;
export type PostureKind = (typeof POSTURE_KINDS)[number];

/** A class's posture: the lines to pick one of, and the one each role starts with. */
export interface PostureDef {
  /** A line the automatic pick leaves alone until another line is learned too (Prowl for Ravage: nothing to open with before). It can still be picked by hand. */
  waits?: Record<string, string>;
  kind: PostureKind;
  /** The French word the spellbook's tab shows (« Posture », « Forme »…). */
  label: string;
  /** Lines of the class's spells, the choices. */
  lines: string[];
  /** The hero must have one (the warrior's stance). */
  required?: boolean;
  /** Classic's classes whose posture has a button bar on the screen (the stance bar, ui/stancebar.ts): the warrior's, the druid's, the paladin's and the rogue's. The others pick it in the spellbook only. */
  bar?: boolean;
  /** Per role, the lines in preference order: the first with a learned rank is the automatic pick. A role with `[]` has none (a caster druid). */
  defaults: Partial<Record<Role, string[]>>;
  /** Per role, the preference lists used instead of `defaults` when the unit fights in a group (the warrior tanks groups in Defensive Stance, levels alone in Battle Stance). */
  grouped?: Partial<Record<Role, string[]>>;
}

/** A specialization: its name (Classic's tree, in French), what it asks of the stats, and how much a lighter armor costs it. */
/**
 * A suggested talent build: its picks alone, or its picks with the rotation it plays. The rotation is a priority list like the
 * role's (`rotations`), of any length: its holder plays the first ten lines of it they hold (a line a talent grants only with that
 * talent, which the build's 51 points must grant), from the moment they hold one of its talent lines; until then, the role's.
 */
export type BuildDef = string[] | { picks: string[]; rotation?: string[] };

export interface SpecDef {
  name: string;
  /** The weight, 0..1, of each primary stat for the spec (a healer: Intellect 1, Spirit 0.6); a missing stat weighs 0. */
  stats: Partial<Record<StatKey, number>>;
  /** 0..1: how much an armor type lighter than the class's heaviest costs the spec (a tank 1, a melee DPS ½, a caster 0). */
  armor: number;
}

/** The armor types, lightest first: a class wears its own and every lighter one (HeroClassDef.armor). */
export const ARMOR_TYPES = ['Tissu', 'Cuir', 'Mailles', 'Plaques'] as const;

/** The five primary stats, in the genre's order. */
export const STAT_KEYS = ['str', 'agi', 'sta', 'int', 'spi'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
