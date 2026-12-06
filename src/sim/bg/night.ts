import { CONFIG } from '../config.ts';
import { nightOf } from '../calendar.ts';
import type { Game } from '../game.ts';
import type { CalendarEvent, NightResult } from '../types.ts';
import { bgLeave, bgQueue, bgQueueBlock } from './queue.ts';

/*
 * A battleground night (issue #245): for its window the hero queues for the event's battleground by himself, match after match, with
 * the signed-up guildmates online. Driven only by the journaled `clock` commands (the event and the window) and the sim's own ticks,
 * so seed + save + journal replay it; a headless game (`g.clock` 0) never has a night. « Arrêter la soirée » (`nightStop`) is the way out.
 */

/** The event of the battleground night the hero is in the window of, or null (none, missed, stopped, or the window not open). */
export function nightEvent(g: Game): CalendarEvent | null {
  if (g.night?.kind !== 'bg') return null;
  const ev = nightOf(g);
  if (!ev || ev.kind !== 'bg' || ev.missed || ev.result?.stopped) return null;
  return ev.at <= g.clock && g.clock < ev.at + CONFIG.calendar.windowMs ? ev : null;
}

/** Whether a battleground night is on: its window is open and it was not stopped. */
export const nightOn = (g: Game): boolean => nightEvent(g) !== null;

/** The event's result, created empty on first need. */
export function resultOf(ev: CalendarEvent): NightResult {
  return (ev.result ??= { matches: 0, wins: 0, honor: 0, hks: 0, marks: 0, renown: 0, me: { kills: 0, bases: 0 }, came: [] });
}

/** One tick of the night: on the road with no queue, the hero queues for the night's battleground (or the reason he cannot is kept). */
export function bgNightStep(g: Game): void {
  const ev = nightEvent(g);
  if (!ev || g.mode !== 'zone' || g.bgQueue) return;
  const bg = ev.bg!;
  const block = bgQueueBlock(g, bg);
  if (block) {
    const r = resultOf(ev);
    if (r.block !== block) {
      r.block = block;
      g.touch('save', 'guild');
    }
    return;
  }
  if (bgQueue(g, bg)) g.bgQueue!.night = ev.id;
}

/** The command « Arrêter la soirée »: the night is over for the hero. The queue waiting is dropped, a match under way plays on. False when no night is on. */
export function stopNight(g: Game): boolean {
  const ev = nightEvent(g);
  if (!ev) return false;
  resultOf(ev).stopped = true;
  if (g.bgQueue?.night === ev.id) bgLeave(g);
  g.touch('save', 'guild');
  return true;
}
