import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { boardWaitMs, dockState } from '../../src/sim/zone/transport.ts';

/* The wait at the dock (issue #307): a pure function of the game clock, the world's period and the dock's times. */

const T = CONTENT.transports!;
const byId = (n: number) => T.find((t) => t.id === `transport:${n}`)!;

describe('boardWaitMs', () => {
  const t = byId(176310); // Menethil and Auberdine: arrives 0 at Menethil, leaves 60 s later
  const d0 = t.docks[0];
  const d1 = t.docks[1];

  it('is the time to the next departure, on named cases', () => {
    const stay0 = d0.departMs - d0.arriveMs;
    expect(stay0).toBe(60_000);
    // At the arrival the boat is docked and leaves in its whole stop; boarding while it stands waits out the stop.
    expect(boardWaitMs(t, 0, 0)).toBe(stay0);
    expect(dockState(t, 0, 0)).toEqual({ docked: true, toArriveMs: 0, toDepartMs: stay0 });
    expect(boardWaitMs(t, 0, 20_000)).toBe(stay0 - 20_000);
    // At the departure there is no wait; a millisecond later the boat is gone for the rest of the cycle.
    expect(boardWaitMs(t, 0, d0.departMs)).toBe(0);
    expect(boardWaitMs(t, 0, d0.departMs + 1)).toBe(t.periodMs - 1);
    expect(dockState(t, 0, d0.departMs + 1).docked).toBe(false);
    expect(dockState(t, 0, d0.departMs + 1).toArriveMs).toBe(t.periodMs - d0.departMs - 1);
    // The cycle repeats: the same phase, a period or ten later (the other dock too).
    for (const k of [1, 10, 1000]) {
      expect(boardWaitMs(t, 0, 12_345 + k * t.periodMs)).toBe(boardWaitMs(t, 0, 12_345));
      expect(boardWaitMs(t, 1, 99_999 + k * t.periodMs)).toBe(boardWaitMs(t, 1, 99_999));
    }
    expect(boardWaitMs(t, 1, d1.arriveMs)).toBe(d1.departMs - d1.arriveMs);
    expect(boardWaitMs(t, 1, d1.departMs)).toBe(0);
    expect(dockState(t, 1, d1.arriveMs - 1).toArriveMs).toBe(1);
  });

  it('stays within [0, period) for every transport, dock and time, and the wait ends on a departure', () => {
    for (const tr of T) {
      for (const end of [0, 1] as const) {
        for (let at = 0; at < 4 * tr.periodMs; at += 4_321) {
          const w = boardWaitMs(tr, end, at);
          expect(w).toBeGreaterThanOrEqual(0);
          expect(w).toBeLessThan(tr.periodMs);
          expect((((at + w - tr.docks[end].departMs) % tr.periodMs) + tr.periodMs) % tr.periodMs).toBe(0);
          const since = (((at - tr.docks[end].arriveMs) % tr.periodMs) + tr.periodMs) % tr.periodMs;
          expect(dockState(tr, end, at).docked).toBe(since < tr.docks[end].departMs - tr.docks[end].arriveMs);
        }
      }
    }
  });

  it('is the same on a second call: no stream', () => {
    const a = T.map((tr) => [0, 1].map((e) => boardWaitMs(tr, e as 0 | 1, 777_777)));
    const b = T.map((tr) => [0, 1].map((e) => boardWaitMs(tr, e as 0 | 1, 777_777)));
    expect(a).toEqual(b);
  });
});
