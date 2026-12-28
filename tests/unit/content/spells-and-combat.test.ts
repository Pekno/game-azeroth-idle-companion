import { describe, expect, it } from 'vitest';
import { BASE, CONTENT, cloneContent } from '../helpers/content.ts';
import { petLineOf, petLines, validateContent } from '../../../src/content/index.ts';
import { creatureDisplays, minionDisplays, totemDisplays } from '../../../src/content/displays.ts';
import { onBar } from '../../../src/sim/uses.ts';
import { type Loose, loose } from './shared.ts';

describe('the shaman’s totems', () => {
  const summons = (cls: string): string[] =>
    CONTENT.classSpells[cls].lines.filter((l) => CONTENT.spells[l.ranks[0].id].effects.some((e) => e.kind === 'summon' && e.what === 'totem')).map((l) => l.line);

  it('the shaman declares them and validates; every class line that summons a totem is listed once', () => {
    expect(validateContent(CONTENT).filter((e) => /totem/i.test(e))).toEqual([]);
    const def = BASE.classes.Chaman.hero!.totems!;
    const listed = Object.values(def.elements).flat();
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual(summons('Chaman').sort());
    expect(def.elements).toEqual({ earth: ['Earthbind Totem', 'Stoneclaw Totem', 'Strength of Earth Totem', 'Stoneskin Totem', 'Tremor Totem'], fire: ['Searing Totem', 'Fire Nova Totem', 'Magma Totem', 'Flametongue Totem', 'Frost Resistance Totem'], water: ['Healing Stream Totem', 'Mana Spring Totem', 'Poison Cleansing Totem', 'Disease Cleansing Totem', 'Fire Resistance Totem', 'Mana Tide Totem'], air: ['Grounding Totem', 'Nature Resistance Totem', 'Windfury Totem', 'Windwall Totem', 'Grace of Air Totem', 'Tranquil Air Totem', 'Sentry Totem'] });
    for (const cls of Object.keys(CONTENT.classes)) if (cls !== 'Chaman') expect(summons(cls), cls).toEqual([]);
  });

  it('the totems are not rotation lines: the shaman’s default rotations hold none and the bar refuses them', () => {
    for (const role of ['heal', 'dps'] as const) for (const n of BASE.classes.Chaman.hero!.rotations![role]!) expect(summons('Chaman')).not.toContain(n);
    for (const n of summons('Chaman')) expect(onBar(CONTENT, 'Chaman', n), n).toBe(false);
  });

  it('reports an unknown element, a line that is no totem, a totem listed twice or not at all, and a default of another element', () => {
    const a = loose();
    a.classes.Chaman.hero.totems.elements.wind = ['Searing Totem'];
    expect(validateContent(a).join(' ')).toMatch(/classes\.Chaman\.hero\.totems\.elements\.wind: unknown element "wind"/);
    const b = loose();
    b.classes.Chaman.hero.totems.elements.fire.push('Lightning Bolt');
    expect(validateContent(b).join(' ')).toMatch(/totems\.elements\.fire: "Lightning Bolt" does not summon a totem/);
    const c = loose();
    c.classes.Chaman.hero.totems.elements.fire.push('Stoneskin Totem');
    expect(validateContent(c).join(' ')).toMatch(/"Stoneskin Totem" is already listed under "earth"/);
    const d = loose();
    d.classes.Chaman.hero.totems.elements.water = ['Healing Stream Totem'];
    expect(validateContent(d).join(' ')).toMatch(/the totem line "Mana Spring Totem" is listed under no element/);
    const e = loose();
    e.classes.Chaman.hero.totems.defaults.dps.fire = ['Stoneskin Totem'];
    expect(validateContent(e).join(' ')).toMatch(/totems\.defaults\.dps\.fire: "Stoneskin Totem" is not one of the lines listed under "fire"/);
    const f = loose();
    f.classes.Chaman.hero.totems.defaults.healer = { fire: ['Searing Totem'] };
    expect(validateContent(f).join(' ')).toMatch(/totems\.defaults\.healer: "healer" isn't one of the class's roles/);
    const h = loose();
    delete h.classes.Chaman.hero.totems;
    expect(validateContent(h).join(' ')).toMatch(/the class has totem lines/);
  });
});

