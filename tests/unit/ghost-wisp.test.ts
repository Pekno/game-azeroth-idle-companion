import { describe, expect, it } from 'vitest';
import { GhostWisps, isWispGhost, wispOptions } from '../../src/render/ghost-wisp.ts';
import { CONTENT } from './helpers/content.ts';

const ELF = 'elfe-de-la-nuit';

describe('the night elf’s wisp ghost', () => {
  it('is the night elf’s alone, by Wisp Spirit', () => {
    expect(isWispGhost(CONTENT, ELF)).toBe(true);
    const others = CONTENT.races.filter((r) => r.id !== ELF);
    expect(others.map((r) => r.id)).toContain('humain');
    for (const r of others) expect(isWispGhost(CONTENT, r.id), r.id).toBe(false);
  });

  it('scales with the body, and is the same for the same ghost', () => {
    const small = wispOptions(100, 150, 40, 'me');
    const tall = wispOptions(100, 150, 60, 'me');
    expect(small).toMatchObject({ x: 100, y: 150, size: 1, hover: 20 });
    expect(tall).toMatchObject({ x: 100, y: 150, size: 1.5, hover: 30 });
    expect(wispOptions(100, 150, 40, 'me')).toEqual(small);
    expect(wispOptions(100, 150, 40, 'Brom').seed).not.toBe(small.seed);
  });

  it('keeps a live wisp for each ghost placed, and releases the others at the next frame', () => {
    const wisps = new GhostWisps();
    wisps.begin(0, 1);
    wisps.place('me', 100, 150, 40);
    wisps.place('Brom', 130, 150, 40);
    expect(wisps.count()).toBe(2);
    wisps.begin(16, 1);
    wisps.place('me', 110, 150, 40);
    wisps.begin(32, 1);
    expect(wisps.count()).toBe(1);
    wisps.begin(48, 1);
    expect(wisps.count()).toBe(0);
  });

  it('moves a wisp with its ghost', () => {
    const wisps = new GhostWisps();
    wisps.begin(0, 1);
    wisps.place('me', 100, 150, 40);
    wisps.begin(16, 1);
    wisps.place('me', 112, 152, 40);
    const fx = (wisps as unknown as { lives: Map<string, { options: { x: number; y: number }; t: number }> }).lives.get('me')!;
    expect(fx.options).toMatchObject({ x: 112, y: 152 });
    expect(fx.t).toBeCloseTo(0.016);
  });
});
