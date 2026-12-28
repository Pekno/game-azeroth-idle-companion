import { pl, tr } from '../i18n/index.ts';
import { art } from '../assets/index.ts';
import { foughtBosses } from '../sim/draws.ts';
import { bracketFor } from '../sim/bg/roster.ts';
import { RULES } from '../sim/bg/rules.ts';
import { draftEvent, eventName, expectedSignups, hourText, planBlock, signCount } from '../sim/calendar.ts';
import { CONFIG } from '../sim/config.ts';
import { raidBlock } from '../sim/raid.ts';
import { money } from '../sim/text.ts';
import type { BattlegroundDef } from '../content/types.ts';
import type { CalendarEvent } from '../sim/types.ts';
import { cbx, esc } from './kit.ts';
import { dropdown, type DdOption } from './dropdown.ts';
import { cameRows, cellMark, cellOf, countdown, dateLine, dayKey, dayState, dayTitle, defaultDay, formAt, hours, initials, missReason, monthGrid, monthTitle, nightReportLines, raidMissReason, raidReportLines, thousands, type DayState } from './calendar-model.ts';
import { doorLines, dkpPane, lockLine, lootRuleSelect, readinessLines, thisWeek } from './raid.ts';
import type { App } from './types.ts';

/*
 * The guild window's « Calendrier » tab: a month grid (the list) and the picked day's pane. Everything shown is in the machine's
 * real time (the sim's `clock`, which the UI's `clock` command keeps), said so wherever an hour appears.
 */

const WEEKDAYS = [tr('Lu'), tr('Ma'), tr('Me'), tr('Je'), tr('Ve'), tr('Sa'), tr('Di')];
const REAL = tr('(heure réelle)');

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

const bgDef = (g: App['game'], id: string | undefined): BattlegroundDef | undefined => g.content.pvp?.battlegrounds.find((b) => b.id === id);

/** The battlegrounds a night can be planned in (the ones the sim has rules for). */
const playable = (g: App['game']): BattlegroundDef[] => (g.content.pvp?.battlegrounds ?? []).filter((b) => RULES[b.id]);

/** The grid's header (today, real time), the month's line with its arrows, the weekday row and the 42 days. */
export function calendarList(app: App): string {
  const g = app.game;
  if (!g.player.guild.founded) return '<div class="gnone">' + tr('Fonde ta guilde pour planifier des raids : ses membres en ligne y prennent les places.') + '</div>';
  if (g.clock === 0) return '<div class="gnone">' + tr('L’heure réelle n’est pas connue.') + '</div>';
  const { now, tz, day, month } = view(app);
  const events = g.player.calendar.events;
  const today = dayKey(now, tz);
  const cells = monthGrid(month.y, month.m)
    .flat()
    .map((c, i) => {
      const st = dayState(events, c.key, now, tz);
      const ev = cellOf(events, c.key);
      const raid = ev?.kind === 'raid' ? g.content.raids.find((r) => r.id === ev.raidId) : undefined;
      const bg = ev?.kind === 'bg' ? bgDef(g, ev.bg) : undefined;
      const name = raid?.name ?? bg?.name;
      const { mark } = cellMark(ev, st, now);
      // The parchment's tile (the client varies its four from day to day), and the event's picture over it: a raid's, or the battleground's own map.
      const cls = ['calc', `t${i % 4}`, st, c.inMonth ? '' : 'out', c.key === today ? 'today' : '', c.key === day ? 'sel' : '', name ? 'ev' : ''].filter(Boolean).join(' ');
      const picId = raid ? `cal:raid:${raid.id.split(':')[1]}` : bg ? `zoneMap:${bg.area}` : '';
      const pic = picId ? ` style="--calraid:url(&quot;${art(picId).url}&quot;)"` : '';
      const label = `${dayTitle(c.key)} ${c.y}${name ? ` : ${name}` : ''}`;
      return (
        `<button class="${cls}" data-calday="${c.key}" title="${esc(label)}"${pic}${c.key === today ? ' aria-current="date"' : ''}>` +
        `<i class="cd">${c.d}</i>${name ? `<b class="ci">${esc(initials(name))}</b>` : ''}${mark ? `<s class="cm">${mark}</s>` : ''}</button>`
      );
    })
    .join('');
  return (
    `<div class="rline caltoday">${tr`Aujourd’hui : ${esc(dayTitle(today))} · ${hourText(now, tz)} ${REAL}`}</div>` +
    `<div class="calmonth"><button class="btn" data-calmonth="-1" aria-label="${tr`Mois précédent`}">‹</button><b>${monthTitle(month.y, month.m)}</b><button class="btn" data-calmonth="1" aria-label="${tr`Mois suivant`}">›</button></div>` +
    `<div class="calweek">${WEEKDAYS.map((d) => `<span>${d}</span>`).join('')}</div><div class="calgrid">${cells}</div>`
  );
}

