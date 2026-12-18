/*
 * The people who stand in a zone and serve (issue #502, the import of 2026-12-18; docs/content/quest-places.md, « The people »): every spawn point of a
 * creature the dump flags as a vendor, a flight master, a trainer, an innkeeper, a banker, a guild petitioner, a tabard designer, a battlemaster, an auctioneer,
 * a stable master or a repairer. Data only: nothing in `src/sim` reads it yet. The Town offers what Classic has in a town, and this says who stands where.
 */

/** What the dump's `NpcFlags` say a person does, in this order: vendor 0x4, flight master 0x8, trainer 0x10, innkeeper 0x80 (one who can bind a hearthstone), banker 0x100, guild petitions 0x200, tabard designer 0x400, battlemaster 0x800, auctioneer 0x1000, stable master 0x2000, repair 0x4000. */
export const PERSON_ROLES = ['vendor', 'flight', 'trainer', 'innkeeper', 'banker', 'guild', 'tabard', 'battlemaster', 'auctioneer', 'stable', 'repair'] as const;
export type PersonRole = (typeof PERSON_ROLES)[number];

/** The six capitals. Their people stand inside the neighbouring zone's box (Orgrimmar in Durotar's), the capital being no zone of the world. */
export const CITIES = ['orgrimmar', 'undercity', 'thunderbluff', 'stormwind', 'ironforge', 'darnassus'] as const;
export type CityId = (typeof CITIES)[number];

/** What a trainer teaches: a class (a class id of the game), a profession (a profession or craft id of the game), another skill line of the client (First Aid 129, Cooking 185, Fishing 356, Engineering 202) by its id, a hunter's pets, or riding. A trainer with none of these (a weapon master, an odd one of the dump) has no `trains`. */
export type Trains = { class: string } | { profession: string } | { skill: number } | 'pets' | 'riding';

export interface Person {
  /** The creature_template entry. */
  entry: number;
  name: string;
  /** The dump's own title (`creature_template.SubName`: « Innkeeper », « Journeyman Blacksmith », « Stable Master »); missing when it has none. */
  title?: string;
  /** Where they stand, whole yards (x north, y west), one person per spawn point. */
  at: [x: number, y: number];
  /** Set when exactly one side's heroes may use them (as `Landmark.side`). */
  side?: 'alliance' | 'horde';
  roles: PersonRole[];
  /** A trainer's subject. */
  trains?: Trains;
  /** The capital they stand in, when the ground under them is a capital's. */
  city?: CityId;
}
