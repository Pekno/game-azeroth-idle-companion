import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { createPlayer, newSave } from '../../../src/sim/player.ts';
import { DEFAULTS } from './shared.ts';

describe('the timed buffs’ fields (2026-11-09, no version bump)', () => {
  it('a new hero has none and the rule on; a save keeps whole spell ids once each with their ms left, drops what the world lacks, and round-trips the runtime player', () => {
    expect([DEFAULTS.buffs, DEFAULTS.autoBuffs]).toEqual([[], true]);
    const GIANTS = 11405;
    const raw = {
      ...DEFAULTS,
      level: 60,
      autoBuffs: false,
      buffs: [{ spell: GIANTS, left: 600_000.6 }, { spell: GIANTS, left: 5 }, { spell: 18125, left: 1e12 }, { spell: 1.5, left: 10 }, { spell: 99_999_999, left: 10 }, { spell: 2367, left: 0.2 }, 'x', null],
    };
    const s = sanitizeV4(raw, DEFAULTS, CONTENT);
    // (The same spell once, the first; the garbage out; the time whole and capped at 4 h; a spell the world has no buff for is dropped by createPlayer.)
    expect(s.buffs).toEqual([{ spell: GIANTS, left: 600_001 }, { spell: 18125, left: 4 * 3_600_000 }, { spell: 99_999_999, left: 10 }]);
    expect(s.autoBuffs).toBe(false);
    const p = createPlayer(CONTENT, s);
    expect(p.buffs).toEqual([{ spell: GIANTS, left: 600_001 }, { spell: 18125, left: 4 * 3_600_000 }]);
    expect(p.autoBuffs).toBe(false);
    p.buffs[0].left -= 1000.4;
    const back = toSave(p);
    expect(back.buffs).toEqual([{ spell: GIANTS, left: 599_001 }, { spell: 18125, left: 4 * 3_600_000 }]);
    expect(back.autoBuffs).toBe(false);
    // A save from before has neither: no buffs, the rule on.
    const old = sanitizeV4({ level: 22 }, DEFAULTS, CONTENT);
    expect([old.buffs, old.autoBuffs]).toEqual([[], true]);
    expect(createPlayer(CONTENT, old).autoBuffs).toBe(true);
  });
});

describe('the posture and the cooldowns out of fights (no version bump)', () => {
  it('round-trip: the posture picked (null: automatic), the cooldowns by spell id; a reload changes nothing', () => {
    expect(DEFAULTS).toMatchObject({ posture: null, spellCds: {} });
    const mage = { ...DEFAULTS, cls: 'Mage', race: 'humain', level: 40, posture: 'Mage Armor', spellCds: { 12051: 480_000 } };
    const g = new Game({ content: CONTENT, seed: 1, save: mage });
    for (let i = 0; i < 50; i++) g.step();
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved).toMatchObject({ posture: 'Mage Armor', spellCds: { 12051: 480_000 - 50 * CONFIG.tickMs } });
    const back = sanitizeV4(saved, DEFAULTS, CONTENT);
    expect(back).toMatchObject({ posture: 'Mage Armor', spellCds: saved.spellCds });
    expect(new Game({ content: CONTENT, seed: 2, save: back }).player).toMatchObject({ posture: 'Mage Armor', spellCds: saved.spellCds });
  });

  it('drops bad values: a string of 60 characters at most, whole ms > 0 by whole spell id the world knows, a line of the class’s posture', () => {
    const s = sanitizeV4({ ...DEFAULTS, posture: 'x'.repeat(61), spellCds: { 12051: 1234.4, 0: 5, abc: 5, 5: -3, 7: 'x', 99999999: 4 } }, DEFAULTS);
    expect(s.posture).toBeNull();
    expect(s.spellCds).toEqual({ 12051: 1234, 99999999: 4 });
    expect(sanitizeV4({ ...DEFAULTS, posture: 7 }, DEFAULTS).posture).toBeNull();
    expect(sanitizeV4({ ...DEFAULTS, spellCds: { 12051: 1e12 } }, DEFAULTS).spellCds).toEqual({ 12051: 24 * 3_600_000 });
    // createPlayer keeps the world's spells and the class's posture lines (or none, unless the class requires one).
    const p = createPlayer(CONTENT, { ...DEFAULTS, cls: 'Mage', race: 'humain', posture: 'Bear Form', spellCds: { 12051: 5, 99999999: 4 } });
    expect(p.posture).toBeNull();
    expect(p.spellCds).toEqual({ 12051: 5 });
    expect(createPlayer(CONTENT, { ...DEFAULTS, cls: 'Mage', race: 'humain', posture: 'none' }).posture).toBe('none');
    expect(createPlayer(CONTENT, { ...DEFAULTS, cls: 'Guerrier', race: 'humain', posture: 'none' }).posture).toBeNull();
    expect(createPlayer(CONTENT, { ...DEFAULTS, cls: 'Prêtre', race: 'humain', posture: 'none' }).posture).toBeNull();
    // An older v4 save, without them.
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.posture;
    delete old.spellCds;
    expect(sanitizeV4(old, DEFAULTS)).toMatchObject({ posture: null, spellCds: {} });
  });
});