/** The loot rule and the standings' button, the last line of every state. */
const foot = (app: App): string => `<div class="calfoot">${lootRuleSelect(app)}<button class="btn" data-caldkp>${tr`Points DKP`}</button></div>`;

/** The action rows and the foot, pinned to the pane's bottom edge (sticky in its scroll part): only the lines above them scroll. */
const pin = (html: string): string => `<div class="calpin">${html}</div>`;

/** The pane of a battleground night: before its window, in it (the count online, the score, « Arrêter la soirée »), and the report once it passed. */
function bgPane(app: App, ev: CalendarEvent, st: DayState): string {
  const g = app.game;
  const def = bgDef(g, ev.bg);
  const now = g.clock;
  const end = ev.at + CONFIG.calendar.windowMs;
  const name = eventName(g, ev);
  const head = `<div class="rhead"><b>${tr`Soirée JcJ · ${esc(name)}`}</b></div><div class="rline">${esc(hourText(ev.at, ev.tz))} – ${esc(hourText(end, ev.tz))} ${REAL}</div>`;
  if (st === 'past-done') {
    const r = ev.result;
    if (!r) return `${head}<div class="rline calok">${tr`Soirée jouée.`}</div>${pin(foot(app))}`;
    const lines = nightReportLines(r, { heroName: g.player.name, bg: ev.bg }).map((l) => `<div class="rline${l === tr('Jouée en ton absence') ? ' calok' : ''}">${esc(l)}</div>`).join('');
    const rows = cameRows(r, ev.bg);
    const came = `<div class="rline"><b>${tr`Présents (${rows.length})`}</b></div><div class="calcame">${rows.map((x) => `<div>${esc(x)}</div>`).join('')}</div>`;
    return `${head}${lines}${came}${pin(foot(app))}`;
  }
  if (st === 'past-missed') return `${head}<div class="rline calko">${tr`Manquée : ${esc(missReason(ev.result, def?.minLevel ?? 0))}.`}</div>${pin(foot(app))}`;
  const night = st === 'night';
  const n = signCount(g, ev);
  const max = def?.maxPlayers ?? 0;
  if (night && now >= ev.at) {
    const r = ev.result;
    const online = g.night?.id === ev.id ? g.night.names.size : Math.max(0, n - 1);
    const lines = r?.stopped
      ? '<div class="rline">' + tr('Soirée arrêtée.') + '</div>'
      : `<div class="rline">${tr`${online} inscrit${pl(online)} en ligne · fin ${esc(hourText(end, ev.tz))}`}</div>`;
    const score = r ? `<div class="rline">${tr`Matchs : ${r.matches} · Victoires : ${r.wins}`}</div><div class="rline">${tr`Honneur : ${thousands(r.honor)}`}</div>` : '';
    const stop = r?.stopped ? '' : `<div class="rgo"><button class="btn red" data-nightstop>${tr`Arrêter la soirée`}</button></div>`;
    return `${head}${lines}${score}${pin(`${stop}${foot(app)}`)}`;
  }
  const cancel = `<div class="rgo"><button class="btn" data-calcancel="${ev.id}">${tr`Annuler`}</button></div>`;
  return (
    `${head}<div class="rline">${night ? tr`Commence dans ${countdown(ev.at, now).slice(5)}` : countdown(ev.at, now)}</div>` +
    `<div class="rline">${tr`Inscrits :`} <b>${night ? '' : '≈ '}${n}/${max}</b></div>` +
    '<div class="rline">' + tr('Les matchs s’enchaînent tout seuls, même en ton absence.') + '</div>' +
    `<div class="rline">${tr`Chaque semaine : ${ev.repeat ? tr('oui') : tr('non')}`}</div>${pin(`${cancel}${foot(app)}`)}`
  );
}

