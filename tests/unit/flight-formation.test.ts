import { describe, expect, it } from 'vitest';
import { flightScale, flightSlots } from '../../src/render/flight.ts';

const NAMES = ['Hero', 'Grosbras', 'Sabot', 'Cendre', 'Lame'];
let SW = 33;
let UP = 30;
const HEADINGS: Array<[number, number]> = [[1, 0], [-1, 0], [0.707, -0.707]];
const SIZES: Array<[number, number]> = [[504, 216], [384, 216]];

/** A flyer's rect, anchored at its feet (8 px under the slot). */
const rect = (p: { x: number; y: number }) => ({ x0: p.x - SW / 2, x1: p.x + SW / 2, y0: p.y + 8 - UP, y1: p.y + 8 });

describe('flightSlots', () => {
  it('puts a lone hero at the head', () => {
    expect(flightSlots(['Hero'], 250, 100, 1, 0, 504, 216, SW, UP)).toEqual([{ x: 250, y: 100 }]);
  });

  it('keeps five flyers apart: no two rects overlap by more than a quarter of the width on both axes', () => {
    for (const [dx, dy] of HEADINGS) {
      const s = flightSlots(NAMES, 252, 108, dx, dy, 504, 216, SW, UP).map(rect);
      for (let i = 0; i < 5; i++)
        for (let j = i + 1; j < 5; j++) {
          const ox = Math.min(s[i].x1, s[j].x1) - Math.max(s[i].x0, s[j].x0);
          const oy = Math.min(s[i].y1, s[j].y1) - Math.max(s[i].y0, s[j].y0);
          expect(ox > SW / 4 && oy > SW / 4).toBe(false);
        }
    }
  });

  it('puts slots 1 and 2 on opposite sides', () => {
    for (const [dx, dy] of HEADINGS) {
      const s = flightSlots(NAMES, 252, 108, dx, dy, 504, 216, SW, UP);
      const cross = (p: { x: number; y: number }) => dx * (p.y - 108) - dy * (p.x - 252);
      expect(Math.sign(cross(s[1])) * Math.sign(cross(s[2]))).toBe(-1);
    }
  });

  it('puts slots 3 and 4 further back than 1 and 2', () => {
    for (const [dx, dy] of HEADINGS) {
      const s = flightSlots(NAMES, 252, 108, dx, dy, 504, 216, SW, UP);
      const along = (p: { x: number; y: number }) => dx * (p.x - 252) + dy * (p.y - 108);
      expect(Math.max(along(s[3]), along(s[4]))).toBeLessThan(Math.min(along(s[1]), along(s[2])));
    }
  });

  it('is deterministic', () => {
    expect(flightSlots(NAMES, 252, 108, 1, 0, 504, 216, SW, UP)).toEqual(flightSlots(NAMES, 252, 108, 1, 0, 504, 216, SW, UP));
  });

  it('scales nothing for a group of one, at both widths', () => {
    for (const [w, h] of SIZES) for (const [dx, dy] of HEADINGS) expect(flightScale(['Hero'], dx, dy, w, h, 103, 76)).toBe(1);
  });

  it('scales a group of five with the real flyers (103 px wide, 76 high, measured on a rider sheet) so the whole box fits', () => {
    const ks: number[] = [];
    for (const [w, h] of SIZES) {
      for (const [dx, dy] of HEADINGS) {
        const k = flightScale(NAMES, dx, dy, w, h, 103, 76);
        expect(k).toBeLessThan(1);
        const s = flightSlots(NAMES, w / 2, h / 2, dx, dy, w, h, Math.round(103 * k), Math.round(76 * k), k);
        const half = Math.ceil(Math.round(103 * k) / 2);
        for (const p of s) {
          expect(p.x - half).toBeGreaterThanOrEqual(0);
          expect(p.x + half).toBeLessThanOrEqual(w);
          expect(p.y + Math.round(8 * k) - Math.max(1, Math.round(2 * k)) - Math.round(76 * k)).toBeGreaterThanOrEqual(0);
          expect(p.y + Math.round(12 * k) + Math.max(1, Math.round(2 * k))).toBeLessThanOrEqual(h);
        }
      }
      ks.push(flightScale(NAMES, 1, 0, w, h, 103, 76));
    }
    expect(ks[0]).toBeGreaterThanOrEqual(ks[1]);
  });

  it('keeps the whole formation inside the picture at the trail\'s ends, with the same shape', () => {
    for (const [w, h] of SIZES)
      for (const [hx, hy, dx, dy] of [[w - 6, 108, 1, 0], [w / 2, 30, 0, -1], [6, 200, -1, 0], [w - 10, 40, 0.707, -0.707]] as const) {
        const free = flightSlots(NAMES, hx, hy, dx, dy, 100000, 100000, SW, UP);
        const s = flightSlots(NAMES, hx, hy, dx, dy, w, h, SW, UP);
        for (const p of s) {
          const r = rect(p);
          expect(r.x0).toBeGreaterThanOrEqual(0);
          expect(r.x1).toBeLessThanOrEqual(w);
          expect(r.y0 - 2).toBeGreaterThanOrEqual(0);
          expect(r.y1 + 6).toBeLessThanOrEqual(h);
        }
        for (let i = 1; i < 5; i++) {
          expect(s[i].x - s[0].x).toBe(free[i].x - free[0].x);
          expect(s[i].y - s[0].y).toBe(free[i].y - free[0].y);
        }
      }
  });
});
