import { lang, pl, tr } from '../i18n/index.ts';
import { CONFIG } from '../sim/config.ts';
import { nightTops } from '../sim/bg/night.ts';
import { RULES } from '../sim/bg/rules.ts';
import { dateText, hourText } from '../sim/calendar.ts';
import type { CalendarEvent, NightResult, RaidNight } from '../sim/types.ts';

/*
 * The calendar tab's model (pure, no DOM, like spellbook-model.ts): the month's grid, a day's key and state, the lines of dates.
 * « Now » is always the game's `clock` (the wall time the UI's `clock` command carried), never `Date.now()`, so a test steers it.
 */

const DAY = 86_400_000;
const C = CONFIG.calendar;

/** One day of the grid. `key` is the local date, « 2026-12-02 »; `m` is 0-based. */
export interface DayCell {
  key: string;
  y: number;
  m: number;
  d: number;
  /** Belongs to the month shown (false: a neighbour's day filling the row). */
  inMonth: boolean;
}

export type DayState = 'event' | 'night' | 'past-missed' | 'past-done' | 'free' | 'past' | 'beyond';

const two = (n: number): string => String(n).padStart(2, '0');
const keyOf = (y: number, m: number, d: number): string => `${y}-${two(m + 1)}-${two(d)}`;

/** The local date of an instant, « 2026-12-02 », in the zone `tz` minutes east of UTC. */
export function dayKey(ms: number, tz: number): string {
  const d = new Date(ms + tz * 60_000);
  return keyOf(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** A key's own day number (days since 1970-01-01 of that date), for comparing days. */
export function dayIndex(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY);
}

/** The key of a day number. */
export const keyOfIndex = (i: number): string => dayKey(i * DAY, 0);

/** The month's grid: 6 rows of 7 days, Monday first, the neighbours' days filling the first and last rows. `month` is 0-based. */
export function monthGrid(year: number, month: number): DayCell[][] {
  const first = Date.UTC(year, month, 1);
  const lead = (new Date(first).getUTCDay() + 6) % 7;
  const rows: DayCell[][] = [];
  for (let r = 0; r < 6; r++) {
    const row: DayCell[] = [];
    for (let c = 0; c < 7; c++) {
      const d = new Date(first + (r * 7 + c - lead) * DAY);
      row.push({ key: dayKey(d.getTime(), 0), y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), inMonth: d.getUTCMonth() === month });
    }
    rows.push(row);
  }
  return rows;
}

/** The event of a local day (one a day), if any. */
export const cellOf = (events: readonly CalendarEvent[], key: string): CalendarEvent | undefined => events.find((e) => dayKey(e.at, e.tz) === key);

/** The capitals of a raid's name: « Molten Core » → « MC ». */
export const initials = (name: string): string => name.replace(/[^A-Z]/g, '');

/** How the day reads: an event (before, in or after its window), or a free, past or too far day. `tz` is the zone of « today ». */
export function dayState(events: readonly CalendarEvent[], key: string, now: number, tz: number): DayState {
  const ev = cellOf(events, key);
  if (ev) {
    if (ev.missed) return 'past-missed';
    if (ev.done) return 'past-done';
    return now >= ev.at - C.leadMs && now < ev.at + C.windowMs ? 'night' : 'event';
  }
  const today = dayIndex(dayKey(now, tz));
  const i = dayIndex(key);
  if (i < today) return 'past';
  return i > today + C.aheadDays ? 'beyond' : 'free';
}

/** « mer. 2 déc. · 21:00 », in the zone the event was planned in. */
export const dateLine = (ms: number, tz: number): string => `${dateText(ms, tz)} · ${hourText(ms, tz)}`;

/** « Dans 2 j 3 h », « Dans 5 h 10 », « Dans 25 min »: the time left before `ms`. */
export const countdown = (ms: number, now: number): string => tr`Dans ${timeLeft(ms, now)}`;

