import { CONFIG } from './config.ts';
import { resultOf } from './bg/night.ts';
import type { Game } from './game.ts';
import { raidBlockKind, raidTally, seatTaken, startRaid } from './raid.ts';
import { repairBill } from './forge.ts';
import { ME } from './player.ts';
import { backToZone } from './run.ts';
import type { CalendarEvent, RaidNight } from './types.ts';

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

/**
 * Writes the night's result from the run under way (`ev.result.raid`, whole each time, so calling it again is harmless). Only a raid
 * the `raidNight` command started carries `night`; a live raid writes nothing. `why`: how it stopped (kept when absent).
 */
export function noteRaidNight(g: Game, why?: 'cleared' | 'wipes' | 'absence'): void {
  const r = g.run;
  const rr = r?.raid;
  if (!r || !rr || rr.night === undefined) return;
  const ev = g.player.calendar.events.find((e) => e.id === rr.night);
  if (!ev) return;
  const res = resultOf(ev);
  const t = raidTally(r)!;
  const prev = res.raid;
  const raid: RaidNight = {
    id: rr.def.id, killed: t.killed, down: t.down, bosses: t.bosses, wipes: t.wipes, epics: t.epics,
    mine: rr.epics.filter((e) => e.who === ME).flatMap((e) => (e.item.id ? [e.item.id] : [])), lapsed: rr.lapsed, dkp: t.dkp,
    came: rr.members.filter((n) => seatTaken(g, n)), strangers: rr.strangers, repair: Math.max(0, repairBill(g) - rr.billFrom),
  };
  const kept = why ?? prev?.why;
  if (kept) raid.why = kept;
  if (why === 'wipes') {
    const name = r.fight?.node.name;
    if (name) raid.boss = name;
  } else if (why === 'absence') {
    const bosses = r.map.route.filter((n) => n.t === 'boss');
    const next = bosses.find((n, i) => !rr.down.includes(n.ref ?? i));
    if (next?.name) raid.boss = next.name;
  } else if (why === undefined && prev?.boss) raid.boss = prev.boss;
  res.raid = raid;
  if (g.away) res.away = true;
  g.touch('save', 'guild');
}

/** The command `raidLeaveAway`: the catch-up ends its span with the raid still under way; the hero goes back to the zone, the lock stays as it is. */
export function raidLeaveAwayTry(g: Game): boolean {
  if (!g.away || !g.run?.raid) return false;
  if (g.run.raid.ended === null) noteRaidNight(g, 'absence');
  backToZone(g);
  return true;
}
