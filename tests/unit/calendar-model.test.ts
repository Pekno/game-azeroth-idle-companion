import { describe, expect, it } from 'vitest';
import { cellOf, countdown, dateLine, dayKey, dayState, defaultDay, formAt, hours, initials, monthGrid } from '../../src/ui/calendar-model.ts';
import type { CalendarEvent } from '../../src/sim/types.ts';
import { CONTENT } from './helpers/content.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ev = (id: number, at: number, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, kind: 'raid', raidId: 'mc', at, tz: 0, weekId: 'x', ...extra });
// Wednesday 2 December 2026, 20:00 UTC.
const NOW = Date.UTC(2026, 11, 2, 20);

describe('calendar model', () => {
  it('lays December 2026 out Monday first, from Monday 30 November', () => {
    const g = monthGrid(2026, 11);
    expect(g).toHaveLength(6);
    expect(g.every((r) => r.length === 7)).toBe(true);
    expect(g[0][0].key).toBe('2026-11-30');
    expect(g[0][0].inMonth).toBe(false);
    expect(g[0][1].key).toBe('2026-12-01');
    expect(g[0][1].inMonth).toBe(true);
  });
  it('fills four rows with February 2027 itself (it starts on a Monday)', () => {
    const g = monthGrid(2027, 1);
    expect(g[0][0].key).toBe('2027-02-01');
    expect(g.slice(0, 4).flat().every((c) => c.inMonth)).toBe(true);
    expect(g.slice(4).flat().every((c) => !c.inMonth)).toBe(true);
  });
  it('keys a day in its own zone', () => {
    expect(dayKey(Date.UTC(2026, 11, 2, 23), 0)).toBe('2026-12-02');
    expect(dayKey(Date.UTC(2026, 11, 2, 23), 120)).toBe('2026-12-03');
  });
  it('says each state of a day', () => {
    const tz = 0;
    const events = [ev(1, NOW + 2 * DAY), ev(2, NOW - 5 * 60_000), ev(3, NOW - 7 * DAY, { missed: true }), ev(4, NOW - 3 * DAY, { done: true })];
    const st = (ms: number) => dayState(events, dayKey(ms, tz), NOW, tz);
    expect(st(NOW + 2 * DAY)).toBe('event');
    expect(st(NOW)).toBe('night');
    expect(st(NOW - 7 * DAY)).toBe('past-missed');
    expect(st(NOW - 3 * DAY)).toBe('past-done');
    expect(st(NOW + DAY)).toBe('free');
    expect(st(NOW - 2 * DAY)).toBe('past');
    expect(st(NOW + 29 * DAY)).toBe('beyond');
    expect(st(NOW + 28 * DAY)).toBe('free');
  });
  it('opens on today, or on the next event to come', () => {
    const events = [ev(1, NOW - 7 * DAY, { missed: true }), ev(2, NOW + 3 * DAY)];
    expect(defaultDay(events, NOW, 0)).toBe('2026-12-05');
    expect(defaultDay([...events, ev(3, NOW + HOUR)], NOW, 0)).toBe('2026-12-02');
    expect(defaultDay([], NOW, 0)).toBe('2026-12-02');
    expect(cellOf(events, '2026-12-05')?.id).toBe(2);
  });
  it('writes dates and countdowns', () => {
    expect(dateLine(Date.UTC(2026, 11, 2, 21), 0)).toBe('mer. 2 déc. · 21:00');
    expect(countdown(NOW + 2 * DAY + 3 * HOUR, NOW)).toBe('Dans 2 j 3 h');
    expect(countdown(NOW + 25 * 60_000, NOW)).toBe('Dans 25 min');
  });
  it('gives each raid its initials', () => {
    expect(initials('Molten Core')).toBe('MC');
    expect(initials('Blackwing Lair')).toBe('BL');
    expect(CONTENT.raids).toHaveLength(7);
    for (const r of CONTENT.raids) expect(initials(r.name).length).toBeGreaterThan(0);
  });
});

describe('calendar form helpers', () => {
  it('lists the 48 half hours of a day', () => {
    const h = hours();
    expect(h).toHaveLength(48);
    expect(h[0]).toBe('00:00');
    expect(h[1]).toBe('00:30');
    expect(h[47]).toBe('23:30');
    expect(new Set(h).size).toBe(48);
  });

  it('builds the machine-local instant of a day and an hour, with that zone\'s offset', () => {
    const { at, tz } = formAt('2026-12-03', '21:30');
    const d = new Date(at);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 3, 21, 30]);
    expect(tz).toBe(-d.getTimezoneOffset());
    expect(dayKey(at, tz)).toBe('2026-12-03');
  });
});
