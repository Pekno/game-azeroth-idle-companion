import { describe, expect, it } from 'vitest';
import { climbSeed, makeCtx, MAX, momentsMargin } from '../../tools/balance/lib.ts';
import { DEFAULTS } from '../../tools/balance/options.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The balance report's simulated climb (tools/balance/lib.ts climbSeed): the stuck-seed cut-off of issue #170, on at 48 h
 * by default since issue #176 (a seed with no level in 48 h of game time stops there and is named), 0 to run a seed to the cap.
 */

describe('the climb’s stuck seeds (--stuckH)', () => {
  it('is 48 h by default', () => {
    expect(makeCtx(CONTENT, DEFAULTS).stuckH).toBe(48);
  });

  it('stops a seed that gains no level in that many hours, and says so', () => {
    // 36 s of game time: a new hero gains no level that fast, so the seed stops there, stuck, well short of its cap.
    const c = makeCtx(CONTENT, { ...DEFAULTS, stuckH: '0.01' });
    const r = climbSeed(c, 1, 1);
    expect(r.stuck).toBe(true);
    expect(r.reached).toBe(1);
    expect(r.hours).toBeGreaterThanOrEqual(0.01);
    expect(r.hours).toBeLessThan(0.02);
  });

  it('off (0), the same seed runs to its cap and is not stuck', () => {
    const r = climbSeed(makeCtx(CONTENT, { ...DEFAULTS, stuckH: '0' }), 1, 0.02);
    expect(r.stuck).toBe(false);
    expect(r.hours).toBeGreaterThanOrEqual(0.02);
  });
});

describe('the road moments\' active margin (#530)', () => {
  const arm = (hours: number, reached: number, xpEnd: number) => ({ hours, reached, xpEnd });
  it('is the hours\' ratio when both arms reach 60', () => {
    expect(momentsMargin(arm(110, MAX, 1e6), arm(100, MAX, 1e6))).toBeCloseTo(0.1, 9);
  });
  it('is the XP each earned when both stop at the same hours with different levels: not 0', () => {
    expect(momentsMargin(arm(300, 50, 1_000_000), arm(300, 52, 1_100_000))).toBeCloseTo(0.1, 9);
  });
  it('counts a stuck arm over the cap\'s hours, not the ones it stopped at', () => {
    expect(momentsMargin(arm(150, 45, 500_000), arm(300, 50, 1_000_000))).toBeCloseTo(1, 9);
  });
  it('counts the hours of the one arm that reached 60', () => {
    expect(momentsMargin(arm(300, 58, 900_000), arm(200, MAX, 1_000_000))).toBeCloseTo((1_000_000 / 200) / (900_000 / 300) - 1, 9);
  });
  it('is NaN when the plain arm earned nothing', () => {
    expect(momentsMargin(arm(1, 1, 0), arm(1, 1, 5))).toBeNaN();
  });
  it('tallies the moments raised and the non-default picks of a climb seed', () => {
    const r = climbSeed(makeCtx(CONTENT, { ...DEFAULTS, stuckH: '0' }), 1, 0.2, false, { moments: 'well' });
    expect(r.xpEnd).toBeGreaterThan(0);
    expect(r.roads.raised).toBeGreaterThanOrEqual(r.roads.picked);
  });
});
