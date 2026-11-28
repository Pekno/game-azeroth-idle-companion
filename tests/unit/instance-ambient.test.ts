import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AMBIENT_FX } from '../../src/render/glue-ambient.ts';
import { ambientDt, ambientSets, instanceAmbient } from '../../src/render/instance-ambient.ts';
import { setViewWidth, W } from '../../src/render/stage.ts';

const config = JSON.parse(readFileSync(join('tools', 'bake-models', 'flora.json'), 'utf8')) as { sets: Record<string, unknown>; instances: Record<string, string> };

describe('the instances’ ambient loops', () => {
  it('belong to the sets of the instances, and play the effects the game has', () => {
    const sets = new Set(Object.values(config.instances));
    expect(ambientSets().filter((s) => !sets.has(s))).toEqual([]);
    for (const set of ambientSets()) {
      const specs = instanceAmbient(set, 1);
      expect(specs.length, set).toBeGreaterThan(0);
      for (const s of specs) expect(AMBIENT_FX[s.fx], `${set}: ${s.fx}`).toBeDefined();
    }
  });

  it('are placed by the seed alone, on the screen', () => {
    for (const set of ambientSets()) {
      expect(instanceAmbient(set, 7)).toEqual(instanceAmbient(set, 7));
      for (const s of instanceAmbient(set, 7)) {
        expect(s.options.x >= 0 && s.options.x <= W, `${set}: ${s.fx} x`).toBe(true);
        // A weather's canvas may end a little under the screen (fog: 220).
        expect(s.options.y >= 0 && s.options.y <= 226, `${set}: ${s.fx} y`).toBe(true);
      }
    }
    expect(instanceAmbient('moltencore', 1)).not.toEqual(instanceAmbient('moltencore', 2));
  });

  it('lay a weather loop once, as wide as the view and on its middle, at 16:9 and at 21:9 (its `w` option)', () => {
    const was = W;
    try {
      for (const w of [384, 432, 504]) {
        setViewWidth(w);
        for (const set of ambientSets()) {
          for (const fx of ['weather/embers', 'weather/motes', 'weather/fog']) {
            const copies = instanceAmbient(set, 7).filter((s) => s.fx === fx);
            if (!copies.length) continue;
            expect(copies, set + ' ' + fx + ' at ' + w).toHaveLength(1);
            expect([copies[0].options.x, copies[0].options.w], set + ' ' + fx + ' at ' + w).toEqual([w / 2, w]);
          }
        }
      }
    } finally {
      setViewWidth(was);
    }
  });

  it('age at the game’s pace: ×2 twice as fast, frozen at 0, and never more than a tab left behind can catch up', () => {
    expect(ambientDt(1100, 1000, 1)).toBeCloseTo(0.1, 9);
    expect(ambientDt(1100, 1000, 2)).toBeCloseTo(0.2, 9);
    expect(ambientDt(1100, 1000, 0)).toBe(0);
    // A long gap is capped (0.1 s of the loops' time at ×1, 0.2 s at ×2).
    expect(ambientDt(60_000, 1000, 1)).toBeCloseTo(0.1, 9);
    expect(ambientDt(60_000, 1000, 2)).toBeCloseTo(0.2, 9);
  });

  it('have nothing for a set without loops', () => {
    expect(instanceAmbient('nosuchset', 1)).toEqual([]);
  });
});
