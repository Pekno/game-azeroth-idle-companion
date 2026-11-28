import { describe, expect, it } from 'vitest';
import { clockStr, isNight } from '../../src/sim/text.ts';

/** The game ms at which the in-game clock reads hh:mm on the session's first day (it starts at 09:00, a game second a minute). */
const at = (h: number, m: number): number => ((h * 60 + m - 540 + 1440) % 1440) * 1000;

describe('the in-game clock', () => {
  it('starts at 09:00, a game second a clock minute, and goes round the day', () => {
    expect(clockStr(0)).toBe('09:00');
    expect(clockStr(61_000)).toBe('10:01');
    expect(clockStr(at(23, 59))).toBe('23:59');
    expect(clockStr(at(0, 0))).toBe('00:00');
    expect(clockStr(1440_000)).toBe('09:00');
  });

  it('is night from dusk (21:00) to dawn (05:30), as the client’s sun and moon switch', () => {
    expect(isNight(0)).toBe(false);
    expect(isNight(at(20, 59))).toBe(false);
    expect(isNight(at(21, 0))).toBe(true);
    expect(isNight(at(0, 0))).toBe(true);
    expect(isNight(at(5, 29))).toBe(true);
    expect(isNight(at(5, 30))).toBe(false);
    expect(isNight(at(21, 0) + 1440_000)).toBe(true);
  });
});
