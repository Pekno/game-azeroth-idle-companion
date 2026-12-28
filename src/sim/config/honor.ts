/**
 * Honor: what a road PvP kill pays, the weekly standing against a simulated realm, the rank points and the 14 ranks
 * (sim/honor.ts; issue #239). The Classic numbers are transcribed (numbers and rules only, no code) from the public
 * cmangos/mangos-classic source, master, read on 2026-12-04:
 *  - src/game/Tools/Formulas.h, namespace MaNGOS::Honor: HonorableKillPoints (`kill`), GenerateScores (`brackets`),
 *    CalculateRpEarning (`brackets`, sim/honor.ts rpEarned), CalculateRpDecay (`decay`), CalculateHonorRank and
 *    CalculateRankInfo (`ranks`);
 *  - src/game/Globals/ObjectMgr.cpp, DistributeRankPoints: the weekly settle (earning, then decay: `settleRp`).
 * The rest is the game's, listed at the end.
 *
 * `kill`: HonorableKillPoints. honor = int( f × `perFactor` × (killerLevel + (victimRank × `rankStep` + `flat`)) ×
 * (1 + `rankRatioStep` × diffHonor) × victimLevel / killerLevel ), `cap` at most, divided (integer) by the group's size.
 * `f` = `fresh` − the kills of the same victim that day (Classic: 10 − total_kills, none under 0): the game has no day and a
 * track never holds a name twice, so f is `fresh` (the repeat-victim rule stays with #240). diffHonor = victimRP / (killerRP + 1)
 * + 1 in Classic; everyone else here has a rank, not rank points, so it is `diffHonor` (see « Differs »).
 * `minKills`: honorable kills a week to be ranked (not in the source read; Classic's 15, the standing list's own code was not found).
 * `brackets`: the 14 breakpoints, lowest first (Classic's BRK[1..13] and the top scorer): `share` the share of the ranked players
 * of the side at or above the breakpoint (the place is floor(share × players + 0.5), the top scorer is place 1: share 0), `rp` the
 * rank points a week's honor at that breakpoint earns (FY: 400, then (i − 1) × 1000 up to 12000, 13000 at the top); under the
 * first breakpoint the earning climbs from 0 to 400, between two it is interpolated.
 * `decay`: CalculateRpDecay. decay = floor(`share` × RP + 0.5); delta = earned − decay; a negative delta × `loss`; at least
 * −`floor`; RP + delta. RP is kept whole (rounded; Classic's is a float).
 * `ranks`: the 14 ranks. `min`: the rank points: under 2,000 the first rank (once there is any point or a ranked week), rank 2 at
 * 2,000, then one rank every 5,000 up to rank 14 at 60,000 (CalculateHonorRank). The names are Classic's (English, as the client has no
 * French).
 * `realm`: the simulated realm. `size` ranked players a side; `floors`: the honor of the week at each of the 14 breakpoints
 * (lowest first), each × (`jitter`[0] + `jitter`[1] × a hash unit of the week) so that the realm moves from week to week.
 * `people`: the share of the people met at level 60 (a mate, an enemy, a stranger) by rank, rank 1 first (the rest has none), and
 * the level cap `floor((level − `capFrom`) / `capEvery`) + 1` (none under `capFrom`).
 *
 * Differs from the spec (issue #239), the source winning:
 *  - the kill's honor has no cap of 2 on the level ratio and no gray-level term: it is victimLevel / killerLevel as the source has it
 *    (a gray victim pays nothing for another reason: honorable() in sim/pvp.ts); the cap is 400, before the group split;
 *  - the diminishing return on a same-day victim is 10 % a kill, nothing from the tenth, not a quarter (left to #240 either way);
 *  - the brackets' shares are the source's (0.2, 0.7, 1.7, 3.7, 7.7, 13.7, 20.7, 28.7, 37.7, 47.7, 58.7, 71.5, 85.8 % and the top
 *    scorer), not the spec's from-memory list; the rank points at each are the spec's (400, then 1,000 to 12,000, 13,000 at the top).
 *  - a kill pays at least 1 here (Classic's integer division can reach 0).
 *
 * Invented here (no Classic source): `diffHonor` (a victim's rank points are not known: 1, an equal footing), `realm`, `people`
 * and the level cap on it, `minKills`'s use as a gate on the week, the live estimate of the week (UI), the realm's weekly jitter.
 */
import { tr } from '../../i18n/index.ts';
export const honor = {
  kill: { fresh: 10, perFactor: 0.25, rankStep: 5, flat: 1, rankRatioStep: 0.05, diffHonor: 1, cap: 400 },
  minKills: 15,
  brackets: [
    { share: 0.858, rp: 400 },
    { share: 0.715, rp: 1_000 },
    { share: 0.587, rp: 2_000 },
    { share: 0.477, rp: 3_000 },
    { share: 0.377, rp: 4_000 },
    { share: 0.287, rp: 5_000 },
    { share: 0.207, rp: 6_000 },
    { share: 0.137, rp: 7_000 },
    { share: 0.077, rp: 8_000 },
    { share: 0.037, rp: 9_000 },
    { share: 0.017, rp: 10_000 },
    { share: 0.007, rp: 11_000 },
    { share: 0.002, rp: 12_000 },
    { share: 0, rp: 13_000 },
  ],
  decay: { share: 0.2, loss: 0.5, floor: 2_500 },
  ranks: [
    { min: 1, alliance: tr('Private'), horde: tr('Scout') },
    { min: 2_000, alliance: tr('Corporal'), horde: tr('Grunt') },
    { min: 5_000, alliance: tr('Sergeant'), horde: tr('Sergeant') },
    { min: 10_000, alliance: 'Master Sergeant', horde: 'Senior Sergeant' },
    { min: 15_000, alliance: 'Sergeant Major', horde: 'First Sergeant' },
    { min: 20_000, alliance: tr('Knight'), horde: 'Stone Guard' },
    { min: 25_000, alliance: 'Knight-Lieutenant', horde: 'Blood Guard' },
    { min: 30_000, alliance: 'Knight-Captain', horde: tr('Legionnaire') },
    { min: 35_000, alliance: 'Knight-Champion', horde: tr('Centurion') },
    { min: 40_000, alliance: 'Lieutenant Commander', horde: 'Champion' },
    { min: 45_000, alliance: tr('Commander'), horde: 'Lieutenant General' },
    { min: 50_000, alliance: tr('Marshal'), horde: tr('General') },
    { min: 55_000, alliance: 'Field Marshal', horde: tr('Warlord') },
    { min: 60_000, alliance: 'Grand Marshal', horde: 'High Warlord' },
  ],
  realm: {
    size: 1_000,
    jitter: [0.85, 0.3],
    floors: [0, 2_000, 5_000, 10_000, 20_000, 35_000, 55_000, 80_000, 120_000, 170_000, 230_000, 300_000, 400_000, 500_000],
  },
  people: {
    share: [0.12, 0.09, 0.07, 0.05, 0.04, 0.03, 0.02, 0.012, 0.008, 0.005, 0.003, 0.0012, 0.0006, 0.0002],
    capFrom: 10,
    capEvery: 4,
  },
} as const;
