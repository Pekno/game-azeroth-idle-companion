import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { NO_TOTEM, elementOf, heroTotemDrops, resolveTotem, setTotem, totemDrops, totemElements, totemIsAuto, totemLines, totemOptions, wantedTotem, wantedTotems } from '../../src/sim/totems.ts';
import { onBar } from '../../src/sim/uses.ts';
import { placeSpell } from '../../src/sim/trainer.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import type { Role } from '../../src/sim/types.ts';

/*
 * The shaman's totems (sim/totems.ts): the picks per element (automatic by role, pinned, none), the drops at the highest
 * known rank in element order, the pick as a journaled command, and the bar refusing the totem lines.
 */

const shaman = (level: number, role: Role, over: object = {}, seed = 5): Game =>
  new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Chaman' }), level, role, ...over } });

/** The lines of a list of spells. */
const names = (spells: ReturnType<typeof totemDrops>): string[] => spells.map((d) => d.spell.line);

describe('the lines', () => {
  it('lists the 22 totems by element, in the order earth, fire, water, air', () => {
    expect(totemElements(CONTENT, 'Chaman')).toEqual(['earth', 'fire', 'water', 'air']);
    expect(totemLines(CONTENT, 'Chaman')).toEqual(['Earthbind Totem', 'Stoneclaw Totem', 'Strength of Earth Totem', 'Stoneskin Totem', 'Tremor Totem', 'Searing Totem', 'Fire Nova Totem', 'Magma Totem', 'Flametongue Totem', 'Frost Resistance Totem', 'Healing Stream Totem', 'Mana Spring Totem', 'Poison Cleansing Totem', 'Disease Cleansing Totem', 'Fire Resistance Totem', 'Mana Tide Totem', 'Grounding Totem', 'Nature Resistance Totem', 'Windfury Totem', 'Windwall Totem', 'Grace of Air Totem', 'Tranquil Air Totem', 'Sentry Totem']);
    expect(elementOf(CONTENT, 'Chaman', 'Searing Totem')).toBe('fire');
    expect(elementOf(CONTENT, 'Chaman', 'Lightning Bolt')).toBeNull();
    expect(totemLines(CONTENT, 'Guerrier')).toEqual([]);
    expect(totemElements(CONTENT, 'Mage')).toEqual([]);
  });
});

describe('the automatic picks', () => {
  it('follow the role and the level: Stoneskin below 10, Strength of Earth after for a damage dealer, Stoneskin for a healer', () => {
    expect(resolveTotem(CONTENT, 'Chaman', 'dps', 'earth', null, 5)).toBe('Stoneskin Totem');
    expect(resolveTotem(CONTENT, 'Chaman', 'dps', 'earth', null, 10)).toBe('Strength of Earth Totem');
    expect(resolveTotem(CONTENT, 'Chaman', 'heal', 'earth', null, 40)).toBe('Stoneskin Totem');
    expect(resolveTotem(CONTENT, 'Chaman', 'dps', 'fire', null, 9)).toBeNull();
    expect(resolveTotem(CONTENT, 'Chaman', 'dps', 'fire', null, 10)).toBe('Searing Totem');
    expect(resolveTotem(CONTENT, 'Chaman', 'dps', 'water', null, 19)).toBeNull();
    expect(resolveTotem(CONTENT, 'Chaman', 'dps', 'water', null, 20)).toBe('Healing Stream Totem');
    expect(resolveTotem(CONTENT, 'Chaman', 'dps', 'water', null, 26)).toBe('Mana Spring Totem');
    expect(resolveTotem(CONTENT, 'Chaman', 'dps', 'air', null, 60)).toBeNull();
    expect(resolveTotem(CONTENT, 'Guerrier', 'tank', 'earth', null, 60)).toBeNull();
  });

  it('a healer’s water totem is Healing Stream alone and Mana Spring in a group', () => {
    expect(resolveTotem(CONTENT, 'Chaman', 'heal', 'water', null, 40, false)).toBe('Healing Stream Totem');
    expect(resolveTotem(CONTENT, 'Chaman', 'heal', 'water', null, 40, true)).toBe('Mana Spring Totem');
    // (The grouped list is only the healer's: a damage dealer's stays.)
    expect(resolveTotem(CONTENT, 'Chaman', 'dps', 'water', null, 40, true)).toBe('Mana Spring Totem');
    expect(resolveTotem(CONTENT, 'Chaman', 'heal', 'water', null, 22, true)).toBe('Healing Stream Totem');
  });

  it('the hero’s wanted totems follow their role and the ranks they know', () => {
    const g = shaman(30, 'heal');
    expect(wantedTotems(g)).toEqual({ earth: 'Stoneskin Totem', fire: 'Searing Totem', water: 'Healing Stream Totem' });
    expect(totemIsAuto(g, 'earth')).toBe(true);
    expect(wantedTotems(shaman(30, 'dps'))).toEqual({ earth: 'Strength of Earth Totem', fire: 'Searing Totem', water: 'Mana Spring Totem' });
    // Mana Spring is learned at 26: a dps shaman of 22 has Healing Stream.
    expect(wantedTotem(shaman(22, 'dps'), 'water')).toBe('Healing Stream Totem');
    expect(wantedTotems(shaman(3, 'dps'))).toEqual({});
    expect(wantedTotems(shaman(5, 'dps'))).toEqual({ earth: 'Stoneskin Totem' });
  });
});