describe('the classes’ postures', () => {
  const lines = (cls: string) => CONTENT.classSpells[cls].lines;

  it('every class but the Priest declares one, and every posture def validates', () => {
    const kinds = Object.fromEntries(Object.entries(BASE.classes).filter(([, c]) => c.hero).map(([id, c]) => [id, c.hero!.posture?.kind]));
    expect(kinds).toEqual({ Guerrier: 'stance', Paladin: 'aura', Chasseur: 'aspect', Voleur: 'stealth', Prêtre: undefined, Chaman: 'imbue', Mage: 'armor', Démoniste: 'demon', Druide: 'form' });
    expect(validateContent(CONTENT).filter((e) => /posture|minionNames/.test(e))).toEqual([]);
    const warrior = BASE.classes.Guerrier.hero!.posture!;
    expect(warrior).toMatchObject({ required: true, label: 'Posture', lines: ['Battle Stance', 'Defensive Stance', 'Berserker Stance'] });
    expect(BASE.classes.Druide.hero!.posture!.defaults).toEqual({ tank: ['Bear Form'], dps: ['Moonkin Form', 'Prowl', 'Cat Form'], heal: [] });
    expect(lines('Guerrier').find((l) => l.line === 'Battle Stance')!.ranks[0].level).toBe(1);
  });

  it('reports a posture line that is not the class’s, a kind that doesn’t match the effects, and a required posture with no default at level 1', () => {
    const a = loose();
    a.classes.Guerrier.hero.posture.lines.push('Moonfire');
    expect(validateContent(a).join(' ')).toMatch(/classes\.Guerrier\.hero\.posture\.lines: "Moonfire" is not a line of the class's spells/);
    const b = loose();
    b.classes.Voleur.hero.posture.kind = 'demon';
    expect(validateContent(b).join(' ')).toMatch(/posture\.lines: "Stealth" has a rank .* whose effects don't match the kind "demon"/);
    const c = loose();
    c.classes.Guerrier.hero.posture.defaults.tank = ['Defensive Stance'];
    expect(validateContent(c).join(' ')).toMatch(/posture\.defaults\.tank: a required posture needs a default with a rank at level 1/);
    const d = loose();
    d.classes.Druide.hero.posture.defaults.dps = ['Maul'];
    expect(validateContent(d).join(' ')).toMatch(/posture\.defaults\.dps: "Maul" is not one of the posture's lines/);
    const e = loose();
    e.classes.Druide.hero.posture.defaults.healer = ['Bear Form'];
    expect(validateContent(e).join(' ')).toMatch(/posture\.defaults\.healer: "healer" isn't one of the class's roles/);
  });

  it('names every minion a class summons as a pet, and draws their displays and the druids’ travel form', () => {
    expect(Object.keys(BASE.minionNames).sort()).toEqual(['npc:1860', 'npc:1863', 'npc:416', 'npc:417']);
    const e = loose();
    delete e.minionNames['npc:1863'];
    expect(validateContent(e).join(' ')).toMatch(/minionNames\.npc:1863: npc:1863 is summoned as a pet by Summon Succubus and has no French name/);
    expect(minionDisplays(CONTENT)).toEqual([850, 1132, 4162, 4449]);
    const all = creatureDisplays(CONTENT);
    expect(all).toContain(918);
    for (const d of minionDisplays(CONTENT)) expect(all).toContain(d);
    expect(BASE.races.filter((r) => r.forms?.travel).map((r) => r.id)).toEqual(['elfe-de-la-nuit', 'tauren']);
    const f = loose();
    f.races.find((r: Loose) => r.id === 'tauren').forms.travel = 0;
    expect(validateContent(f).join(' ')).toMatch(/forms: expected \{ bear, cat, travel\?, moonkin\? \}/);
  });

  it('draws the shaman’s totems from the displays their creatures wear: one model per element (water, earth, fire, air) and the Fire Nova’s', () => {
    expect(totemDisplays(CONTENT)).toEqual([4587, 4588, 4589, 4590, 4683]);
    const all = creatureDisplays(CONTENT);
    for (const d of totemDisplays(CONTENT)) expect(all).toContain(d);
  });

  it('imports the forms, the stances, Stealth and its openers, and the mage’s conjuring', () => {
    const first = (cls: string, line: string) => CONTENT.spells[lines(cls).find((l) => l.line === line)!.ranks[0].id];
    expect(first('Guerrier', 'Defensive Stance').effects).toEqual([{ kind: 'shapeshift', form: 'defensive', passives: [7376] }]);
    expect(first('Guerrier', 'Berserker Stance').effects).toEqual([{ kind: 'shapeshift', form: 'berserker', passives: [7381] }]);
    expect(first('Guerrier', 'Whirlwind').stances).toBe(262144);
    expect(first('Voleur', 'Stealth').effects[0]).toEqual({ kind: 'shapeshift', form: 'stealth' });
    for (const n of ['Garrote', 'Ambush', 'Cheap Shot']) expect(first('Voleur', n).stances, n).toBe(536870912);
    expect(first('Druide', 'Travel Form').effects[0]).toEqual({ kind: 'shapeshift', form: 'travel', passives: [5419] });
    expect(first('Mage', 'Conjure Food').effects).toEqual([{ kind: 'conjure', supply: 'food', n: 2, tier: { level: 1, name: 'Conjured Muffin', heal: 61, seconds: 18 } }]);
    expect(first('Mage', 'Conjure Water').effects[0]).toMatchObject({ kind: 'conjure', supply: 'drink', tier: { name: 'Conjured Water' } });
  });
});

describe('the world’s spells and combat numbers', () => {
  const lines = (cls: string) => CONTENT.classSpells[cls].lines;

  it('give every playable class its curated lines, every rank from level 1 to 60, with the trainers’ prices', () => {
    expect(Object.keys(CONTENT.classSpells).sort()).toEqual(Object.keys(BASE.classes).filter((c) => BASE.classes[c].hero).sort());
    for (const [cls, c] of Object.entries(CONTENT.classSpells)) {
      expect(c.lines.length, cls).toBeGreaterThanOrEqual(11);
      for (const l of c.lines) {
        expect(l.fr, `${cls} ${l.line}`).toBeTruthy();
        for (const r of l.ranks) {
          expect(CONTENT.spells[r.id], `${cls} ${l.line} r${r.rank}`).toBeTruthy();
          expect(r.level).toBeGreaterThanOrEqual(1);
          expect(r.level).toBeLessThanOrEqual(60);
          expect(r.price).toBeGreaterThanOrEqual(0);
        }
      }
      // Trainers teach for gold: most ranks cost something, the starting spells (level 1) nothing.
      expect(c.lines.flatMap((l) => l.ranks).filter((r) => r.price > 0).length, cls).toBeGreaterThan(30);
      for (const s of c.start) expect(lines(cls).some((l) => l.ranks.some((r) => r.id === s)), `${cls} ${s}`).toBe(true);
    }
  });

  it('parse the mage’s Fireball: 12 ranks ending at 25306, base points + dice, the level part raw', () => {
    const fb = lines('Mage').find((l) => l.line === 'Fireball')!;
    expect(fb.ranks).toHaveLength(12);
    expect(fb.ranks.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(fb.ranks[11].id).toBe(25306);
    const r1 = CONTENT.spells[fb.ranks[0].id];
    expect(r1).toMatchObject({ castMs: 1500, cost: 30, power: 'mana', gcdMs: 1500, school: 'fire', level: 1 });
    expect(r1.effects[0]).toMatchObject({ kind: 'damage', school: 'fire', min: 14, max: 22, perLevel: 0.6 });
    expect(r1.effects[1]).toMatchObject({ kind: 'aura', aura: 'dot', min: 1, max: 1, periodMs: 2000 });
    // Rank 12: 596 to 760 at its own level, plus 3.8 per level above it (the engine adds that part).
    const r12 = CONTENT.spells[25306];
    expect(r12.effects[0]).toMatchObject({ kind: 'damage', min: 596, max: 760, perLevel: 3.8 });
    expect(r12.spellLevel).toBe(60);
  });

  it('resolve every default rotation: lines of the class, at most 10 a role, no posture, road spell or utility alone in them', () => {
    for (const [id, c] of Object.entries(BASE.classes)) {
      if (!c.hero) continue;
      const names = new Set(lines(id).map((l) => l.line));
      for (const role of c.hero.roles) {
        const list = c.hero.rotations![role]!;
        expect(list.length, `${id} ${role}`).toBeGreaterThan(0);
        // (Ten lines that are no talent's: the lines a talent grants come on top, played by whoever holds the talent.)
        expect(list.filter((n) => !lines(id).find((l) => l.line === n)?.talent).length, `${id} ${role}`).toBeLessThanOrEqual(10);
        for (const n of list) {
          expect(names.has(n), `${id} ${role}: ${n}`).toBe(true);
          expect(onBar(CONTENT, id, n), `${id} ${role}: ${n} is on the bar`).toBe(true);
        }
      }
    }
    // The druid's forms, the rogue's stealth and the warlock's demons are postures now (sim/posture.ts), not rotation lines.
    for (const [cls, line] of [['Druide', 'Bear Form'], ['Druide', 'Cat Form'], ['Démoniste', 'Summon Imp'], ['Paladin', 'Retribution Aura'], ['Mage', 'Frost Armor']] as const) {
      for (const list of Object.values(BASE.classes[cls].hero!.rotations!)) expect(list, `${cls}: ${line}`).not.toContain(line);
    }
    // The rogue opens with Premeditation (a talent's) and Garrote (bit 29: stealth only).
    expect(BASE.classes.Voleur.hero!.rotations!.dps!.slice(0, 2)).toEqual(['Premeditation', 'Garrote']);
  });

  it('refuse a rotation that holds a posture, a road spell or a utility alone', () => {
    const a = cloneContent();
    a.classes.Druide.hero!.rotations!.tank![0] = 'Bear Form';
    expect(validateContent(a).join(', ')).toMatch(/Bear Form.*posture/);
    // A form's own default bar is held to the same: lines of the class, no posture.
    const f = cloneContent();
    f.classes.Druide.hero!.formRotations!.prowl![0] = 'Cat Form';
    expect(validateContent(f).join(', ')).toMatch(/formRotations\.prowl.*Cat Form.*posture/);
    const w = cloneContent();
    w.classes.Druide.hero!.posture!.waits = { Prowl: 'Fireball' };
    expect(validateContent(w).join(', ')).toMatch(/posture\.waits\.Prowl.*Fireball.*not a line/);
    const f2 = cloneContent();
    f2.classes.Druide.hero!.formRotations!.prowl![0] = 'Fireball';
    expect(validateContent(f2).join(', ')).toMatch(/formRotations\.prowl.*Fireball.*not a line/);
    const b = cloneContent();
    b.classes.Druide.hero!.rotations!.heal![0] = 'Travel Form';
    expect(validateContent(b).join(', ')).toMatch(/Travel Form.*road/);
    const c = cloneContent();
    c.classes.Mage.hero!.rotations!.dps![0] = 'Conjure Food';
    expect(validateContent(c).join(', ')).toMatch(/Conjure Food.*utility/);
  });

  it('read the special spells the numbers don’t tell: Heroic Strike, Eviscerate, Slice and Dice, the forms, a totem, a seal', () => {
    const first = (cls: string, line: string) => CONTENT.spells[lines(cls).find((l) => l.line === line)!.ranks[0].id];
    expect(first('Guerrier', 'Heroic Strike')).toMatchObject({ power: 'rage', cost: 15, gcdMs: 0, onNextSwing: true, effects: [{ kind: 'weapon', flat: 11 }] });
    expect(first('Voleur', 'Eviscerate')).toMatchObject({ comboReq: true, power: 'energy' });
    expect(first('Voleur', 'Slice and Dice').durationPerCombo).toBe(3000);
    expect(first('Druide', 'Bear Form').effects).toContainEqual({ kind: 'shapeshift', form: 'bear', passives: [1178, 21178] });
    expect(first('Druide', 'Cat Form').effects).toContainEqual({ kind: 'shapeshift', form: 'cat', passives: [3025] });
    const totem = first('Chaman', 'Strength of Earth Totem').effects[0];
    expect(totem).toMatchObject({ kind: 'summon', what: 'totem', creature: 'npc:5874', totemSpell: 8076 });
    expect(CONTENT.spells[8076].effects[0]).toMatchObject({ kind: 'aura', aura: 'stat', target: 'party' });
    const seals = lines('Paladin').find((l) => l.line === 'Seal of Righteousness')!;
    expect(CONTENT.spells[seals.ranks[0].id].seal).toEqual({ pct: 108, perLevel: 18 });
    expect(CONTENT.spells[seals.ranks[1].id].judgementSpell).toBeGreaterThan(0);
    expect(first('Paladin', 'Judgement').effects).toEqual([{ kind: 'judgement' }]);
    expect(first('Paladin', 'Lay on Hands').effects[0]).toMatchObject({ kind: 'heal', full: true });
    expect(first('Guerrier', 'Execute')).toMatchObject({ execute: true });
    expect(first('Démoniste', 'Life Tap').effects[0]).toMatchObject({ kind: 'lifeTap', amount: 20 });
    // Imp and Voidwalker are the warlock's minions, with their level stats.
    expect(first('Démoniste', 'Summon Imp').effects[0]).toMatchObject({ kind: 'summon', creature: 'npc:416' });
    expect(CONTENT.petStats['npc:416']).toHaveLength(60);
  });

  it('give every creature of a zone, pack and boss its combat sheet, and its spells', () => {
    const entries = new Set<string>();
    for (const z of CONTENT.zones) for (const m of z.mobs) entries.add(m.id.replace(/@.*/, ''));
    for (const d of [...CONTENT.dungeons, ...CONTENT.raids]) {
      for (const b of d.bosses) entries.add(b.id);
      for (const p of d.packs) for (const m of p.mobs) entries.add(m.id);
    }
    for (const e of entries) {
      const c = CONTENT.creatures[e];
      expect(c, e).toBeTruthy();
      expect(c.dmg[1], e).toBeGreaterThanOrEqual(c.dmg[0]);
      expect(c.speedMs, e).toBeGreaterThan(0);
      expect(c.armor, e).toBeGreaterThanOrEqual(0);
    }
    const zoneEntries = [...new Set(CONTENT.zones.flatMap((z) => z.mobs.map((m) => m.id.replace(/@.*/, ''))))];
    expect(zoneEntries.filter((e) => CONTENT.creatures[e].casts?.length).length).toBeGreaterThanOrEqual(1800);
    for (const c of Object.values(CONTENT.creatures)) {
      expect('spells' in c, `${c.id} has no bar of spells any more`).toBe(false);
      for (const l of c.casts ?? []) expect(CONTENT.spells[l.spell], `${c.id} cast ${l.spell}`).toBeTruthy();
    }
    expect(CONTENT.creatures['npc:639']).toMatchObject({ name: 'Edwin VanCleef', dmg: [23, 30], ap: 74, speedMs: 1500, dmgK: 2.45, run: 1.14286 });
    // (SpeedRun: every creature has its own, the first levels' monsters among the slow ones: a Kobold Vermin runs at 6 yd/s.)
    expect(CONTENT.creatures['npc:6'].run).toBeCloseTo(6 / 7, 5);
    const boar = CONTENT.creatures['npc:524'];
    expect(boar.casts!.map((c) => CONTENT.spells[c.spell].name)).toContain('Rushing Charge');
    expect(CONTENT.creatures['npc:11502']).toMatchObject({ dmg: [153.8, 203.9], ap: 268, speedMs: 2800, dmgK: 13 });
    // Every boss of a dungeon or a raid has its casts (an array: empty for a boss declared silent), and none has the old spell list.
    const bosses = [...CONTENT.dungeons, ...CONTENT.raids].flatMap((d) => d.bosses.map((b) => `${d.id} ${b.name}`));
    expect(bosses.length).toBeGreaterThan(150);
    for (const d of [...CONTENT.dungeons, ...CONTENT.raids]) for (const b of d.bosses) {
      expect(Array.isArray(CONTENT.creatures[b.id].casts), `${d.id} ${b.name}`).toBe(true);
      expect('spellList' in CONTENT.creatures[b.id], `${d.id} ${b.name}`).toBe(false);
    }
    // Ragnaros casts his Wrath (25 yards around him) and his Magma Blast.
    expect(CONTENT.creatures['npc:11502'].casts!.map((c) => CONTENT.spells[c.spell].name)).toEqual(['Wrath of Ragnaros', 'Magma Blast']);
    expect(CONTENT.creatures['npc:11502'].casts!.length).toBe(2);
  });

  it('give the classes’ levels, the races’ stats and the pets’ stats, 60 levels each', () => {
    for (const [cls, c] of Object.entries(BASE.classes)) if (c.hero) expect(CONTENT.classLevels[cls], cls).toHaveLength(60);
    for (const r of BASE.races) {
      for (const cls of r.classes ?? Object.keys(CONTENT.classSpells)) expect(CONTENT.raceStats[r.id][cls], `${r.id} ${cls}`).toHaveLength(60);
      if (r.pet) {
        const pet = Object.values(CONTENT.creatures).find((c) => c.name === r.pet!.name && c.display === r.pet!.display)!;
        expect(CONTENT.petStats[pet.id], r.id).toHaveLength(60);
      }
    }
    expect(CONTENT.classLevels.Mage[59].mana).toBeGreaterThan(CONTENT.classLevels.Guerrier[59].mana);
  });

  it('carry the items’ numbers: spell power, mana per 5 s, crit, attack power, resistances, a shield’s block', () => {
    const items = Object.values(CONTENT.items);
    expect(items.find((i) => (i.combat?.sp ?? 0) > 0 && (i.combat?.healing ?? 0) > 0)).toBeTruthy();
    expect(items.some((i) => (i.combat?.mp5 ?? 0) > 0)).toBe(true);
    expect(items.some((i) => (i.combat?.crit ?? 0) > 0)).toBe(true);
    expect(items.some((i) => (i.combat?.ap ?? 0) > 0)).toBe(true);
    expect(items.some((i) => (i.combat?.resist?.fire ?? 0) > 0)).toBe(true);
    expect(items.some((i) => i.slot === 'offhand' && (i.block ?? 0) > 0)).toBe(true);
  });

  it('refuse what the importer left out: an unknown creature on a boss, a rotation line that doesn’t exist, a monster with no sheet', () => {
    const c = loose();
    c.dungeons[0].bosses[0].id = 'npc:0';
    c.classes.Mage.hero.rotations.dps[0] = 'Nulle part';
    delete c.creatures['npc:524'];
    const errors = validateContent(c).join('\n');
    expect(errors).toMatch(/dungeons\[0\]\.bosses\[0\]\.id: unknown creature "npc:0"/);
    expect(errors).toMatch(/classes\.Mage\.hero\.rotations\.dps: "Nulle part" is not a line/);
    expect(errors).toMatch(/zones\[\d+\]\.mobs\[\d+\]\.id: no creature "npc:524"/);
  });
  it('give the warlock’s four demons their ability lines by rank, in rotation order, with Firebolt’s levels from the real spells', () => {
    const names = (id: string) => petLines(CONTENT, id).map((l) => l.line);
    expect(Object.keys(CONTENT.petSpells).sort()).toEqual(['npc:1196', 'npc:1860', 'npc:1863', 'npc:2043', 'npc:2956', 'npc:2958', 'npc:3123', 'npc:416', 'npc:417']);
    expect(names('npc:416')).toEqual(['Blood Pact', 'Fire Shield', 'Firebolt']);
    expect(names('npc:1860')).toEqual(['Sacrifice', 'Torment', 'Suffering']);
    expect(names('npc:1863')).toEqual(['Lash of Pain']);
    expect(names('npc:417')).toEqual(['Tainted Blood', 'Spell Lock', 'Devour Magic']);
    const bolt = petLineOf(CONTENT, 'npc:416', 'Firebolt');
    expect(bolt.fr).toBe('Trait de feu');
    expect(bolt.ranks.map((r) => [r.rank, r.id, r.level, r.price])).toEqual([[1, 3110, 1, 0], [2, 7799, 8, 0], [3, 7800, 18, 0], [4, 7801, 28, 0], [5, 7802, 38, 0], [6, 11762, 48, 0], [7, 11763, 58, 0]]);
    expect(petLines(CONTENT, 'npc:524')).toEqual([]);
    expect(() => petLineOf(CONTENT, 'npc:416', 'Torment')).toThrow(/Unknown spell line/);
  });

  it('give each of the five hunter’s beasts Growl, ranks 1 to 7 at 1/10/20/30/40/50/60, paid in focus (and Bite, the bear’s, the cat’s and the raptor’s Claw: tests/unit/pet-abilities.test.ts)', () => {
    const threats = [50, 65, 110, 170, 240, 320, 415];
    for (const beast of ['npc:1196', 'npc:2043', 'npc:2958', 'npc:2956', 'npc:3123']) {
      expect(CONTENT.petStats[beast], beast).toBeTruthy();
      const lines = petLines(CONTENT, beast);
      expect(lines[0].line, beast).toBe('Growl');
      expect(lines[0].fr, beast).toBe('Grondement');
      expect(lines[0].ranks.map((r) => [r.rank, r.id, r.level, r.price]), beast).toEqual([[1, 2649, 1, 0], [2, 14916, 10, 0], [3, 14917, 20, 0], [4, 14918, 30, 0], [5, 14919, 40, 0], [6, 14920, 50, 0], [7, 14921, 60, 0]]);
      lines[0].ranks.forEach((r, i) => {
        const s = CONTENT.spells[r.id];
        expect(s, `${beast} rank ${r.rank}`).toMatchObject({ power: 'focus', cost: 15, categoryMs: 5000, icon: 'ability_physical_taunt' });
        expect(s.effects).toEqual([{ kind: 'threat', amount: threats[i] }]);
      });
    }
  });

  it('carry the dispel type of a debuff and a minimum range: the hunter’s shots and stings have a dead zone of 8 yards', () => {
    const line = (cls: string, name: string) => CONTENT.classSpells[cls].lines.find((l) => l.line === name)!.ranks.map((r) => CONTENT.spells[r.id]);
    for (const s of line('Démoniste', 'Corruption')) expect(s.dispel).toBe('magic');
    for (const s of line('Démoniste', 'Curse of Agony')) expect(s.dispel).toBe('curse');
    for (const name of ['Arcane Shot', 'Multi-Shot', 'Serpent Sting', 'Scorpid Sting', 'Concussive Shot', 'Volley']) for (const s of line('Chasseur', name)) expect(s.minRange, `${name} ${s.rank}`).toBe(8);
    for (const s of line('Chasseur', 'Raptor Strike')) expect(s.minRange).toBe(0);
    for (const s of Object.values(CONTENT.spells)) {
      expect(typeof s.minRange, `${s.id} ${s.name}`).toBe('number');
      expect(s.minRange, `${s.id} ${s.name}`).toBeLessThanOrEqual(s.range);
    }
  });

  it('refuse a demon with no lines, an unknown creature and a summoned pet with no entry', () => {
    const c = loose();
    c.petSpells['npc:0'] = { lines: [] };
    delete c.petSpells['npc:416'];
    const errors = validateContent(c).join(' ');
    expect(errors).toMatch(/petSpells\.npc:0: expected a creature of the world/);
    expect(errors).toMatch(/petSpells\.npc:416: npc:416 is summoned as a pet/);
  });
});
