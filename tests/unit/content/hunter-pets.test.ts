import { describe, expect, it } from 'vitest';
import { BASE, CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { loose } from './shared.ts';

/*
 * Classic's hunter pets in the world (issue #225, tools/import-cmangos/hunter-pets.ts): the 17 families with their abilities and modifiers,
 * the one growth, and the tameable creatures; and their validation (validate/hunter-pets.ts).
 */

const HP = CONTENT.hunterPets!;
const lines = (id: number): string[] => HP.families[String(id)].lines.map((l) => l.line);

describe('the hunter pets of the world', () => {
  it('holds the 17 tameable families of 1.12, each with its French name', () => {
    expect(Object.values(HP.families).map((f) => [f.id, f.name, f.fr])).toEqual([
      [1, 'Wolf', 'Loup'], [2, 'Cat', 'Félin'], [3, 'Spider', 'Araignée'], [4, 'Bear', 'Ours'], [5, 'Boar', 'Sanglier'], [6, 'Crocolisk', 'Crocilisque'],
      [7, 'Carrion Bird', 'Charognard'], [8, 'Crab', 'Crabe'], [9, 'Gorilla', 'Gorille'], [11, 'Raptor', 'Raptor'], [12, 'Tallstrider', 'Haut-trotteur'],
      [20, 'Scorpid', 'Scorpide'], [21, 'Turtle', 'Tortue'], [24, 'Bat', 'Chauve-souris'], [25, 'Hyena', 'Hyène'], [26, 'Owl', 'Chouette'], [27, 'Wind Serpent', 'Serpent des vents'],
    ]);
  });

  it('gives each family its own abilities, and every one Growl and Cower by rank', () => {
    expect(HP.general.map((l) => [l.line, l.ranks.map((r) => r.level)])).toEqual([['Growl', [1, 10, 20, 30, 40, 50, 60]], ['Cower', [5, 15, 25, 35, 45, 55]]]);
    expect(lines(1)).toEqual(['Bite', 'Dash', 'Furious Howl']);
    expect(lines(2)).toEqual(['Bite', 'Claw', 'Dash', 'Prowl']);
    expect(lines(5)).toEqual(['Bite', 'Dash', 'Charge']);
    expect(lines(8)).toEqual(['Claw']);
    expect(lines(20)).toEqual(['Claw', 'Scorpid Poison']);
    expect(lines(27)).toEqual(['Bite', 'Dive', 'Lightning Breath']);
    // The ids the importer pinned for the five race beasts are the same spells.
    const bite = HP.families['1'].lines[0].ranks.map((r) => r.id);
    expect(bite).toEqual([17253, 17255, 17256, 17257, 17258, 17259, 17260, 17261]);
    expect(HP.general[0].ranks.map((r) => r.id)).toEqual([2649, 14916, 14917, 14918, 14919, 14920, 14921]);
    for (const f of Object.values(HP.families)) for (const l of f.lines) for (const r of l.ranks) expect(CONTENT.spells[r.id]?.power, `${f.name} ${l.line} ${r.id}`).toBe('focus');
  });

  it('reads each family’s modifiers from its Tamed Pet Passive', () => {
    const mods = (id: number): number[] => { const f = HP.families[String(id)]; return [f.dmgPct, f.armorPct, f.hpPct]; };
    expect(mods(2)).toEqual([10, 0, -2]);
    expect(mods(4)).toEqual([-9, 5, 8]);
    expect(mods(11)).toEqual([10, 3, -5]);
    expect(mods(21)).toEqual([-10, 13, 0]);
    expect(HP.families['5'].passive).toBe(7000);
  });

  it('grows every hunter pet by pet_levelstats of creature 1', () => {
    expect(HP.stats).toHaveLength(60);
    expect(HP.stats[9]).toEqual({ hp: 198, mana: 1, armor: 518, str: 31, agi: 26, sta: 30, int: 22, spi: 23 });
    expect(CONTENT.petStats['npc:2958']).toEqual(HP.stats);
  });

  it('marks the tameable beasts of the world with their family, the five race beasts among them', () => {
    const tame = Object.values(CONTENT.creatures).filter((c) => c.tame);
    expect(tame.length).toBe(528);
    for (const c of tame) expect(c.ctype, c.id).toBe(1);
    const families = new Map(Object.values(HP.families).map((f) => [f.fr, f.id]));
    for (const r of BASE.races) {
      if (!r.pet) continue;
      const c = Object.values(CONTENT.creatures).find((x) => x.name === r.pet!.name && x.display === r.pet!.display)!;
      expect(c.tame?.family, r.id).toBe(families.get(r.pet.family));
    }
    // The creatures whose CreatureSpellData names abilities (what Beast Training learns from them).
    const taught = tame.filter((c) => c.tame!.spells);
    expect(taught.length).toBe(288);
  });
});

describe('the hunter pets’ validation', () => {
  it('passes on the world', () => {
    expect(validateContent(CONTENT).filter((e) => /hunterPets|\.tame/.test(e))).toEqual([]);
  });

  it('reports a rank that is no spell, a broken family, a tame of no family and taught spells of another family', () => {
    const a = loose();
    a.hunterPets.families['1'].lines[0].ranks[0].id = 999999999;
    a.hunterPets.families['2'].id = 3;
    const wolf = Object.values(a.creatures as Record<string, any>).find((c) => c.tame?.family === 1)!;
    wolf.tame = { family: 99 };
    const cat = Object.values(a.creatures as Record<string, any>).find((c) => c.tame?.family === 4 && c.tame.spells)!;
    cat.tame.spells = [24450];
    const errors = validateContent(a).join('\n');
    expect(errors).toMatch(/hunterPets\.families\.1\.lines\[0\]\.ranks\[0\]: expected a rank whose spell is in the world/);
    expect(errors).toMatch(/hunterPets\.families\.2: expected \{ id \(its key\)/);
    expect(errors).toMatch(new RegExp(`creatures\\.${wolf.id}\\.tame: expected \\{ family \\} of a hunterPets family`));
    expect(errors).toMatch(new RegExp(`creatures\\.${cat.id}\\.tame\\.spells: expected ranks of its family`));
  });

  it('refuses a tameable creature in a world with no hunter pets', () => {
    const a = loose();
    delete a.hunterPets;
    expect(validateContent(a).join('\n')).toMatch(/\.tame: a tameable creature in a world with no hunterPets/);
  });
});