describe('the shaman’s totems (no version bump)', () => {
  it('round-trip: the picks per element (no entry: automatic); a reload changes nothing', () => {
    expect(DEFAULTS).toMatchObject({ totems: {} });
    const picks = { earth: 'Stoneskin Totem', fire: 'none', water: 'Mana Spring Totem' };
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, cls: 'Chaman', race: 'orc', level: 40, totems: picks } });
    expect(g.player.totems).toEqual(picks);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.totems).toEqual(picks);
    expect(sanitizeV4(saved, DEFAULTS, CONTENT).totems).toEqual(picks);
    expect(new Game({ content: CONTENT, seed: 2, save: sanitizeV4(saved, DEFAULTS, CONTENT) }).player.totems).toEqual(picks);
  });

  it('drops bad values: only the four elements, a string of 1 to 60 characters; createPlayer keeps the lines the class lists under that element, or none', () => {
    const s = sanitizeV4({ ...DEFAULTS, totems: { earth: 'Stoneskin Totem', fire: '', water: 7, air: 'x'.repeat(61), wind: 'Searing Totem' } }, DEFAULTS);
    expect(s.totems).toEqual({ earth: 'Stoneskin Totem' });
    for (const bad of [null, 7, 'earth', ['Stoneskin Totem']]) expect(sanitizeV4({ ...DEFAULTS, totems: bad }, DEFAULTS).totems).toEqual({});
    const p = createPlayer(CONTENT, { ...DEFAULTS, cls: 'Chaman', race: 'orc', totems: { earth: 'Searing Totem', fire: 'Searing Totem', water: 'none', air: 'Stoneskin Totem' } });
    expect(p.totems).toEqual({ fire: 'Searing Totem', water: 'none' });
    expect(createPlayer(CONTENT, { ...DEFAULTS, cls: 'Mage', race: 'humain', totems: { earth: 'Stoneskin Totem' } }).totems).toEqual({});
    // An older v4 save, without them.
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.totems;
    expect(sanitizeV4(old, DEFAULTS)).toMatchObject({ totems: {} });
  });
});

