import { describe, expect, it } from 'vitest';
import { APPROACH_MS, APPROACH_PX, arriveSteps, BOARD_MS, departSteps, SHIP_IN_MS, SHIP_VIEWS, shipPath } from '../../src/render/dock-pier.ts';
import { CONFIG } from '../../src/sim/config.ts';

const V = CONFIG.zone.pace.mobSpeed;

describe('a ship’s piers (render/dock-pier.ts)', () => {
  it('leaving: out along the pier at the road’s pace, the ship in from the horizon as it docks, then the step aboard', () => {
    const total = 60_000;
    const dockAt = 40_000;
    expect(departSteps(0, dockAt, total)).toEqual({ walk: 0, ship: 0, aboard: 0, glide: null });
    expect((departSteps(100, dockAt, total).walk * APPROACH_PX) / 100).toBeCloseTo(V, 5);
    let prev = 0;
    for (let t = 0; t <= APPROACH_MS; t += 50) {
      const w = departSteps(t, dockAt, total).walk;
      expect(w).toBeGreaterThanOrEqual(prev);
      prev = w;
    }
    expect(departSteps(APPROACH_MS, dockAt, total).walk).toBe(1);
    // The ship is out of sight until its way in begins, and alongside as it docks.
    expect(departSteps(dockAt - SHIP_IN_MS, dockAt, total).ship).toBe(0);
    expect(departSteps(dockAt - SHIP_IN_MS / 2, dockAt, total).ship).toBeCloseTo(0.5, 5);
    expect(departSteps(dockAt - 1, dockAt, total).aboard).toBe(0);
    expect(departSteps(dockAt + BOARD_MS / 2, dockAt, total)).toMatchObject({ walk: 1, ship: 1 });
    expect(departSteps(dockAt + BOARD_MS / 2, dockAt, total).aboard).toBeCloseTo(0.5, 5);
    expect(departSteps(dockAt + BOARD_MS, dockAt, total).aboard).toBe(1);
  });

  it('fit a short wait: the walk faster, the ship already docked comes in at once, aboard before the wait ends', () => {
    const s = departSteps(0, 0, 3000);
    expect(s.ship).toBe(1);
    expect(departSteps(3000, 0, 3000)).toMatchObject({ walk: 1, ship: 1, aboard: 1 });
    // A ship docking soon still sails in, over the time there is.
    expect(departSteps(0, 4000, 8000).ship).toBe(0);
    expect(departSteps(4000, 4000, 8000).ship).toBe(1);
  });

  it('arriving: nothing until the crossing’s end, then the far pier glides in and the group steps down onto it', () => {
    const v = V * 0.45;
    expect(arriveSteps(60_000, 90_000, v)).toEqual({ walk: 1, ship: 1, aboard: 1, glide: null });
    const begin = arriveSteps(20_000, 90_000, v);
    expect(begin.glide).not.toBeNull();
    let prev = -1;
    for (let left = 20_000; left >= 0; left -= 100) {
      const s = arriveSteps(left, 90_000, v);
      expect(s.glide!).toBeGreaterThanOrEqual(prev);
      prev = s.glide!;
    }
    expect(arriveSteps(0, 90_000, v)).toEqual({ walk: 1, ship: 1, aboard: 0, glide: 1 });
  });

  it('the ship sails by small behind the group, bow left, out of sight a moment, then back near, bow right, to its full size alongside', () => {
    const w = 504;
    const x0 = 300;
    const far = { w: 745, ax: 424 };
    const near = { w: 745, ax: 321 };
    const at = (u: number) => shipPath(u, w, x0, far, near);
    const start = at(0)!;
    expect(start.view).toBe('ship:0');
    expect(start.scale).toBeLessThan(0.3);
    // Its picture starts past the view's right edge and leaves past its left one, at an even pace.
    expect(x0 + start.dx - far.ax * start.scale).toBeGreaterThan(w);
    const last = at(0.549)!;
    expect(last.view).toBe('ship:0');
    expect(x0 + last.dx + (far.w - far.ax) * last.scale).toBeLessThan(2);
    expect(at(0.2)!.dx - at(0.1)!.dx).toBeCloseTo(at(0.3)!.dx - at(0.2)!.dx, -1);
    // Turning about out of sight.
    expect(at(0.58)).toBeNull();
    // Back from past the left edge, bow right, growing and slowing down to the pier, never back.
    const back = at(0.62)!;
    expect(back.view).toBe('ship');
    expect(x0 + back.dx + (near.w - near.ax) * back.scale).toBeLessThan(0);
    let [dx, scale, step] = [back.dx, back.scale, Infinity];
    for (let u = 0.64; u <= 1.0001; u += 0.02) {
      const p = at(u)!;
      expect(p.dx).toBeGreaterThanOrEqual(dx);
      expect(p.scale).toBeGreaterThanOrEqual(scale);
      expect(p.dx - dx).toBeLessThanOrEqual(step + 1);
      [step, dx, scale] = [p.dx - dx, p.dx, p.scale];
    }
    expect(at(1)).toEqual({ scale: 1, down: 1, dx: 0, view: 'ship' });
    expect(SHIP_VIEWS).toEqual(['ship:0', 'ship']);
  });
});
