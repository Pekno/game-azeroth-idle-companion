import { describe, expect, it } from 'vitest';
import { APPEAR_MS, APPROACH_MS, APPROACH_PX, CLIMB_MS, ENTER_MS, sailUp, towerPhase } from '../../src/render/dock-tower.ts';
import { CONFIG } from '../../src/sim/config.ts';

const TOTAL = APPROACH_MS + ENTER_MS + CLIMB_MS + APPEAR_MS;

describe('the zeppelin tower’s steps (render/dock-tower.ts)', () => {
  it('walk to the door, go in, raise the camera, come out on the platform, in that order', () => {
    const long = 60_000;
    expect(towerPhase(0, long)).toEqual({ walk: 0, alpha: 1, up: 0, top: false, done: false });
    const mid = towerPhase(APPROACH_MS / 2, long);
    expect(mid.walk).toBeGreaterThan(0.4);
    expect(mid.top).toBe(false);
    expect(towerPhase(APPROACH_MS + ENTER_MS / 2, long)).toMatchObject({ walk: 1, up: 0, top: false });
    expect(towerPhase(APPROACH_MS + ENTER_MS / 2, long).alpha).toBeCloseTo(0.5, 5);
    const climb = towerPhase(APPROACH_MS + ENTER_MS + CLIMB_MS / 2, long);
    expect(climb).toMatchObject({ alpha: 0, top: true, done: false });
    expect(climb.up).toBeCloseTo(0.5, 5);
    expect(towerPhase(TOTAL, long)).toEqual({ walk: 1, alpha: 1, up: 1, top: true, done: true });
    expect(towerPhase(long, long).done).toBe(true);
  });

  it('walk at the road’s pace as the wait begins, never back, and stop at the door', () => {
    const v = CONFIG.zone.pace.mobSpeed;
    expect((towerPhase(100, 60_000).walk * APPROACH_PX) / 100).toBeCloseTo(v, 5);
    let prev = 0;
    for (let t = 0; t <= APPROACH_MS; t += 50) {
      const w = towerPhase(t, 60_000).walk;
      expect(w).toBeGreaterThanOrEqual(prev);
      prev = w;
    }
    expect(towerPhase(APPROACH_MS - 1, 60_000).walk).toBeCloseTo(1, 4);
  });

  it('fit a short wait: done as the zeppelin docks, never before 2.5 s', () => {
    expect(towerPhase(4000, 4000).done).toBe(true);
    expect(towerPhase(3999, 4000).done).toBe(false);
    expect(towerPhase(2500, 0).done).toBe(true);
    expect(towerPhase(2400, 0).done).toBe(false);
  });

  it('bring the camera back down on the crossing', () => {
    expect(sailUp(0)).toBe(1);
    expect(sailUp(10_000)).toBe(0);
    expect(sailUp(70)).toBeGreaterThan(0);
    expect(sailUp(70)).toBeLessThan(1);
  });
});