/** « 2 j 3 h », « 5 h 10 », « 25 min ». */
export function timeLeft(ms: number, now: number): string {
  const min = Math.max(0, Math.ceil((ms - now) / 60_000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  if (d > 0) return h ? tr`${d} j ${h} h` : tr`${d} j`;
  if (h > 0) return tr`${h} h${min % 60 ? ` ${two(min % 60)}` : ''}`;
  return tr`${min} min`;
}

/** The day the tab opens on: today when it has an event, else the next one still to come, else today. */
export function defaultDay(events: readonly CalendarEvent[], now: number, tz: number): string {
  const today = dayKey(now, tz);
  if (cellOf(events, today)) return today;
  const next = events.find((e) => !e.done && !e.missed && e.at + C.windowMs > now);
  return next ? dayKey(next.at, next.tz) : today;
}

/** A day key's French title for the pane: « Jeu. 3 déc. » (the date of noon UTC, whatever the zone). */
export function dayTitle(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = dateText(Date.UTC(y, m - 1, d, 12), 0);
  return t[0].toUpperCase() + t.slice(1);
}

const MONTHS = [tr('Janvier'), tr('Février'), tr('Mars'), tr('Avril'), tr('Mai'), tr('Juin'), tr('Juillet'), tr('Août'), tr('Septembre'), tr('Octobre'), tr('Novembre'), tr('Décembre')];
export const monthTitle = (y: number, m: number): string => `${MONTHS[m]} ${y}`;

/** The form's hours: every half hour of the day, « 00:00 » to « 23:30 ». */
export const hours = (): string[] => Array.from({ length: 48 }, (_, i) => `${two(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`);

/** The local instant of a day key at « hh:mm » in the machine's zone, with that zone's offset at that instant (minutes east of UTC). */
export function formAt(day: string, hhmm: string): { at: number; tz: number } {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const at = new Date(y, m - 1, d, hh, mm).getTime();
  return { at, tz: -new Date(at).getTimezoneOffset() };
}

/** A whole number with a no-break space between the thousands: « 1 840 ». */
export const thousands = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, lang() === 'fr' ? '\u00a0' : ',');

const plural = (n: number, one: string, many: string): string => `${n} ${pl(n) ? many : one}`;

/**
 * What a night's second count is called (the head, one, many): the battleground's two counters added up, bases assaulted and defended
 * at Arathi Basin, flags captured and returned where the rules count captures (Warsong Gulch).
 */
export const nightFeatWords = (bg?: string): readonly [string, string, string] =>
  RULES[bg ?? '']?.feats[0] === 'captures' ? [tr('Drapeaux'), tr('drapeau'), tr('drapeaux')] : [tr('Bases'), 'base', 'bases'];

/**
 * The lines of a played night's report (plain text, French): « Jouée en ton absence » only when the catch-up played it, the matches
 * and their wins, honor and honorable kills, Marks, renown, then the two tops (« — » when nobody scored).
 */
export function nightReportLines(result: NightResult, opts: { heroName: string; bg?: string }): string[] {
  const tops = nightTops(result, opts.heroName);
  const top = (t: { name: string; n: number } | null): string => (t ? `${t.name} (${thousands(t.n)})` : '—');
  const lost = result.matches - result.wins;
  return [
    ...(result.away ? [tr('Jouée en ton absence')] : []),
    tr`Matchs : ${result.matches} · ${plural(result.wins, tr('victoire'), tr('victoires'))}, ${plural(lost, tr('défaite'), tr('défaites'))}`,
    tr`Honneur : ${thousands(result.honor)} · Victoires honorables : ${thousands(result.hks)}`,
    tr`Marques : ${thousands(result.marks)}`,
    tr`Renommée : ${result.renown > 0 ? '+' : ''}${thousands(result.renown)}`,
    tr`Coups fatals : ${top(tops.kills)}`,
    tr`${nightFeatWords(opts.bg)[0]} : ${top(tops.bases)}`,
  ];
}

/** The « Présents » list: one row a member who came, « Ysolde · 21 coups fatals · 4 bases ». */
export const cameRows = (result: NightResult, bg?: string): string[] => {
  const [, one, many] = nightFeatWords(bg);
  return result.came.map((c) => `${c.name} · ${plural(c.kills, tr('coup fatal'), tr('coups fatals'))} · ${plural(c.bases, one, many)}`);
};

/** Why a battleground night that passed has no match (one reason, lower case, after « Manquée : »). `minLevel` is the battleground's. */
export function missReason(result: NightResult | undefined, minLevel: number): string {
  if (result?.stopped) return tr('tu as arrêté la soirée');
  switch (result?.block) {
    case 'level':
      return tr`niveau ${minLevel} requis`;
    case 'deserter':
      return tr('déserteur');
    default:
      return tr('aucun match n’a pu commencer');
  }
}

/** The stop line of a raid night: how it ended (cleared, wipes on a boss, the hero's return). */
export function raidStopLine(raid: RaidNight): string {
  switch (raid.why) {
    case 'cleared':
      return tr('Raid terminé : tous les boss sont tombés');
    case 'wipes':
      return tr`Arrêt : ${plural(raid.wipes, 'wipe', 'wipes')}${raid.boss ? tr` sur ${raid.boss}` : ''}`;
    case 'absence':
      return tr('Arrêt : ton retour (reprise possible cette semaine)');
    default:
      return tr('Raid en cours');
  }
}

/**
 * The lines of a played raid night's report (plain text, French): the absence, the bosses of the week, the wipes, the stop, the loot,
 * the pieces the timer let go, the DKP and the repair bill (`opts.repair`, already written as money) when the night added one.
 */
export function raidReportLines(result: NightResult, opts: { repair: string }): string[] {
  const r = result.raid;
  if (!r) return [];
  const mine = r.mine.length;
  return [
    ...(result.away ? [tr('Jouée en ton absence')] : []),
    tr`Boss vaincus : ${r.down}/${r.bosses}`,
    tr`Wipes : ${r.wipes}`,
    raidStopLine(r),
    tr`Butin : ${plural(r.epics, tr('épique'), tr('épiques'))}, dont ${mine} pour toi`,
    ...(r.lapsed > 0 ? [tr`${plural(r.lapsed, tr('pièce laissée'), tr('pièces laissées'))} (délai écoulé)`] : []),
    tr`DKP gagnés : ${thousands(r.dkp)}`,
    ...(r.repair > 0 ? [tr`Réparations à prévoir : ${opts.repair}`] : []),
  ];
}

/** Why a raid night that passed did not start (one reason, lower case, after « Manquée : »), from the `raidBlockKind` code. */
export function raidMissReason(block?: string): string {
  switch (block) {
    case 'level':
      return tr('niveau requis');
    case 'door':
      return tr('accès au raid manquant');
    case 'guild':
      return tr('pas de guilde');
    case 'roster':
      return tr('effectif insuffisant');
    case 'locked':
      return tr('raid verrouillé cette semaine');
    case 'busy':
      return tr('donjon en cours');
    default:
      return tr('le raid n’a pas été lancé');
  }
}

/** Whether `now` is inside the event's window (the night under way, not its lead). */
export const inWindow = (ev: Pick<CalendarEvent, 'at'>, now: number): boolean => now >= ev.at && now < ev.at + C.windowMs;

/** What a cell shows of its event: the mark (✓ done, ✗ missed, ▶ the window under way) and whether the cell is « night ». */
export function cellMark(ev: CalendarEvent | undefined, st: DayState, now: number): { mark: string; night: boolean } {
  if (st === 'past-done') return { mark: '✓', night: false };
  if (st === 'past-missed') return { mark: '✗', night: false };
  if (st === 'beyond') return { mark: '·', night: false };
  const night = st === 'night';
  return { mark: night && ev && inWindow(ev, now) ? '▶' : '', night };
}
