import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { initTransportInfo } from '../../src/assets/sheets.ts';
import { LEAVE_SHARE, liftOf, noLift, SWAP_SHARE, type LiftView } from '../../src/render/lift-ride.ts';
import { CAR_GROUND, carDy, carFloor, carSqueeze, landingGeo, topDrop, walkwayPx } from '../../src/render/road-water.ts';
import { H } from '../../src/render/stage.ts';

/*
 * The phases of a lift's ride in the scene (issues #323, #490, src/render/lift-ride.ts): pure functions of the ride's progress and its way; and the car's place
 * (src/render/road-water.ts) on the baked pictures' marks.
 */

const at = (p: number, down: boolean): LiftView => ({ ...liftOf(p, down), x0: 0, ahead: 0 });
const SWAP = LEAVE_SHARE + SWAP_SHARE / 2;

describe('the phases of a lift ride', () => {
  it('leaves the landing, changes to the top out of sight and comes up to the walkway (up)', () => {
    expect(at(0, false)).toMatchObject({ ride: true, down: false, phase: 'leave', stop: 'landing', out: 0, cover: 0, alpha: 1 });
    expect(at(LEAVE_SHARE / 2, false).out).toBeCloseTo(0.25, 2);
    expect(at(SWAP, false)).toMatchObject({ phase: 'swap', stop: null, alpha: 0 });
    expect(at(SWAP, false).cover).toBeCloseTo(0.5, 2);
    expect(at(0.9, false)).toMatchObject({ phase: 'come', stop: 'top', cover: 1, alpha: 1 });
    expect(at(1, false).out).toBe(0);
  });

  it('leaves the top, changes to the landing out of sight and comes down onto it (down)', () => {
    expect(at(0, true)).toMatchObject({ phase: 'leave', stop: 'top', cover: 1 });
    expect(at(SWAP, true).cover).toBeCloseTo(0.5, 2);
    expect(at(1, true)).toMatchObject({ phase: 'come', stop: 'landing', cover: 0, out: 0 });
  });

  it('moves the car by small steps and keeps the cover in range', () => {
    for (const down of [false, true]) {
      let prev = at(0, down);
      for (let p = 0; p <= 1; p += 0.0025) {
        const v = at(p, down);
        expect(v.cover).toBeGreaterThanOrEqual(0);
        expect(v.cover).toBeLessThanOrEqual(1);
        if (v.phase === prev.phase && v.phase !== 'swap') expect(Math.abs(v.out - prev.out)).toBeLessThan(0.03);
        prev = v;
      }
    }
  });

  it('starts from no lift', () => {
    expect(noLift()).toMatchObject({ ride: false, stop: null, phase: null, alpha: 1, ahead: 0 });
  });
});

describe('the car on its stops (#490)', () => {
  beforeAll(() => initTransportInfo(JSON.parse(readFileSync('src/assets/sheets/transports.json', 'utf8'))));

  it('stands on the landing’s deck over the ground and on the walkway level with the road', () => {
    const { d, h, ramp } = landingGeo();
    expect(h).toBeGreaterThan(40);
    expect(ramp).toBeGreaterThan(h);
    expect(d).toBeGreaterThan(ramp);
    expect(carFloor('landing')).toBe(CAR_GROUND - h);
    expect(carFloor('top')).toBe(CAR_GROUND);
  });

  it('takes the group out of the scene the ride’s way and brings it in from the other side', () => {
    // Up: out at the top, in from below; down: out at the bottom, in from above.
    expect(carFloor('landing') + carDy(at(LEAVE_SHARE - 1e-6, false))).toBeLessThan(0);
    expect(carFloor('top') + carDy(at(LEAVE_SHARE + SWAP_SHARE + 1e-6, false))).toBeGreaterThan(H);
    expect(carFloor('top') + carDy(at(LEAVE_SHARE - 1e-6, true))).toBeGreaterThan(H);
    expect(carFloor('landing') + carDy(at(LEAVE_SHARE + SWAP_SHARE + 1e-6, true))).toBeLessThan(0);
    expect(carDy(at(0, false))).toBe(0);
    expect(carDy(at(1, true))).toBe(0);
    expect(carDy(at(SWAP, true))).toBe(0);
  });

  it('puts the drop past the cliff on the walkway’s side, and bunches the group up into the car', () => {
    const len = walkwayPx();
    expect(len).toBeGreaterThan(300);
    expect(topDrop(200, true)).toEqual([200 - len, Infinity]);
    expect(topDrop(200, false)).toEqual([-Infinity, 200 + len]);
    expect(carSqueeze(200, 60)).toBe(1);
    expect(carSqueeze(0, 60)).toBeLessThan(0.5);
    expect(carSqueeze(0, 10)).toBe(1);
  });
});
