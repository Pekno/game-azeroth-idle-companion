/**
 * World PvP on the road (sim/pvp.ts): a free fight step (never the first) may be 1-3 players of the other faction instead
 * of a monster, from `minLevel` up, never in the hero's own territory. `chance`: per such step, in the other faction's
 * territory (`enemy`) or in a contested zone (`contested`), drawn on its own stream (game.rng.pvp). `size`: their count
 * against the group's members (pets aside), `offsets` [offset, weight], clamped 1..`max`. `spread`: their levels around the
 * hero's. `healer`: the odds that one of two or more heals (a lone player never does). `gs`: their gear score, a share of a
 * green doll's at their level. `ganker` (enemy territory only, `share` the odds of a step being one): a lone player
 * `levels` above the hero's (capped at 60: the levels the cap takes off become gear, `gsPerMissing` of a green doll's gs
 * each, on top of `gs`), shown with a skull from `skullGap` levels over the hero's (none above 50): only a better level and
 * better gear, as a friendly stranger's are (2026-11-06, the owner: no damage bonus). `fleeMs`: a fight that lasts this long ends, the survivors ride off (no healer stalemate): the step counts
 * as passed.
 *
 * Tuned on the balance report's `pvp` block (2026-11-03). A unit's gear score is a weak lever (CONFIG.gear.mate.kMax caps it at
 * 2, and a naked level-20 enemy still loses 97 % of 1v1s to a hero in greens: the race/class stats and life dominate): `gs`
 * 1.2 puts a par hero's even 1v1 at ≈ 85 / 77 / 70 % at levels 20 / 40 / 60 (the target is 70-80 %; it was 91 / 86 / 76 at 0.9, and 97 / 96 / 89 for a naked enemy); 1v2 is ≈ 5 %, by
 * design. `chance.contested` and the
 * `offsets` keep the climb within ≈ 1 % of the climb without PvP (51.2 h → 51.7 h, 24 seeds) and the 30s-50s gold an hour
 * within ≈ 1-3 % (a PvP step gives no coin, so the gold falls with its share of the steps, ≈ 1.5 an hour at 31-60): at 0.04 and
 * 20 % outnumbered it was +3-4 % climb, −6 % gold an hour at 31-50.
 */
export const pvp = {
  minLevel: 10,
  chance: { enemy: 0.2, contested: 0.025 },
  size: { max: 3, offsets: [[-1, 25], [0, 60], [1, 15]] as ReadonlyArray<readonly [number, number]> },
  spread: [-2, 2] as readonly [number, number],
  healer: 0.35,
  gs: 1.2,
  ganker: { share: { enemy: 0.15, contested: 0 }, levels: [10, 14] as readonly [number, number], gs: 1.4, gsPerMissing: 0.1 },
  skullGap: 10,
  fleeMs: 90_000,
} as const;
