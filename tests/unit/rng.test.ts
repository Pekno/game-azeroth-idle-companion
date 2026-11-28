import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/sim/rng.ts';

// The prototype's generator, verbatim, to prove the port draws the same numbers.
function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Rng', () => {
  it('is the prototype mulberry32', () => {
    for (const seed of [1, 42, 123456789, -7]) {
      const a = new Rng(seed);
      const b = mulberry(seed);
      for (let i = 0; i < 50; i++) expect(a.next()).toBe(b());
    }
  });

  it('replays the same stream for the same seed', () => {
    const a = new Rng(99);
    const b = new Rng(99);
    expect(Array.from({ length: 20 }, () => a.int(1000))).toEqual(Array.from({ length: 20 }, () => b.int(1000)));
  });

  it('stays in range', () => {
    const r = new Rng(5);
    for (let i = 0; i < 1000; i++) {
      const v = r.int(7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(7);
      const f = r.range(3, 4);
      expect(f).toBeGreaterThanOrEqual(3);
      expect(f).toBeLessThan(4);
    }
  });

  it('shuffles into a permutation without touching the input', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const out = new Rng(3).shuffle(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...out].sort()).toEqual(input);
  });

  it('pickOr does not draw on an empty list', () => {
    const a = new Rng(11);
    const b = new Rng(11);
    expect(a.pickOr([], 'x')).toBe('x');
    expect(a.next()).toBe(b.next());
  });

  it('forks independent streams', () => {
    const root = new Rng(1);
    const x = root.fork();
    const y = root.fork();
    expect(x.next()).not.toBe(y.next());
  });
});
