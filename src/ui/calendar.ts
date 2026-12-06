import { art } from '../assets/index.ts';
import { foughtBosses } from '../sim/draws.ts';
import { draftEvent, expectedSignups, hourText, planBlock, signCount } from '../sim/calendar.ts';
import { CONFIG } from '../sim/config.ts';
import { raidBlock } from '../sim/raid.ts';
import type { CalendarEvent } from '../sim/types.ts';
import { cbx, esc } from './kit.ts';
import { cellOf, countdown, dateLine, dayKey, dayState, dayTitle, defaultDay, formAt, hours, initials, monthGrid, monthTitle, type DayState } from './calendar-model.ts';
import { doorLines, dkpPane, lockLine, lootRuleSelect, readinessLines, thisWeek } from './raid.ts';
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
    .map((c, i) => {
      const st = dayState(events, c.key, now, tz);
      const ev = cellOf(events, c.key);
      const raid = ev ? g.content.raids.find((r) => r.id === ev.raidId) : undefined;
      // The parchment's tile (the client varies its four from day to day), and a raid night's picture over it.
      const cls = ['calc', `t${i % 4}`, st, c.inMonth ? '' : 'out', c.key === today ? 'today' : '', c.key === day ? 'sel' : '', raid ? 'ev' : ''].filter(Boolean).join(' ');
      const pic = raid ? ` style="--calraid:url(&quot;${art(`cal:raid:${raid.id.split(':')[1]}`).url}&quot;)"` : '';
      const mark = MARK[st] ?? '';
      const label = `${dayTitle(c.key)} ${c.y}${raid ? ` : ${raid.name}` : ''}`;
      return (
        `<button class="${cls}" data-calday="${c.key}" title="${esc(label)}"${pic}${c.key === today ? ' aria-current="date"' : ''}>` +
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

/** The action rows and the foot, pinned to the pane's bottom edge (sticky in its scroll part): only the lines above them scroll. */
const pin = (html: string): string => `<div class="calpin">${html}</div>`;

/** The pane of an event: its raid, its state, who signed up, the lock and the door, and « Lancer le raid » during its window. */
function eventPane(app: App, ev: CalendarEvent, st: DayState): string {
  const g = app.game;
  const raid = g.content.raids.find((r) => r.id === ev.raidId);
  if (!raid) return `<div class="rline">${esc(ev.raidId)}</div>`;
  const now = g.clock;
  const end = ev.at + CONFIG.calendar.windowMs;
  const head = `<div class="rhead"><b>${esc(dateLine(ev.at, ev.tz))} ${REAL}</b></div><div class="rline"><b>${esc(raid.name)}</b> · ${raid.size} joueurs · ${foughtBosses(raid)} boss</div>`;
  if (st === 'past-missed' || st === 'past-done') {
    return `${head}<div class="rline ${st === 'past-done' ? 'calok' : 'calko'}">${st === 'past-done' ? 'Fait : raid lancé pendant l’événement.' : 'Manqué : le raid n’a pas été lancé.'}</div>${pin(foot(app))}`;
  }
  const night = st === 'night';
  const n = signCount(g, ev);
  const state = night ? (now < ev.at ? `Commence dans ${countdown(ev.at, now).slice(5)}` : `En cours jusqu’à ${hourText(end, ev.tz)}`) : countdown(ev.at, now);
  const signs = `<div class="rline">Inscrits : <b>${night ? '' : '≈ '}${n}/${raid.size}</b></div>`;
  const why = night ? raidBlock(g, raid, thisWeek()) : null;
  const go = night
    ? `<div class="rgo"><button class="btn red" data-raidgo="${esc(raid.id)}"${why ? ` disabled title="${esc(why)}"` : ''}>Lancer le raid</button>${why ? `<span class="rwhy">${esc(why)}</span>` : ''}</div>`
    : '';
  const cancel = `<div class="rgo"><button class="btn" data-calcancel="${ev.id}">Annuler</button></div>`;
  return (
    `${head}<div class="rline">${state}</div>${signs}` +
    (night ? readinessLines(g, raid) : '') +
    `<div class="rline">${lockLine(g, raid, ev.weekId)}</div>${doorLines(g, raid)}` +
    `<div class="rline">Chaque semaine : ${ev.repeat ? 'oui' : 'non'}</div>${pin(`${go}${cancel}${foot(app)}`)}`
  );
}

/** The creation form's three values, the raid defaulting to the content's first. */
export function calForm(app: App): { raid: string; hour: string; repeat: boolean } {
  const f = app.ui.calForm;
  if (!app.game.content.raids.some((r) => r.id === f.raid)) f.raid = app.game.content.raids[0]?.id ?? '';
  return f;
}

/** The draft the form describes for the picked day (the one function the real event is built by). */
function formDraft(app: App, day: string): CalendarEvent {
  const f = calForm(app);
  const { at, tz } = formAt(day, f.hour);
  return draftEvent(app.game, { kind: 'raid', raidId: f.raid }, at, tz, f.repeat);
}

/** What « Planifier » sends: the form's raid, instant, zone and repeat for the picked day (the only place the tab reads the machine's zone, with `tzAt`). */
export const formPlan = (app: App): { raidId: string; at: number; tz: number; repeat: boolean } => {
  const d = formDraft(app, view(app).day);
  return { raidId: d.raidId, at: d.at, tz: d.tz, repeat: !!d.repeat };
};

/** The creation form: raid, hour, weekly repeat, the sign-ups the event would get now, the refusal in red when there is one. */
function formPane(app: App, day: string): string {
  const g = app.game;
  const f = calForm(app);
  const draft = formDraft(app, day);
  const raid = g.content.raids.find((r) => r.id === f.raid);
  const why = planBlock(g, draft);
  const raids = g.content.raids.map((r) => `<option value="${esc(r.id)}"${r.id === f.raid ? ' selected' : ''}>${esc(r.name)}</option>`).join('');
  const hs = hours().map((h) => `<option value="${h}"${h === f.hour ? ' selected' : ''}>${h}</option>`).join('');
  return (
    `<div class="rhead"><b>${esc(dayTitle(day))} · nouvel événement ${REAL}</b></div>` +
    (raid ? `<div class="rline">Inscrits attendus : <b>≈ ${expectedSignups(g, draft)}/${raid.size}</b></div>` : '') +
    `<div class="rline">Type : Raid</div>` +
    `<div class="rline"><label>Raid : <select class="sel" id="calraid">${raids}</select></label></div>` +
    `<div class="rline"><label>Heure : <select class="sel" id="calhour">${hs}</select></label></div>` +
    `<div class="rline dr" id="calrep" data-calrep role="checkbox" aria-checked="${f.repeat}">${cbx(f.repeat)}<span>Répéter chaque semaine</span></div>` +
    (raid ? `<div class="rline">${lockLine(g, raid, draft.weekId)}</div>` : '') +
    (why ? `<div class="rwhy" role="alert">${esc(why)}</div>` : '') +
    pin(
      `<div class="rgo"><button class="btn red" data-calgo${why ? ' disabled' : ''}>Planifier</button><button class="btn" data-calback>Retour</button></div>` +
        foot(app),
    )
  );
}

/** The picked day's pane. */
export function calendarPane(app: App): string {
  const g = app.game;
  if (!g.player.guild.founded) return '<div class="pgrey">Fonde ta guilde pour lancer des raids.</div>';
  if (g.clock === 0) return '';
  const { now, tz, day } = view(app);
  if (app.ui.calView === 'dkp') return `<div class="rpanel calpane">${pin('<div class="rgo"><button class="btn" data-calback>Retour</button></div>')}${dkpPane(app)}</div>`;
  if (app.ui.calView === 'form' && dayState(g.player.calendar.events, day, now, tz) === 'free') return `<div class="rpanel calpane">${formPane(app, day)}</div>`;
  const events = g.player.calendar.events;
  const st = dayState(events, day, now, tz);
  const ev = cellOf(events, day);
  let body: string;
  if (ev && st !== 'free') body = eventPane(app, ev, st);
  else {
    const note = st === 'beyond' ? `On planifie jusqu’à ${CONFIG.calendar.aheadDays / 7} semaines à l’avance.` : st === 'past' ? 'Ce jour est passé.' : '';
    body =
      `<div class="rhead"><b>${esc(dayTitle(day))}</b></div><div class="rline">Aucun événement ce jour.</div>` +
      pin((note ? `<div class="rline">${note}</div>` : `<div class="rgo"><button class="btn" data-calplan="${day}">Planifier un événement</button></div>`) + foot(app));
  }
  return `<div class="rpanel calpane">${body}</div>`;
}
