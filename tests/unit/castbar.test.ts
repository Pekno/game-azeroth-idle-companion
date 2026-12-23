import { describe, expect, it } from 'vitest';
import { castProgress } from '../../src/sim/combat/spells.ts';
import { CAST_END_SLACK_MS, castEndOf } from '../../src/ui/cast-end.ts';

describe('how the hero’s cast bar ends', () => {
  it('a cast that goes away at its end is done, within a frame of it too', () => {
    expect(castEndOf({ until: 3000 }, 3000)).toBe('done');
    expect(castEndOf({ until: 3000 }, 3000 - CAST_END_SLACK_MS)).toBe('done');
    expect(castEndOf({ until: 3000 }, 3400)).toBe('done');
  });

  it('a cast that goes away before its end is broken', () => {
    expect(castEndOf({ until: 3000 }, 1200)).toBe('broken');
    expect(castEndOf({ until: 3000 }, 3000 - CAST_END_SLACK_MS - 1)).toBe('broken');
  });

  it('with no cast shown, or no clock to judge by, there is no verdict', () => {
    expect(castEndOf(null, 3000)).toBeNull();
    expect(castEndOf({ until: 3000 }, null)).toBeNull();
  });
});

describe('how full the cast bar is', () => {
  it('a cast fills, and a hit that delays it steps it back', () => {
    const c = { start: 0, until: 3000, full: 3000 };
    expect(castProgress(c, 1200)).toBeCloseTo(0.4);
    c.until += 500;
    expect(castProgress(c, 1200)).toBeCloseTo(0.233, 3);
    expect(castEndOf(c, 3000)).toBe('broken');
    expect(castEndOf(c, 3500)).toBe('done');
  });

  it('a channel drains, and a hit that cuts it drains it in a jump', () => {
    const c = { start: 0, until: 4000, full: 4000, channel: true };
    expect(castProgress(c, 1000)).toBeCloseTo(0.75);
    c.until -= 1000;
    expect(castProgress(c, 1000)).toBeCloseTo(0.5);
    expect(castEndOf(c, 3000)).toBe('done');
  });

  it('it stays between empty and full, and a cast with no full time runs from its start', () => {
    expect(castProgress({ start: 0, until: 3700, full: 3000 }, 200)).toBe(0);
    expect(castProgress({ start: 0, until: 3000, full: 3000 }, 3400)).toBe(1);
    expect(castProgress({ start: 0, until: 800, full: 3000, channel: true }, 1000)).toBe(0);
    expect(castProgress({ start: 0, until: 2000 }, 500)).toBeCloseTo(0.25);
    expect(castProgress({ start: 0, until: 2000, channel: true }, 500)).toBeCloseTo(0.75);
  });
});
