/** The achievements window's categories (WoW's); the French labels are the UI's. */
export type AchCat = 'general' | 'quests' | 'exploration' | 'dungeons' | 'reputation' | 'pvp';
export const ACH_CATS: readonly AchCat[] = ['general', 'quests', 'exploration', 'dungeons', 'reputation', 'pvp'];
/** Exploration's continents (the zone's continent: config `continents`, 0 Eastern Kingdoms, 1 Kalimdor). */
export type AchSub = 'ek' | 'kalimdor';
export const ACH_SUBS: readonly AchSub[] = ['ek', 'kalimdor'];

/** What earns an achievement. Instances are `dungeon:…` / `raid:…` ids, bosses their index in the instance's `bosses`. */
export type AchCrit =
  | { t: 'level'; n: number }                 // reach level n
  | { t: 'gold'; n: number }                  // n copper looted from creatures, lifetime
  | { t: 'quests'; n: number }                // n quests completed, lifetime
  | { t: 'mount'; tier: 1 | 2 }               // a mount of that tier owned
  | { t: 'tabard' }                           // a tabard equipped
  | { t: 'explore'; zone: string }            // every area of the zone discovered
  | { t: 'lore'; zones: string[] }            // every quest of each zone done
  | { t: 'boss'; of: Array<{ inst: string; boss: number }> } // each boss (instance id, index in its bosses) killed once
  | { t: 'exalted'; n: number }               // n factions at Exalted
  | { t: 'exaltedWith'; factions: string[] }  // Exalted with each
  | { t: 'rares'; zone: string }              // every rare of the zone killed (its rare collection)
  | { t: 'rare'; zones: string[] }            // any one rare of these zones killed
  | { t: 'profession'; n: number }            // any profession's skill at n
  | { t: 'hk'; n: number }                    // n honorable kills, lifetime
  | { t: 'meta'; of: string[] };              // these achievements earned

/** An achievement (WoW's, from the client's retail tables, or one the config makes): shown in the achievements window. */
export interface AchievementDef {
  /** « ach:<retail id> », or « ach:<slug> » for the ones the config makes. */
  id: string;
  /** English, as in the client's table. */
  title: string;
  desc: string;
  points: number;
  /** The client's icon name, lower case (Interface/Icons), e.g. « achievement_level_10 ». */
  icon: string;
  cat: AchCat;
  /** Exploration's continent. */
  sub?: AchSub;
  /** Only this side sees it (a FactionDef id of the base). */
  side?: string;
  /** The achievement it follows in a series (retail's Supercedes), e.g. Level 20 after Level 10. */
  after?: string;
  /** The window's order within the category. */
  order: number;
  crit: AchCrit;
}
