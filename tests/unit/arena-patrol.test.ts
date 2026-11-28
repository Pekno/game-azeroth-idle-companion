import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { GLUE_PIC_W, PATROL_SPEED, STAGE_W, W, patrolWalkMs, patrolX, setViewWidth } from '../../src/render/stage.ts';

describe('a dungeon patrol walks in from past the right edge', () => {
  const after = CONFIG.dungeon.incidents.patrol.afterMs;
  for (const w of [384, 432, 504]) {
    it(`at ${w} px`, () => {
      setViewWidth(w);
      expect(w).toBeGreaterThanOrEqual(STAGE_W);
      expect(w).toBeLessThanOrEqual(GLUE_PIC_W);
      expect(W).toBe(w);
      const half = 20;
      const place = W - 24 - 12;
      const walk = patrolWalkMs(place, half);
      expect(walk).toBeLessThan(after);
      expect(patrolX(after - walk, place, after) - half).toBeGreaterThanOrEqual(W - 1e-6);
      expect(patrolX(after, place, after)).toBe(place);
      for (let t = after - walk; t < after; t += 20) {
        expect(patrolX(t, place, after) - patrolX(t + 20, place, after)).toBeLessThanOrEqual(PATROL_SPEED * 20 + 1);
      }
    });
  }
});
