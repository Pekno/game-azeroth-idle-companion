import { describe, expect, it } from 'vitest';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { Game } from '../../../src/sim/game.ts';
import { createPlayer, defaultSave } from '../../../src/sim/player.ts';
import { CONTENT } from '../helpers/content.ts';
import { FIXTURE_IDS as ID, withTalents } from '../helpers/talents.ts';
import { DEFAULTS } from './shared.ts';

describe('the talents in the save (no version bump)', () => {
  const C = withTalents();
  const base = { ...defaultSave(C), cls: 'Guerrier', race: 'humain', level: 30 };

  it('a new hero has none; the ranks round-trip through the save and the game', () => {
    expect(DEFAULTS.talents).toEqual({});
    const raw = { ...base, talents: { [ID.heroicStrike]: 3, [ID.deflection]: 2 } };
    const g = new Game({ content: C, seed: 1, save: sanitizeV4(raw, base, C) });
    expect(g.player.talents).toEqual(raw.talents);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.talents).toEqual(raw.talents);
    expect(sanitizeV4(saved, base, C).talents).toEqual(raw.talents);
    expect(new Game({ content: C, seed: 2, save: sanitizeV4(saved, base, C) }).player.talents).toEqual(raw.talents);
  });

  it('drops what is not an id with a rank 1 to 5', () => {
    const s = (talents: unknown) => sanitizeV4({ ...base, talents }, base, C).talents;
    expect(s({ 9101: 3, 9102: 0, 9103: 6, 9104: 1.5, 9105: '1', abc: 1, '-3': 2, '1.5': 1, '09106': 1, 9107: null })).toEqual({ 9101: 3 });
    expect(s([1, 2])).toEqual({});
    expect(s('nope')).toEqual({});
    expect(s(null)).toEqual({});
    expect(s(undefined)).toEqual({});
  });

  it('an older v4 save without it has none', () => {
    const old: Record<string, unknown> = { ...base };
    delete old.talents;
    expect(sanitizeV4(old, base, C).talents).toEqual({});
  });

  it('createPlayer drops another class’s talents and the ids the world lacks', () => {
    const s = sanitizeV4({ ...base, talents: { [ID.heroicStrike]: 2, [ID.arcaneFocus]: 2, 123: 1 } }, base, C);
    expect(s.talents).toEqual({ [ID.heroicStrike]: 2, [ID.arcaneFocus]: 2, 123: 1 });
    expect(createPlayer(C, s).talents).toEqual({ [ID.heroicStrike]: 2 });
    // A world without trees keeps none.
    expect(createPlayer(CONTENT, s).talents).toEqual({});
  });

  it('createPlayer keeps none of a set that is over the level’s budget or that no order could have bought', () => {
    const p = (level: number, talents: Record<number, number>) => createPlayer(C, sanitizeV4({ ...base, level, talents }, base, C)).talents;
    expect(p(30, { [ID.heroicStrike]: 3, [ID.deflection]: 2, [ID.impale]: 2 })).toEqual({ [ID.heroicStrike]: 3, [ID.deflection]: 2, [ID.impale]: 2 });
    // 7 points at level 16 hold 3 + 2 + 2; one level lower is over budget.
    expect(p(16, { [ID.heroicStrike]: 3, [ID.deflection]: 2, [ID.impale]: 2 })).toEqual({ [ID.heroicStrike]: 3, [ID.deflection]: 2, [ID.impale]: 2 });
    expect(p(15, { [ID.heroicStrike]: 3, [ID.deflection]: 2, [ID.impale]: 2 })).toEqual({});
    // Impale without 5 points in its tree, or without its prerequisite.
    expect(p(30, { [ID.heroicStrike]: 3, [ID.impale]: 2 })).toEqual({});
    expect(p(30, { [ID.heroicStrike]: 2, [ID.deflection]: 2, [ID.angerManagement]: 1, [ID.impale]: 1 })).toEqual({});
    // Mortal Strike (tier 6) needs 30 points: out of reach at level 60 with the fixture's 13.
    expect(p(60, { [ID.mortalStrike]: 1 })).toEqual({});
  });

  it('a talent line’s spells of a save that lists them are dropped without the talent', () => {
    const whirl = C.classSpells.Guerrier.lines.find((l) => l.line === 'Whirlwind')!.ranks[0].id;
    const withIt = createPlayer(C, { ...base, spells: [whirl, 78], talents: {} });
    expect(withIt.spells).toEqual([78]);
  });
});
