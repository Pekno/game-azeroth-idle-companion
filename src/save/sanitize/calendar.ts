import { CONFIG } from '../../sim/config.ts';
import type { CalendarEvent, NightResult, RaidNight } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj, list, nonNull } from './shared.ts';

/* The guild calendar (issue #7, 2026-11-30): the hero's raid nights, kept across sessions. */

function eventV4({ raw, content }: { raw: unknown; content: Ctx['content'] }): CalendarEvent | null {
  if (!isObj(raw)) return null;
  const { id, kind, raidId, at, tz, weekId } = raw;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) return null;
  const bg = raw.bg;
  if (kind === 'bg') {
    if (typeof bg !== 'string' || !bg) return null;
    if (content && !(content.pvp?.battlegrounds ?? []).some((b) => b.id === bg)) return null;
  } else {
    if ((kind !== undefined && kind !== 'raid') || typeof raidId !== 'string' || !raidId) return null;
    if (content && !content.raids.some((r) => r.id === raidId)) return null;
  }
  if (typeof at !== 'number' || !Number.isInteger(at) || at < 0) return null;
  if (typeof tz !== 'number' || !Number.isInteger(tz) || Math.abs(tz) > 900) return null;
  if (typeof weekId !== 'string' || !weekId || weekId.length > 40) return null;
  const e: CalendarEvent = kind === 'bg'
    ? { id, kind: 'bg', raidId: '', bg: bg as string, at, tz, weekId }
    : { id, kind: 'raid', raidId: raidId as string, at, tz, weekId };
  if (raw.repeat === true) e.repeat = true;
  if (raw.done === true) e.done = true;
  if (raw.missed === true) e.missed = true;
  const result = resultV4(raw.result, content);
  if (result) e.result = result;
  return e;
}

const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

const WHY = ['cleared', 'wipes', 'absence'];

/** A raid night's report; a bad one is dropped alone. */
function raidV4(raw: unknown, content: Ctx['content']): RaidNight | null {
  if (!isObj(raw)) return null;
  const { id, killed, down, bosses, wipes, epics, lapsed, dkp, strangers, repair } = raw;
  if (typeof id !== 'string' || !id || (content && !content.raids.some((r) => r.id === id))) return null;
  if (!count(killed) || !count(down) || !count(bosses) || killed > down || down > bosses) return null;
  if (!count(wipes) || !count(epics) || !count(lapsed) || !count(dkp) || !count(strangers) || !count(repair)) return null;
  const r: RaidNight = { id, killed, down, bosses, wipes, epics, mine: [], lapsed, dkp, came: [], strangers, repair };
  for (const m of list(raw.mine)) {
    if (r.mine.length >= 20) break;
    if (typeof m === 'string' && m && m.length <= 40) r.mine.push(m);
  }
  for (const c of list(raw.came)) {
    if (r.came.length >= CONFIG.calendar.cameMax) break;
    if (typeof c === 'string' && c && c.length <= 40) r.came.push(c);
  }
  if (typeof raw.why === 'string' && WHY.includes(raw.why)) r.why = raw.why as RaidNight['why'];
  if (typeof raw.boss === 'string' && raw.boss && raw.boss.length <= 80) r.boss = raw.boss;
  return r;
}

/** A night's result, field by field; a bad one is dropped (not its event). */
function resultV4(raw: unknown, content: Ctx['content']): NightResult | null {
  if (!isObj(raw)) return null;
  const { matches, wins, honor, hks, marks, renown, me } = raw;
  if (!count(matches) || !count(wins) || wins > matches || !count(honor) || !count(hks) || !count(marks) || !count(renown)) return null;
  if (!isObj(me) || !count(me.kills) || !count(me.bases)) return null;
  const came: NightResult['came'] = [];
  for (const c of list(raw.came)) {
    if (came.length >= CONFIG.calendar.cameMax) break;
    if (!isObj(c) || typeof c.name !== 'string' || !c.name || c.name.length > 40 || !count(c.kills) || !count(c.bases)) continue;
    came.push({ name: c.name, kills: c.kills, bases: c.bases });
  }
  const r: NightResult = { matches, wins, honor, hks, marks, renown, me: { kills: me.kills, bases: me.bases }, came };
  if (raw.away === true) r.away = true;
  if (raw.stopped === true) r.stopped = true;
  if (typeof raw.block === 'string' && raw.block && raw.block.length <= 80) r.block = raw.block;
  const raid = raidV4(raw.raid, content);
  if (raid) r.raid = raid;
  return r;
}

/** `calendar`: the well-formed events (whole unique ids, the content's own raids), at most CONFIG.calendar.maxEvents, by instant; `nextId` above every id. Missing or bad: none. */
export function sanitizeCalendar({ o, content }: Ctx): Pick<SaveV4, 'calendar'> {
  const c = isObj(o.calendar) ? o.calendar : {};
  const all = list(c.events).map((raw) => eventV4({ raw, content })).filter(nonNull);
  const events = all
    .filter((e, i) => all.findIndex((x) => x.id === e.id) === i)
    .sort((a, b) => a.at - b.at || a.id - b.id)
    .slice(0, CONFIG.calendar.maxEvents);
  const top = events.reduce((m, e) => Math.max(m, e.id), 0);
  const next = typeof c.nextId === 'number' && Number.isInteger(c.nextId) ? c.nextId : 1;
  return { calendar: { nextId: Math.max(next, top + 1, 1), events } };
}
