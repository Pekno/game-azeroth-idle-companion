import type { Content } from '../content/types.ts';
import { className, raceById, raceName } from '../sim/hero.ts';
import { isSkull, type PvpEnemy } from '../sim/pvp.ts';

/* What the interface says about the enemy players of a PvP step (sim/pvp.ts): their side, who they are, their level. */

/** The faction an enemy fights for (their race's): « horde » or « alliance ». */
export const enemySideOf = (content: Content, e: Pick<PvpEnemy, 'race'>): string => raceById(content, e.race)?.faction ?? 'horde';

/** « Orc, Guerrier » (the race and the class as they read for the gender). */
export function enemyWho(content: Content, e: PvpEnemy): string {
  const race = raceById(content, e.race);
  return `${race ? raceName(race, e.gender) : e.race}, ${className(content, e.cls, e.gender)}`;
}

/** The hero's view of an enemy's level: « ?? » for a skull, else the number. */
export const enemyLevelText = (hero: number, e: PvpEnemy): string => (isSkull(hero, e.level) ? '??' : String(e.level));
