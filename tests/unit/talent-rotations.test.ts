import { describe, expect, it } from 'vitest';
import type { BuildDef, Content } from '../../src/content/types.ts';
import { validateContent } from '../../src/content/validate.ts';
import { rotationOf } from '../../src/sim/bar.ts';
import { buildParty } from '../../src/sim/combat-party.ts';
import { Game } from '../../src/sim/game.ts';
import { buildCount, buildLines, buildPoints, buildRotation, heldLines, matchingVariant, npcTalents, npcVariant, pointsAt } from '../../src/sim/talents.ts';
import { defaultBar } from '../../src/sim/trainer.ts';
import type { ClassId, Mate, Role } from '../../src/sim/types.ts';
import { CONTENT, cloneContent, saveWith } from './helpers/content.ts';
import { picksOfBuild, talentsByName } from './helpers/talents.ts';

/*
 * The rotation a build plays (classes.<cls>.hero.builds: `{ picks, rotation }`, sim/talents.ts buildLines): the validator on a
 * variant's rotation; a person without a talent line on the role's ten lines of before the trees; a build under way playing its
 * variant's list without the lines it does not hold yet, and the whole build its first ten; the hero's automatic bar on the variant
 * their talents look like; a partner of the group on their own variant's.
 */

/** The base before the trees (the commit the class lanes started from) had these default rotations: a person with no talent plays them still. */
const BEFORE: Record<string, Record<string, string[]>> = {
  Guerrier: { tank: ['Charge', 'Bloodrage', 'Battle Shout', 'Shield Block', 'Taunt', 'Sunder Armor', 'Thunder Clap', 'Revenge', 'Heroic Strike', 'Execute'], dps: ['Charge', 'Bloodrage', 'Battle Shout', 'Execute', 'Overpower', 'Rend', 'Whirlwind', 'Sunder Armor', 'Heroic Strike', 'Cleave'] },
  // (Consecration is a talent's line now, as in Classic: a paladin without it plays the rest of the old list.)
  // (Righteous Fury leads the tank's list and Blessing of Protection follows Lay on Hands, as the owner approved with the talent data: both are plain lines of a paladin of any build.)
  Paladin: { tank: ['Righteous Fury', 'Blessing of Might', 'Seal of Righteousness', 'Lay on Hands', 'Blessing of Protection', 'Holy Light', 'Judgement', 'Hammer of Justice', 'Flash of Light'], dps: ['Blessing of Might', 'Seal of Righteousness', 'Lay on Hands', 'Blessing of Protection', 'Hammer of Wrath', 'Judgement', 'Hammer of Justice', 'Flash of Light'] },
  Voleur: { dps: ['Garrote', 'Cheap Shot', 'Slice and Dice', 'Evasion', 'Eviscerate', 'Rupture', 'Kick', 'Kidney Shot', 'Sinister Strike', 'Feint'] },
  Mage: { dps: ['Arcane Intellect', 'Evocation', 'Polymorph', 'Counterspell', 'Frost Nova', 'Cone of Cold', 'Blizzard', 'Arcane Explosion', 'Fire Blast', 'Frostbolt'] },
  Démoniste: { dps: ['Create Soulstone', 'Demon Skin', 'Banish', 'Life Tap', 'Curse of Agony', 'Corruption', 'Immolate', 'Death Coil', 'Drain Life', 'Shadow Bolt'] },
};

const ranksAt = (cls: ClassId, role: Role, variant: number, points: number): Record<number, number> => {
  const out: Record<number, number> = {};
  for (const id of buildPoints(CONTENT, cls, role, variant).slice(0, points)) out[id] = (out[id] ?? 0) + 1;
  return out;
};
const talentLine = (cls: ClassId, name: string): number | undefined => CONTENT.classSpells[cls].lines.find((l) => l.line === name)?.talent;
const every = (fn: (cls: ClassId, role: Role, variant: number, def: BuildDef) => void): void => {
  for (const [cls, c] of Object.entries(CONTENT.classes)) for (const [role, variants] of Object.entries(c.hero?.builds ?? {})) variants!.forEach((def, v) => fn(cls, role as Role, v, def));
};

