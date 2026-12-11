import { describe, expect, it } from 'vitest';
import { BOARD_SHARE, liftOf, noLift, RISE_PX, TURN_MS } from '../../src/render/lift-ride.ts';

/*
 * The phases of a lift's ride in the scene (issue #323, src/render/lift-ride.ts): pure functions of the ride's progress, its time, its way and the ramp's walk time.
 */

const MS = 10_000;
const BOARD = 2_400;
const at = (t: number, down: boolean) => liftOf(t / MS, MS, down, BOARD);

describe('the phases of a lift ride', () => {
  it('walks up the ramp first, rides the car out of the scene, and is back on the road’s ground at the end (up)', () => {
    const start = at(0, false);
    expect(start).toMatchObject({ ride: true, down: false, on: true, moving: true, walk: 0, k: 1, alpha: 1, dy: 0 });
    // Half of the walk: the group is on the ramp, legs moving.
    const half = at(BOARD / 2, false);
    expect(half.moving).toBe(true);
    expect(half.walk).toBeGreaterThan(0.3);
    expect(half.walk).toBeLessThan(0.7);
    // On the car: the walk is done, the car rises, then both fade.
    const car = at(BOARD + 200, false);
    expect(car).toMatchObject({ moving: false, walk: 1, on: true });
    expect(car.dy).toBeLessThan(0);
    const late = at(MS - TURN_MS - 100, false);
    expect(late.dy).toBeLessThan(-RISE_PX * 0.9);
    expect(late.alpha).toBeLessThan(0.1);
    expect(late.k).toBeLessThan(0.1);
    // The top stop: off the landing, no car, fading back in on the ground.
    const top = at(MS - TURN_MS / 2, false);
    expect(top.on).toBe(false);
    expect(top.k).toBe(0);
    expect(top.alpha).toBeGreaterThan(0.3);
    expect(top.alpha).toBeLessThan(0.7);
    expect(at(MS, false).alpha).toBe(1);
  });

  it('fades out of the top, lowers onto the landing with the car and walks down the ramp (down)', () => {
    const top = at(TURN_MS / 2, true);
    expect(top).toMatchObject({ on: false, k: 0, down: true });
    expect(top.alpha).toBeGreaterThan(0.3);
    expect(top.alpha).toBeLessThan(0.7);
    const mid = at(MS / 2, true);
    expect(mid).toMatchObject({ on: true, moving: false, walk: 0, k: 1, alpha: 1 });
    expect(mid.dy).toBeLessThan(0);
    // The car has come down onto the landing when the walk starts, and the walk ends at the ramp's foot.
    expect(at(MS - BOARD - 1, true).dy).toBeCloseTo(0, 0);
    const walk = at(MS - BOARD / 2, true);
    expect(walk).toMatchObject({ on: true, moving: true, dy: 0 });
    expect(walk.walk).toBeGreaterThan(0.3);
    expect(at(MS, true).walk).toBe(1);
  });

  it('keeps the walk continuous and in range, and gives a short ride a short walk', () => {
    for (const down of [false, true]) {
      let prev = at(0, down).walk;
      for (let t = 0; t <= MS; t += 25) {
        const v = at(t, down);
        expect(v.walk).toBeGreaterThanOrEqual(0);
        expect(v.walk).toBeLessThanOrEqual(1);
        expect(v.k).toBeGreaterThanOrEqual(0);
        expect(v.k).toBeLessThanOrEqual(1);
        expect(v.alpha).toBeGreaterThanOrEqual(0);
        expect(v.alpha).toBeLessThanOrEqual(1);
        // A group on the landing moves along the ramp by small steps (the road's walk, 25 ms of it).
        if (v.moving) expect(Math.abs(v.walk - prev)).toBeLessThan(0.05);
        prev = v.walk;
      }
    }
    // A ride of 3 s gives the ramp a third of it at most.
    const short = liftOf(BOARD_SHARE, 3000, false, 5000);
    expect(short.moving).toBe(false);
    expect(short.walk).toBe(1);
    expect(liftOf(BOARD_SHARE - 0.05, 3000, false, 5000).moving).toBe(true);
  });

  it('starts from no lift', () => {
    expect(noLift()).toMatchObject({ ride: false, k: 0, on: false, moving: false, alpha: 1, ahead: 0 });
  });
});
