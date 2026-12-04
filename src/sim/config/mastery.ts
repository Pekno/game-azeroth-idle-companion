import type { Trait } from '../types.ts';

/**
 * Mastery (sim/mastery.ts): how well a person plays, 0..100, a skill value of their own. `base`: the bell a name's hash draws
 * from (three uniforms), before the tags' offsets (CONFIG.tags.rules). `play`: percent per point from 50 on the damage and the
 * healing done, and for a tank the damage taken (the other way) and the threat. `gear`: a stranger's gear, how much of the
 * per-person gear factor follows the mastery (the rest stays the name's own draw) and the points from 50 that make the full
 * spread. `find`: a member's road finds at ±50 points, the rate and the item-level target. `growth`: points per boss fought, ×
 * (100 − mastery) / 50: a dungeon's, a raid's, a first kill's multiplier, a wipe's share, `pvpFight` the JcJ Maîtrise's points per road PvP fight (× (100 − JcJ) / 50, × `wipe` on a loss; an invented number, like the bosses'). `start`: the hero's at creation.
 * All starting points, to be tuned.
 */
export const mastery = {
  base: { mean: 50, sd: 12, min: 5, max: 95 },
  play: { damage: 0.8, heal: 0.8, tankTaken: 0.2, tankThreat: 0.4 },
  gear: { weight: 0.6, span: 35 },
  find: { rate: 0.3, target: 0.08 },
  growth: { dungeonBoss: 0.15, raidBoss: 0.4, firstKill: 3, wipe: 0.5, pvpFight: 0.1 },
  start: 50,
  /**
   * The five bands of a mastery (débutant, moyen, correct, bon, excellent): the lower bound of each band after the first (mastery.ts
   * masteryBand). `claim`: what a person says of themselves (mastery.ts claimBand): honest with probability `honest`, else one band
   * up or down; a tag in `tags` moves the claim by that many bands instead (a boosted one boasts two bands, a careful one is modest).
   */
  bands: [35, 50, 65, 80] as readonly number[],
  claim: { honest: 0.7, tags: { boosted: 2, noob: 1, toxic: 1, tryhard: 1, careful: -1, casual: -1 } as Readonly<Partial<Record<Trait, number>>> },
} as const;