describe('the validator on a build’s rotation', () => {
  const broken = (fn: (mage: BuildDef[], c: Content) => void): string => {
    const c = cloneContent();
    fn(c.classes.Mage.hero!.builds!.dps!, c);
    return validateContent(c).join('\n');
  };
  const rot = (b: BuildDef): string[] => (b as { rotation: string[] }).rotation;

  it('accepts the real builds, with and without a rotation', () => {
    expect(validateContent(CONTENT)).toEqual([]);
    expect(broken((m) => void (m[0] = picksOfBuild(m[0])))).toBe('');
  });

  it('wants lines of the class, none twice, not the posture, a talent’s line only from the build, and one such line at least', () => {
    const at = 'classes\\.Mage\\.hero\\.builds\\.dps\\[2\\]\\.rotation';
    expect(broken((m) => void rot(m[2]).push('Mortal Strike'))).toMatch(new RegExp(`${at}: "Mortal Strike" is not a line of the class's spells`));
    expect(broken((m) => void rot(m[2]).push('Fireball'))).toMatch(new RegExp(`${at}: a line twice`));
    expect(broken((m) => void rot(m[2]).push('Frost Armor'))).toMatch(new RegExp(`${at}: "Frost Armor" is the class's posture`));
    // The Fire build does not take Ice Barrier.
    expect(broken((m) => void rot(m[2]).push('Ice Barrier'))).toMatch(new RegExp(`${at}: "Ice Barrier" is granted by a talent the build does not take`));
    expect(broken((m) => void ((m[2] as { rotation: string[] }).rotation = ['Fireball', 'Frostbolt']))).toMatch(new RegExp(`${at}: expected at least one line a talent of the build grants`));
    expect(broken((m) => void ((m[2] as { rotation: unknown }).rotation = []))).toMatch(new RegExp(`${at}: expected a list of line names`));
    expect(broken((m) => void ((m[2] as unknown as Record<string, unknown>).bar = ['Fireball']))).toMatch(/builds\.dps\[2\]: expected a list of picks or \{ picks, rotation \}/);
  });
});

describe('the validator on a class’s talentLines', () => {
  const marked = (fn: (marks: Record<string, string>, c: Content) => void): string => {
    const c = cloneContent();
    fn(c.classes.Mage.hero!.talentLines as Record<string, string>, c);
    return validateContent(c).join('\n');
  };
  const at = 'classes\\.Mage\\.hero\\.talentLines';

  it('accepts the real content', () => {
    expect(validateContent(CONTENT)).toEqual([]);
  });

  it('wants every talent line of a rotation marked, with push or room, and nothing else', () => {
    expect(marked((m) => void delete m['Ice Block'])).toMatch(new RegExp(`${at}: "Ice Block" is a talent's line on the role's rotation: mark it "push" or "room"`));
    expect(marked((m) => void (m['Frostbolt'] = 'push'))).toMatch(new RegExp(`${at}\\.Frostbolt: "Frostbolt" is not a line a talent grants`));
    expect(marked((m) => void (m['Ice Block'] = 'maybe'))).toMatch(new RegExp(`${at}\\.Ice Block: "Ice Block": expected "push" or "room"`));
    const off = CONTENT.classSpells.Mage.lines.find((l) => l.talent != null && !CONTENT.classes.Mage.hero!.rotations!.dps!.includes(l.line))!.line;
    expect(marked((m) => void (m[off] = 'push'))).toMatch(new RegExp(`${at}\\.${off}: "${off}" is on no role's rotation`));
  });
});

describe('a talent line marked "room" takes only the free slots', () => {
  const held = (c: Content, names: Record<string, number>) => rotationOf(c, 'Mage', 'dps', talentsByName('Mage', names));
  const roomy = (): Content => {
    const c = cloneContent();
    const r = c.classes.Mage.hero!.rotations!.dps!;
    r.splice(r.indexOf('Arcane Explosion'), 1);
    return c;
  };

  it('Ice Block alone stays off a full bar', () => {
    expect(held(CONTENT, { 'Ice Block': 1 })).toEqual(BEFORE.Mage.dps);
  });

  it('takes a free slot at its listed place', () => {
    const bar = held(roomy(), { 'Ice Block': 1 });
    expect(bar).toHaveLength(10);
    expect(bar.indexOf('Ice Block')).toBe(bar.indexOf('Counterspell') + 1);
    expect(bar[bar.indexOf('Ice Block') + 1]).toBe('Frost Nova');
  });

  it('two room lines and one free slot: the first listed comes in', () => {
    const bar = held(roomy(), { 'Ice Barrier': 1, 'Ice Block': 1 });
    expect(bar).toContain('Ice Barrier');
    expect(bar).not.toContain('Ice Block');
  });

  it('a push line still pushes the last line off', () => {
    const bar = held(CONTENT, { 'Cold Snap': 1 });
    expect(bar).toHaveLength(10);
    expect(bar).toContain('Cold Snap');
    expect(bar).not.toContain('Frostbolt');
  });

  it('push lines win over room lines', () => {
    const bar = held(CONTENT, { 'Cold Snap': 1, 'Ice Block': 1 });
    expect(bar).toContain('Cold Snap');
    expect(bar).not.toContain('Ice Block');
  });
});

