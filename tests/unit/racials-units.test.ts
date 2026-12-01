import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BASE, buildContent, type Content } from '../../src/content/index.ts';
import type { RacialDef, SpellDef } from '../../src/content/types.ts';
import { buildParty, enemyUnits, heroUnitOf } from '../../src/sim/combat-party.ts';
import { racialRotation, racialSet, withRacials } from '../../src/sim/combat/racials.ts';
import { emptySet } from '../../src/sim/combat/mods.ts';
import { barViewOf } from '../../src/sim/bar-cells.ts';
import { Game } from '../../src/sim/game.ts';
import { placeSpell, heroRotation } from '../../src/sim/trainer.ts';
import { onBar } from '../../src/sim/uses.ts';
import { bookCells } from '../../src/ui/spellbook-model.ts';
import { personUnit } from '../../src/sim/mate-gear.ts';
import { generateGear } from '../../src/sim/mate-gear.ts';
import type { PvpEnemy } from '../../src/sim/pvp.ts';
import type { Mate } from '../../src/sim/types.ts';
import { WORLD, trainedSave } from './helpers/content.ts';

/* The racial set on every fighting unit (sim/combat/racials.ts, joined in combat/stats.ts heroUnit), on a fixture world.racials: an orc has one stat passive, one pet passive and one active. */

const FURY = 9_000_001;
const world = WORLD as { spells: Record<number, SpellDef> };
const rage = Object.values(world.spells).find((s) => s.power === 'rage' && s.effects.length > 0)!;
const fury: SpellDef = { ...structuredClone(rage), id: FURY, name: 'Fixture Fury', line: 'Fixture Fury', rank: 1, racial: true };
const racials: Record<string, RacialDef[]> = {
  orc: [
    { id: 1, name: 'Fixture Fury', icon: 'spell_nature_bloodlust', kind: 'active', spells: [FURY] },
    { id: 2, name: 'Fixture Hardy', icon: 'spell_nature_bloodlust', kind: 'passive', fx: [{ k: 'stat', aura: 'hpRegen', v: [5] }] },
    { id: 3, name: 'Fixture Command', icon: 'spell_nature_bloodlust', kind: 'passive', fx: [{ k: 'stat', aura: 'hpRegen', v: [7], to: 'pet' }] },
  ],
};
const content = buildContent(BASE, { ...(WORLD as object), spells: { ...world.spells, [FURY]: fury }, racials }) as Content;

const game = (race: string, cls: 'Guerrier' | 'Chasseur' = 'Guerrier'): Game => {
  const g = new Game({ seed: 5, content, save: { ...trainedSave(content, { name: 'Testeur', race, cls, ...(cls === 'Guerrier' ? { role: 'tank' as const } : {}) }), level: 40 } });
  g.settings.invitePolicy = 'none';
  return g;
};
const has = (u: { passives?: Array<{ aura: string; n: number }> }, n: number): boolean => !!u.passives?.some((p) => p.aura === 'hpRegen' && p.n === n);
const fires = (u: { rotation: Array<{ line: string }> }): boolean => u.rotation.some((r) => r.line === 'Fixture Fury');
const mateOf = (race: string, cls: 'Guerrier' | 'Mage' = 'Guerrier'): Mate => ({ name: 'Garrosh', cls, race, gender: 'm', role: cls === 'Mage' ? 'dps' : 'tank', traits: [], known: [], hp: 100, mana: 100, level: 40 });

describe('the racial set', () => {
  it('is the race’s passives as a talent set, with the pet part apart; none for a race without', () => {
    const s = racialSet(content, 'orc');
    expect(s.passives).toHaveLength(1);
    expect(s.pet?.passives).toHaveLength(1);
    expect(racialSet(content, 'orc')).toBe(s);
    expect(racialSet(content, 'humain')).toMatchObject({ passives: [], mods: [], procs: [], scripts: [] });
  });

  it('joins the talents’ set, kept by set and race; the set itself for a race with none', () => {
    const base = emptySet();
    const w = withRacials(content, base, 'orc');
    expect(w.passives).toHaveLength(1);
    expect(withRacials(content, base, 'orc')).toBe(w);
    expect(withRacials(content, base, 'humain')).toBe(base);
  });

  it('rotation: the actives the class can cast, none for a class whose power the spells lack', () => {
    expect(racialRotation(content, 'orc', 'Guerrier', 40).map((r) => r.line)).toEqual(['Fixture Fury']);
    expect(racialRotation(content, 'orc', 'Mage', 40)).toEqual([]);
    expect(racialRotation(content, 'humain', 'Guerrier', 40)).toEqual([]);
  });
});

