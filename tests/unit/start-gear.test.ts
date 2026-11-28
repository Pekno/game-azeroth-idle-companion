import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bestSlot, fillsSlot, isUpgrade, wants } from '../../src/sim/items.ts';
import { fullGreenGs, recommendedGs } from '../../src/sim/levels.ts';
import { equip, isUp, newSave } from '../../src/sim/player.ts';
import { generateGear } from '../../src/sim/mate-gear.ts';
import { Game } from '../../src/sim/game.ts';
import { RACE_OF_CHR } from '../../tools/lib/races.ts';
import type { Item } from '../../src/sim/types.ts';
import { BASE, CONTENT } from './helpers/content.ts';

/** The client's ChrClasses ids (tools/import-cmangos/config.json `classes`). */
const CLASS_OF_ID: Record<string, string> = { 1: 'Guerrier', 2: 'Paladin', 3: 'Chasseur', 4: 'Voleur', 5: 'Prêtre', 7: 'Chaman', 8: 'Mage', 9: 'Démoniste', 11: 'Druide' };

const hero = (cls: string, race: string, level = 1) => {
  const g = new Game({ seed: 3, content: CONTENT, save: { ...newSave(CONTENT, { name: 'Test', cls, race }), spells: null } });
  g.player.level = level;
  return g;
};
const template = (test: (it: Item) => boolean): Item => {
  const found = Object.values(CONTENT.items).find(test);
  if (!found) throw new Error('no such item in the world');
  return found;
};

describe('the starting outfit', () => {
  it('every race × class wears what the client’s CharStartOutfit says, each item with a place on the doll', () => {
    // The table the importer read, when the export is there (local/client is gitignored); the world's own checks otherwise.
    let rows: string[][] = [];
    try {
      rows = readFileSync('local/client/CharStartOutfit.csv', 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(';'));
    } catch {
      rows = [];
    }
    for (const race of BASE.races) {
      for (const cls of race.classes ?? []) {
        const ids = CONTENT.startOutfits[race.id]?.[cls];
        expect(ids?.length, `${race.id} ${cls}`).toBeGreaterThan(0);
        for (const id of ids!) expect(CONTENT.items[id]?.slot, `${race.id} ${cls} ${id}`).toBeDefined();
        const row = rows.find((r) => RACE_OF_CHR[Number(r[7])] === race.id && CLASS_OF_ID[r[1]] === cls);
        if (row) {
          const client = new Set(row[6].split(','));
          for (const id of ids!) expect(client.has(id.slice(5)), `${race.id} ${cls} ${id}`).toBe(true);
        }
      }
    }
  });

  it('a new hero wears it: Classic’s names, a weapon in hand, the legs and feet covered, no invented piece', () => {
    const g = hero('Guerrier', 'humain');
    const E = g.player.equipment;
    expect(E.weapon?.name).toBe('Worn Shortsword');
    expect(E.offhand?.name).toBe('Worn Wooden Shield');
    expect(E.legs?.name).toBe('Recruit\'s Pants');
    expect(E.feet?.name).toBe('Recruit\'s Boots');
    expect(E.head).toBeUndefined();
    // A caster has a robe in the chest slot, and her shirt under it in its own: both are worn (#72).
    expect(hero('Mage', 'humain').player.equipment.chest?.name).toBe('Apprentice\'s Robe');
    expect(hero('Mage', 'humain').player.equipment.shirt?.slot).toBe('shirt');
  });

  it('a shirt sits in its own slot, and the chest slot stays empty until a chest piece the hero can wear comes (#72)', () => {
    const g = hero('Guerrier', 'humain', 11);
    const shirt = g.player.equipment.shirt!;
    expect(shirt.name).toBe('Recruit\'s Shirt');
    expect(shirt.slot).toBe('shirt');
    expect(g.player.equipment.chest).toBeUndefined();
    // A leather tunic doesn't suit a warrior's spec: he wouldn't want it, but it beats a bare chest.
    const tunic = { ...template((it) => it.slot === 'chest' && it.type === 'Cuir' && it.quality === 'white' && !it.req), id: undefined };
    expect(wants(tunic, CONTENT, 'Guerrier', g.player.role, 11)).toBe(false);
    expect(isUp(g, tunic)).toBe(true);
    g.player.bag.push(tunic);
    equip(g, tunic, true);
    expect(g.player.equipment.chest).toBe(tunic);
    expect(g.player.equipment.shirt).toBe(shirt);
  });

  it('no starting shirt ever reaches a teammate', () => {
    const shirts = new Set(Object.entries(CONTENT.items).filter(([, it]) => it.slot === 'shirt').map(([id]) => id));
    expect(shirts.size).toBeGreaterThan(0);
    for (const level of [1, 2, 5]) {
      const gear = generateGear(CONTENT, { name: `Mate${level}`, cls: 'Guerrier', role: 'dps', level }, 1);
      for (const id of Object.values(gear)) expect(shirts.has(id as string)).toBe(false);
    }
  });
});

describe('an empty slot', () => {
  it('takes a wearable piece that doesn’t suit the spec, and a piece that does replaces it', () => {
    const g = hero('Guerrier', 'humain', 11);
    const cuffs = template((it) => it.slot === 'wrist' && it.type === 'Cuir' && it.quality === 'white' && !it.req);
    expect(g.player.equipment.wrist).toBeUndefined();
    expect(isUpgrade(g.player, cuffs, CONTENT)).toBe(false);
    expect(fillsSlot(g.player, cuffs, CONTENT)).toBe(true);
    // Once filled, a low-fit piece no longer counts as filling: only the normal gain does.
    g.player.equipment.wrist = cuffs;
    expect(fillsSlot(g.player, cuffs, CONTENT)).toBe(false);
    expect(isUp(g, cuffs)).toBe(false);
  });

  it('takes no gray, nothing the class can’t wear and nothing above the hero’s level', () => {
    const g = hero('Mage', 'humain', 5);
    const gray = template((it) => it.slot === 'wrist' && it.quality === 'gray' && it.type === 'Tissu');
    const plate = template((it) => it.slot === 'wrist' && it.type === 'Plaques');
    const later = template((it) => it.slot === 'wrist' && it.type === 'Tissu' && (it.req ?? 0) > 20);
    expect(fillsSlot(g.player, gray, CONTENT)).toBe(false);
    expect(fillsSlot(g.player, plate, CONTENT)).toBe(false);
    expect(fillsSlot(g.player, later, CONTENT)).toBe(false);
  });

  it('an off-hand piece never takes a two-hander’s place, whatever its score: the hero keeps a weapon', () => {
    const g = hero('Mage', 'humain', 20);
    expect(g.player.equipment.weapon?.hand).toBe('two');
    const held = template((it) => it.slot === 'offhand' && it.kind === 'offhand' && it.quality === 'blue' && (it.req ?? 0) <= 20);
    // On the score alone it would win.
    expect(bestSlot(g.player, held, CONTENT)!.gain).toBeGreaterThan(0);
    expect(isUpgrade(g.player, held, CONTENT)).toBe(false);
    expect(isUp(g, held)).toBe(false);
  });
});

describe('the recommended gear', () => {
  it('asks for what a hero wears early, and for a full green doll from where they catch up', () => {
    expect(recommendedGs(16)).toBeLessThan(fullGreenGs(16) * 0.6);
    expect(recommendedGs(60)).toBe(fullGreenGs(60));
    // It never falls as the levels go up.
    for (let level = 2; level <= 60; level++) expect(recommendedGs(level)).toBeGreaterThanOrEqual(recommendedGs(level - 1));
  });
});
