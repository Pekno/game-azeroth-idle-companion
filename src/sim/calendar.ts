import type { RaidDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { paceOf } from './guild.ts';
import { lockedOut } from './raid.ts';
import { fnv1a } from './rng.ts';
import type { CalendarEvent, GuildMember } from './types.ts';

/*
 * The guild calendar (issue #7): raid nights planned on real dates. Pure: the instants and the local offset come in through
 * journaled commands, the sim never reads the wall clock or the machine's time zone.
 */

/** The ISO week of the local date `ms + tzMin × 60 000`, « 2026-W43 » (weeks start on Monday; the week of the year's first Thursday is W01). */
export function isoWeekAt(ms: number, tzMin: number): string {
  const d = new Date(ms + tzMin * 60_000);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

const DAY = 86_400_000;
const C = CONFIG.calendar;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** How many events a week a member would come to: their tag first, then their pace. */
export function budgetOf(m: Pick<GuildMember, 'traits' | 'pace'>): number {
  const B = C.budget;
  if (m.traits.includes('nolife')) return B.nolife;
  if (m.traits.includes('tryhard')) return B.tryhard;
  if (m.traits.includes('casual')) return B.casual;
  const pace = paceOf(m);
  return pace < B.paceLow ? B.low : pace >= B.paceHigh ? B.high : B.base;
}

/** Whether the member would sign for this event (their own roll, from the name's hash: no stream is drawn). */
export function wouldSign(m: Pick<GuildMember, 'name' | 'loyalty'>, ev: Pick<CalendarEvent, 'id'>): boolean {
  return fnv1a(`signup:${m.name}:${ev.id}`) / 2 ** 32 < clamp(C.sign.base + m.loyalty * C.sign.perLoyalty, 0, C.sign.max);
}

const before = (a: CalendarEvent, b: CalendarEvent): boolean => a.at < b.at || (a.at === b.at && a.id < b.id);

/** The members who sign up for `ev`: they would, and have budget left in its week (the earlier events they signed count). */
export function signedUp(g: Game, ev: CalendarEvent, events: readonly CalendarEvent[] = g.player.calendar.events): GuildMember[] {
  const earlier = events.filter((e) => e !== ev && e.id !== ev.id && e.weekId === ev.weekId && !e.missed && !e.done && before(e, ev));
  return g.player.guild.members.filter((m) => {
    if (!wouldSign(m, ev)) return false;
    let used = 0;
    for (const e of earlier) if (wouldSign(m, e)) used++;
    return used < budgetOf(m);
  });
}

const raidOf = (g: Game, id: string): RaidDef | undefined => g.content.raids.find((r) => r.id === id);

/** The raid's count for this event: the hero and the signed-up members of its level, at most its size. */
export function signCount(g: Game, ev: CalendarEvent, events?: readonly CalendarEvent[]): number {
  const raid = raidOf(g, ev.raidId);
  if (!raid) return 0;
  return Math.min(raid.size, 1 + signedUp(g, ev, events).filter((m) => m.level >= raid.minLevel).length);
}

/** The event `planEvent` would add. */
export function draftEvent(g: Game, raidId: string, at: number, tz: number, repeat: boolean): CalendarEvent {
  const ev: CalendarEvent = { id: g.player.calendar.nextId, kind: 'raid', raidId, at, tz, weekId: isoWeekAt(at, tz) };
  if (repeat) ev.repeat = true;
  return ev;
}

/** The sign-ups the draft would get now (the list with the draft inserted). */
export function expectedSignups(g: Game, draft: CalendarEvent): number {
  return signCount(g, draft, [...g.player.calendar.events, draft]);
}

const localDay = (ev: Pick<CalendarEvent, 'at' | 'tz'>): number => Math.floor((ev.at + ev.tz * 60_000) / DAY);

/** Why the draft can't be planned (null: it can). */
export function planBlock(g: Game, draft: CalendarEvent): string | null {
  const raid = raidOf(g, draft.raidId);
  const cal = g.player.calendar;
  if (!g.player.guild.founded) return 'Tu n’as pas de guilde.';
  if (g.clock === 0) return 'L’heure réelle n’est pas connue.';
  if (!raid) return 'Ce raid n’existe pas.';
  if (draft.at <= g.clock) return 'Cette heure est passée.';
  if (draft.at > g.clock + C.aheadDays * DAY) return `On ne planifie pas à plus de ${C.aheadDays} jours.`;
  if (cal.events.some((e) => localDay(e) === localDay(draft))) return 'Il y a déjà un événement ce jour-là.';
  if (cal.events.length >= C.maxEvents) return 'Le calendrier est plein.';
  if (lockedOut(g, raid, draft.weekId)) return `${raid.name} est verrouillé cette semaine-là.`;
  return null;
}

/** Adds the event unless it is blocked. */
export function planEvent(g: Game, raidId: string, at: number, tz: number, repeat: boolean): boolean {
  const draft = draftEvent(g, raidId, at, tz, repeat);
  if (planBlock(g, draft)) return false;
  const cal = g.player.calendar;
  cal.events.push(draft);
  cal.events.sort((a, b) => a.at - b.at || a.id - b.id);
  cal.nextId++;
  g.touch('guild', 'save');
  return true;
}

/** Removes an event that is not past (a repeating one goes whole). */
export function cancelEvent(g: Game, id: number): boolean {
  const cal = g.player.calendar;
  const i = cal.events.findIndex((e) => e.id === id && !e.done && !e.missed);
  if (i < 0) return false;
  cal.events.splice(i, 1);
  g.touch('guild', 'save');
  return true;
}
