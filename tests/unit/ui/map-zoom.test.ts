import { describe, expect, it } from 'vitest';
import { VIEW_1, clampView, panBy, zoomAt, zoomLabel } from '../../../src/ui/map-zoom.ts';
import type { MapView } from '../../../src/ui/map-zoom.ts';

const W = 540;
const H = 360;

describe('map zoom', () => {
  it('reaches exactly 3 in five steps, stays there, and returns to exactly 1', () => {
    let v: MapView = VIEW_1;
    for (let i = 0; i < 5; i++) v = zoomAt(v, 1, 100, 100, W, H);
    expect(v.k).toBe(3);
    expect(zoomAt(v, 1, 100, 100, W, H).k).toBe(3);
    for (let i = 0; i < 5; i++) v = zoomAt(v, -1, 100, 100, W, H);
    expect(v).toEqual(VIEW_1);
  });

  it('never moves at ×1', () => {
    expect(panBy(VIEW_1, -300, 200, W, H)).toEqual(VIEW_1);
    expect(panBy(VIEW_1, 50, -50, W, H)).toEqual(VIEW_1);
  });

  it('keeps the picture covering the frame at ×3', () => {
    const v: MapView = { k: 3, x: 0, y: 0 };
    const a = panBy(v, -5000, -5000, W, H);
    expect(a.x).toBe(-2 * W);
    expect(a.y).toBe(-2 * H);
    const b = panBy(a, 9000, 9000, W, H);
    expect(b.x).toBe(0);
    expect(b.y).toBe(0);
  });

  it('keeps the point under the pointer', () => {
    const v = zoomAt(VIEW_1, 1, 300, 200, W, H);
    const at = (m: MapView, px: number, py: number) => [(px - m.x) / m.k, (py - m.y) / m.k];
    const [a, b] = at(v, 300, 200);
    expect(a).toBeCloseTo(300, 6);
    expect(b).toBeCloseTo(200, 6);
    const v2 = zoomAt(v, 1, 350, 220, W, H);
    const [c, d] = at(v, 350, 220);
    const [e, f] = at(v2, 350, 220);
    expect(e).toBeCloseTo(c, 6);
    expect(f).toBeCloseTo(d, 6);
  });

  it('clamps a near-bound factor onto the bound', () => {
    expect(clampView({ k: 3 + 1e-9, x: 0, y: 0 }, W, H).k).toBe(3);
    expect(clampView({ k: 1 - 1e-9, x: 0, y: 0 }, W, H).k).toBe(1);
  });

  it('writes the labels', () => {
    expect(zoomLabel(1)).toBe('×1');
    expect(zoomLabel(1.5625)).toBe('×1,6');
    expect(zoomLabel(3)).toBe('×3');
  });
});
