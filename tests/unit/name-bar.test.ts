import { describe, expect, it } from 'vitest';
import { FRAME_K, NAME_BAR, nameBar } from '../../src/ui/kit.ts';

describe('name bar', () => {
  it('keeps the target frame red', () => {
    expect(NAME_BAR.hostile).toBe('#9c1c14');
  });
  it('is blue for a friend', () => {
    expect(NAME_BAR.friendly).toBe('#141c9c');
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(NAME_BAR.friendly.slice(i, i + 2), 16));
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThan(g);
  });
  it('is dark and translucent for the hero', () => {
    expect(NAME_BAR.self).toBe('rgba(0,0,0,.55)');
    expect(nameBar('self', [10, 2, 60, 9])).toContain('background:rgba(0,0,0,.55)');
    expect(NAME_BAR.self).not.toBe(NAME_BAR.friendly);
  });
  it('places and fills the bar', () => {
    const h = nameBar('friendly', [10, 2, 60, 9]);
    expect(h).toContain('class="tnb"');
    expect(h).toContain(`left:${10 * FRAME_K}px`);
    expect(h).toContain(`width:${60 * FRAME_K}px`);
    expect(h).toContain('background:#141c9c');
  });
  it('uses the given scale', () => {
    expect(nameBar('hostile', [0, 0, 1, 1], 2)).toContain('width:2px');
  });
});