describe('the pick', () => {
  it('pinned: a learned line is the totem; a line not learned yet falls back to the automatic one; none drops it', () => {
    const g = shaman(30, 'dps');
    expect(setTotem(g, 'earth', 'Stoneskin Totem')).toBe(true);
    expect(g.player.totems).toEqual({ earth: 'Stoneskin Totem' });
    expect(wantedTotem(g, 'earth')).toBe('Stoneskin Totem');
    expect(totemIsAuto(g, 'earth')).toBe(false);
    // A pinned line is the hero's, even if the level is then too low (a respec of the save): automatic again.
    const young = shaman(5, 'dps', { totems: { earth: 'Strength of Earth Totem' } });
    expect(young.player.totems).toEqual({ earth: 'Strength of Earth Totem' });
    expect(wantedTotem(young, 'earth')).toBe('Stoneskin Totem');
    expect(totemIsAuto(young, 'earth')).toBe(true);
    expect(setTotem(g, 'water', NO_TOTEM)).toBe(true);
    expect(wantedTotem(g, 'water')).toBeNull();
    expect(totemIsAuto(g, 'water')).toBe(false);
    expect(wantedTotems(g)).toEqual({ earth: 'Stoneskin Totem', fire: 'Searing Totem' });
    expect(setTotem(g, 'earth', null)).toBe(true);
    expect(g.player.totems).toEqual({ water: 'none' });
    expect(wantedTotem(g, 'earth')).toBe('Strength of Earth Totem');
  });

  it('refuses a line the hero has not learned or of another element; nothing changes twice', () => {
    const g = shaman(12, 'dps');
    g.takeEvents();
    expect(setTotem(g, 'water', 'Healing Stream Totem')).toBe(false);
    expect(setTotem(g, 'fire', 'Stoneskin Totem')).toBe(false);
    expect(setTotem(g, 'air', 'Searing Totem')).toBe(false);
    expect(g.player.totems).toEqual({});
    expect(g.takeEvents().some((e) => e.type === 'chat' && e.segs.join('').includes('Tu ne connais pas ce totem.'))).toBe(true);
    expect(setTotem(g, 'fire', 'Searing Totem')).toBe(true);
    expect(setTotem(g, 'fire', 'Searing Totem')).toBe(false);
    expect(setTotem(g, 'fire', null)).toBe(true);
    expect(setTotem(g, 'fire', null)).toBe(false);
    expect(shaman(12, 'dps').dispatch({ type: 'setTotem', element: 'wind' as never, line: null })).toBe(false);
  });

  it('says it in the chat, for the next fight', () => {
    const g = shaman(30, 'dps');
    g.takeEvents();
    setTotem(g, 'fire', NO_TOTEM);
    setTotem(g, 'earth', 'Stoneskin Totem');
    const text = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
    expect(text).toContain('Feu : Aucun, au prochain combat.');
    expect(text).toContain('Terre : Totem de Peau de pierre, au prochain combat.');
  });

  it('the options: « Par défaut », every line (with its spell once learned), « Aucun »', () => {
    const g = shaman(12, 'dps');
    const water = totemOptions(g, 'water');
    expect(water.map((o) => [o.kind, o.label, !!o.spell])).toEqual([['auto', 'Par défaut', false], ['line', 'Totem guérisseur', false], ['line', 'Totem de Source de mana', false], ['line', 'Totem de purification du poison', false], ['line', 'Totem de purification des maladies', false], ['line', 'Totem de résistance au Feu', false], ['line', 'Totem de Marée de mana', false], ['none', 'Aucun', false]]);
    const earth = totemOptions(g, 'earth');
    expect(earth.map((o) => o.value)).toEqual([null, 'Earthbind Totem', 'Stoneclaw Totem', 'Strength of Earth Totem', 'Stoneskin Totem', 'Tremor Totem', NO_TOTEM]);
    expect(earth.filter((o) => o.spell).map((o) => o.spell!.line)).toEqual(['Earthbind Totem', 'Stoneclaw Totem', 'Strength of Earth Totem', 'Stoneskin Totem']);
    const air = totemOptions(g, 'air');
    expect(air.map((o) => o.value)).toEqual([null, 'Grounding Totem', 'Nature Resistance Totem', 'Windfury Totem', 'Windwall Totem', 'Grace of Air Totem', 'Tranquil Air Totem', 'Sentry Totem', NO_TOTEM]);
    expect(air.some((o) => o.spell)).toBe(false);
  });
});

