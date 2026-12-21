import { describe, expect, it } from 'vitest';
import { loadRoster, sanitizeRoster } from '../../../src/save/migrate.ts';
import { LEGACY_KEYS } from '../../../src/save/schema.ts';
import { addHero, emptyRoster } from '../../../src/save/roster.ts';
import { TIP_IDS, sanitizeTips } from '../../../src/save/sanitize/tips.ts';
import { CONTENT, saveWith } from '../helpers/content.ts';

const hero = (name: string, over: Record<string, unknown>) => saveWith({ name, ...over } as never);
const rosterOf = (...heroes: ReturnType<typeof hero>[]) =>
  heroes.reduce((r, h, i) => addHero(r, h, `h${i + 1}`, CONTENT), emptyRoster());
const old = (r: ReturnType<typeof rosterOf>) => { const { tipsSeen: _s, tipsOff: _o, ...rest } = r; return rest; };

describe('sanitizeTips', () => {
  it('keeps the known ids once each, in TIP_IDS order, and drops junk', () => {
    const t = sanitizeTips({ tipsSeen: ['death', 3, 'combat', 'death', null] }, []);
    expect(t.tipsSeen).toEqual(['combat', 'death']);
  });
  it('keeps a window’s lesson and a tab’s', () => {
    expect(sanitizeTips({ tipsSeen: ['wGuild.calendar', 'wPet'] }, []).tipsSeen).toEqual(['wPet', 'wGuild.calendar']);
  });
  it('a missing or non-array field with no hero, or a level 1 hero, is empty', () => {
    expect(sanitizeTips({}, []).tipsSeen).toEqual([]);
    expect(sanitizeTips({ tipsSeen: 'x' }, []).tipsSeen).toEqual([]);
    const r = sanitizeRoster(old(rosterOf(hero('Neuf', { level: 1 }))), CONTENT);
    expect(r.tipsSeen).toEqual([]);
  });
  it('seeds a roster without the field from a hero past level 1: every lesson is seen, Aide replays them', () => {
    const seen = sanitizeRoster(old(rosterOf(hero('Vieux', { level: 12 }))), CONTENT).tipsSeen!;
    expect(seen).toEqual([...TIP_IDS]);
  });
  it('seeds a roster that kept ids of the tips before the lessons the same way: no flood for a returning player', () => {
    const r = { ...rosterOf(hero('Vieux', { level: 40 })), tipsSeen: ['combat', 'hint.wSpell', 'talents'] };
    expect(sanitizeRoster(r, CONTENT).tipsSeen).toEqual([...TIP_IDS]);
    const fresh = { ...rosterOf(hero('Neuf', { level: 1 })), tipsSeen: ['combat', 'hint.wSpell'] };
    expect(sanitizeRoster(fresh, CONTENT).tipsSeen).toEqual(['combat']);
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
  });
});

describe('a save from before the roster (the legacy v4 key)', () => {
  it('seeds the lessons its hero’s record proves, as an old v5 roster is', () => {
    const save = JSON.stringify(saveWith({ level: 20 }));
    const { roster } = loadRoster((k) => (k === LEGACY_KEYS.v4 ? save : null), Date.now(), CONTENT);
    expect(roster.tipsSeen).toEqual([...TIP_IDS]);
  });
  it('leaves a level 1 hero’s tips empty', () => {
    const save = JSON.stringify(saveWith({ level: 1 }));
    expect(loadRoster((k) => (k === LEGACY_KEYS.v4 ? save : null), Date.now(), CONTENT).roster.tipsSeen).toEqual([]);
  });
});
