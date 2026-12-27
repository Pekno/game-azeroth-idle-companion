import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BAT, BIRD, shrink } from '../../src/render/scene.ts';

/* The flock in the sky (render/scene.ts drawBirds): a creature's baked sheet shrunk by whole cells. */
describe('the flock in the sky', () => {
  it('wears sheets the store has', () => {
    for (const f of [BIRD, BAT]) expect(existsSync(new URL(`../../src/assets/sheets/monsters/${f.display}.png`, import.meta.url)), String(f.display)).toBe(true);
  });

  it('a cell is the mean of its opaque pixels, hazed, and nothing when most of it is empty', () => {
    // 4×2 pixels in cells of 2: the left cell has three opaque reds, the right one a single pixel.
    const px = (r: number, a: number) => [r, 0, 0, a];
    const src = new Uint8ClampedArray([px(100, 255), px(200, 255), px(90, 255), px(0, 0), px(150, 255), px(0, 0), px(0, 0), px(0, 0)].flat());
    const out = shrink(src, 4, 2, 2, [50, 100, 0], 0.5);
    expect([out.w, out.h]).toEqual([2, 1]);
    expect([...out.data]).toEqual([100, 50, 0, 255, 0, 0, 0, 0]);
  });

  it('keeps the last cell of a size that is not a whole number of cells', () => {
    const out = shrink(new Uint8ClampedArray(5 * 4 * 4).fill(255), 5, 4, 3, [0, 0, 0], 0);
    expect([out.w, out.h]).toEqual([2, 2]);
  });
});