describe('the drops', () => {
  it('are the highest rank known of each pick, in element order', () => {
    const drops = totemDrops(CONTENT, 'Chaman', 'dps', null, 45, false);
    expect(names(drops)).toEqual(['Strength of Earth Totem', 'Searing Totem', 'Mana Spring Totem']);
    // The rank of the level: Strength of Earth 38, Searing 40, Mana Spring 36 (their ranks' levels).
    const rankLevel = (line: string, id: number): number => CONTENT.classSpells.Chaman.lines.find((l) => l.line === line)!.ranks.find((r) => r.id === id)!.level;
    expect(drops.map((d, i) => rankLevel(['Strength of Earth Totem', 'Searing Totem', 'Mana Spring Totem'][i], d.spell.id))).toEqual([38, 40, 36]);
    expect(drops.map((d) => d.element)).toEqual(['earth', 'fire', 'water']);
    for (const d of drops) {
      expect(d.spell.effects.some((e) => e.kind === 'summon' && e.what === 'totem')).toBe(true);
      expect(d.totemSpell).not.toBeNull();
    }
  });

  it('follow the hero’s picks: none drops nothing of that element, a pin is used, the rest stays automatic', () => {
    const g = shaman(45, 'dps');
    setTotem(g, 'water', NO_TOTEM);
    setTotem(g, 'earth', 'Stoneskin Totem');
    expect(names(heroTotemDrops(g))).toEqual(['Stoneskin Totem', 'Searing Totem']);
    // In a seat that is not the hero's spec: the seat's defaults, whatever the picks.
    expect(names(heroTotemDrops(g, 'heal', false))).toEqual(['Stoneskin Totem', 'Searing Totem', 'Healing Stream Totem']);
    expect(names(heroTotemDrops(g, 'heal', true))).toEqual(['Stoneskin Totem', 'Searing Totem', 'Mana Spring Totem', 'Windfury Totem']);
    // Their own seat: the picks.
    expect(names(heroTotemDrops(g, 'dps'))).toEqual(['Stoneskin Totem', 'Searing Totem']);
    // A pinned line that is not learned is automatic; the rank is the highest known.
    const picks = { earth: 'Strength of Earth Totem' } as const;
    expect(names(totemDrops(CONTENT, 'Chaman', 'dps', new Set(), 45, false, picks))).toEqual([]);
    const known = new Set(CONTENT.classSpells.Chaman.lines.find((l) => l.line === 'Stoneskin Totem')!.ranks.filter((r) => r.level <= 20).map((r) => r.id));
    expect(totemDrops(CONTENT, 'Chaman', 'dps', known, 45, false, picks).map((d) => d.spell.line)).toEqual(['Stoneskin Totem']);
  });

  it('a class without totems drops none', () => {
    expect(totemDrops(CONTENT, 'Guerrier', 'tank', null, 60, true)).toEqual([]);
  });
});

describe('the command', () => {
  it('is journaled and replays to the same state', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Chaman' }), level: 30, role: 'dps' as const };
    const g = new Game({ content: CONTENT, seed: 6, save });
    g.advance(2000);
    expect(g.dispatch({ type: 'setTotem', element: 'earth', line: 'Stoneskin Totem' })).toBe(true);
    g.advance(1000);
    expect(g.dispatch({ type: 'setTotem', element: 'fire', line: 'none' })).toBe(true);
    g.advance(1000);
    expect(g.dispatch({ type: 'setTotem', element: 'water', line: 'Healing Stream Totem' })).toBe(true);
    expect(g.player.totems).toEqual({ earth: 'Stoneskin Totem', fire: 'none', water: 'Healing Stream Totem' });
    g.advance(1000);
    expect(g.journal.map((j) => j.cmd.type)).toEqual(['setTotem', 'setTotem', 'setTotem']);
    const again = replay({ seed: 6, content: CONTENT, save }, g.journal, g.tick);
    expect(again.player.totems).toEqual(g.player.totems);
    expect(fingerprint(again)).toBe(fingerprint(g));
  });

  it('the picks survive the save', () => {
    const g = shaman(30, 'dps');
    setTotem(g, 'earth', 'Stoneskin Totem');
    setTotem(g, 'fire', NO_TOTEM);
    const back = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), toSave(g.player), CONTENT);
    expect(back.totems).toEqual({ earth: 'Stoneskin Totem', fire: 'none' });
    expect(new Game({ content: CONTENT, seed: 1, save: back }).player.totems).toEqual({ earth: 'Stoneskin Totem', fire: 'none' });
  });
});

describe('the bar', () => {
  it('refuses a totem line: not on the bar, not placed, not played from a saved bar', () => {
    for (const line of totemLines(CONTENT, 'Chaman')) expect(onBar(CONTENT, 'Chaman', line), line).toBe(false);
    expect(onBar(CONTENT, 'Chaman', 'Lightning Bolt')).toBe(true);
    const g = shaman(45, 'dps');
    expect(placeSpell(g, 'Searing Totem', 0)).toBe(false);
    expect(g.player.bar).toBeNull();
    // A saved bar still holding a totem line (an older save): the slot is empty on load.
    const old = shaman(45, 'dps', { bar: ['Lightning Bolt', 'Searing Totem', 'Earth Shock'] });
    expect(old.player.bar).toEqual(['Lightning Bolt', null, 'Earth Shock']);
  });
});
