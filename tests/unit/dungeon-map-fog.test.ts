import { describe, expect, it } from 'vitest';
import { createFog, FH, FW, reveal, seen, turning, TURN_MS, unrolled } from '../../src/render/dungeon-map.ts';

/* The dungeon map's fog of war (render/dungeon-map.ts): one grid of cells per floor, pure data. */

describe("the map's fog", () => {
  it('is one grid per floor: what one floor reveals the other keeps hidden', () => {
    const fog = createFog(2);
    expect(seen(fog, 0, 100, 100)).toBe(false);
    reveal(fog, 1, 100, 100, 26);
    expect(seen(fog, 1, 100, 100)).toBe(true);
    expect(seen(fog, 0, 100, 100)).toBe(false);
    expect(seen(fog, 1, 100 + 30, 100)).toBe(false);
  });

  it('marks a floor dirty only when a cell changed, and stays inside the grid', () => {
    const fog = createFog(1);
    fog.dirty[0] = false;
    reveal(fog, 0, 0, 0, 26);
    expect(fog.dirty[0]).toBe(true);
    fog.dirty[0] = false;
    reveal(fog, 0, 0, 0, 26);
    expect(fog.dirty[0]).toBe(false);
    reveal(fog, 0, 299, 199, 40);
    expect(fog.cells[0].length).toBe(FW * FH);
    expect(seen(fog, 0, -5, 10)).toBe(false);
    expect(seen(fog, 3, 10, 10)).toBe(false);
  });
});

describe("the map's floor change", () => {
  it('unrolls from nothing to the whole floor, quick at first, and never past either end', () => {
    expect(unrolled(0)).toBe(0);
    expect(unrolled(1)).toBe(1);
    expect(unrolled(0.5)).toBeGreaterThan(0.5);
    expect(unrolled(-1)).toBe(0);
    expect(unrolled(2)).toBe(1);
    for (let k = 0; k < 9; k++) expect(unrolled((k + 1) / 10)).toBeGreaterThan(unrolled(k / 10));
  });

  it('runs TURN_MS after the change, downward to a later floor, upward to an earlier one', () => {
    const fog = createFog(3, 1);
    expect(turning(fog, 0)).toBeNull();
    Object.assign(fog, { prev: 1, shown: 2, since: 1000 });
    expect(turning(fog, 1000 + TURN_MS / 2)).toEqual({ e: unrolled(0.5), down: true });
    expect(turning(fog, 1000 + TURN_MS)).toBeNull();
    Object.assign(fog, { prev: 2, shown: 0 });
    expect(turning(fog, 1000)?.down).toBe(false);
  });
});