describe('who plays what', () => {
  it('a person with no talent line plays the role’s ten lines of before the trees, in their order', () => {
    for (const [cls, roles] of Object.entries(BEFORE)) for (const [role, lines] of Object.entries(roles)) {
      expect(rotationOf(CONTENT, cls, role as Role), `${cls} ${role}`).toEqual(lines);
      for (let v = 0; v < buildCount(CONTENT, cls, role as Role); v++) expect(buildLines(CONTENT, cls, role as Role, {}, v), `${cls} ${role} ${v}`).toEqual(lines);
    }
    // Every class: without a talent, the variant's rotation is not played, and no line of a talent is on the bar.
    every((cls, role, v) => {
      const plain = buildLines(CONTENT, cls, role, {}, v);
      expect(plain, `${cls} ${role} ${v}`).toEqual(rotationOf(CONTENT, cls, role));
      expect(plain.length).toBeLessThanOrEqual(10);
      for (const l of plain) expect(talentLine(cls, l), `${cls} ${l}`).toBeUndefined();
    });
  });

  it('a build plays its variant’s rotation from its first talent line of it: the lines it holds, ten at most, at every level', () => {
    every((cls, role, v, def) => {
      const own = buildRotation(CONTENT, cls, role, v);
      expect(own === null, `${cls} ${role} ${v}`).toBe(Array.isArray(def));
      for (let level = 10; level <= 60; level++) {
        const held = ranksAt(cls, role, v, pointsAt(CONTENT, level));
        const lines = buildLines(CONTENT, cls, role, held, v);
        expect(lines.length, `${cls} ${role} ${v} at ${level}`).toBeLessThanOrEqual(10);
        expect(new Set(lines).size).toBe(lines.length);
        for (const l of lines) {
          const t = talentLine(cls, l);
          expect(t === undefined || !!held[t], `${cls} ${role} ${v} at ${level}: ${l}`).toBe(true);
        }
        if (!own) expect(lines).toEqual(rotationOf(CONTENT, cls, role, held));
        else if (own.some((l) => talentLine(cls, l) !== undefined && held[talentLine(cls, l)!])) expect(lines).toEqual(heldLines(CONTENT, cls, own, held).slice(0, 10));
        else expect(lines).toEqual(rotationOf(CONTENT, cls, role, held));
      }
    });
  });

  it('the Fire mage: Frostbolt until Pyroblast, then the Fire list with Fireball, Pyroblast stepping off the bar when the build is whole', () => {
    const own = buildRotation(CONTENT, 'Mage', 'dps', 2)!;
    // (Pyroblast is a spare after Fireball: its six seconds in the middle of a fight cost more than they give, measured in the report's builds block.)
    expect(own.slice(0, 11)).toEqual(['Arcane Intellect', 'Evocation', 'Polymorph', 'Counterspell', 'Combustion', 'Frost Nova', 'Blast Wave', 'Scorch', 'Fire Blast', 'Fireball', 'Pyroblast']);
    const pyro = talentLine('Mage', 'Pyroblast')!;
    const blast = talentLine('Mage', 'Blast Wave')!;
    const combustion = talentLine('Mage', 'Combustion')!;
    let seen = 0;
    for (let level = 10; level <= 60; level++) {
      const held = ranksAt('Mage', 'dps', 2, pointsAt(CONTENT, level));
      const lines = buildLines(CONTENT, 'Mage', 'dps', held, 2);
      if (!held[pyro] && !held[blast] && !held[combustion]) {
        expect(lines, `level ${level}`).toEqual(BEFORE.Mage.dps);
        continue;
      }
      seen++;
      expect(lines, `level ${level}`).toContain('Fireball');
      // A missing talent line leaves its slot to the next line of the list: Pyroblast is on the bar until Blast Wave and Combustion both are.
      expect(lines, `level ${level}`).toContain('Scorch');
      expect(lines.includes('Pyroblast'), `level ${level}`).toBe(!!held[pyro] && !(held[blast] && held[combustion]));
    }
    expect(seen).toBeGreaterThan(10);
    expect(buildLines(CONTENT, 'Mage', 'dps', ranksAt('Mage', 'dps', 2, 51), 2)).toEqual(own.slice(0, 10));
  });

  it('every complete build keeps what its role cannot do without', () => {
    const full = (cls: ClassId, role: Role, v: number): readonly string[] => buildLines(CONTENT, cls, role, ranksAt(cls, role, v, 51), v);
    // A healer who is alone still has a spell to kill with; a resurrecting class keeps its battle rez and stone.
    for (const v of [0, 1]) expect(full('Prêtre', 'heal', v)).toContain('Smite');
    expect(full('Druide', 'heal', 0)).toContain('Wrath');
    for (const [role, v] of [['tank', 0], ['tank', 1], ['heal', 0]] as Array<[Role, number]>) expect(full('Druide', role, v)[0]).toBe('Rebirth');
    for (const v of [0, 1, 2]) {
      const lock = full('Démoniste', 'dps', v);
      expect(lock[0]).toBe('Create Soulstone');
      expect(lock[lock.length - 1]).toBe('Shadow Bolt');
      expect(lock).toContain('Death Coil');
    }
    for (const v of [0, 1]) expect(full('Voleur', 'dps', v)).toContain('Sinister Strike');
    expect(full('Guerrier', 'dps', 0)).toContain('Mortal Strike');
    expect(full('Guerrier', 'dps', 1)).toContain('Bloodthirst');
    for (const v of [0, 1]) expect(full('Guerrier', 'tank', v)).toEqual(expect.arrayContaining(['Shield Slam', 'Taunt', 'Sunder Armor', 'Heroic Strike']));
  });
});

