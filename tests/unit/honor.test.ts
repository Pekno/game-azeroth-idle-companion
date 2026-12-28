import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { decayOf, heroRank, killHonor, personRank, rankOfRp, rankTitle, realmFloors, rpEarned, settleRp, titled, weekResult } from '../../src/sim/honor.ts';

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
    expect(H.ranks[13]).toMatchObject({ alliance: 'Connétable', horde: 'Grand seigneur de guerre' });
  });
});

describe('personRank', () => {
  const share = (n: number) => {
    const c = new Array(15).fill(0);
    for (let i = 0; i < n; i++) c[personRank(`Person${i}x`, 60)]++;
    return c.map((x: number) => x / n);
  };
  it('follows the table at 60 within a point', () => {
    const s = share(20_000);
    H.people.share.forEach((p, i) => expect(Math.abs(s[i + 1]! - p)).toBeLessThan(0.01));
  });
  it('caps by level: none under 10, 1 at 10, 2 at 14, 6 at 30', () => {
    let m = [0, 0, 0, 0];
    for (let i = 0; i < 20_000; i++) {
      const n = `P${i}q`;
      expect(personRank(n, 9)).toBe(0);
      m = [Math.max(m[0]!, personRank(n, 10)), Math.max(m[1]!, personRank(n, 14)), Math.max(m[2]!, personRank(n, 30)), 0];
    }
    expect(m.slice(0, 3)).toEqual([1, 2, 6]);
  });
  it('is the same for the same name', () => {
    expect(personRank('Pekno', 60)).toBe(personRank('Pekno', 60));
  });
});

describe('titles', () => {
  it('names both sides and nothing at 0', () => {
    expect(rankTitle('alliance', 0)).toBe('');
    expect(titled('alliance', 3, 'Pekno')).toBe('Sergent Pekno');
    expect(titled('horde', 14, 'Pekno')).toBe('Grand seigneur de guerre Pekno');
    expect(titled('horde', 0, 'Pekno')).toBe('Pekno');
  });
  it('heroRank is at least 1 with rank points or a ranked last week', () => {
    const h = { week: '', kills: 0, points: 0, rp: 0, best: 0, last: null as null | { kills: number } };
    expect(heroRank({ honor: h } as never)).toBe(0);
    expect(heroRank({ honor: { ...h, rp: 5 } } as never)).toBe(1);
    expect(heroRank({ honor: { ...h, last: { kills: 15 } } } as never)).toBe(1);
    expect(heroRank({ honor: { ...h, rp: 12_000 } } as never)).toBe(4);
  });
});

describe('realm', () => {
  it('has increasing floors for 50 weeks on both sides', () => {
    for (const side of ['alliance', 'horde'] as const)
      for (let w = 1; w <= 50; w++) {
        const f = realmFloors(side, String(w));
        expect(f).toHaveLength(14);
        for (let i = 1; i < 14; i++) expect(f[i]!).toBeGreaterThan(f[i - 1]!);
      }
  });
  it('is deterministic and gives no standing under 15 kills', () => {
    expect(weekResult('horde', '7', 20, 30_000)).toEqual(weekResult('horde', '7', 20, 30_000));
    expect(weekResult('horde', '7', 14, 900_000)).toEqual({ bracket: 0, standing: 0, earned: 0 });
  });
  it('places a bigger week higher', () => {
    const a = weekResult('alliance', '3', 20, 10_000);
    const b = weekResult('alliance', '3', 20, 100_000);
    expect(b.standing).toBeLessThan(a.standing);
    expect(b.earned).toBeGreaterThan(a.earned);
    expect(weekResult('alliance', '3', 20, 10 ** 8)).toMatchObject({ bracket: 14, standing: 1, earned: 13_000 });
  });
});

describe('titled', () => {
  it('puts the side’s title before the name, and nothing at rank 0', () => {
    expect(titled('alliance', 1, 'Pekno')).toBe(`${H.ranks[0]!.alliance} Pekno`);
    expect(titled('horde', 1, 'Pekno')).toBe(`${H.ranks[0]!.horde} Pekno`);
    expect(titled('horde', 0, 'Pekno')).toBe('Pekno');
  });
});
