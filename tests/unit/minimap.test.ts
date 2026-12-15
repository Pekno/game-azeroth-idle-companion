import { describe, expect, it } from 'vitest';
import { arrowWidth, heading, minimapArrowState, MINIMAP_PX, minimapDensity, zoneWindow } from '../../src/render/minimap.ts';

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

describe('minimap arrow size', () => {
  it('scales the client texture to our smaller minimap', () => {
    expect(arrowWidth(17, 3)).toBeCloseTo(6.8 * 3);
    expect(arrowWidth(17, 3)).toBeLessThan(0.2 * 56 * 3);
  });
});

describe('minimap arrow state (issue #411)', () => {
  it('starts hidden, upright and not ghost: the screen draws the arrow only once a frame turned it on', () => {
    expect(minimapArrowState()).toEqual({ on: false, facing: 0, ghost: false });
  });
});