describe('the hero and the partners', () => {
  it('the hero’s automatic bar follows the build their talents look like, and the role’s without one', () => {
    expect(matchingVariant(CONTENT, 'Mage', 'dps', {})).toBeNull();
    expect(matchingVariant(CONTENT, 'Mage', 'dps', talentsByName('Mage', { Pyroblast: 1 }))).toBe(2);
    expect(matchingVariant(CONTENT, 'Mage', 'dps', talentsByName('Mage', { 'Ice Barrier': 1 }))).toBe(0);
    // (Ice Block is a line of the Frost build: its defensive is on that bar.)
    expect(matchingVariant(CONTENT, 'Mage', 'dps', talentsByName('Mage', { 'Ice Block': 1 }))).toBe(0);
    // (A save keeps only a legal set of talents: the hero here holds the Fire build's points, whole or up to level 58.)
    const bar = (talents: Record<number, number>, level = 60) => defaultBar(new Game({ seed: 1, content: CONTENT, save: saveWith({ cls: 'Mage', race: 'humain', level, talents }) })).filter(Boolean);
    expect(bar({})).toEqual(BEFORE.Mage.dps);
    const fire = ranksAt('Mage', 'dps', 2, 51);
    expect(bar(fire)).toEqual(buildLines(CONTENT, 'Mage', 'dps', fire, 2));
    expect(bar(fire)).toEqual(buildRotation(CONTENT, 'Mage', 'dps', 2)!.slice(0, 10));
    const part = ranksAt('Mage', 'dps', 2, pointsAt(CONTENT, 58));
    expect(bar(part, 58)).toEqual(buildLines(CONTENT, 'Mage', 'dps', part, 2));
    expect(bar(part, 58)).toContain('Fireball');
  });

  it('a partner plays the rotation of the variant their name gives', () => {
    // Two mages of the group whose names give two variants.
    const names = ['Aldric', 'Berthe', 'Clovis', 'Doria', 'Edmée', 'Firmin', 'Gisla', 'Hubert', 'Isaure', 'Jocelin'];
    const byVariant = new Map<number, string>();
    for (const n of names) if (!byVariant.has(npcVariant(CONTENT, 'Mage', 'dps', n)!)) byVariant.set(npcVariant(CONTENT, 'Mage', 'dps', n)!, n);
    expect(byVariant.size).toBe(3);
    const g = new Game({ seed: 3, content: CONTENT, save: saveWith({ cls: 'Guerrier', race: 'humain', level: 60 }) });
    for (const name of byVariant.values()) g.group.push({ ...g.group[0], me: undefined, name, cls: 'Mage', role: 'dps', race: 'humain', level: 60 } as Mate);
    const { party } = buildParty(g, null);
    for (const [variant, name] of byVariant) {
      const u = party.find((x) => x.name === name)!;
      const want = buildLines(CONTENT, 'Mage', 'dps', npcTalents(CONTENT, 'Mage', 'dps', name, 60), variant);
      // (The unit's rotation is the lines the person can cast: the same list, in the same order.)
      expect(u.rotation.map((r) => r.spell.line), name).toEqual(want.filter((l) => u.rotation.some((r) => r.spell.line === l)));
      expect(u.rotation.some((r) => r.spell.line === (variant === 2 ? 'Fireball' : 'Frostbolt')), name).toBe(true);
      expect(u.rotation.some((r) => r.spell.line === (variant === 2 ? 'Frostbolt' : 'Fireball')), name).toBe(false);
    }
  });
});
