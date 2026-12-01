import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { creatureDisplays, looksOf, lookKey, parseLookKey, pickLook, worldDisplays, worldLooks, creatureLooks } from '../../../src/content/displays.ts';
import { loose } from './shared.ts';

describe('looks', () => {
  it('lookKey and parseLookKey round-trip', () => {
    expect(lookKey(12)).toBe('12');
    expect(lookKey(12, [0, 0])).toBe('12');
    expect(lookKey(12, [3, 0])).toBe('12.3.0');
    expect(lookKey(12, [0, 4])).toBe('12.0.4');
    for (const k of ['12', '12.3.0', '12.0.4']) {
      const { display, equip } = parseLookKey(k);
      expect(lookKey(display, equip)).toBe(k);
    }
    for (const bad of ['', 'a', '1.2', '1.2.3.4', '1..2', '-1']) expect(() => parseLookKey(bad)).toThrow(/Malformed/);
  });

  it('looksOf gives one key per display, with the same weapons', () => {
    expect(looksOf({ display: 5 })).toEqual(['5']);
    expect(looksOf({ display: 5, displays: [5, 6, 7] })).toEqual(['5', '6', '7']);
    expect(looksOf({ display: 5, equip: [9, 0] })).toEqual(['5.9.0']);
    expect(looksOf({ display: 5, displays: [5, 6, 7], equip: [9, 8] })).toEqual(['5.9.8', '6.9.8', '7.9.8']);
  });

  it('pickLook is stable, covers every look and gives the bare key for one look', () => {
    const def = { display: 5, displays: [5, 6, 7], equip: [9, 0] as [number, number] };
    expect(pickLook(def, 42, 1)).toBe(pickLook(def, 42, 1));
    const seen = new Set<string>();
    for (let s = 0; s < 200; s++) seen.add(pickLook(def, s, s % 4));
    expect([...seen].sort()).toEqual(looksOf(def).sort());
    expect(pickLook({ display: 8 }, 3, 2)).toBe('8');
  });

  it('the validator rejects each bad shape', () => {
    const bad = (mutate: (m: Record<string, any>) => void): string => {
      const c = loose();
      mutate(c.zones[0].mobs[0]);
      return validateContent(c).join('\n');
    };
    expect(bad((m) => (m.displays = []))).toMatch(/mobs\[0\]\.displays/);
    expect(bad((m) => (m.displays = [m.display, m.display]))).toMatch(/mobs\[0\]\.displays/);
    expect(bad((m) => (m.displays = [m.display + 1]))).toMatch(/mobs\[0\]\.displays/);
    expect(bad((m) => (m.displays = [m.display, 0]))).toMatch(/mobs\[0\]\.displays/);
    expect(bad((m) => (m.equip = [0, 0]))).toMatch(/mobs\[0\]\.equip/);
    expect(bad((m) => (m.equip = [1]))).toMatch(/mobs\[0\]\.equip/);
    expect(bad((m) => (m.equip = [-1, 2]))).toMatch(/mobs\[0\]\.equip/);
    expect(bad((m) => (m.displays = [m.display, m.display + 1]))).toBe('');
    expect(bad((m) => (m.equip = [0, 5]))).toBe('');
    const c = loose();
    const id = Object.keys(c.creatures)[0];
    c.creatures[id].equip = [0, 0];
    expect(validateContent(c).join('\n')).toMatch(new RegExp(`creatures\\.${id.replace(':', ':')}\\.equip`));
    const d = loose();
    d.dungeons[0].bosses[0].look.displays = [1, 2];
    expect(validateContent(d).join('\n')).toMatch(/bosses\[0\]\.look\.displays/);
  });

  it('on today’s world, the looks are the displays', () => {
    expect(worldLooks(CONTENT)).toEqual(worldDisplays(CONTENT).map(String));
    expect(creatureLooks(CONTENT)).toEqual(creatureDisplays(CONTENT).map(String));
  });
});