/** The pane of an event: its raid, its state, who signed up, the lock and the door, and « Lancer le raid » during its window. */
function eventPane(app: App, ev: CalendarEvent, st: DayState): string {
  if (ev.kind === 'bg') return bgPane(app, ev, st);
  const g = app.game;
  const raid = g.content.raids.find((r) => r.id === ev.raidId);
  if (!raid) return `<div class="rline">${esc(ev.raidId)}</div>`;
  const now = g.clock;
  const end = ev.at + CONFIG.calendar.windowMs;
  const head = `<div class="rhead"><b>${esc(dateLine(ev.at, ev.tz))} ${REAL}</b></div><div class="rline"><b>${esc(raid.name)}</b> ${tr`· ${raid.size} joueurs · ${foughtBosses(raid)} boss`}</div>`;
  if (st === 'past-done') {
    const r = ev.result;
    if (!r?.raid) return `${head}<div class="rline calok">${tr`Fait : raid lancé pendant l’événement.`}</div>${pin(foot(app))}`;
    const lines = raidReportLines(r, { repair: money(r.raid.repair) }).map((l) => `<div class="rline${l === tr('Jouée en ton absence') ? ' calok' : ''}">${esc(l)}</div>`).join('');
    const came = `<div class="rline"><b>${tr`Présents (${r.raid.came.length})`}</b></div><div class="calcame">${r.raid.came.map((x) => `<div>${esc(x)}</div>`).join('')}</div>`;
    const strangers = `<div class="rline">${tr`Inconnus : ${r.raid.strangers}`}</div>`;
    return `${head}${lines}${came}${strangers}${pin(foot(app))}`;
  }
  if (st === 'past-missed') return `${head}<div class="rline calko">${tr`Manquée : ${esc(raidMissReason(ev.result?.block))}.`}</div>${pin(foot(app))}`;
  const night = st === 'night';
  const n = signCount(g, ev);
  const state = night ? (now < ev.at ? tr`Commence dans ${countdown(ev.at, now).slice(5)}` : tr`En cours jusqu’à ${hourText(end, ev.tz)}`) : countdown(ev.at, now);
  const signs = `<div class="rline">${tr`Inscrits :`} <b>${night ? '' : '≈ '}${n}/${raid.size}</b></div>`;
  const why = night ? raidBlock(g, raid, thisWeek()) : null;
  const go = night
    ? `<div class="rgo"><button class="btn red" data-raidgo="${esc(raid.id)}"${why ? ` disabled title="${esc(why)}"` : ''}>${tr`Lancer le raid`}</button>${why ? `<span class="rwhy">${esc(why)}</span>` : ''}</div>`
    : '';
  const cancel = `<div class="rgo"><button class="btn" data-calcancel="${ev.id}">${tr`Annuler`}</button></div>`;
  return (
    `${head}<div class="rline">${state}</div>${signs}` +
    (night ? readinessLines(g, raid) : '<div class="rline">' + tr('En ton absence, le raid se joue tout seul : verrou, usure et butin comme en direct.') + '</div>') +
    `<div class="rline">${lockLine(g, raid, ev.weekId)}</div>${doorLines(g, raid)}` +
    `<div class="rline">${tr`Chaque semaine : ${ev.repeat ? tr('oui') : tr('non')}`}</div>${pin(`${go}${cancel}${foot(app)}`)}`
  );
}

/** The creation form's values: the kind, the raid or the battleground (each defaulting to the content's first), the hour, the repeat. */
export function calForm(app: App): { kind: 'raid' | 'bg'; raid: string; bg: string; hour: string; repeat: boolean } {
  const f = app.ui.calForm;
  if (!app.game.content.raids.some((r) => r.id === f.raid)) f.raid = app.game.content.raids[0]?.id ?? '';
  if (!playable(app.game).some((b) => b.id === f.bg)) f.bg = playable(app.game)[0]?.id ?? '';
  if (f.kind === 'bg' && !f.bg) f.kind = 'raid';
  return f;
}

/** The draft the form describes for the picked day (the one function the real event is built by). */
function formDraft(app: App, day: string): CalendarEvent {
  const f = calForm(app);
  const { at, tz } = formAt(day, f.hour);
  return draftEvent(app.game, f.kind === 'bg' ? { kind: 'bg', bg: f.bg } : { kind: 'raid', raidId: f.raid }, at, tz, f.repeat);
}

/** What « Planifier » sends: the form's kind, raid or battleground, instant, zone and repeat for the picked day (the only place the tab reads the machine's zone, with `tzAt`). */
export const formPlan = (app: App): { kind: 'raid' | 'bg'; raidId?: string; bg?: string; at: number; tz: number; repeat: boolean } => {
  const d = formDraft(app, view(app).day);
  return { kind: d.kind, ...(d.kind === 'bg' ? { bg: d.bg } : { raidId: d.raidId }), at: d.at, tz: d.tz, repeat: !!d.repeat };
};

