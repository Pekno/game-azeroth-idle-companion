import { CONFIG } from '../config.ts';
import { nightOf } from '../calendar.ts';
import type { Game } from '../game.ts';
import type { CalendarEvent, NightResult } from '../types.ts';
import type { Match } from './types.ts';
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

/**
 * A match of the night ended: it is added to the event's result. Only reads what the match paid (honor, Marks and renown are
 * paid by the same code as a hand-queued match); `came` is the hero's guildmates of his team, added up by name across the matches.
 */
export function nightResult(g: Game, ev: CalendarEvent, match: Match, paid: { won: boolean; marks: number; renown: number }): void {
  const r = resultOf(ev);
  r.matches++;
  if (paid.won) r.wins++;
  r.honor += Math.round(match.honorPts);
  r.hks += match.honorKills;
  r.marks += paid.marks;
  r.renown += Math.max(0, paid.renown);
  delete r.block;
  const me = match.players.find((p) => p.me);
  if (me) {
    r.me.kills += me.kills;
    r.me.bases += me.feats[0] + me.feats[1];
  }
  for (const p of match.players) {
    if (!p.guild || p.me || p.team !== match.hero || !g.member(p.name)) continue;
    let row = r.came.find((c) => c.name === p.name);
    if (!row) {
      if (r.came.length >= CONFIG.calendar.cameMax) continue;
      row = { name: p.name, kills: 0, bases: 0 };
      r.came.push(row);
    }
    row.kills += p.kills;
    row.bases += p.feats[0] + p.feats[1];
  }
  if (g.away) r.away = true;
  g.touch('save', 'guild');
}

/** The two names of the report: the most killing blows and the most bases among the hero and those who came; null for a zero. Ties go to the first by name. */
export function nightTops(result: NightResult, heroName: string): { kills: { name: string; n: number } | null; bases: { name: string; n: number } | null } {
  const rows = [{ name: heroName, kills: result.me.kills, bases: result.me.bases }, ...result.came].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const top = (f: 'kills' | 'bases') => {
    let best: { name: string; n: number } | null = null;
    for (const r of rows) if (r[f] > 0 && (!best || r[f] > best.n)) best = { name: r.name, n: r[f] };
    return best;
  };
  return { kills: top('kills'), bases: top('bases') };
}
