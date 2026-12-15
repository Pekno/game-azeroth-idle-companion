import { describe, expect, it } from 'vitest';
import { FRAME_K, NAME_BAR, nameBar } from '../../src/ui/kit.ts';

describe('name bar', () => {
  it('keeps the target frame red', () => {
    expect(NAME_BAR.hostile).toBe('#9c1c14');
  });
  it('is dark and translucent for the hero', () => {
    expect(NAME_BAR.self).toBe('rgba(0,0,0,.55)');
    expect(nameBar('self', [10, 2, 60, 9])).toContain('background:rgba(0,0,0,.55)');
  });
  it('places and fills the bar', () => {
    const h = nameBar('self', [10, 2, 60, 9]);
    expect(h).toContain('class="tnb"');
    expect(h).toContain(`left:${10 * FRAME_K}px`);
    expect(h).toContain(`width:${60 * FRAME_K}px`);
    expect(h).toContain('background:rgba(0,0,0,.55)');
  });
  it('has only the hostile and self bars', () => {
    expect(Object.keys(NAME_BAR)).toEqual(['hostile', 'self']);
  });
  it('uses the given scale', () => {
    expect(nameBar('hostile', [0, 0, 1, 1], 2)).toContain('width:2px');
  });
});
