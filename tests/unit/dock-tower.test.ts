import { describe, expect, it } from 'vitest';
import { APPROACH_MS, APPROACH_PX, arriveSteps, CLIMB_MS, crossingRise, departSteps, GATE_MS, gateWalk } from '../../src/render/dock-tower.ts';
import { CONFIG } from '../../src/sim/config.ts';

const TOTAL = APPROACH_MS + GATE_MS + CLIMB_MS + GATE_MS;
const done = (s: ReturnType<typeof departSteps>) => s.top && !s.gate;
const V = CONFIG.zone.pace.mobSpeed;

describe('the zeppelin towers’ steps (render/dock-tower.ts)', () => {
  it('leaving: walk to the door, go in through it, raise the camera, come out onto the platform, in that order', () => {
    const long = 60_000;
    expect(departSteps(0, long)).toEqual({ walk: 0, up: 0, top: false, inside: false, gate: null });
    const mid = departSteps(APPROACH_MS / 2, long);
    expect(mid.walk).toBeGreaterThan(0.4);
    expect(mid.top).toBe(false);
    expect(departSteps(APPROACH_MS + GATE_MS / 2, long)).toMatchObject({ walk: 1, up: 0, top: false, inside: false, gate: { at: 'door', out: false } });
    const climb = departSteps(APPROACH_MS + GATE_MS + CLIMB_MS / 2, long);
    expect(climb).toMatchObject({ inside: true, gate: null });
    expect(climb.up).toBeCloseTo(0.5, 5);
    expect(departSteps(APPROACH_MS + GATE_MS + CLIMB_MS + 10, long)).toMatchObject({ up: 1, top: true, inside: false, gate: { at: 'hatch', out: true } });
    expect(departSteps(TOTAL, long)).toEqual({ walk: 1, up: 1, top: true, inside: false, gate: null });
  });

  it('walk at the road’s pace as the wait begins, never back, and stop at the door', () => {
    expect((departSteps(100, 60_000).walk * APPROACH_PX) / 100).toBeCloseTo(V, 5);
    let prev = 0;
    for (let t = 0; t <= APPROACH_MS; t += 50) {
      const w = departSteps(t, 60_000).walk;
      expect(w).toBeGreaterThanOrEqual(prev);
      prev = w;
    }
    expect(departSteps(APPROACH_MS - 1, 60_000).walk).toBeCloseTo(1, 4);
  });

  it('fit a short wait: on the platform as the zeppelin docks, never before 2.5 s', () => {
    expect(done(departSteps(4000, 4000))).toBe(true);
    expect(done(departSteps(3999, 4000))).toBe(false);
    expect(done(departSteps(2500, 0))).toBe(true);
    expect(done(departSteps(2400, 0))).toBe(false);
  });

  it('arriving: the crossing first, then glide to the far platform, go in at the top, bring the camera down, come out of the door as the crossing ends', () => {
    const v = V * 1.1;
    const ride = 120_000;
    expect(arriveSteps(60_000, ride, v)).toBeNull();
    const first = [30_000, 20_000, 15_000, 10_000].map((left) => arriveSteps(left, ride, v)).find((s) => s !== null)!;
    expect(first).toMatchObject({ up: 1, top: true, gate: null });
    expect(first.walk).toBeLessThan(0.5);
    // The glide's first frame goes at the crossing's pace, and it ends at the platform.
    let at = 30_000;
    while (!arriveSteps(at, ride, v)) at -= 10;
    expect((arriveSteps(at - 100, ride, v)!.walk - arriveSteps(at, ride, v)!.walk) * APPROACH_PX / 100).toBeCloseTo(v, 3);
    const order: string[] = [];
    for (let left = at; left >= 0; left -= 20) {
      const s = arriveSteps(left, ride, v)!;
      const name = s.gate ? `${s.gate.at}:${s.gate.out ? 'out' : 'in'}` : s.inside ? 'inside' : 'glide';
      if (order[order.length - 1] !== name) order.push(name);
    }
    expect(order).toEqual(['glide', 'hatch:in', 'inside', 'door:out']);
    expect(arriveSteps(0, ride, v)).toMatchObject({ walk: 1, up: 0, top: false, gate: { at: 'door', out: true, ms: GATE_MS } });
    // A short crossing plays them in its last half.
    expect(arriveSteps(6000, 10_000, v)).toBeNull();
    expect(arriveSteps(4000, 10_000, v)).not.toBeNull();
  });

  it('the far platform’s height comes in the crossing’s middle', () => {
    expect(crossingRise(200, 300, 0)).toBe(200);
    expect(crossingRise(200, 300, 0.2)).toBe(200);
    expect(crossingRise(200, 300, 0.5)).toBeCloseTo(250, 5);
    expect(crossingRise(200, 300, 1)).toBe(300);
  });

  it('through a doorway: in, each walks to it and is gone; out, one after the other to their slot', () => {
    const inn = (ms: number) => gateWalk(100, 160, { at: 'door', out: false, ms }, 0);
    expect(inn(0)).toMatchObject({ x: 100, shown: true, walking: true, left: false, open: false });
    expect(inn(GATE_MS / 2).x).toBeGreaterThan(100);
    expect(inn(GATE_MS).shown).toBe(false);
    expect(gateWalk(200, 160, { at: 'door', out: false, ms: 10 }, 0).left).toBe(true);
    // The door is open while someone is close to it.
    const close = [...Array(100)].map((_, i) => inn((i * GATE_MS) / 100)).filter((s) => s.shown);
    expect(close.some((s) => s.open)).toBe(true);
    expect(close[0].open).toBe(false);
    const out = (ms: number, k: number) => gateWalk(100, 160, { at: 'hatch', out: true, ms }, k);
    expect(out(0, 0).shown).toBe(false);
    expect(out(100, 0)).toMatchObject({ shown: true, walking: true, left: true, open: true });
    expect(out(100, 1).shown).toBe(false);
    expect(out(GATE_MS, 3)).toMatchObject({ x: 100, shown: true, walking: false });
  });
});
