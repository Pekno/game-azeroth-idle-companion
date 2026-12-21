export const queue = {
  arrivalMs: { tank: [3500, 9000], heal: [1800, 6000], dps: [700, 4500] },
  myRoleMult: { tank: 0.45, heal: 0.7, dps: 1 },
  multiRoleMult: 0.85,
  /** clamp(1 + (pivot - rep) / div, min, max) */
  repFactor: { pivot: 60, div: 80, min: 0.75, max: 1.6 },
  fillPauseMs: 500,
  /** The client's ready check gives 40 s; at the game's ×2 a real player needs the time to answer (playtest, 2026-12-20). */
  proposalMs: 40000,
  declineChance: 0.22,
  /**
   * A stranger's refusal grows with the hero's shortfall against the dungeon's recommended gear score (« gs ? »):
   * up to `max` in all at a shortfall of `at` (linear), the gear's part again after a first refusal. Guild members never refuse.
   */
  gsRefusal: { max: 0.6, at: 0.5 },
  acceptMs: { guild: [300, 900], stranger: [400, 4200] },
  requeueMs: [1500, 3500],
  deserterMs: 45000,
  /** Dungeons unlock at minLevel - lockMargin. */
  lockMargin: 3,
  /** Random dungeon picks among dungeons with maxLevel + margin >= level. */
  randomMaxMargin: 2,
} as const;
