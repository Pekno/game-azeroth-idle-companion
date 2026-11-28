import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { encodeIndexed, quantize } from '../../tools/lib/png-indexed.ts';

describe('indexed PNG writer', () => {
  it('round-trips through pngjs: colours, transparency, size', () => {
    const w = 7;
    const h = 5;
    const rgba = new Uint8Array(w * h * 4);
    const colours = [[200, 10, 20], [16, 12, 18], [1, 2, 3]];
    for (let p = 0; p < w * h; p++) {
      if (p % 4 === 0) continue; // transparent
      rgba.set([...colours[p % colours.length], 255], p * 4);
    }
    const img = quantize(rgba, w, h);
    expect(img.palette).toHaveLength(3);
    const back = PNG.sync.read(encodeIndexed(img));
    expect(back.width).toBe(w);
    expect(back.height).toBe(h);
    for (let p = 0; p < w * h; p++) {
      const a = rgba[p * 4 + 3];
      expect(back.data[p * 4 + 3]).toBe(a);
      if (a) expect([...back.data.subarray(p * 4, p * 4 + 3)]).toEqual([...rgba.subarray(p * 4, p * 4 + 3)]);
    }
  });

  it('refuses a palette that leaves no room for the transparent entry', () => {
    const palette = Array.from({ length: 256 }, (_, i) => [i, 0, 0] as const);
    expect(() => encodeIndexed({ width: 1, height: 1, index: new Uint8Array(1), palette })).toThrow();
  });
});
