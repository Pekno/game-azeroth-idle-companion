import { describe, expect, it } from 'vitest';
import { heading, MINIMAP_PX, minimapDensity, zoneWindow } from '../../src/render/minimap.ts';

describe('minimap density', () => {
  it('reads k from the picture, 3 without one', () => {
    expect(minimapDensity(900, 300)).toBe(3);
    expect(minimapDensity(null, 300)).toBe(3);
  });
  it('makes the canvas MINIMAP_PX for the zone maps', () => {
    expect(56 * minimapDensity(900, 300)).toBe(MINIMAP_PX);
  });
  it('scrolls the zone window by fractions of a picture pixel', () => {
    const [sx, sy, side] = zoneWindow(100.4, 50.7, 3);
    expect(Number.isInteger(sx)).toBe(false);
    expect(Number.isInteger(sy)).toBe(false);
    expect(side).toBe(168);
  });
});

describe('minimap arrow heading', () => {
  it('points up, right, and holds when still', () => {
    expect(heading(0, -1, 0)).toBe(0);
    expect(heading(1, 0, 0)).toBeCloseTo(Math.PI / 2);
    expect(heading(0, 0, 1.2)).toBe(1.2);
  });
});
