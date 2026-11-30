import { describe, expect, it } from 'vitest';
import { clockStr, isNight } from '../../src/sim/text.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { game } from './helpers/content.ts';

/** The game ms at which the in-game clock reads hh:mm on the session's first day (it starts at 09:00, a clock minute per game minute). */
const at = (h: number, m: number): number => ((h * 60 + m - 540 + 1440) % 1440) * 60_000;
const minutesOf = (s: string): number => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const DAY = 24 * 3_600_000;

describe('the in-game clock', () => {
  it('starts at 09:00, a clock minute per 60 s of ticks, and goes round the day', () => {
    expect(clockStr(0)).toBe('09:00');
    expect(clockStr(59_999)).toBe('09:00');
    expect(clockStr(60_000)).toBe('09:01');
    expect(clockStr(61 * 60_000)).toBe('10:01');
    expect(clockStr(at(23, 59))).toBe('23:59');
    expect(clockStr(at(0, 0))).toBe('00:00');
    expect(clockStr(DAY)).toBe('09:00');
  });

  it('is night from dusk (21:00) to dawn (05:30), as the client’s sun and moon switch', () => {
    expect(isNight(0)).toBe(false);
    expect(isNight(at(20, 59))).toBe(false);
    expect(isNight(at(21, 0))).toBe(true);
    expect(isNight(at(0, 0))).toBe(true);
    expect(isNight(at(5, 29))).toBe(true);
    expect(isNight(at(5, 30))).toBe(false);
    expect(isNight(at(21, 0) + DAY)).toBe(true);
  });

  it('moves by the hearthstone’s cooldown in minutes', () => {
    const g = game(1);
    const cd = g.content.hearthstone.cooldownMs;
    const t0 = g.time;
    const d = (minutesOf(clockStr(t0 + cd)) - minutesOf(clockStr(t0)) + 1440) % 1440;
    expect(d).toBe(Math.floor(cd / 60_000) % 1440);
  });

  it('moves on across a catch-up by the ticks it plays', () => {
    const g = game(1);
    const t0 = g.time;
    const r = catchUp(g, 2 * 3_600_000);
    expect(r).not.toBeNull();
    expect(g.time - t0).toBeGreaterThanOrEqual(2 * 3_600_000);
    if (t0 < 60_000) expect(minutesOf(clockStr(g.time))).toBeGreaterThanOrEqual(11 * 60);
  });
});