/** The creation form: type, raid or place, hour, weekly repeat, the sign-ups the event would get now, the refusal in red when there is one. */
function formPane(app: App, day: string): string {
  const g = app.game;
  const f = calForm(app);
  const draft = formDraft(app, day);
  const raid = f.kind === 'raid' ? g.content.raids.find((r) => r.id === f.raid) : undefined;
  const def = f.kind === 'bg' ? bgDef(g, f.bg) : undefined;
  const why = planBlock(g, draft);
  const raids: DdOption[] = g.content.raids.map((r) => ({ value: r.id, label: r.name }));
  const bgs: DdOption[] = playable(g).map((b) => ({ value: b.id, label: b.name }));
  const hs: DdOption[] = hours().map((h) => ({ value: h, label: h }));
  const kinds: DdOption[] = [{ value: 'raid', label: tr('Raid') }, ...(playable(g).length ? [{ value: 'bg', label: tr('Soirée JcJ') }] : [])];
  const size = raid?.size ?? def?.maxPlayers;
  const { lo, hi } = bracketFor(def, g.player.level);
  return (
    `<div class="rhead"><b>${tr`${esc(dayTitle(day))} · nouvel événement ${REAL}`}</b></div>` +
    (size ? `<div class="rline">${tr`Inscrits attendus :`} <b>≈ ${expectedSignups(g, draft)}/${size}</b></div>` : '') +
    '<div class="rline">' + tr('Budget commun : chaque membre partage ses soirées de la semaine entre raids et JcJ.') + '</div>' +
    `<div class="rline"><label>${tr`Type : ${dropdown({ id: 'calkind', options: kinds, value: f.kind, ariaLabel: tr('Type') })}`}</label></div>` +
    (f.kind === 'bg'
      ? `<div class="rline"><label>${tr`Lieu : ${dropdown({ id: 'calbg', options: bgs, value: f.bg, ariaLabel: tr('Lieu') })}`}</label></div>`
      : `<div class="rline"><label>${tr`Raid : ${dropdown({ id: 'calraid', options: raids, value: f.raid, ariaLabel: tr('Raid') })}`}</label></div>`) +
    `<div class="rline"><label>${tr`Heure : ${dropdown({ id: 'calhour', options: hs, value: f.hour, ariaLabel: tr('Heure') })}`}</label></div>` +
    `<div class="rline dr" id="calrep" data-calrep role="checkbox" aria-checked="${f.repeat}">${cbx(f.repeat)}<span>${tr`Répéter chaque semaine`}</span></div>` +
    (raid ? `<div class="rline">${lockLine(g, raid, draft.weekId)}</div>` : '') +
    (def ? `<div class="rline">${tr`Ta tranche : niveaux ${lo}-${hi}`}</div>` : '') +
    (why ? `<div class="rwhy" role="alert">${esc(why)}</div>` : '') +
    pin(
      `<div class="rgo"><button class="btn red" data-calgo${why ? ' disabled' : ''}>${tr`Planifier`}</button><button class="btn" data-calback>${tr`Retour`}</button></div>` +
        foot(app),
    )
  );
}

/** The picked day's pane. */
export function calendarPane(app: App): string {
  const g = app.game;
  if (!g.player.guild.founded) return '<div class="pgrey">' + tr('Fonde ta guilde pour lancer des raids.') + '</div>';
  if (g.clock === 0) return '';
  const { now, tz, day } = view(app);
  if (app.ui.calView === 'dkp') return `<div class="rpanel calpane">${pin('<div class="rgo"><button class="btn" data-calback>' + tr('Retour') + '</button></div>')}${dkpPane(app)}</div>`;
  if (app.ui.calView === 'form' && dayState(g.player.calendar.events, day, now, tz) === 'free') return `<div class="rpanel calpane">${formPane(app, day)}</div>`;
  const events = g.player.calendar.events;
  const st = dayState(events, day, now, tz);
  const ev = cellOf(events, day);
  let body: string;
  if (ev && st !== 'free') body = eventPane(app, ev, st);
  else {
    const note = st === 'beyond' ? tr`On planifie jusqu’à ${CONFIG.calendar.aheadDays / 7} semaines à l’avance.` : st === 'past' ? tr('Ce jour est passé.') : '';
    body =
      `<div class="rhead"><b>${esc(dayTitle(day))}</b></div><div class="rline">${tr`Aucun événement ce jour.`}</div>` +
      pin((note ? `<div class="rline">${note}</div>` : `<div class="rgo"><button class="btn" data-calplan="${day}">${tr`Planifier un événement`}</button></div>`) + foot(app));
  }
  return `<div class="rpanel calpane">${body}</div>`;
}
