import { afterEach, describe, expect, it } from 'vitest';
import { sight, sightAlpha, type Sighted } from '../../src/render/road-ahead.ts';
import { STAGE_W, W, setViewWidth } from '../../src/render/stage.ts';

/* The sight rule of what stands on the road ahead (render/road-ahead.ts). */

const fresh = (): Sighted => ({ gx: 0, seen: false, fade: false, born: 0 });

describe('sight()', () => {
  afterEach(() => setViewWidth(STAGE_W));

  it('follows the guess while out of sight, and is not seen', () => {
    const e = fresh();
    sight(e, 700, W + 100, 24, 1, 5);
    expect(e).toMatchObject({ gx: 700, seen: false, fade: false });
    sight(e, 650, W + 60, 24, 1, 6);
    expect(e.gx).toBe(650);
  });

  it('crossed by the ground: seen, no fade, then its spot stays put', () => {
    for (const width of [384, 432, 504]) {
      setViewWidth(width);
      const e = fresh();
      sight(e, 1, W + 24 + 0.5, 24, 1.2, 10);
      expect(e.seen).toBe(false);
      sight(e, 2, W + 24 - 0.5, 24, 1.2, 11);
      expect(e).toMatchObject({ seen: true, fade: false, gx: 2 });
      sight(e, 9, W - 50, 24, 1.2, 12);
      expect(e.gx).toBe(2);
      expect(sightAlpha(e, 11, 300)).toBe(1);
    }
  });

  it('jumped into sight, or placed in sight on the first frame: it fades in', () => {
    const jumped = fresh();
    sight(jumped, 1, W - 40, 24, 1, 20);
    expect(jumped).toMatchObject({ seen: true, fade: true, born: 20 });
    expect(sightAlpha(jumped, 20, 300)).toBe(0);
    expect(sightAlpha(jumped, 170, 300)).toBeCloseTo(0.5);
    expect(sightAlpha(jumped, 400, 300)).toBe(1);
    const first = fresh();
    sight(first, 1, W - 100, 24, 0, 0);
    expect(first.fade).toBe(true);
  });
});
