import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { beastPetSpec, casterPetSpec, heroSpec, starterEquipment } from '../../src/render/actor.ts';
import { petSpot } from '../../src/render/slots.ts';
import { raceById, racesFor } from '../../src/sim/hero.ts';
import { fxPetOf } from '../../src/workshop/spellfx-pet.ts';
import { CONTENT } from './helpers/content.ts';

/* The pet the workshop's Spell effects puts beside the caster: from the data (the race's beast, the first demon), no creature named. */

const SHEETS = join(import.meta.dirname, '../../src/assets/sheets/monsters');
const hunterRaces = racesFor(CONTENT, 'Chasseur');

describe('the workshop pet of a class', () => {
  it('is the race’s beast for a hunter, with its own lines (Growl and Bite at least) and a baked sheet', () => {
    expect(hunterRaces.length).toBe(5);
    for (const r of hunterRaces) {
      const pet = fxPetOf(CONTENT, 'Chasseur', r.id)!;
      expect(pet, r.id).not.toBeNull();
      expect(pet.display).toBe(raceById(CONTENT, r.id)!.pet!.display);
      expect(pet.name).toBe(r.pet!.name);
      expect(pet.demon).toBe(false);
      expect(pet.caster).toBe(false);
      expect(pet.lines.map((l) => l.line)).toEqual(expect.arrayContaining(['Growl', 'Bite']));
      // A beast with no sheet is an error of the bake, never a stand-in.
      expect(existsSync(join(SHEETS, `${pet.display}.png`)), `${r.id}: ${pet.name} display ${pet.display}`).toBe(true);
    }
  });

  it('is the Imp for a warlock, a caster with its three lines, drawn from a baked sheet', () => {
    const pet = fxPetOf(CONTENT, 'Démoniste', 'humain')!;
    expect(pet.creature).toBe('npc:416');
    expect(pet.demon).toBe(true);
    expect(pet.caster).toBe(true);
    expect(pet.lines.map((l) => l.line)).toEqual(['Blood Pact', 'Fire Shield', 'Firebolt']);
    expect(existsSync(join(SHEETS, `${pet.display}.png`))).toBe(true);
  });

  it('is none for a class that has no pet', () => {
    for (const cls of Object.keys(CONTENT.classSpells)) {
      if (cls === 'Chasseur' || cls === 'Démoniste') continue;
      const race = racesFor(CONTENT, cls)[0].id;
      expect(fxPetOf(CONTENT, cls, race), cls).toBeNull();
    }
  });

  it('keeps its lines out of the heroes’ rows: no class line is named like a `pet:` hash key', () => {
    for (const cls of Object.keys(CONTENT.classSpells)) {
      for (const l of CONTENT.classSpells[cls].lines) expect(l.line.startsWith('pet:'), `${cls} ${l.line}`).toBe(false);
    }
  });
});

describe('the pet’s place and look in the preview, as the scene has them', () => {
  const owner = 100;
  it('stands in front of its owner when it swings and behind when it casts, on the line of the pets', () => {
    expect(petSpot(owner, false)[0]).toBe(owner + 13);
    expect(petSpot(owner, true)[0]).toBe(owner - 13);
    expect(petSpot(owner, false)[1]).toBe(petSpot(owner, true)[1]);
    expect(petSpot(owner, false, 1)[1]).toBeLessThan(petSpot(owner, false, 0)[1]);
  });

  it('is a melee for a beast and a caster of its first damage line’s school for the Imp', () => {
    const hero = heroSpec(CONTENT, { cls: 'Chasseur', race: 'orc', gender: 'm', equipment: starterEquipment(CONTENT, 'Chasseur', 'orc') });
    expect(beastPetSpec(hero).look.attack).toBe('melee');
    const imp = casterPetSpec(CONTENT, 'npc:416', hero);
    expect(imp.look.attack).toBe('cast');
    expect(imp.look.school).toBe('fire');
  });
});
