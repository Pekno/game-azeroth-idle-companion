import { describe, expect, it } from 'vitest';
import { beastId } from '../../src/sim/pet.ts';
import { creatureUnit, petRotation, petUnit, ttk, type Unit } from '../../src/sim/combat/index.ts';
import { profile } from '../../src/sim/combat/estimate.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { RACE_OF, creatureNamed, dummy, fightOf } from './helpers/combat.ts';
import { dollOf } from './helpers/gear.ts';
import { CONTENT, game } from './helpers/content.ts';

/*
 * The estimate prices the hunter as the fight plays him (docs/sim/combat-estimate.md « The hunter's estimate »): Arcane Shot's arcane damage is
 * resisted, not cut by armor; Hunter's Mark adds its attack power to every ranged blow; Rapid Fire quickens Auto Shot for 15 s from the pull, off the
 * global cooldown; the lines that share a cooldown category (Arcane Shot and Aimed Shot's 6 s) take turns on it.
 */

const hunterAt = (level: number): Unit => heroUnitOf(game(1, { cls: 'Chasseur', race: RACE_OF.Chasseur, level, equipment: dollOf(CONTENT, 'Chasseur', level, 'green') }));

/** The hunter with his beast, which holds the monster while he shoots. */
const partyOf = (level: number): Unit[] => {
  const h = hunterAt(level);
  const c = beastId(CONTENT, RACE_OF.Chasseur)!;
  const pet = petUnit(CONTENT, h, c, h.level, undefined, petRotation(CONTENT, c, h.level));
  pet.role = 'tank';
  return [h, pet];
};

const quiet = (level: number) => ({ ...creatureNamed('Young Wolf'), level: [level, level] as [number, number], hp: [level * 60, level * 60] as [number, number], dmg: [0, 0] as [number, number], ap: 0, armor: level * 15, spells: null });

describe('the hunter’s ttk against the engine', () => {
  it('is within 15 % of the simulated fight at 20, 30, 45 and 58, with his beast (it was 1.3 to 1.4 times the engine’s)', () => {
    for (const level of [20, 30, 45, 58]) {
      const times: number[] = [];
      for (let s = 1; s <= 10; s++) {
        const f = fightOf(partyOf(level), [creatureUnit(CONTENT, quiet(level), level, { id: 'foe0' })], s, false);
        if (f.run(300_000) === 'win') times.push(f.now / 1000);
      }
      const est = ttk(partyOf(level), [creatureUnit(CONTENT, quiet(level), level, { id: 'foe0' })]);
      const sim = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
      expect(times.length, `level ${level}`).toBeGreaterThan(8);
      expect(Math.abs(est / sim - 1), `level ${level}: est ${est.toFixed(1)} s, sim ${sim.toFixed(1)} s`).toBeLessThan(0.15);
    }
  });
});

describe('Arcane Shot', () => {
  it('is cut by the foe’s arcane resistance and not by its armor, which Multi-Shot (physical) feels', () => {
    const h = hunterAt(45);
    const bare = (armor: number, arcane: number): Unit => {
      const f = dummy(45, { hp: 1e6, armor });
      f.stats.resist.arcane = arcane;
      return f;
    };
    // (Arcane Shot's step is the line held to its 6 s category, Multi-Shot's the one held to 10 s.)
    const arcane = (armor: number, res: number): number => Math.max(...profile(h, bare(armor, res), false).steps.filter((s) => s.every < 8).map((s) => s.amount));
    const lowArmor = arcane(0, 0);
    expect(lowArmor).toBeGreaterThan(0);
    expect(arcane(4000, 0), 'armor does not touch it').toBeCloseTo(lowArmor, 6);
    expect(arcane(0, 200), 'resistance does').toBeLessThan(lowArmor * 0.95);
    const multi = (armor: number): number => Math.max(...profile(h, bare(armor, 0), false).steps.filter((s) => s.every >= 8).map((s) => s.amount));
    expect(multi(4000), 'Multi-Shot is physical').toBeLessThan(multi(0) * 0.8);
  });
});

