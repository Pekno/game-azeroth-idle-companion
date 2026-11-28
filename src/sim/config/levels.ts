/** Monster levels against the hero's (the genre's "con" colors and XP rules). */
export const levels = {
  max: 60,
  /** The last level where a bare doll still holds a long outing: up to there a zone's colors and the suggested zone don't weigh gear (levels.ts GEAR_FROM). */
  gearFrom: 20,
  /**
   * Zero difference: [up to hero level, n]. A monster n levels under the hero would give no XP;
   * XP falls linearly from the hero's level down to there (and stops at the gray level).
   */
  zeroDiff: [[7, 5], [9, 6], [11, 7], [15, 8], [19, 9], [29, 11], [39, 12], [44, 13], [49, 14], [54, 15], [59, 16], [60, 17]],
  /** XP bonus per level a monster has over the hero, counted up to `xpAboveMax` levels. */
  xpPerLevelAbove: 0.05,
  xpAboveMax: 4,
  /**
   * A kill gray to the group's highest member standing: the others earn this share of their XP (Classic's rule,
   * CMaNGOS Group::RewardGroupAtKill; guild.ts grayTop), in the zone and in a dungeon.
   */
  grayGroup: 0.5,
  /** Monsters met in a zone: levels within [hero + window[0], hero + window[1]] when the zone has some. */
  window: [-3, 3],
  /**
   * Who you meet leans toward the hero's level: a monster's weight × `near` per level between the hero and the
   * levels it can be met at (their mean), so a wide zone's middle meets its own level more than the band's bottom.
   */
  near: 0.75,
} as const;
