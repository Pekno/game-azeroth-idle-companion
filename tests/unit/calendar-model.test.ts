import { describe, expect, it } from 'vitest';
import { cameRows, cellMark, cellOf, countdown, dateLine, dayKey, dayState, defaultDay, formAt, hours, initials, missReason, monthGrid, nightReportLines, raidMissReason, raidReportLines, raidStopLine, thousands } from '../../src/ui/calendar-model.ts';
import type { CalendarEvent, NightResult, RaidNight } from '../../src/sim/types.ts';
import { CONTENT } from './helpers/content.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ev = (id: number, at: number, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, kind: 'raid', raidId: 'mc', at, tz: 0, weekId: 'x', ...extra });
// Wednesday 2 December 2026, 20:00 UTC.
const NOW = Date.UTC(2026, 11, 2, 20);

describe('calendar model', () => {
  it('lays December 2026 out Monday first, from Monday 30 November', () => {
    const g = monthGrid(2026, 11);
    expect(g).toHaveLength(6);
    expect(g.every((r) => r.length === 7)).toBe(true);
    expect(g[0][0].key).toBe('2026-11-30');
    expect(g[0][0].inMonth).toBe(false);
    expect(g[0][1].key).toBe('2026-12-01');
    expect(g[0][1].inMonth).toBe(true);
  });
  it('fills four rows with February 2027 itself (it starts on a Monday)', () => {
    const g = monthGrid(2027, 1);
    expect(g[0][0].key).toBe('2027-02-01');
    expect(g.slice(0, 4).flat().every((c) => c.inMonth)).toBe(true);
    expect(g.slice(4).flat().every((c) => !c.inMonth)).toBe(true);
  });
  it('keys a day in its own zone', () => {
    expect(dayKey(Date.UTC(2026, 11, 2, 23), 0)).toBe('2026-12-02');
    expect(dayKey(Date.UTC(2026, 11, 2, 23), 120)).toBe('2026-12-03');
  });
  it('says each state of a day', () => {
    const tz = 0;
    const events = [ev(1, NOW + 2 * DAY), ev(2, NOW - 5 * 60_000), ev(3, NOW - 7 * DAY, { missed: true }), ev(4, NOW - 3 * DAY, { done: true })];
    const st = (ms: number) => dayState(events, dayKey(ms, tz), NOW, tz);
    expect(st(NOW + 2 * DAY)).toBe('event');
    expect(st(NOW)).toBe('night');
    expect(st(NOW - 7 * DAY)).toBe('past-missed');
    expect(st(NOW - 3 * DAY)).toBe('past-done');
    expect(st(NOW + DAY)).toBe('free');
    expect(st(NOW - 2 * DAY)).toBe('past');
    expect(st(NOW + 29 * DAY)).toBe('beyond');
    expect(st(NOW + 28 * DAY)).toBe('free');
  });
  it('opens on today, or on the next event to come', () => {
    const events = [ev(1, NOW - 7 * DAY, { missed: true }), ev(2, NOW + 3 * DAY)];
    expect(defaultDay(events, NOW, 0)).toBe('2026-12-05');
    expect(defaultDay([...events, ev(3, NOW + HOUR)], NOW, 0)).toBe('2026-12-02');
    expect(defaultDay([], NOW, 0)).toBe('2026-12-02');
    expect(cellOf(events, '2026-12-05')?.id).toBe(2);
  });
  it('writes dates and countdowns', () => {
    expect(dateLine(Date.UTC(2026, 11, 2, 21), 0)).toBe('mer. 2 déc. · 21:00');
    expect(countdown(NOW + 2 * DAY + 3 * HOUR, NOW)).toBe('Dans 2 j 3 h');
    expect(countdown(NOW + 25 * 60_000, NOW)).toBe('Dans 25 min');
  });
  it('gives each raid its initials', () => {
    expect(initials('Molten Core')).toBe('MC');
    expect(initials('Blackwing Lair')).toBe('BL');
    expect(CONTENT.raids).toHaveLength(7);
    for (const r of CONTENT.raids) expect(initials(r.name).length).toBeGreaterThan(0);
  });
});

describe('calendar form helpers', () => {
  it('lists the 48 half hours of a day', () => {
    const h = hours();
    expect(h).toHaveLength(48);
    expect(h[0]).toBe('00:00');
    expect(h[1]).toBe('00:30');
    expect(h[47]).toBe('23:30');
    expect(new Set(h).size).toBe(48);
  });

  it('builds the machine-local instant of a day and an hour, with that zone\'s offset', () => {
    const { at, tz } = formAt('2026-12-03', '21:30');
    const d = new Date(at);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 3, 21, 30]);
    expect(tz).toBe(-d.getTimezoneOffset());
    expect(dayKey(at, tz)).toBe('2026-12-03');
  });
});

