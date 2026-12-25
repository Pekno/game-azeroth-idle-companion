import { describe, expect, it } from 'vitest';
import { DEFAULT_HAND } from '../../src/render/hand-points.ts';
import { isDefault, MAX_POINT, nudge, pointFromClick } from '../../src/workshop/hands-edit.ts';

describe('workshop hands', () => {
  it('reads a click as the sprite pixel under it, from the feet', () => {
    // A frame at ×8 whose feet's middle is at (20, 50): the pixel 11 right and 12 up starts at (248, 304) CSS px.
    expect(pointFromClick(248, 304, 8, [20, 50])).toEqual([11, -12]);
    expect(pointFromClick(255, 311, 8, [20, 50])).toEqual([11, -12]);
    expect(pointFromClick(256, 312, 8, [20, 50])).toEqual([12, -11]);
    expect(pointFromClick(0, 0, 8, [200, 200])).toEqual([-MAX_POINT, -MAX_POINT]);
  });

  it('moves a point 1 px with the arrow keys, within the save API’s range', () => {
    expect(nudge([3, -4], 'ArrowLeft')).toEqual([2, -4]);
    expect(nudge([3, -4], 'ArrowRight')).toEqual([4, -4]);
    expect(nudge([3, -4], 'ArrowUp')).toEqual([3, -5]);
    expect(nudge([3, -4], 'ArrowDown')).toEqual([3, -3]);
    expect(nudge([MAX_POINT, 0], 'ArrowRight')).toEqual([MAX_POINT, 0]);
    expect(nudge([3, -4], 'a')).toBeNull();
    expect(nudge([3, -4], 'toString')).toBeNull();
  });

  it('calls an entry default only while its four points are', () => {
    expect(isDefault(DEFAULT_HAND)).toBe(true);
    expect(isDefault({ ...DEFAULT_HAND, cast: [12, -12] })).toBe(false);
    expect(isDefault({ ...DEFAULT_HAND, staff: [9, -25] })).toBe(false);
    expect(isDefault({ ...DEFAULT_HAND, shield: [6, -29] })).toBe(false);
  });
});
