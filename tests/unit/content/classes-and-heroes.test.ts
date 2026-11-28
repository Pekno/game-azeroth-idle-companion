import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { fill, validateContent } from '../../../src/content/index.ts';
import { canPlay, playableClasses, randomName, validName } from '../../../src/sim/hero.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { loose } from './shared.ts';

describe('the content', () => {
  it('checks the classes’ armor and armorUp, and the world items’ class lock', () => {
    const p = loose();
    p.classes.Druide.hero.armor = 'Satin';
    p.classes.Guerrier.hero.armorUp = { armor: 'Cuir', level: 40 };
    p.classes.Paladin.hero.armorUp = { armor: 'Plaques', level: 1 };
    p.classes.Chasseur.hero.armorUp = 'Mailles';
    const id = Object.keys(p.items).find((k) => p.items[k].slot)!;
    p.items[id].only = ['Barde'];
    const errors = validateContent(p).join('\n');
    expect(errors).toMatch(/Druide\.hero\.armor: expected one of Tissu, Cuir, Mailles, Plaques/);
    expect(errors).toMatch(/Guerrier\.hero\.armorUp\.armor: expected an armor heavier/);
    expect(errors).toMatch(/Paladin\.hero\.armorUp: expected \{ armor, level \}/);
    expect(errors).toMatch(/Chasseur\.hero\.armorUp: expected \{ armor, level \}/);
    expect(errors).toMatch(/\.only: expected a non-empty list of class ids/);
    p.items[id].only = [];
    expect(validateContent(p).join('\n')).toMatch(/\.only: expected a non-empty list/);
  });

  it('checks one spec per role of each class, no other, with known stats and weights in 0..1', () => {
    const p = loose();
    expect(validateContent(p)).toEqual([]);
    delete p.classes.Paladin.hero.specs.heal;
    p.classes.Mage.hero.specs.tank = { name: 'Protection', stats: { sta: 1 }, armor: 1 };
    p.classes.Guerrier.hero.specs.tank.name = '';
    p.classes.Chasseur.hero.specs.dps.stats = { agi: 1.5, luck: 0.5 };
    p.classes.Voleur.hero.specs.dps.armor = -1;
    delete p.classes.Druide.hero.specs;
    const errors = validateContent(p).join('\n');
    expect(errors).toMatch(/Paladin\.hero\.specs\.heal: missing/);
    expect(errors).toMatch(/Mage\.hero\.specs\.tank: "tank" isn't one of the class's roles/);
    expect(errors).toMatch(/Guerrier\.hero\.specs\.tank: expected \{ name, stats, armor \}/);
    expect(errors).toMatch(/Chasseur\.hero\.specs\.dps\.stats\.agi: expected a weight between 0 and 1/);
    expect(errors).toMatch(/Chasseur\.hero\.specs\.dps\.stats\.luck: unknown stat/);
    expect(errors).toMatch(/Voleur\.hero\.specs\.dps\.armor: expected a number between 0 and 1/);
    expect(errors).toMatch(/Druide\.hero\.specs: expected an object/);
  });

  it('the Paladin and the Priest can play DPS (Retribution, Shadow)', () => {
    expect(CONTENT.classes.Paladin.hero!.roles).toEqual(['tank', 'heal', 'dps']);
    expect(CONTENT.classes['Prêtre'].hero!.roles).toEqual(['heal', 'dps']);
    expect(CONTENT.classes.Paladin.hero!.specs.dps!.name).toBe('Vindicte');
    expect(CONTENT.classes['Prêtre'].hero!.specs.dps!.name).toBe('Ombre');
  });

  it('reports broken hero data', () => {
    const p = loose();
    p.races[1].perk = 'flight';
    p.races[2].id = p.races[0].id;
    p.races[3].faction = 'neutre';
    p.hero.defaultClass = 'Barde';
    p.startOutfits.humain.Mage = p.startOutfits.humain.Mage.filter((id: string) => p.items[id].slot !== 'weapon');
    p.startOutfits.humain.Guerrier = ['item:0'];
    delete p.startOutfits.orc.Chaman;
    p.classes.Voleur.hero.roles = ['bard'];
    p.classes.Prêtre.hero.rotations = {};
    const errors = validateContent(p).join('\n');
    expect(errors).toMatch(/races\[1\]\.perk: unknown perk "flight"/);
    expect(errors).toMatch(/races\[2\]\.id: duplicate id/);
    expect(errors).toMatch(/races\[3\]\.faction: unknown faction "neutre"/);
    expect(errors).toMatch(/hero\.defaultClass: expected a playable class/);
    expect(errors).toMatch(/startOutfits\.humain\.Mage: expected a weapon/);
    expect(errors).toMatch(/startOutfits\.humain\.Guerrier: unknown item "item:0"/);
    expect(errors).toMatch(/startOutfits\.orc\.Chaman: expected a non-empty list of items/);
    expect(errors).toMatch(/classes\.Voleur\.hero\.roles/);
    expect(errors).toMatch(/classes\.Prêtre\.hero\.rotations\.heal: expected 1 to 10 line names/);
  });

  it('every class is playable, with a weapon to start and a role to queue for', () => {
    expect(playableClasses(CONTENT)).toEqual(Object.keys(CONTENT.classes));
    for (const c of playableClasses(CONTENT)) {
      const h = CONTENT.classes[c].hero!;
      expect(h.roles.length, c).toBeGreaterThan(0);
      for (const r of h.roles) expect(h.rotations?.[r]?.length, `${c} ${r}`).toBeGreaterThan(0);
    }
  });

  it('each race plays the classes it plays in Classic: no paladin in the Horde, no shaman in the Alliance', () => {
    expect(Object.fromEntries(CONTENT.races.map((r) => [r.id, r.classes]))).toEqual({
      humain: ['Guerrier', 'Paladin', 'Voleur', 'Prêtre', 'Mage', 'Démoniste'],
      nain: ['Guerrier', 'Paladin', 'Chasseur', 'Voleur', 'Prêtre'],
      'elfe-de-la-nuit': ['Guerrier', 'Chasseur', 'Voleur', 'Prêtre', 'Druide'],
      gnome: ['Guerrier', 'Voleur', 'Mage', 'Démoniste'],
      orc: ['Guerrier', 'Chasseur', 'Voleur', 'Chaman', 'Démoniste'],
      'mort-vivant': ['Guerrier', 'Voleur', 'Prêtre', 'Mage', 'Démoniste'],
      tauren: ['Guerrier', 'Chasseur', 'Chaman', 'Druide'],
      troll: ['Guerrier', 'Chasseur', 'Voleur', 'Prêtre', 'Chaman', 'Mage'],
    });
    expect(canPlay(CONTENT, CONTENT.hero.defaultRace, CONTENT.hero.defaultClass)).toBe(true);
  });

  it('reports broken race / class pairs', () => {
    const p = loose();
    p.races[0].classes.push('Barde');
    p.hero.defaultRace = 'humain';
    for (const r of p.races) r.classes = r.classes.filter((c: string) => c !== 'Démoniste');
    // A Horde with no healer: strangers couldn't fill the role.
    for (const r of p.races) if (r.faction === 'horde') r.classes = r.classes.filter((c: string) => !['Prêtre', 'Chaman', 'Druide'].includes(c));
    const errors = validateContent(p).join('\n');
    expect(errors).toMatch(/races\[0\]\.classes: "Barde" is not a playable class/);
    expect(errors).toMatch(/hero\.defaultClass: the race "humain" can't play "Druide"/);
    expect(errors).toMatch(/classes\.Démoniste: no race can play it/);
    expect(errors).toMatch(/roleClasses\.heal: no class the horde races can play/);
  });

  it('races line up 4 and 4 under the two factions, each in its Classic start zone (a 1-10 zone), each with its feminine name', () => {
    for (const f of CONTENT.factions!) expect(CONTENT.races.filter((r) => r.faction === f.id), f.id).toHaveLength(4);
    expect(CONTENT.hero.startZone).toEqual({
      humain: 'zone:12', nain: 'zone:1', gnome: 'zone:1', 'elfe-de-la-nuit': 'zone:141',
      orc: 'zone:14', 'mort-vivant': 'zone:85', tauren: 'zone:215', troll: 'zone:14',
    });
    for (const z of Object.values(CONTENT.hero.startZone)) expect(CONTENT.zones.find((x) => x.id === z), z).toMatchObject({ minLevel: 1, maxLevel: 10 });
    for (const r of CONTENT.races) expect(r.nameF, r.id).toBeTruthy();
  });

  it('hero names: the default is valid and the dice only make valid names', () => {
    expect(validName(CONTENT.hero.defaultName)).toBe(CONTENT.hero.defaultName);
    const r = new Rng(3);
    for (let i = 0; i < 200; i++) {
      const n = randomName(CONTENT, () => r.next());
      expect(validName(n), n).toBe(n);
    }
  });

  it('fills bark placeholders', () => {
    expect(fill('{who} : {n} objets, {missing}', { who: 'Lumifoi', n: 2 })).toBe('Lumifoi : 2 objets, {missing}');
  });
});
