import { CONFIG } from '../sim/config.ts';
import { dateText, hourText } from '../sim/calendar.ts';
import type { CalendarEvent } from '../sim/types.ts';

/*
 * The calendar tab's model (pure, no DOM, like spellbook-model.ts): the month's grid, a day's key and state, the lines of dates.
 * « Now » is always the game's `clock` (the wall time the UI's `clock` command carried), never `Date.now()`, so a test steers it.
 */

const DAY = 86_400_000;
const C = CONFIG.calendar;

/** One day of the grid. `key` is the local date, « 2026-12-02 »; `m` is 0-based. */
export interface DayCell {
  key: string;
  y: number;
  m: number;
  d: number;
  /** Belongs to the month shown (false: a neighbour's day filling the row). */
  inMonth: boolean;
}

export type DayState = 'event' | 'night' | 'past-missed' | 'past-done' | 'free' | 'past' | 'beyond';

const two = (n: number): string => String(n).padStart(2, '0');
const keyOf = (y: number, m: number, d: number): string => `${y}-${two(m + 1)}-${two(d)}`;

/** The local date of an instant, « 2026-12-02 », in the zone `tz` minutes east of UTC. */
export function dayKey(ms: number, tz: number): string {
  const d = new Date(ms + tz * 60_000);
  return keyOf(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** A key's own day number (days since 1970-01-01 of that date), for comparing days. */
export function dayIndex(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY);
}

/** The key of a day number. */
export const keyOfIndex = (i: number): string => dayKey(i * DAY, 0);

/** The month's grid: 6 rows of 7 days, Monday first, the neighbours' days filling the first and last rows. `month` is 0-based. */
export function monthGrid(year: number, month: number): DayCell[][] {
  const first = Date.UTC(year, month, 1);
  const lead = (new Date(first).getUTCDay() + 6) % 7;
  const rows: DayCell[][] = [];
  for (let r = 0; r < 6; r++) {
    const row: DayCell[] = [];
    for (let c = 0; c < 7; c++) {
      const d = new Date(first + (r * 7 + c - lead) * DAY);
      row.push({ key: dayKey(d.getTime(), 0), y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), inMonth: d.getUTCMonth() === month });
    }
    rows.push(row);
  }
  return rows;
}

/** The event of a local day (one a day), if any. */
export const cellOf = (events: readonly CalendarEvent[], key: string): CalendarEvent | undefined => events.find((e) => dayKey(e.at, e.tz) === key);

/** The capitals of a raid's name: « Molten Core » → « MC ». */
export const initials = (name: string): string => name.replace(/[^A-Z]/g, '');

/** How the day reads: an event (before, in or after its window), or a free, past or too far day. `tz` is the zone of « today ». */
export function dayState(events: readonly CalendarEvent[], key: string, now: number, tz: number): DayState {
  const ev = cellOf(events, key);
  if (ev) {
    if (ev.missed) return 'past-missed';
    if (ev.done) return 'past-done';
    return now >= ev.at - C.leadMs && now < ev.at + C.windowMs ? 'night' : 'event';
  }
  const today = dayIndex(dayKey(now, tz));
  const i = dayIndex(key);
  if (i < today) return 'past';
  return i > today + C.aheadDays ? 'beyond' : 'free';
}

/** « mer. 2 déc. · 21:00 », in the zone the event was planned in. */
export const dateLine = (ms: number, tz: number): string => `${dateText(ms, tz)} · ${hourText(ms, tz)}`;

/** « Dans 2 j 3 h », « Dans 5 h 10 », « Dans 25 min »: the time left before `ms`. */
export function countdown(ms: number, now: number): string {
  const min = Math.max(0, Math.ceil((ms - now) / 60_000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  if (d > 0) return h ? `Dans ${d} j ${h} h` : `Dans ${d} j`;
  if (h > 0) return `Dans ${h} h${min % 60 ? ` ${two(min % 60)}` : ''}`;
  return `Dans ${min} min`;
}

/** The day the tab opens on: today when it has an event, else the next one still to come, else today. */
export function defaultDay(events: readonly CalendarEvent[], now: number, tz: number): string {
  const today = dayKey(now, tz);
  if (cellOf(events, today)) return today;
  const next = events.find((e) => !e.done && !e.missed && e.at + C.windowMs > now);
  return next ? dayKey(next.at, next.tz) : today;
}

/** A day key's French title for the pane: « Jeu. 3 déc. » (the date of noon UTC, whatever the zone). */
export function dayTitle(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = dateText(Date.UTC(y, m - 1, d, 12), 0);
  return t[0].toUpperCase() + t.slice(1);
}

const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
export const monthTitle = (y: number, m: number): string => `${MONTHS[m]} ${y}`;

/** The form's hours: every half hour of the day, « 00:00 » to « 23:30 ». */
export const hours = (): string[] => Array.from({ length: 48 }, (_, i) => `${two(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`);

/** The local instant of a day key at « hh:mm » in the machine's zone, with that zone's offset at that instant (minutes east of UTC). */
export function formAt(day: string, hhmm: string): { at: number; tz: number } {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const at = new Date(y, m - 1, d, hh, mm).getTime();
  return { at, tz: -new Date(at).getTimezoneOffset() };
}
