import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { loadRoster, sanitizeRoster } from '../../../src/save/migrate.ts';
import { LEGACY_KEYS } from '../../../src/save/schema.ts';
import { addHero, emptyRoster } from '../../../src/save/roster.ts';
import { HINT_TIPS, TIP_IDS, sanitizeTips, talentStart } from '../../../src/save/sanitize/tips.ts';
import { CONTENT, saveWith } from '../helpers/content.ts';

const hero = (name: string, over: Record<string, unknown>) => saveWith({ name, ...over } as never);
const rosterOf = (...heroes: ReturnType<typeof hero>[]) =>
  heroes.reduce((r, h, i) => addHero(r, h, `h${i + 1}`, CONTENT), emptyRoster());
const old = (r: ReturnType<typeof rosterOf>) => { const { tipsSeen: _s, tipsOff: _o, ...rest } = r; return rest; };

describe('sanitizeTips', () => {
  it('keeps the known ids once each, in TIP_IDS order, and drops junk', () => {
    const t = sanitizeTips({ tipsSeen: ['death', 'nope', 3, 'combat', 'death', null] }, [], CONTENT);
    expect(t.tipsSeen).toEqual(['combat', 'death']);
  });
  it('keeps hint.wPet and drops an unknown hint key', () => {
    const t = sanitizeTips({ tipsSeen: ['hint.wPet', 'hint.wNope'] }, [], CONTENT);
    expect(t.tipsSeen).toEqual(['hint.wPet']);
  });
  it('a missing or non-array field with no hero, or a level 1 hero, is empty', () => {
    expect(sanitizeTips({}, [], CONTENT).tipsSeen).toEqual([]);
    expect(sanitizeTips({ tipsSeen: 'x' }, [], CONTENT).tipsSeen).toEqual([]);
    const r = sanitizeRoster(old(rosterOf(hero('Neuf', { level: 1 }))), CONTENT);
    expect(r.tipsSeen).toEqual([]);
  });
  it('seeds an old roster from a level 12 hero with a death and a profession', () => {
    expect(talentStart(CONTENT)).toBeLessThanOrEqual(12);
    const h = hero('Vieux', { level: 12, stats: { deaths: 1 }, professions: { mining: { skill: 1, max: 75 } } });
    const seen = sanitizeRoster(old(rosterOf(h)), CONTENT).tipsSeen!;
    for (const id of ['combat', 'quests', 'town', 'death', 'profession', 'talents', ...HINT_TIPS]) expect(seen).toContain(id);
    expect(seen).not.toContain('cap');
    expect(seen).not.toContain('dungeon');
  });
  it('an old roster past the talent level has both the modal and the window hint seen', () => {
    const lvl = talentStart(CONTENT) + 2;
    const r = sanitizeRoster(old(rosterOf(hero('Vieux', { level: lvl }))), CONTENT);
    expect(r.tipsSeen).toContain('hint.wTalent');
    expect(r.tipsSeen).toContain('talents');
  });
  it('a level 60 hero gets cap', () => {
    const seen = sanitizeRoster(old(rosterOf(hero('Max', { level: CONFIG.levels.max }))), CONTENT).tipsSeen!;
    expect(seen).toContain('cap');
  });
  it('an explicit empty list stays empty whatever the heroes', () => {
    const r = { ...rosterOf(hero('Vieux', { level: 40 })), tipsSeen: [] };
    expect(sanitizeRoster(r, CONTENT).tipsSeen).toEqual([]);
  });
  it('tipsOff survives a round trip, and a new roster is not seeded', () => {
    const r = sanitizeRoster({ ...rosterOf(hero('A', { level: 1 })), tipsOff: true, tipsSeen: ['quests'] }, CONTENT);
    expect(r.tipsOff).toBe(true);
    expect(sanitizeRoster(JSON.parse(JSON.stringify(r)), CONTENT)).toEqual(r);
    expect(sanitizeRoster(emptyRoster(), CONTENT).tipsOff).toBe(false);
    expect(TIP_IDS.length).toBe(19);
  });
});

describe('a save from before the roster (the legacy v4 key)', () => {
  it('seeds the tips its hero’s record proves, as an old v5 roster is', () => {
    const save = JSON.stringify(saveWith({ level: 20 }));
    const { roster } = loadRoster((k) => (k === LEGACY_KEYS.v4 ? save : null), Date.now(), CONTENT);
    expect(roster.tipsSeen).toContain('combat');
    expect(roster.tipsSeen).toContain('hint.wSpell');
    expect(roster.tipsSeen).not.toContain('cap');
  });
  it('leaves a level 1 hero’s tips empty', () => {
    const save = JSON.stringify(saveWith({ level: 1 }));
    expect(loadRoster((k) => (k === LEGACY_KEYS.v4 ? save : null), Date.now(), CONTENT).roster.tipsSeen).toEqual([]);
  });
});
