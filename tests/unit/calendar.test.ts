import { describe, expect, it } from 'vitest';
import { isoWeekAt } from '../../src/sim/calendar.ts';
import { isoWeek } from '../../src/ui/raid.ts';

describe('isoWeekAt', () => {
  it('2026-W01 starts on Monday 29 December 2025', () => {
    expect(isoWeekAt(Date.UTC(2025, 11, 28, 12), 0)).toBe('2025-W52');
    expect(isoWeekAt(Date.UTC(2025, 11, 29, 0, 0), 0)).toBe('2026-W01');
    expect(isoWeekAt(Date.UTC(2026, 0, 4, 23, 59), 0)).toBe('2026-W01');
    expect(isoWeekAt(Date.UTC(2026, 0, 5, 0, 0), 0)).toBe('2026-W02');
  });

  it('the week follows the local date: the same instant falls in two weeks at two offsets', () => {
    // Sunday 6 December 2026, 23:30 UTC+1 = 22:30 UTC = 17:30 at UTC-5 (still Sunday W49 there).
    const sunday = Date.UTC(2026, 11, 6, 22, 30);
    expect(isoWeekAt(sunday, 60)).toBe('2026-W49');
    expect(isoWeekAt(sunday, -300)).toBe('2026-W49');
    // 30 minutes later it is Monday at +60 (W50) and still Sunday at -300.
    const later = sunday + 60 * 60_000;
    expect(isoWeekAt(later, 60)).toBe('2026-W50');
    expect(isoWeekAt(later, -300)).toBe('2026-W49');
  });

  it('isoWeek(ms) is isoWeekAt with the machine’s offset', () => {
    for (const ms of [Date.UTC(2026, 0, 1), Date.UTC(2026, 5, 15, 3), Date.UTC(2026, 11, 31, 23)]) {
      expect(isoWeek(ms)).toBe(isoWeekAt(ms, -new Date(ms).getTimezoneOffset()));
    }
  });
});
