import { CONFIG } from './config.ts';
import { fnv1a } from './rng.ts';
import type { Player } from './types.ts';

/*
 * Honor (issue #239): the pure formulas, from CMaNGOS's MaNGOS::Honor (the numbers and where each was read: config/honor.ts).
 * No Game here: the week's settle and the titles come in later steps.
 */

const H = CONFIG.honor;
const unit = (s: string): number => fnv1a(s) / 2 ** 32;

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

/** The rank (0 none, 1 to 14) a person met in the world holds, from their name's hash against `people.share`, capped by their level. No stream, nothing saved. */
export function personRank(name: string, level: number): number {
  const P = H.people;
  const cap = level < P.capFrom ? 0 : Math.floor((level - P.capFrom) / P.capEvery) + 1;
  if (cap <= 0) return 0;
  const u = unit(`${name}:honor`);
  let acc = 0;
  for (let i = 0; i < P.share.length; i++) {
    acc += P.share[i]!;
    if (u < acc) return Math.min(i + 1, cap);
  }
  return 0;
}

/** The title of a rank on a side (Classic's English name), `''` for no rank. */
export function rankTitle(side: 'alliance' | 'horde', rank: number): string {
  const r = H.ranks[rank - 1];
  return r ? r[side] : '';
}

/** A name with its rank's title before it (« Sergeant Pekno »), the bare name at rank 0. */
export function titled(side: 'alliance' | 'horde', rank: number, name: string): string {
  const t = rankTitle(side, rank);
  return t ? `${t} ${name}` : name;
}

/** The hero's rank: the rank points' own, at least 1 once they hold any or last week was ranked. */
export function heroRank(player: Pick<Player, 'honor'>): number {
  const h = player.honor;
  const r = rankOfRp(h.rp);
  if (r === 0 && (h.rp > 0 || (h.last !== null && h.last.kills >= H.minKills))) return 1;
  return r;
}

/** The realm's honor floors (the 14 breakpoints, lowest first) of a side's week: each × a hash jitter of the week, kept strictly increasing. */
export function realmFloors(side: 'alliance' | 'horde', weekId: string): number[] {
  const [lo, span] = H.realm.jitter;
  const out: number[] = [];
  H.realm.floors.forEach((f, k) => {
    const v = Math.round(f * (lo + span * unit(`realm:${side}:${weekId}:${k}`)));
    out.push(k === 0 ? v : Math.max(v, out[k - 1]! + 1));
  });
  return out;
}

/** A week's standing: the bracket reached (1 to 14, 0 unranked), the place among `realm.size` (0 unranked) and the rank points earned. */
export function weekResult(
  side: 'alliance' | 'horde',
  weekId: string,
  kills: number,
  points: number,
): { bracket: number; standing: number; earned: number } {
  if (kills < H.minKills) return { bracket: 0, standing: 0, earned: 0 };
  const floors = realmFloors(side, weekId);
  const b = H.brackets;
  let k = 0;
  while (k < b.length - 1 && floors[k + 1]! <= points) k++;
  let share: number;
  if (points < floors[0]!) share = 1;
  else if (k === b.length - 1) share = b[k]!.share;
  else share = b[k]!.share + ((b[k + 1]!.share - b[k]!.share) * (points - floors[k]!)) / (floors[k + 1]! - floors[k]!);
  return {
    bracket: points < floors[0]! ? 1 : k + 1,
    standing: Math.min(H.realm.size, Math.max(1, Math.floor(share * H.realm.size + 0.5))),
    earned: rpEarned(points, floors),
  };
}