describe('the rogue’s poisons (no version bump)', () => {
  it('round-trip: the picks per hand (no entry: automatic); a reload changes nothing', () => {
    expect(DEFAULTS).toMatchObject({ poisons: {} });
    const picks = { main: 'Instant Poison', off: 'none' };
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, cls: 'Voleur', race: 'humain', level: 40, poisons: picks } });
    expect(g.player.poisons).toEqual(picks);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.poisons).toEqual(picks);
    expect(sanitizeV4(saved, DEFAULTS, CONTENT).poisons).toEqual(picks);
    expect(new Game({ content: CONTENT, seed: 2, save: sanitizeV4(saved, DEFAULTS, CONTENT) }).player.poisons).toEqual(picks);
  });

  it('drops bad values: only the two hands, a string of 1 to 60 characters; createPlayer keeps the lines the class lists, or none', () => {
    const s = sanitizeV4({ ...DEFAULTS, poisons: { main: 'Instant Poison', off: '', foot: 'Instant Poison' } }, DEFAULTS);
    expect(s.poisons).toEqual({ main: 'Instant Poison' });
    expect(sanitizeV4({ ...DEFAULTS, poisons: { main: 'x'.repeat(61) } }, DEFAULTS).poisons).toEqual({});
    for (const bad of [null, 7, 'main', ['Instant Poison']]) expect(sanitizeV4({ ...DEFAULTS, poisons: bad }, DEFAULTS).poisons).toEqual({});
    const p = createPlayer(CONTENT, { ...DEFAULTS, cls: 'Voleur', race: 'humain', poisons: { main: 'Stealth', off: 'none' } });
    expect(p.poisons).toEqual({ off: 'none' });
    expect(createPlayer(CONTENT, { ...DEFAULTS, cls: 'Mage', race: 'humain', poisons: { main: 'Instant Poison' } }).poisons).toEqual({});
    // An older v4 save, without them.
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.poisons;
    expect(sanitizeV4(old, DEFAULTS)).toMatchObject({ poisons: {} });
  });
});

describe('the hero’s spec in the save (no version bump)', () => {
  it('round-trip: the role and the respecs', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, cls: 'Paladin', race: 'humain', role: 'dps', respecs: 2 } });
    expect(g.player).toMatchObject({ role: 'dps', respecs: 2 });
    expect(g.hero).toMatchObject({ role: 'dps', style: 'dps' });
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved).toMatchObject({ role: 'dps', respecs: 2 });
    expect(sanitizeV4(saved, DEFAULTS, CONTENT)).toMatchObject({ role: 'dps', respecs: 2 });
    // A new hero: the default spec, no respec; newSave keeps the chosen role.
    expect(DEFAULTS).toMatchObject({ role: 'heal', respecs: 0 });
    expect(newSave(CONTENT, { name: 'Brudin', race: 'nain', cls: 'Paladin', role: 'tank' }).role).toBe('tank');
    expect(createPlayer(CONTENT, newSave(CONTENT, { name: 'Brudin', race: 'nain', cls: 'Guerrier' })).role).toBe('tank');
  });

  it('drops bad values: a role of ROLES (else the class’s default spec), a whole respec count', () => {
    const s = sanitizeV4({ ...DEFAULTS, cls: 'Mage', role: 'boss', respecs: -3.5 }, DEFAULTS, CONTENT);
    expect(s).toMatchObject({ role: 'dps', respecs: 0 });
    expect(sanitizeV4({ ...DEFAULTS, respecs: 2.6 }, DEFAULTS).respecs).toBe(3);
    // A role the class doesn't play falls back in createPlayer: a mage can't heal.
    expect(createPlayer(CONTENT, { ...DEFAULTS, cls: 'Mage', role: 'heal' }).role).toBe('dps');
    expect(createPlayer(CONTENT, { ...DEFAULTS, cls: 'Guerrier', role: 'dps' }).role).toBe('dps');
    // An older v4 save, without them: the class's solo style.
    const old: Record<string, unknown> = { ...DEFAULTS, cls: 'Guerrier' };
    delete old.role;
    delete old.respecs;
    expect(sanitizeV4(old, DEFAULTS, CONTENT)).toMatchObject({ role: 'tank', respecs: 0 });
    expect(sanitizeV4(old, DEFAULTS)).toMatchObject({ respecs: 0 });
  });
});
