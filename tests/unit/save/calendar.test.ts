import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { addHero, emptyRoster, joinSave } from '../../../src/save/roster.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import type { CalendarEvent } from '../../../src/sim/types.ts';
import { DEFAULTS } from './shared.ts';

const RAID = CONTENT.raids[0].id;
const ev = (id: number, at: number, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, kind: 'raid', raidId: RAID, at, tz: 60, weekId: '2026-W49', ...extra });

describe('the guild calendar in the save', () => {
  it('a save without the field gets an empty calendar', () => {
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.calendar;
    expect(sanitizeV4(old, DEFAULTS, CONTENT).calendar).toEqual({ nextId: 1, events: [] });
    expect(DEFAULTS.calendar).toEqual({ nextId: 1, events: [] });
  });

  it('garbage, duplicate ids, an unknown raid and a 41st event are dropped', () => {
    const many = Array.from({ length: CONFIG.calendar.maxEvents + 1 }, (_, i) => ev(i + 10, 1000 + i));
    const s = sanitizeV4({ ...DEFAULTS, calendar: { nextId: 2, events: [ev(1, 5000), ev(1, 6000), ev(2, 4000, { raidId: 'raid:nowhere' }), ev(3, -1), ev(4, 1.5), ev(5, 100, { tz: 2000 }), ev(6, 100, { weekId: '' }), { id: 7, kind: 'dungeon', raidId: RAID, at: 1, tz: 0, weekId: 'w' }, 'x', null] } }, DEFAULTS, CONTENT);
    expect(s.calendar.events).toEqual([ev(1, 5000)]);
    expect(s.calendar.nextId).toBe(2);
    const cut = sanitizeV4({ ...DEFAULTS, calendar: { nextId: 1, events: many } }, DEFAULTS, CONTENT);
    expect(cut.calendar.events).toHaveLength(CONFIG.calendar.maxEvents);
    expect(cut.calendar.nextId).toBeGreaterThan(Math.max(...cut.calendar.events.map((e) => e.id)));
    expect(sanitizeV4({ ...DEFAULTS, calendar: 7 }, DEFAULTS, CONTENT).calendar).toEqual({ nextId: 1, events: [] });
  });

  it('over the cap, the earliest events are kept whatever their order in the file', () => {
    const n = CONFIG.calendar.maxEvents;
    const desc = Array.from({ length: n + 1 }, (_, i) => ev(i + 1, 1000 + (n - i)));
    const s = sanitizeV4({ ...DEFAULTS, calendar: { nextId: 1, events: desc } }, DEFAULTS, CONTENT);
    expect(s.calendar.events.map((e) => e.at)).toEqual(Array.from({ length: n }, (_, i) => 1000 + i));
  });

  it('flags only when true; the list is sorted by instant', () => {
    const s = sanitizeV4({ ...DEFAULTS, calendar: { nextId: 9, events: [{ ...ev(2, 9000), done: 1, repeat: true }, ev(1, 3000, { missed: true })] } }, DEFAULTS, CONTENT);
    expect(s.calendar.events).toEqual([ev(1, 3000, { missed: true }), ev(2, 9000, { repeat: true })]);
  });

  it('a valid list round-trips through the player and a roster', () => {
    const cal = { nextId: 4, events: [ev(1, 3000, { missed: true }), ev(3, 9000, { repeat: true })] };
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, calendar: cal } });
    expect(g.player.calendar).toEqual(cal);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(sanitizeV4(saved, DEFAULTS, CONTENT).calendar).toEqual(cal);
    const roster = addHero(emptyRoster(), { ...DEFAULTS, calendar: cal }, 'a', CONTENT);
    expect(joinSave(roster, 'a', CONTENT).calendar).toEqual(cal);
  });

  it('a battleground night is kept, an unknown battleground dropped, an event with no kind reads as a raid', () => {
    const bg = CONTENT.pvp!.battlegrounds[0].id;
    const night = (id: number, extra: Record<string, unknown> = {}) => ({ id, kind: 'bg', bg, raidId: '', at: 1000 * id, tz: 60, weekId: '2026-W49', ...extra });
    const old: Record<string, unknown> = { ...ev(3, 3000) };
    delete old.kind;
    const s = sanitizeV4({ ...DEFAULTS, calendar: { nextId: 1, events: [night(1), night(2, { bg: 'bg:nowhere' }), old] } }, DEFAULTS, CONTENT);
    expect(s.calendar.events).toEqual([night(1), ev(3, 3000)]);
  });

  it('a bad result is dropped and a good one kept', () => {
    const bg = CONTENT.pvp!.battlegrounds[0].id;
    const good = { matches: 3, wins: 2, honor: 400, hks: 12, marks: 6, renown: 30, me: { kills: 4, bases: 2 }, came: [{ name: 'Aria', kills: 3, bases: 1 }], away: true };
    const night = (id: number, result: unknown) => ({ id, kind: 'bg', bg, raidId: '', at: 1000 * id, tz: 60, weekId: '2026-W49', result });
    const s = sanitizeV4({ ...DEFAULTS, calendar: { nextId: 1, events: [night(1, good), night(2, { ...good, wins: 9 }), night(3, { ...good, honor: -1 }), night(4, { ...good, came: [{ name: '', kills: 1, bases: 1 }, ...good.came], stopped: 1 })] } }, DEFAULTS, CONTENT);
    const [a, b, c, d] = s.calendar.events;
    expect(a.result).toEqual(good);
    expect(b.result).toBeUndefined();
    expect(c.result).toBeUndefined();
    expect(d.result).toEqual(good);
    expect(s.calendar.events).toHaveLength(4);
  });
});

describe('a raid night\'s report', () => {
  const raidId = CONTENT.raids[0].id;
  const raid = { id: raidId, killed: 2, down: 3, bosses: 10, wipes: 1, why: 'wipes', boss: 'Garr', epics: 5, mine: ['i1'], lapsed: 1, dkp: 70, came: ['Aria'], strangers: 9, repair: 400 };
  const night = (id: number, r: unknown) => ({ id, kind: 'raid', raidId, at: 1000 * id, tz: 60, weekId: '2026-W49', result: { matches: 0, wins: 0, honor: 0, hks: 0, marks: 0, renown: 0, me: { kills: 0, bases: 0 }, came: [], away: true, raid: r } });
  it('a good part is kept, a bad one dropped alone, came cut at cameMax', () => {
    const many = Array.from({ length: CONFIG.calendar.cameMax + 5 }, (_, i) => `m${i}`);
    const evs = [night(1, raid), night(2, { ...raid, killed: 9 }), night(3, { ...raid, id: 'raid:nowhere' }), night(4, { ...raid, why: 'x', came: many })];
    const s = sanitizeV4({ ...DEFAULTS, calendar: { nextId: 1, events: evs } }, DEFAULTS, CONTENT);
    const [a, b, c, d] = s.calendar.events;
    expect(a.result?.raid).toEqual(raid);
    expect(b.result).toBeDefined();
    expect(b.result?.raid).toBeUndefined();
    expect(c.result?.raid).toBeUndefined();
    expect(d.result?.raid?.why).toBeUndefined();
    expect(d.result?.raid?.came).toHaveLength(CONFIG.calendar.cameMax);
  });
});
