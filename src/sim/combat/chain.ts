import { CONFIG } from '../config.ts';
import type { Rng } from '../rng.ts';

/**
 * How many hits (the primary one included) a damage chain whose multiplier is above 1 makes (issue #258): the fight has no positions, so a cap stands for the raid
 * spreading out, `CONFIG.raid.naxx.chain.jumpsMax` at mastery 0 down to `jumpsMin` at 100, linear (50 for a unit with none).
 * A fractional cap is drawn once on `rng` (the floor, plus one with the fraction's chance); a whole one draws nothing.
 */
export function chainHits(mastery: number | undefined, rng: Rng): number {
  const { jumpsMin, jumpsMax } = CONFIG.raid.naxx.chain;
  const m = Math.min(100, Math.max(0, mastery ?? 50));
  const c = jumpsMax + ((jumpsMin - jumpsMax) * m) / 100;
  const f = Math.floor(c);
  return f + (c > f && rng.chance(c - f) ? 1 : 0);
}
