import { CONFIG } from './config.ts';

/*
 * Honor (issue #239): the pure formulas, from CMaNGOS's MaNGOS::Honor (the numbers and where each was read: config/honor.ts).
 * No Game here: the week's settle and the titles come in later steps.
 */

const H = CONFIG.honor;

/** The honor of a kill (HonorableKillPoints): the killer's and the victim's levels, the victim's rank (0 none), the group's size; whole, at least 1. */
export function killHonor(killer: number, victim: number, victimRank: number, groupSize: number): number {
  const k = H.kill;
  const raw = Math.trunc(
    k.fresh * k.perFactor * (killer + (victimRank * k.rankStep + k.flat)) * (1 + k.rankRatioStep * k.diffHonor) * (victim / killer),
  );
  return Math.max(1, Math.floor(Math.min(raw, k.cap) / Math.max(1, groupSize)));
}

/**
 * The rank points a week's honor earns against the realm's `floors` (the honor at each of the 14 breakpoints, lowest first; Classic's
 * CalculateRpEarning): 0 to the first breakpoint's rank points under the first floor, interpolated between two, the top's above the last.
 */
export function rpEarned(points: number, floors: readonly number[]): number {
  const b = H.brackets;
  if (points < floors[0]!) return floors[0]! > 0 ? (b[0]!.rp * Math.max(0, points)) / floors[0]! : 0;
  let k = 0;
  while (k < b.length - 1 && floors[k + 1]! <= points) k++;
  if (k === b.length - 1) return b[k]!.rp;
  const lo = floors[k]!;
  const hi = floors[k + 1]!;
  return b[k]!.rp + ((b[k + 1]!.rp - b[k]!.rp) * (points - lo)) / (hi - lo);
}

/** What the week takes off the rank points `rp` (CalculateRpDecay): 20 %, rounded. */
export const decayOf = (rp: number): number => Math.floor(H.decay.share * rp + 0.5);

/** The rank points after a week that earned `earned`: the delta is earned − decay, a loss is halved and at most `decay.floor`, never under 0; whole. */
export function settleRp(rp: number, earned: number): number {
  let delta = earned - decayOf(rp);
  if (delta < 0) delta *= H.decay.loss;
  if (delta < -H.decay.floor) delta = -H.decay.floor;
  return Math.max(0, Math.round(rp + delta));
}

/** The rank (0 none, 1 to 14) the rank points give (CalculateHonorRank). */
export function rankOfRp(rp: number): number {
  let rank = 0;
  for (let i = 0; i < H.ranks.length; i++) if (rp >= H.ranks[i]!.min) rank = i + 1;
  return rank;
}