describe('a battleground night in the calendar', () => {
  const result = (extra: Partial<NightResult> = {}): NightResult => ({
    matches: 6, wins: 4, honor: 1840, hks: 37, marks: 14, renown: 32, me: { kills: 3, bases: 1 },
    came: [{ name: 'Ysolde', kills: 21, bases: 4 }, { name: 'Kargan', kills: 5, bases: 11 }], ...extra,
  });
  it('writes the report with the two tops and no « absence » line when the hero was there', () => {
    expect(nightReportLines(result(), { heroName: 'Moi' })).toEqual([
      'Matchs : 6 · 4 victoires, 2 défaites',
      'Honneur : 1\u00a0840 · Victoires honorables : 37',
      'Marques : 14',
      'Renommée : +32',
      'Coups fatals : Ysolde (21)',
      'Bases : Kargan (11)',
    ]);
  });
  it('starts with « Jouée en ton absence » only for a night the catch-up played, and says « — » when nobody scored', () => {
    const l = nightReportLines(result({ away: true, matches: 1, wins: 1, renown: 0, me: { kills: 0, bases: 0 }, came: [] }), { heroName: 'Moi' });
    expect(l[0]).toBe('Jouée en ton absence');
    expect(l).toContain('Matchs : 1 · 1 victoire, 0 défaite');
    expect(l).toContain('Renommée : 0');
    expect(l.slice(-2)).toEqual(['Coups fatals : —', 'Bases : —']);
  });
  it('lists the members who came, one a row', () => {
    expect(cameRows(result())).toEqual(['Ysolde · 21 coups fatals · 4 bases', 'Kargan · 5 coups fatals · 11 bases']);
    expect(cameRows(result({ came: [{ name: 'Odo', kills: 1, bases: 1 }] }))).toEqual(['Odo · 1 coup fatal · 1 base']);
  });
  it('counts flags, not bases, for a Warsong Gulch night', () => {
    expect(nightReportLines(result(), { heroName: 'Moi', bg: 'bg:2' }).at(-1)).toMatch(/^Drapeaux : /);
    expect(nightReportLines(result(), { heroName: 'Moi', bg: 'bg:3' }).at(-1)).toMatch(/^Bases : /);
    expect(cameRows(result({ came: [{ name: 'Odo', kills: 1, bases: 2 }] }), 'bg:2')).toEqual(['Odo · 1 coup fatal · 2 drapeaux']);
  });
  it('gives one reason for a missed night', () => {
    expect(missReason(result({ stopped: true }), 20)).toBe('tu as arrêté la soirée');
    expect(missReason({ ...result({ block: 'level' }) }, 20)).toBe('niveau 20 requis');
    expect(missReason(result({ block: 'deserter' }), 20)).toBe('déserteur');
    expect(missReason(undefined, 20)).toBe('aucun match n’a pu commencer');
    expect(missReason(result({ block: 'dungeon' }), 20)).toBe('aucun match n’a pu commencer');
  });
  it('marks the cell ▶ in the window and not in the lead, ✓ and ✗ once it passed', () => {
    const e = ev(1, NOW, { kind: 'bg', raidId: '', bg: 'bg:3' });
    expect(cellMark(e, dayState([e], dayKey(NOW, 0), NOW - HOUR / 12, 0), NOW - HOUR / 12)).toEqual({ mark: '', night: true });
    expect(cellMark(e, dayState([e], dayKey(NOW, 0), NOW + HOUR, 0), NOW + HOUR)).toEqual({ mark: '▶', night: true });
    expect(cellMark({ ...e, done: true }, 'past-done', NOW + 5 * HOUR).mark).toBe('✓');
    expect(cellMark({ ...e, missed: true }, 'past-missed', NOW + 5 * HOUR).mark).toBe('✗');
    expect(cellMark(undefined, 'free', NOW).mark).toBe('');
  });
  it('spaces the thousands', () => expect(thousands(1234567)).toBe('1\u00a0234\u00a0567'));

  describe('raid night report', () => {
    const raid = (extra: Partial<RaidNight> = {}): RaidNight => ({ id: 'raid:409', killed: 7, down: 7, bosses: 10, wipes: 4, epics: 16, mine: ['1'], lapsed: 0, dkp: 70, came: [], strangers: 0, repair: 0, ...extra });
    const res = (r: RaidNight, away = true): NightResult => ({ matches: 0, wins: 0, honor: 0, hks: 0, marks: 0, renown: 0, me: { kills: 0, bases: 0 }, came: [], ...(away ? { away: true as const } : {}), raid: r });
    it('says the three stops', () => {
      expect(raidStopLine(raid({ why: 'cleared' }))).toBe('Raid terminé : tous les boss sont tombés');
      expect(raidStopLine(raid({ why: 'wipes', wipes: 3, boss: 'Garr' }))).toBe('Arrêt : 3 wipes sur Garr');
      expect(raidStopLine(raid({ why: 'wipes', wipes: 1, boss: 'Garr' }))).toBe('Arrêt : 1 wipe sur Garr');
      expect(raidStopLine(raid({ why: 'absence' }))).toBe('Arrêt : ton retour (reprise possible cette semaine)');
    });
    it('lists the lines, with the plural forms and the optional ones', () => {
      expect(raidReportLines(res(raid({ why: 'absence' })), { repair: '' })).toEqual([
        'Jouée en ton absence', 'Boss vaincus : 7/10', 'Wipes : 4', 'Arrêt : ton retour (reprise possible cette semaine)', 'Butin : 16 épiques, dont 1 pour toi', 'DKP gagnés : 70',
      ]);
      const l = raidReportLines(res(raid({ why: 'cleared', epics: 1, mine: [], lapsed: 2, repair: 500 }), false), { repair: '5 pa' });
      expect(l).toContain('Butin : 1 épique, dont 0 pour toi');
      expect(l).toContain('2 pièces laissées (délai écoulé)');
      expect(l).toContain('Réparations à prévoir : 5 pa');
      expect(l).not.toContain('Jouée en ton absence');
      expect(raidReportLines(res(raid({ lapsed: 1 })), { repair: '' })).toContain('1 pièce laissée (délai écoulé)');
    });
    it('gives each miss reason', () => {
      expect(['level', 'door', 'guild', 'roster', 'locked', 'busy', undefined].map(raidMissReason)).toEqual([
        'niveau requis', 'accès au raid manquant', 'pas de guilde', 'effectif insuffisant', 'raid verrouillé cette semaine', 'donjon en cours', 'le raid n’a pas été lancé',
      ]);
    });
  });
});
