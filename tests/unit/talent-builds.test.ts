import { describe, expect, it } from 'vitest';
import { validateContent } from '../../src/content/index.ts';
import type { Content } from '../../src/content/types.ts';
import { resolveRotation } from '../../src/sim/combat/index.ts';
import { highestRankOf } from '../../src/sim/combat/spells.ts';
import { rotationOf } from '../../src/sim/bar.ts';
import { Game } from '../../src/sim/game.ts';
import { simulate } from '../../src/sim/headless.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { resolvePosture } from '../../src/sim/posture.ts';
import { buildLines, buildPoints, buildVariant, legal, npcTalents, npcVariant, pointsAt, spent } from '../../src/sim/talents.ts';
import type { Role } from '../../src/sim/types.ts';
import { applyForm } from '../../src/sim/combat/index.ts';
import { ROTATION_SLOTS } from '../../src/sim/bar.ts';
import { dummy, fightOf, mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';
import { FILLERS, picksOf, withBuilds, type BuildFixture } from './helpers/talent-builds.ts';
import { FIXTURE_IDS as ID, withTalents } from './helpers/talents.ts';

/*
 * The suggested builds (classes.<cls>.hero.builds) and everyone else's talents (sim/talents.ts npcTalents): the validator on good and
 * broken builds, a person's build by their name and level, the gating of a talent's line for a person who knows every rank of their
 * level, the rotation's ten lines, and the headless pilot that spends the hero's points along variant 0.
 */

/** The messages the fixture makes once `edit` has changed it. */
const broken = (edit: (c: Content, f: BuildFixture) => void): string => {
  const f = withBuilds();
  edit(f.content, f);
  return validateContent(f.content).join('\n');
};
const builds = (c: Content) => c.classes.Guerrier.hero!.builds as Record<'dps' | 'tank', string[][]>;

describe('the builds validator', () => {
  it('accepts the fixture’s builds (and a content with none)', () => {
    expect(validateContent(withBuilds().content)).toEqual([]);
    expect(validateContent(CONTENT)).toEqual([]);
  });

  it('names the class, the role, the variant and the offending pick', () => {
    expect(broken((c) => void (builds(c).dps[0][3] = 'Nobody:1'))).toMatch(/classes\.Guerrier\.hero\.builds\.dps\[0\]: the pick "Nobody:1" names no talent of the class Guerrier/);
    expect(broken((c) => void (builds(c).tank[1][2] = 'Deflection'))).toMatch(/classes\.Guerrier\.hero\.builds\.tank\[1\]: the pick "Deflection" is not "Talent Name:n"/);
    // A point past a talent's last rank (Deflection has 2).
    expect(broken((c) => void builds(c).dps[0].splice(5, 0, 'Deflection:1', 'Deflection:1', 'Deflection:1'))).toMatch(/builds\.dps\[0\]: the pick "Deflection:1" goes past the talent's 2 ranks/);
  });

  it('replays each point: a gate or a prerequisite that is not met is an error', () => {
    // Impale first: 5 points are needed in its tree.
    expect(broken((c) => void builds(c).dps[0].unshift('Impale:1'))).toMatch(/builds\.dps\[0\]: the pick "Impale:1" is not legal at point 1: 5 points are needed in its tree/);
    // Mortal Strike as the 10th point: 30 are needed.
    expect(broken((c) => void builds(c).dps[0].splice(9, 0, picksOf(c, [ID.mortalStrike])[0]))).toMatch(/not legal at point 10: 30 points are needed/);
    // Impale before the third rank of Improved Heroic Strike but after 5 points in the tree.
    expect(broken((c) => void (builds(c).dps[0] = ['Improved Heroic Strike:2', 'Deflection:2', 'Anger Management:1', 'Impale:1', ...builds(c).dps[0].slice(5)]))).toMatch(/not legal at point 6: its prerequisite is not at rank 3/);
  });

  it('wants exactly 51 points, 1 to 3 variants, the class’s roles and unique talent names', () => {
    expect(broken((c) => void builds(c).dps[0].pop())).toMatch(/builds\.dps\[0\]: expected 51 points in all \(got 50\)/);
    expect(broken((c) => void builds(c).dps[0].push(`Filler Ten:1`))).toMatch(/expected 51 points in all \(got 52\)/);
    expect(broken((c) => void (builds(c).dps = []))).toMatch(/builds\.dps: expected 1 to 3 variants/);
    expect(broken((c) => void (builds(c).dps = [builds(c).tank[0], builds(c).tank[0], builds(c).tank[0], builds(c).tank[0]]))).toMatch(/builds\.dps: expected 1 to 3 variants/);
    expect(broken((c) => void ((builds(c) as Record<string, unknown>).heal = [builds(c).tank[0]]))).toMatch(/builds\.heal: "heal" isn't one of the class's roles/);
    expect(broken((c) => void (c.talents[FILLERS[0]].name = 'Deflection'))).toMatch(/the class Guerrier has two talents named "Deflection"/);
    expect(broken((c) => void (builds(c).dps[0] = []))).toMatch(/builds\.dps\[0\]: expected a list of picks/);
  });

  it('counts the points of a build on a class with trees too', () => {
    expect(broken((c) => void (c.classes.Mage.hero!.builds = { dps: [['Arcane Focus:1']] }))).toMatch(/classes\.Mage\.hero\.builds\.dps\[0\]: expected 51 points in all \(got 1\)/);
  });

  it('lets a rotation list the lines a talent grants past the ten', () => {
    const f = withBuilds();
    const dps = f.content.classes.Guerrier.hero!.rotations!.dps!;
    dps.push('Slam');
    expect(validateContent(f.content)).toEqual([]);
    dps.push('Rend2');
    expect(validateContent(f.content).join('\n')).toMatch(/rotations\.dps/);
    dps.pop();
    // Ten lines that are not a talent's are the most.
    dps.push('Hamstring', 'Thunder Clap');
    expect(validateContent(f.content).join('\n')).toMatch(/rotations\.dps: expected 1 to 10 line names/);
  });
});

describe('a person’s talents, by the same rules for everyone', () => {
  const { content: C, a, b } = withBuilds();

  it('is the first points of the build their name picks, the same every time', () => {
    const hero = npcTalents(C, 'Guerrier', 'dps', 'Brudin', 60);
    expect(npcTalents(C, 'Guerrier', 'dps', 'Brudin', 60)).toBe(hero);
    expect(spent(hero)).toBe(51);
    // dps has one build: everyone holds it, Mortal Strike included.
    expect(hero[ID.mortalStrike]).toBe(1);
    expect(npcTalents(C, 'Guerrier', 'dps', 'Alvia', 60)).toEqual(hero);
    // tank has two: the name's hash picks.
    const names = Array.from({ length: 40 }, (_, i) => `Garde${i}`);
    const withA = names.filter((n) => buildVariant(n, 2) === 0);
    const withB = names.filter((n) => buildVariant(n, 2) === 1);
    expect(withA.length).toBeGreaterThan(5);
    expect(withB.length).toBeGreaterThan(5);
    expect(npcTalents(C, 'Guerrier', 'tank', withA[0], 60)[ID.mortalStrike]).toBe(1);
    expect(npcTalents(C, 'Guerrier', 'tank', withB[0], 60)[ID.mortalStrike]).toBeUndefined();
    // The salt is a prefix: the variant is fnv1a('build:' + name) % n, not the mastery's draws.
    expect(buildVariant('Garde0', 2)).toBe(buildVariant('Garde0', 2));
  });

  it('gives every DPS shaman, whatever their name, a non-empty set that holds Stormstrike at 60', () => {
    for (const name of ['Brudin', 'Alvia', ...Array.from({ length: 30 }, (_, i) => `Shaman${i}`)]) {
      const t = npcTalents(CONTENT, 'Chaman', 'dps', name, 60);
      expect(spent(t), name).toBeGreaterThan(0);
      const id = Object.values(CONTENT.talents).find((d) => d.name === 'Stormstrike')!.id;
      expect(t[id], name).toBe(1);
    }
  });

  it('grows with the level: pointsAt(level) points, a legal set at every level 10 to 60', () => {
    for (const role of ['dps', 'tank'] as Role[]) {
      for (const name of ['Brudin', 'Garde0', 'Garde1', 'Garde2']) {
        let before = 0;
        for (let level = 1; level <= 60; level++) {
          const t = npcTalents(C, 'Guerrier', role, name, level);
          expect(spent(t), `${role} ${name} ${level}`).toBe(pointsAt(C, level));
          if (level >= 10) expect(legal(C, 'Guerrier', level, t), `${role} ${name} ${level}`).toBe(true);
          expect(spent(t)).toBeGreaterThanOrEqual(before);
          before = spent(t);
        }
      }
    }
    expect(npcTalents(C, 'Guerrier', 'dps', 'Brudin', 9)).toEqual({});
  });

  it('is the empty frozen set when there is no build or no tree', () => {
    const none = npcTalents(C, 'Mage', 'dps', 'Brudin', 60);
    expect(none).toEqual({});
    expect(Object.isFrozen(none)).toBe(true);
    expect(npcTalents(C, 'Guerrier', 'heal', 'Brudin', 60)).toBe(none);
    expect(npcTalents(CONTENT, 'Guerrier', 'heal', 'Brudin', 60)).toBe(none);
    expect(Object.isFrozen(npcTalents(C, 'Guerrier', 'dps', 'Brudin', 60))).toBe(true);
  });

  it('expands a build to one talent per point, and wraps the variant', () => {
    expect(buildPoints(C, 'Guerrier', 'tank', 0)).toEqual(a);
    expect(buildPoints(C, 'Guerrier', 'tank', 1)).toEqual(b);
    expect(buildPoints(C, 'Guerrier', 'tank', 3)).toEqual(b);
    expect(buildPoints(C, 'Mage', 'dps', 0)).toEqual([]);
  });
});

describe('a talent’s line for a person who knows every rank of their level', () => {
  const { content: C } = withBuilds();
  const whirl = C.classSpells.Guerrier.lines.find((l) => l.line === 'Whirlwind')!;

  it('is theirs only with the talent', () => {
    expect(highestRankOf(C, whirl, null, 60)).toBeNull();
    expect(highestRankOf(C, whirl, null, 60, {})).toBeNull();
    expect(highestRankOf(C, whirl, null, 60, { [ID.mortalStrike]: 1 })?.id).toBe(whirl.ranks[0].id);
    // The hero’s own known set says what they have learned.
    expect(highestRankOf(C, whirl, new Set([whirl.ranks[0].id]), 60)?.id).toBe(whirl.ranks[0].id);
    // A line with no talent is unchanged.
    const charge = C.classSpells.Guerrier.lines.find((l) => l.line === 'Charge')!;
    expect(highestRankOf(C, charge, null, 60)).not.toBeNull();
  });

  it('plays in a partner’s rotation with the build’s Mortal Strike, not without it, nor before it', () => {
    const lines = ['Heroic Strike', 'Whirlwind', 'Rend'];
    const at = (level: number) => resolveRotation(C, 'Guerrier', lines, null, level, npcTalents(C, 'Guerrier', 'dps', 'Brudin', level)).map((r) => r?.line ?? null);
    expect(at(60)).toEqual(['Heroic Strike', 'Whirlwind', 'Rend']);
    // Mortal Strike is the 31st point: level 40.
    expect(at(39)).toEqual(['Heroic Strike', null, 'Rend']);
    expect(at(40)).toEqual(['Heroic Strike', 'Whirlwind', 'Rend']);
    // Without a build (no talents passed), the line stays out.
    expect(resolveRotation(C, 'Guerrier', lines, null, 60).map((r) => r?.line ?? null)).toEqual(['Heroic Strike', null, 'Rend']);
    // Variant B has no Mortal Strike.
    const b = Array.from({ length: 80 }, (_, i) => `Garde${i}`).find((n) => buildVariant(n, 2) === 1)!;
    expect(resolveRotation(C, 'Guerrier', lines, null, 60, npcTalents(C, 'Guerrier', 'tank', b, 60)).map((r) => r?.line ?? null)).toEqual(['Heroic Strike', null, 'Rend']);
    // A posture is resolved the same way: the warrior's stances are no talent lines, so nothing moves.
    expect(resolvePosture(C, 'Guerrier', 'dps', null, 60, true, npcTalents(C, 'Guerrier', 'dps', 'Brudin', 60))).toBe(resolvePosture(CONTENT, 'Guerrier', 'dps', null, 60, true));
  });

  it('the default bar takes the first ten lines the person can know', () => {
    const f = withBuilds();
    const dps = f.content.classes.Guerrier.hero!.rotations!.dps!;
    expect(dps).toHaveLength(10);
    dps.push('Slam');
    // Whirlwind (the talent’s) is out for someone without it: the ten are the nine others and Slam.
    const without = rotationOf(f.content, 'Guerrier', 'dps');
    expect(without).toHaveLength(10);
    expect(without).not.toContain('Whirlwind');
    expect(without).toContain('Slam');
    // With it: the first ten of the eleven.
    const withIt = rotationOf(f.content, 'Guerrier', 'dps', { [ID.mortalStrike]: 1 });
    expect(withIt).toHaveLength(10);
    expect(withIt).toContain('Whirlwind');
    expect(withIt).not.toContain('Slam');
    // The real content: unchanged.
    // (The real warrior's bar lists the lines its talents grant: someone without them gets the ten that are no talent's.)
    expect(rotationOf(CONTENT, 'Guerrier', 'dps')).toEqual(['Charge', 'Bloodrage', 'Battle Shout', 'Execute', 'Overpower', 'Rend', 'Whirlwind', 'Sunder Armor', 'Heroic Strike', 'Cleave']);
  });
});

describe('the headless pilot spends the points along variant 0', () => {
  const { content: C, a } = withBuilds();
  const hero = (level: number, over: Record<string, unknown> = {}): Game =>
    new Game({ content: C, seed: 3, save: { ...defaultSave(C), name: 'Testeur', race: 'humain', cls: 'Guerrier', role: 'dps', level, zone: 'zone:40', ...over } });

  it('sends one real learnTalents with the first points of the build, and nothing more once spent', () => {
    const g = hero(30);
    simulate(g, 1_000, { talents: true });
    const sent = g.journal.filter((j) => j.cmd.type === 'learnTalents');
    expect(sent).toHaveLength(1);
    expect((sent[0].cmd as { picks: number[] }).picks).toEqual(a.slice(0, 21));
    expect(spent(g.player.talents)).toBe(21);
    expect(legal(C, 'Guerrier', 30, g.player.talents)).toBe(true);
    simulate(g, 3_000, { talents: true });
    expect(g.journal.filter((j) => j.cmd.type === 'learnTalents')).toHaveLength(1);
    // A later level: the next points.
    g.player.level = 45;
    // (Not while a fight is under way: the pilot waits for the next gap.)
    for (let i = 0; i < 30 && spent(g.player.talents) < pointsAt(C, 45); i++) simulate(g, 10_000, { talents: true });
    expect(spent(g.player.talents)).toBe(pointsAt(C, 45));
    expect(g.player.talents[ID.mortalStrike]).toBe(1);
    expect(g.player.spells).toContain(C.classSpells.Guerrier.lines.find((l) => l.line === 'Whirlwind')!.ranks[0].id);
  });

  it('is on by default and off when told, and does nothing for a class without a build or a world without trees', () => {
    const on = hero(30);
    simulate(on, 1_000, {});
    expect(spent(on.player.talents)).toBe(21);
    const off = hero(30);
    simulate(off, 1_000, { talents: false });
    expect(off.player.talents).toEqual({});
    const mage = new Game({ content: C, seed: 3, save: { ...defaultSave(C), name: 'Testeur', race: 'humain', cls: 'Mage', role: 'dps', level: 30, zone: 'zone:40' } });
    simulate(mage, 1_000, { talents: true });
    expect(mage.journal.some((j) => j.cmd.type === 'learnTalents')).toBe(false);
    const bare = withTalents();
    delete bare.classes.Guerrier.hero!.builds;
    const real = new Game({ content: bare, seed: 3, save: { ...defaultSave(bare), cls: 'Guerrier', race: 'humain', level: 30, zone: 'zone:40' } });
    simulate(real, 1_000, { talents: true });
    expect(real.journal.some((j) => j.cmd.type === 'learnTalents')).toBe(false);
  });

  it('goes on from what the hero already holds, picking only the points of the build they lack', () => {
    const g = hero(30, { talents: { [ID.heroicStrike]: 1 } });
    simulate(g, 1_000, { talents: true });
    expect(spent(g.player.talents)).toBe(21);
    expect((g.journal.find((j) => j.cmd.type === 'learnTalents')!.cmd as { picks: number[] }).picks).toEqual(a.slice(1, 21));
  });
});

describe('the warrior’s DPS builds cast Rend', () => {
  const name = (variant: number): string => {
    for (let i = 0; i < 500; i++) if (npcVariant(CONTENT, 'Guerrier', 'dps', `Rendeur${i}`) === variant) return `Rendeur${i}`;
    throw new Error(`no name for variant ${variant}`);
  };

  it.each([0, 1])('has Rend before Heroic Strike in the first ROTATION_SLOTS lines of variant %i, and no Cleave', (variant) => {
    const who = name(variant);
    const talents = npcTalents(CONTENT, 'Guerrier', 'dps', who, 60);
    const bar = buildLines(CONTENT, 'Guerrier', 'dps', talents, npcVariant(CONTENT, 'Guerrier', 'dps', who)).slice(0, ROTATION_SLOTS);
    expect(bar).toContain('Rend');
    expect(bar).toContain('Heroic Strike');
    expect(bar.indexOf('Rend')).toBeLessThan(bar.indexOf('Heroic Strike'));
    expect(bar).not.toContain('Cleave');
  });

  it('casts Rend alone in Battle Stance within 30 s (arms build)', () => {
    // (`mate` stands in the grouped stance, Berserker; a hero alone is in Battle Stance.)
    const u = mate('Guerrier', 60, 'dps', name(0), null, undefined, { talents: true, id: 'W' });
    applyForm(u, 'battle');
    u.pow = u.powMax;
    const f = fightOf([u], [dummy(60, { id: 'foe0' })], 3, true);
    f.advance(30_000);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === u.id && CONTENT.spells[r.spell]?.name === 'Rend')).toBe(true);
  });
});
