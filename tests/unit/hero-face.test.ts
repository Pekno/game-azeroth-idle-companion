import { describe, expect, it, vi } from 'vitest';
import type { Content } from '../../src/content/types.ts';

/* heroFace cuts a character's portrait from their own baked sprite. Vitest has no canvas, so the sprite and the canvas are
   stand-ins that carry the hero's tag through the cut: what is tested is the cache and its key (race × class × gender). */

let cuts = 0;

vi.mock('../../src/render/actor.ts', () => ({
  mateSpec: (_c: unknown, m: { race: string; cls: string; gender: string }) => ({ tag: `${m.race}|${m.cls}|${m.gender}` }),
  actorSprite: (spec: { tag: string }) => {
    cuts++;
    return { c: { width: 10, height: 10, tag: spec.tag } };
  },
}));

vi.mock('../../src/render/pixel.ts', () => ({
  canvas: (w: number, h: number) => {
    const c: { width: number; height: number; tag: string; toDataURL: () => string } = { width: w, height: h, tag: '', toDataURL: () => `data:${c.tag}` };
    const noop = () => undefined;
    const ctx = new Proxy(
      {
        drawImage: (img: { tag?: string }) => {
          if (img.tag) c.tag = img.tag;
        },
        getImageData: (_x: number, _y: number, sw: number, sh: number) => ({ width: sw, height: sh, data: new Uint8ClampedArray(sw * sh * 4) }),
      } as Record<string, unknown>,
      { get: (t, k) => (typeof k === 'string' && k in t ? t[k] : noop), set: () => true },
    );
    return [c, ctx];
  },
}));

const { heroFace } = await import('../../src/render/monsters.ts');
const content = {} as Content;

describe('heroFace', () => {
  it('returns a data URL, cached by race × class × gender', () => {
    const a = heroFace(content, { race: 'human', cls: 'mage', gender: 'm' });
    expect(a.startsWith('data:')).toBe(true);
    const before = cuts;
    expect(heroFace(content, { race: 'human', cls: 'mage', gender: 'm' })).toBe(a);
    expect(cuts).toBe(before);
  });

  it('differs between two genders, two classes or two races', () => {
    const base = heroFace(content, { race: 'orc', cls: 'warrior', gender: 'm' });
    expect(heroFace(content, { race: 'orc', cls: 'warrior', gender: 'f' })).not.toBe(base);
    expect(heroFace(content, { race: 'orc', cls: 'rogue', gender: 'm' })).not.toBe(base);
    expect(heroFace(content, { race: 'troll', cls: 'warrior', gender: 'm' })).not.toBe(base);
  });
});
