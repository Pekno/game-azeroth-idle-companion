import { describe, expect, it } from 'vitest';
import { flightSlots, MX } from '../../src/render/flight.ts';

const NAMES = ['Hero', 'Grosbras', 'Sabot', 'Cendre', 'Lame'];
const W = 504;
const H = 216;
/** The widest and the narrowest flyer with its rider: ≈ 60 to 100 px wide, rising 30 to 62 px above its feet. */
const SIZES: Array<[number, number]> = [[60, 40], [100, 62]];
const HEADINGS: Array<[number, number]> = [[1, 0], [-1, 0], [0.707, -0.707]];

describe('flightSlots', () => {
  it('puts a lone hero at the head', () => {
    expect(flightSlots(['Hero'], 250, 100, 1, 0, W, H, 60, 40)).toEqual([{ x: 250, y: 100 }]);
  });

  it('keeps five slots well apart, scaled to the flyer, for several headings', () => {
    for (const [sw, up] of SIZES)
      for (const [dx, dy] of HEADINGS) {
        const s = flightSlots(NAMES, 252, 108, dx, dy, W, H, sw, up);
        expect(s).toHaveLength(5);
        for (let i = 0; i < 5; i++)
          for (let j = i + 1; j < 5; j++) expect(Math.hypot(s[i].x - s[j].x, s[i].y - s[j].y)).toBeGreaterThanOrEqual(sw * 0.3);
      }
  });

  it('puts slots 1 and 2 on opposite sides', () => {
    for (const [dx, dy] of HEADINGS) {
      const s = flightSlots(NAMES, 252, 108, dx, dy, W, H, 60, 40);
      const cross = (p: { x: number; y: number }) => dx * (p.y - 108) - dy * (p.x - 252);
      expect(Math.sign(cross(s[1])) * Math.sign(cross(s[2]))).toBe(-1);
    }
  });

  it('puts slots 3 and 4 further back than 1 and 2', () => {
    for (const [dx, dy] of HEADINGS) {
      const s = flightSlots(NAMES, 252, 108, dx, dy, W, H, 60, 40);
      const along = (p: { x: number; y: number }) => dx * (p.x - 252) + dy * (p.y - 108);
      expect(Math.max(along(s[3]), along(s[4]))).toBeLessThan(Math.min(along(s[1]), along(s[2])));
    }
  });

  it('is deterministic', () => {
    expect(flightSlots(NAMES, 252, 108, 1, 0, W, H, 60, 40)).toEqual(flightSlots(NAMES, 252, 108, 1, 0, W, H, 60, 40));
  });

  it('keeps every flyer, the lead included, under the top and above the bottom', () => {
    for (const [sw, up] of SIZES)
      for (const [hx, hy, dx, dy] of [[498, 108, 1, 0], [252, 4, 0, -1], [6, 212, -1, 0]] as const)
        for (const p of flightSlots(NAMES, hx, hy, dx, dy, W, H, sw, up)) {
          expect(p.y + 8 - 2 - up).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThanOrEqual(H - 4);
          expect(p.x).toBeGreaterThanOrEqual(MX);
          expect(p.x).toBeLessThanOrEqual(W - MX);
        }
  });
});