describe('Hunter’s Mark', () => {
  it('adds its ranged attack power to the white shots and to Multi-Shot, not to Arcane Shot', () => {
    const marked = hunterAt(45);
    const bare = hunterAt(45);
    const markLine = (u: Unit) => u.rotation.findIndex((r) => r.spell.name === 'Hunter\'s Mark');
    expect(markLine(marked)).toBeGreaterThanOrEqual(0);
    bare.rotation.splice(markLine(bare), 1);
    const foe = (): Unit => dummy(45, { hp: 1e6, armor: 2000 });
    const a = profile(marked, foe(), false);
    const b = profile(bare, foe(), false);
    expect(a.white).toBeGreaterThan(b.white * 1.05);
    // (Multi-Shot's step is the one held to its 10 s category; Arcane Shot's, held to 6 s, does not read the mark.)
    const step = (p: typeof a, long: boolean): number => Math.max(...p.steps.filter((x) => (x.every >= 8) === long).map((x) => x.amount));
    expect(step(a, true)).toBeGreaterThan(step(b, true));
    expect(step(a, false)).toBeCloseTo(step(b, false), 6);
    // The mark's global cooldown is ahead of the shots: the first casts of the lines behind it begin 1.5 s later.
    expect(Math.min(...a.steps.map((s) => s.at))).toBeCloseTo(Math.min(...b.steps.map((s) => s.at)) + 1.5, 6);
  });

  it('is counted once when the foe already carries it', () => {
    const h = hunterAt(45);
    const f = dummy(45, { hp: 1e6, armor: 2000 });
    const once = profile(h, f, false).white;
    const spell = h.rotation.find((r) => r.spell.name === 'Hunter\'s Mark')!.spell;
    const e = spell.effects.find((x) => x.kind === 'aura' && x.aura === 'rapTaken')!;
    f.auras.push({ id: spell.id, kind: 'rapTaken', key: 'mark', by: h.id, target: f.id, until: Infinity, amount: (e as { min: number }).min, school: 'physical', stacks: 1, spell, effect: spell.effects.indexOf(e) });
    expect(profile(h, f, false).white).toBeCloseTo(once, 6);
  });
});

describe('the hunter’s posture', () => {
  it('Aspect of the Hawk’s ranged attack power counts in the profile and is taken off the unit again', () => {
    const h = hunterAt(30);
    expect(h.posture?.name).toBe('Aspect of the Hawk');
    const rap = h.stats.rap;
    const auras = h.auras.length;
    const foe = dummy(30, { hp: 1e6, armor: 450 });
    const withIt = profile(h, foe, false).white;
    expect(h.stats.rap).toBe(rap);
    expect(h.auras.length).toBe(auras);
    const bare = hunterAt(30);
    bare.posture = undefined;
    expect(withIt).toBeGreaterThan(profile(bare, foe, false).white * 1.1);
  });
});

describe('Rapid Fire', () => {
  it('is a 15 s burst of the ranged white from the pull, with no global cooldown ahead of the first shot', () => {
    const h = hunterAt(45);
    const foe = dummy(45, { hp: 1e6, armor: 2000 });
    const p = profile(h, foe, false);
    expect(p.bursts).toHaveLength(1);
    expect(p.bursts[0].sec).toBe(15);
    // +40 % ranged haste: the burst is two fifths of the white.
    expect(p.bursts[0].dps / p.white).toBeCloseTo(0.4, 2);
    expect(p.prelude).toBe(0);
  });

  it('shortens a fight shorter than its duration by the haste it gives', () => {
    const level = 45;
    const withIt = ttk(partyOf(level), [creatureUnit(CONTENT, quiet(level), level, { id: 'foe0' })]);
    const party = partyOf(level);
    party[0].rotation.splice(party[0].rotation.findIndex((r) => r.spell.name === 'Rapid Fire'), 1);
    const without = ttk(party, [creatureUnit(CONTENT, quiet(level), level, { id: 'foe0' })]);
    expect(withIt).toBeLessThan(without);
  });
});

describe('a cooldown category shared by two lines', () => {
  it('gives the line behind what the line ahead leaves: a second line on Arcane Shot’s category adds nothing', () => {
    const h = hunterAt(45);
    const foe = dummy(45, { hp: 1e6, armor: 2000 });
    const before = profile(h, foe, false);
    const arcane = h.rotation.find((r) => r.spell.name === 'Arcane Shot')!;
    expect(arcane.spell.category).toBeTruthy();
    h.rotation.push({ ...arcane, spell: { ...arcane.spell, id: arcane.spell.id + 1e6, name: 'Aimed Shot', castMs: 3000 } });
    const after = profile(h, foe, false);
    expect(after.steps.length).toBe(before.steps.length);
    expect(after.white).toBeCloseTo(before.white, 9);
    expect(after.mana).toBeCloseTo(before.mana, 9);
    expect(after.manaRate).toBeCloseTo(before.manaRate, 9);
  });
});
