import { foughtBosses } from '../sim/draws.ts';
import { hourText, signCount } from '../sim/calendar.ts';
import { CONFIG } from '../sim/config.ts';
import { raidBlock } from '../sim/raid.ts';
import type { CalendarEvent } from '../sim/types.ts';
import { esc } from './kit.ts';
import { cellOf, countdown, dateLine, dayKey, dayState, dayTitle, defaultDay, initials, monthGrid, monthTitle, type DayState } from './calendar-model.ts';
import { doorLines, lockLine, lootRuleSelect, readinessLines, thisWeek } from './raid.ts';
import type { App } from './types.ts';

/*
 * The guild window's « Calendrier » tab: a month grid (the list) and the picked day's pane. Everything shown is in the machine's
 * real time (the sim's `clock`, which the UI's `clock` command keeps), said so wherever an hour appears.
 */

const WEEKDAYS = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'];
const REAL = '(heure réelle)';

/** The machine's zone at an instant, minutes east of UTC (the one place the UI reads it; the sim gets it in the command). */
export const tzAt = (ms: number): number => -new Date(ms).getTimezoneOffset();

/** The day picked, and the month shown: the pick or the default, and the month of the pick unless one was paged to. */
function view(app: App): { now: number; tz: number; day: string; month: { y: number; m: number } } {
  const now = app.game.clock;
  const tz = tzAt(now);
  const day = app.ui.calDay ?? defaultDay(app.game.player.calendar.events, now, tz);
  const month = app.ui.calMonth ?? { y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) - 1 };
  return { now, tz, day, month };
}

/** The month the grid shows. */
export const shownMonth = (app: App): { y: number; m: number } => view(app).month;

const MARK: Partial<Record<DayState, string>> = { 'past-done': '✓', 'past-missed': '✗', beyond: '·' };

/** The grid's header (today, real time), the month's line with its arrows, the weekday row and the 42 days. */
export function calendarList(app: App): string {
  const g = app.game;
  if (!g.player.guild.founded) return '<div class="gnone">Fonde ta guilde pour planifier des raids : ses membres en ligne y prennent les places.</div>';
  if (g.clock === 0) return '<div class="gnone">L’heure réelle n’est pas connue.</div>';
  const { now, tz, day, month } = view(app);
  const events = g.player.calendar.events;
  const today = dayKey(now, tz);
  const cells = monthGrid(month.y, month.m)
    .flat()
    .map((c) => {
      const st = dayState(events, c.key, now, tz);
      const ev = cellOf(events, c.key);
      const raid = ev ? g.content.raids.find((r) => r.id === ev.raidId) : undefined;
      const cls = ['calc', st, c.inMonth ? '' : 'out', c.key === today ? 'today' : '', c.key === day ? 'sel' : ''].filter(Boolean).join(' ');
      const mark = MARK[st] ?? '';
      const label = `${dayTitle(c.key)} ${c.y}${raid ? ` : ${raid.name}` : ''}`;
      return (
        `<button class="${cls}" data-calday="${c.key}" title="${esc(label)}"${c.key === today ? ' aria-current="date"' : ''}>` +
        `<i class="cd">${c.d}</i>${raid ? `<b class="ci">${esc(initials(raid.name))}</b>` : ''}${mark ? `<s class="cm">${mark}</s>` : ''}</button>`
      );
    })
    .join('');
  return (
    `<div class="rline caltoday">Aujourd’hui : ${esc(dayTitle(today))} · ${hourText(now, tz)} ${REAL}</div>` +
    `<div class="calmonth"><button class="btn" data-calmonth="-1" aria-label="Mois précédent">‹</button><b>${monthTitle(month.y, month.m)}</b><button class="btn" data-calmonth="1" aria-label="Mois suivant">›</button></div>` +
    `<div class="calweek">${WEEKDAYS.map((d) => `<span>${d}</span>`).join('')}</div><div class="calgrid">${cells}</div>`
  );
}

/** The loot rule and the standings' button, the last line of every state. */
const foot = (app: App): string => `<div class="calfoot">${lootRuleSelect(app)}<button class="btn" data-caldkp>Points DKP</button></div>`;

/** The pane of an event: its raid, its state, who signed up, the lock and the door, and « Lancer le raid » during its window. */
function eventPane(app: App, ev: CalendarEvent, st: DayState): string {
  const g = app.game;
  const raid = g.content.raids.find((r) => r.id === ev.raidId);
  if (!raid) return `<div class="rline">${esc(ev.raidId)}</div>`;
  const now = g.clock;
  const end = ev.at + CONFIG.calendar.windowMs;
  const head = `<div class="rhead"><b>${esc(dateLine(ev.at, ev.tz))} ${REAL}</b></div><div class="rline"><b>${esc(raid.name)}</b> · ${raid.size} joueurs · ${foughtBosses(raid)} boss</div>`;
  if (st === 'past-missed' || st === 'past-done') {
    return `${head}<div class="rline ${st === 'past-done' ? 'calok' : 'calko'}">${st === 'past-done' ? 'Fait : raid lancé pendant l’événement.' : 'Manqué : le raid n’a pas été lancé.'}</div>${foot(app)}`;
  }
  const night = st === 'night';
  const n = signCount(g, ev);
  const state = night ? (now < ev.at ? `Commence dans ${countdown(ev.at, now).slice(5)}` : `En cours jusqu’à ${hourText(end, ev.tz)}`) : countdown(ev.at, now);
  const signs = `<div class="rline">Inscrits : <b>${night ? '' : '≈ '}${n}/${raid.size}</b></div>`;
  const why = night ? raidBlock(g, raid, thisWeek()) : null;
  const go = night
    ? `<div class="rgo"><button class="btn red" data-raidgo="${esc(raid.id)}"${why ? ` disabled title="${esc(why)}"` : ''}>Lancer le raid</button>${why ? `<span class="rwhy">${esc(why)}</span>` : ''}</div>`
    : '';
  return (
    `${head}<div class="rline">${state}</div>${signs}` +
    (night ? readinessLines(g, raid) : '') +
    `<div class="rline">${lockLine(g, raid, ev.weekId)}</div>${doorLines(g, raid)}` +
    `<div class="rline">Chaque semaine : ${ev.repeat ? 'oui' : 'non'}</div>${go}${foot(app)}`
  );
}

/** The picked day's pane. */
export function calendarPane(app: App): string {
  const g = app.game;
  if (!g.player.guild.founded) return '<div class="pgrey">Fonde ta guilde pour lancer des raids.</div>';
  if (g.clock === 0) return '';
  const { now, tz, day } = view(app);
  const events = g.player.calendar.events;
  const st = dayState(events, day, now, tz);
  const ev = cellOf(events, day);
  let body: string;
  if (ev && st !== 'free') body = eventPane(app, ev, st);
  else {
    const note = st === 'beyond' ? `On planifie jusqu’à ${CONFIG.calendar.aheadDays / 7} semaines à l’avance.` : st === 'past' ? 'Ce jour est passé.' : '';
    body =
      `<div class="rhead"><b>${esc(dayTitle(day))}</b></div><div class="rline">Aucun événement ce jour.</div>` +
      (note ? `<div class="rline">${note}</div>` : `<div class="rgo"><button class="btn" data-calplan="${day}">Planifier un événement</button></div>`) +
      foot(app);
  }
  return `<div class="rpanel calpane">${body}</div>`;
}
