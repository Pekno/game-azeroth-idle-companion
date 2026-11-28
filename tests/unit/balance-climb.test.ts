import { describe, expect, it } from 'vitest';
import { climbSeed, makeCtx } from '../../tools/balance/lib.ts';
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
