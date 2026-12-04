import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { decayOf, killHonor, rankOfRp, rpEarned, settleRp } from '../../src/sim/honor.ts';

/* The honor formulas, pinned to MaNGOS::Honor (Formulas.h) as config/honor.ts transcribes them. */

const H = CONFIG.honor;
const floors = H.realm.floors;

describe('killHonor', () => {
  it('pays int(2.5 × (killer + rank × 5 + 1) × 1.05 × victim / killer) at the same level', () => {
    expect(killHonor(60, 60, 0, 1)).toBe(160); // 2.5 × 61 × 1.05 = 160.1
    expect(killHonor(30, 30, 0, 1)).toBe(81); // 2.5 × 31 × 1.05 = 81.4
  });
  it('grows with the level ratio, and a higher victim pays more', () => {
    expect(killHonor(60, 62, 0, 1)).toBe(165); // 2.5 × 61 × 1.05 × 62/60 = 165.4
    expect(killHonor(60, 58, 0, 1)).toBe(154); // 154.8 → 154
  });
  it('adds 5 levels for each rank of the victim', () => {
    expect(killHonor(60, 60, 1, 1)).toBe(173); // 2.5 × 66 × 1.05
    expect(killHonor(60, 60, 4, 1)).toBe(212); // 2.5 × 81 × 1.05 = 212.6
    expect(killHonor(60, 60, 14, 1)).toBe(343); // 2.5 × 131 × 1.05 = 343.9
  });
  it('is capped at 400 before the split', () => {
    expect(killHonor(60, 70, 14, 1)).toBe(400);
    expect(killHonor(60, 70, 14, 2)).toBe(200);
  });
  it('is shared by the group, rounded down, and never under 1', () => {
    expect(killHonor(60, 60, 0, 3)).toBe(53); // 160 / 3
    expect(killHonor(10, 10, 0, 5)).toBeGreaterThanOrEqual(1);
  });
});

describe('rpEarned', () => {
  it('pays each breakpoint its rank points', () => {
    H.brackets.forEach((b, i) => expect(rpEarned(floors[i]!, floors)).toBeCloseTo(b.rp, 6));
  });
  it('interpolates between two breakpoints', () => {
    expect(rpEarned((floors[1]! + floors[2]!) / 2, floors)).toBeCloseTo((H.brackets[1]!.rp + H.brackets[2]!.rp) / 2, 6);
    expect(rpEarned(floors[0]! + 1000, floors)).toBeCloseTo(400 + (600 * 1000) / 2000, 6);
  });
  it('climbs from 0 under the first breakpoint and stops at the top', () => {
    expect(rpEarned(0, [1000, ...floors.slice(1)])).toBe(0);
    expect(rpEarned(500, [1000, ...floors.slice(1)])).toBeCloseTo(200, 6);
    expect(rpEarned(floors[13]! * 3, floors)).toBe(13_000);
  });
});

describe('decay', () => {
  it('takes 20 % rounded', () => {
    expect(decayOf(0)).toBe(0);
    expect(decayOf(12_345)).toBe(2469);
  });
  it('adds a gain whole', () => {
    expect(settleRp(1000, 2200)).toBe(3000); // delta 2200 − 200
  });
  it('halves a loss', () => {
    expect(settleRp(10_000, 0)).toBe(9000); // delta −2000 → −1000
    expect(settleRp(10_000, 1000)).toBe(9500); // delta −1000 → −500
  });
  it('loses at most 2,500 a week', () => {
    expect(settleRp(50_000, 0)).toBe(47_500);
  });
  it('never goes under 0', () => {
    expect(settleRp(0, 0)).toBe(0);
    expect(settleRp(3, 0)).toBe(3);
  });
});

describe('rankOfRp', () => {
  it('has no rank at 0 and the first under 2,000', () => {
    expect(rankOfRp(0)).toBe(0);
    expect(rankOfRp(1)).toBe(1);
    expect(rankOfRp(1999)).toBe(1);
  });
  it('rises at each threshold: 2,000, then 5,000 and every 5,000 to 60,000', () => {
    expect(rankOfRp(2000)).toBe(2);
    expect(rankOfRp(4999)).toBe(2);
    expect(rankOfRp(5000)).toBe(3);
    for (let r = 3; r <= 14; r++) {
      expect(rankOfRp(5000 * (r - 2))).toBe(r);
      expect(rankOfRp(5000 * (r - 2) - 1)).toBe(r - 1);
    }
    expect(rankOfRp(65_000)).toBe(14);
  });
  it('has 14 ranks with the two sides named', () => {
    expect(H.ranks).toHaveLength(14);
    expect(H.ranks[13]).toMatchObject({ alliance: 'Grand Marshal', horde: 'High Warlord' });
  });
});
