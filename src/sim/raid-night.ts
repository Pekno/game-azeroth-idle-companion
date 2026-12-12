import { CONFIG } from './config.ts';
import { resultOf } from './bg/night.ts';
import type { Game } from './game.ts';
import { raidBlockKind, startRaid } from './raid.ts';
import type { CalendarEvent } from './types.ts';

/*
 * A planned raid night played in the player's absence (issue #235). The offline catch-up sends `raidNight` when the clock is in the
 * event's window; the command starts the raid with the live rules (`raidBlock`'s tests, the week's lock). Driven only by journaled
 * commands, so seed + save + journal replay it. It does not read `g.night`, which is null for a locked raid.
 */

/** The first raid event whose window the clock is in (not missed, not done), or null. */
function raidEventFrom(g: Game, lead: number): CalendarEvent | null {
  const C = CONFIG.calendar;
  return g.player.calendar.events.find((e) => e.kind === 'raid' && !e.missed && !e.done && e.at - lead <= g.clock && g.clock < e.at + C.windowMs) ?? null;
}

/** The raid night whose window is open, or null. */
export const raidNightEvent = (g: Game): CalendarEvent | null => raidEventFrom(g, 0);

/** The raid night whose window is open or begins within the calendar's lead, or null. */
export const raidNightSoon = (g: Game): CalendarEvent | null => raidEventFrom(g, CONFIG.calendar.leadMs);

/**
 * The command `raidNight`: start the raid night's raid. Only while away, on the road, with no run and no match. With a block, its kind is
 * kept in the event's result and false is returned; otherwise the raid starts with the event's week and the event is done.
 */
export function raidNightTry(g: Game): boolean {
  if (!g.away || g.mode !== 'zone' || g.run || g.match) return false;
  const ev = raidNightEvent(g);
  if (!ev) return false;
  const block = raidBlockKind(g, g.content.raids.find((r) => r.id === ev.raidId), ev.weekId);
  if (block) {
    const r = resultOf(ev);
    if (r.block !== block) {
      r.block = block;
      g.touch('save', 'guild');
    }
    return false;
  }
  const started = startRaid(g, ev.raidId, ev.weekId);
  const raid = (g.run as Game['run'])?.raid;
  if (!started || !raid) return false;
  raid.night = ev.id;
  ev.done = true;
  if (ev.result) delete ev.result.block;
  g.touch('save', 'guild');
  return true;
}