describe('every unit with a race carries its racials', () => {
  it('the hero', () => {
    const u = heroUnitOf(game('orc'));
    expect(has(u, 5)).toBe(true);
    expect(fires(u)).toBe(true);
    const h = heroUnitOf(game('humain'));
    expect(has(h, 5)).toBe(false);
    expect(fires(h)).toBe(false);
  });

  it('a zone partner (buildParty) and a dungeon mate (personUnit)', () => {
    const g = game('humain');
    g.group.push({ ...mateOf('orc') });
    g.group.push({ ...mateOf('humain'), name: 'Anduin' });
    const { party } = buildParty(g, null);
    const orc = party.find((x) => x.name === 'Garrosh')!;
    expect(has(orc, 5) && fires(orc)).toBe(true);
    const human = party.find((x) => x.name === 'Anduin')!;
    expect(has(human, 5) || fires(human)).toBe(false);
    const who = { name: 'Seat', cls: 'Guerrier' as const, role: 'tank' as const, level: 40 };
    const seat = personUnit(content, { ...who, race: 'orc', rotation: [] }, generateGear(content, who, 0.5));
    expect(has(seat, 5) && fires(seat)).toBe(true);
  });

  it('every player unit of enemyUnits, a hunter’s pet holding the owner’s pet part and a creature none', () => {
    const g = game('humain');
    const e = (name: string, cls: PvpEnemy['cls']): PvpEnemy => ({ name, race: 'orc', cls, gender: 'm', role: 'dps', level: 40, gs: 0.2 });
    const foes = enemyUnits(g, [e('Grom', 'Guerrier'), e('Traque', 'Chasseur')]);
    const players = foes.filter((u) => u.kind === 'mate');
    expect(players).toHaveLength(2);
    for (const u of players) expect(has(u, 5), u.name).toBe(true);
    expect(players.find((u) => u.cls === 'Guerrier')!.rotation.some((r) => r.line === 'Fixture Fury')).toBe(true);
    const owner = players.find((u) => u.cls === 'Chasseur')!;
    expect(owner.petTalents?.passives.some((p) => p.n === 7)).toBe(true);
    const pet = foes.find((u) => u.kind === 'pet')!;
    expect(pet.passives?.some((p) => p.n === 7) ?? false).toBe(true);
    expect(has(pet, 5)).toBe(false);
  });

  it('a pet holds none of its owner’s racials', () => {
    const g = game('orc');
    const pet = enemyUnits(g, [{ name: 'Traque', race: 'nain', cls: 'Chasseur', gender: 'm', role: 'dps', level: 40, gs: 0.2 }]).find((u) => u.kind === 'pet')!;
    expect(pet.passives?.length ?? 0).toBe(0);
    expect(pet.petTalents).toBeUndefined();
  });
});

describe('the invented perks are gone', () => {
  it('no file of src/ names perkK, CONFIG.perks or PerkKind', () => {
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|json)$/.test(e.name) && /perkK|CONFIG\.perks|PerkKind|perkName|perkDesc/.test(readFileSync(p, 'utf8'))) hits.push(p);
      }
    };
    walk('src');
    expect(hits).toEqual([]);
  });
});

describe('the spellbook and the bar', () => {
  it('an active racial is on the bar’s lines, a passive is not', () => {
    expect(onBar(content, 'Guerrier', 'Fixture Fury')).toBe(true);
    expect(onBar(content, 'Guerrier', 'Fixture Hardy')).toBe(false);
  });

  it('« Général » lists the actives as rotation cells and the passives as inert ones, after the class’s lines', () => {
    const g = game('orc');
    const cells = bookCells(content, 'Guerrier', 'orc', new Set(g.player.spells), [], 'general');
    const mine = cells.filter((c) => c.racial);
    expect(mine.map((c) => [c.line.line, c.kind])).toEqual([['Fixture Fury', 'rotation'], ['Fixture Hardy', 'passive'], ['Fixture Command', 'passive']]);
    expect(cells.slice(-3).every((c) => c.racial)).toBe(true);
    expect(bookCells(content, 'Guerrier', 'humain', new Set(g.player.spells), [], 'general').some((c) => c.racial)).toBe(false);
    expect(bookCells(content, 'Guerrier', 'orc', new Set(g.player.spells), [], 'general').filter((c) => c.racial)).toHaveLength(3);
  });

  it('the active is placed on a slot, shown there, and played at that slot; a passive is refused', () => {
    const g = game('orc');
    expect(placeSpell(g, 'Fixture Fury', 0)).toBe(true);
    expect(placeSpell(g, 'Fixture Hardy', 1)).toBe(false);
    const cells = barViewOf(g).cells;
    expect(cells.find((c) => c.line.line === 'Fixture Fury')?.slot).toBe(0);
    expect(heroRotation(g)[0].line).toBe('Fixture Fury');
    // Another race can't place it.
    expect(placeSpell(game('humain'), 'Fixture Fury', 0)).toBe(false);
  });
});
