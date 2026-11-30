import { CONFIG } from '../../sim/config.ts';
import type { CalendarEvent } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj, list, nonNull } from './shared.ts';

/* The guild calendar (issue #7, 2026-11-30): the hero's raid nights, kept across sessions. */

function eventV4({ raw, content }: { raw: unknown; content: Ctx['content'] }): CalendarEvent | null {
  if (!isObj(raw)) return null;
  const { id, kind, raidId, at, tz, weekId } = raw;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) return null;
  if (kind !== 'raid' || typeof raidId !== 'string' || !raidId) return null;
  if (content && !content.raids.some((r) => r.id === raidId)) return null;
  if (typeof at !== 'number' || !Number.isInteger(at) || at < 0) return null;
  if (typeof tz !== 'number' || !Number.isInteger(tz) || Math.abs(tz) > 900) return null;
  if (typeof weekId !== 'string' || !weekId || weekId.length > 40) return null;
  const e: CalendarEvent = { id, kind: 'raid', raidId, at, tz, weekId };
  if (raw.repeat === true) e.repeat = true;
  if (raw.done === true) e.done = true;
  if (raw.missed === true) e.missed = true;
  return e;
}

/** `calendar`: the well-formed events (whole unique ids, the content's own raids), at most CONFIG.calendar.maxEvents, by instant; `nextId` above every id. Missing or bad: none. */
export function sanitizeCalendar({ o, content }: Ctx): Pick<SaveV4, 'calendar'> {
  const c = isObj(o.calendar) ? o.calendar : {};
  const all = list(c.events).map((raw) => eventV4({ raw, content })).filter(nonNull);
  const events = all
    .filter((e, i) => all.findIndex((x) => x.id === e.id) === i)
    .slice(0, CONFIG.calendar.maxEvents)
    .sort((a, b) => a.at - b.at || a.id - b.id);
  const top = events.reduce((m, e) => Math.max(m, e.id), 0);
  const next = typeof c.nextId === 'number' && Number.isInteger(c.nextId) ? c.nextId : 1;
  return { calendar: { nextId: Math.max(next, top + 1, 1), events } };
}
