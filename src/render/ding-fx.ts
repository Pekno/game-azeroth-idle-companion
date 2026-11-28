/*
 * The level-up on the hero: the pixelfx level-up (render/fx-director.ts `levelUp`: a shaft of gold light strikes down onto
 * them with a flash and a ring of light running out over the ground, streaks and stars rise round them, then the column
 * thins and fades), which replaced the pixel drawing the game had (the client's LevelUp visual, by hand). What stays here is
 * its length and the instant the shaft hits: the hero goes white then. The effect runs on the director's clock (real ms at the
 * game's speed up to ×2), so the view's `ding` counts down on that clock too (ui/app.ts).
 */

/** The effect's length (ms): pixelfx classic/level-up lasts 2.6 s. */
export const DING_MS = 2600;

/** The hero goes white for an instant as the shaft hits them (`left`: the effect's remaining ms). */
export const dingWhite = (left: number): boolean => {
  const since = DING_MS - left;
  return left > 0 && since > 70 && since < 200;
};
