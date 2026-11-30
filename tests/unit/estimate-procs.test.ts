import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { RACE_OF, creatureNamed, dummy, fightOf, hero } from './helpers/combat.ts';
import { dollOf } from './helpers/gear.ts';
import { compact, creatureUnit, recompute, resolveRotation } from '../../src/sim/combat/index.ts';
import { profile, ttk, unitDps } from '../../src/sim/combat/estimate.ts';
import { attachTalents } from '../../src/sim/combat/mods.ts';
import { meleeTable } from '../../src/sim/combat/table.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { classRoles, soloStyle } from '../../src/sim/hero.ts';
import { talentSetByName, talentsByName } from './helpers/talents.ts';
import type { Role } from '../../src/sim/types.ts';

/*
 * The estimate's event lines (Profile.events): how often a unit's blows and casts fire, the rates the talents' procs are priced on.
 */

/** A level's quiet foe, as real-combat-rules.test.ts: it hits for nothing, so the hero's own rates are all that is measured. */
const quietOf = (level: number) => ({ ...creatureNamed('Young Wolf'), level: [level, level] as [number, number], hp: [level * 60, level * 60] as [number, number], dmg: [0, 0] as [number, number], ap: 0, armor: level * 15, spells: null });

describe('the event lines of a profile', () => {
  it('a level-30 warrior in greens: the main hand’s hit line is the engine’s landed white blows a second, with the table’s crit share', () => {
    const level = 30;
    const cls = 'Guerrier';
    const role = soloStyle(classRoles(CONTENT, cls)) as Role;
    const g = game(1, { cls, race: RACE_OF[cls], level, spells: null, equipment: dollOf(CONTENT, cls, level, 'green', role) });
    const foe = (): ReturnType<typeof creatureUnit> => creatureUnit(CONTENT, quietOf(level), level, { id: 'foe0' });
    const hero = heroUnitOf(g);
    const line = profile(hero, foe()).events.find((e) => e.ev === 'meleeHit' && e.hand === 'main' && !e.spell);
    expect(line).toBeDefined();
    let blows = 0;
    let secs = 0;
    for (let s = 1; s <= 12; s++) {
      const h = heroUnitOf(g);
      const f = fightOf([h], [foe()], s, true);
      f.run(300_000);
      // (A next-swing strike, Heroic Strike, stands for the white blow it replaces: the line counts the swings.)
      blows += f.log.filter((r) => r.by === h.id && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'glance' || r.kind === 'block') && (r.spell === 0 || CONTENT.spells[r.spell]?.onNextSwing)).length;
      secs += f.now / 1000;
    }
    const sim = blows / secs;
    expect(Math.abs(line!.rate / sim - 1), `est ${line!.rate.toFixed(3)} a second, sim ${sim.toFixed(3)}`).toBeLessThan(0.1);
    const t = meleeTable(hero, foe(), { white: true });
    const landed = t.p.hit + t.p.crit + t.p.glance + t.p.crush + t.p.block;
    expect(line!.crit).toBeCloseTo(t.p.crit / landed, 6);
    expect(line!.speedMs).toBe(hero.stats.mainHand!.speedMs);
  });

  it('a unit with a rotation also has its yellow lines: a cast line for each priced spell, and the lines are the same on a second call', () => {
    const level = 30;
    const cls = 'Mage';
    const role = soloStyle(classRoles(CONTENT, cls)) as Role;
    const g = game(1, { cls, race: RACE_OF[cls], level, spells: null, equipment: dollOf(CONTENT, cls, level, 'green', role) });
    const foe = creatureUnit(CONTENT, quietOf(level), level, { id: 'foe0' });
    const a = profile(heroUnitOf(g), foe).events;
    const b = profile(heroUnitOf(g), foe).events;
    expect(a.some((e) => e.ev === 'cast' && e.rate > 0)).toBe(true);
    expect(a.some((e) => e.ev === 'spellHit' && e.rate > 0 && e.crit > 0)).toBe(true);
    expect(b).toEqual(a);
  });
});

/** A hero's mean damage a second on a dummy in the engine (12 seeds of twenty minutes, white blows alone: a proc is rare, the means need many blows) and in the estimate. */
function dpsOf(cls: string, level: number, named: Record<string, number> | null, worn: string[] = [], lines: string[] = [], seeds = 12): { est: number; sim: number } {
  const mk = () => {
    const u = hero(cls, level, 'dps');
    if (named) {
      attachTalents(u, talentSetByName(cls, named), worn);
      recompute(u);
    }
    u.rotation = lines.length ? compact(resolveRotation(CONTENT, cls, lines, null, level, talentsByName(cls, named ?? {}))) : [];
    return u;
  };
  const dm = () => dummy(level, { armor: level * 15 });
  let dealt = 0;
  let secs = 0;
  for (let s = 1; s <= seeds; s++) {
    const foe = dm();
    const f = fightOf([mk()], [foe], s, false);
    f.run(1_200_000);
    dealt += foe.stats.hpMax - foe.hp;
    secs += f.now / 1000;
  }
  return { est: unitDps(mk(), dm()), sim: dealt / secs };
}

describe('the expected value of a proc', () => {
  it('a level-58 warrior’s Flurry: the estimate’s gain is within 30 % of the engine’s', () => {
    const bare = dpsOf('Guerrier', 58, null);
    const flurry = dpsOf('Guerrier', 58, { Flurry: 5 });
    const est = flurry.est / bare.est - 1;
    const sim = flurry.sim / bare.sim - 1;
    expect(sim).toBeGreaterThan(0.02);
    expect(Math.abs(est / sim - 1), `est +${(est * 100).toFixed(1)} %, sim +${(sim * 100).toFixed(1)} %`).toBeLessThan(0.3);
  });

  it('a level-58 rogue’s Sword Specialization (a sword in hand): the gain is within 30 % of the engine’s', () => {
    const bare = dpsOf('Voleur', 58, null);
    const spec = dpsOf('Voleur', 58, { 'Sword Specialization': 5 }, ['sword']);
    const est = spec.est / bare.est - 1;
    const sim = spec.sim / bare.sim - 1;
    expect(sim).toBeGreaterThan(0.01);
    expect(Math.abs(est / sim - 1), `est +${(est * 100).toFixed(1)} %, sim +${(sim * 100).toFixed(1)} %`).toBeLessThan(0.3);
  });

  it('a level-58 paladin’s Seal of Command: the gain over the same paladin with no seal is within 30 % of the engine’s (its proc is not counted twice)', () => {
    const bare = dpsOf('Paladin', 58, { 'Seal of Command': 1 });
    const seal = dpsOf('Paladin', 58, { 'Seal of Command': 1 }, [], ['Seal of Command']);
    // (In damage a second, not in percent: the bare paladin's own base differs between the estimate and the engine by more than the proc is worth.)
    const est = seal.est - bare.est;
    const sim = seal.sim - bare.sim;
    expect(sim).toBeGreaterThan(1);
    expect(Math.abs(est / sim - 1), `est +${est.toFixed(2)}, sim +${sim.toFixed(2)} a second`).toBeLessThan(0.3);
  });

  it('a level-58 warrior’s Deep Wounds: the gain is within 30 % of the engine’s', () => {
    const bare = dpsOf('Guerrier', 58, null);
    const deep = dpsOf('Guerrier', 58, { 'Deep Wounds': 3 }, ['sword']);
    const est = deep.est / bare.est - 1;
    const sim = deep.sim / bare.sim - 1;
    expect(sim).toBeGreaterThan(0.01);
    expect(Math.abs(est / sim - 1), `est +${(est * 100).toFixed(1)} %, sim +${(sim * 100).toFixed(1)} %`).toBeLessThan(0.3);
  });

  it('a level-58 fire mage’s Ignite: the gain is within 30 % of the engine’s', () => {
    const bare = dpsOf('Mage', 58, null, [], ['Fireball']);
    const ignite = dpsOf('Mage', 58, { Ignite: 5 }, [], ['Fireball']);
    const est = ignite.est / bare.est - 1;
    const sim = ignite.sim / bare.sim - 1;
    expect(sim).toBeGreaterThan(0.01);
    expect(Math.abs(est / sim - 1), `est +${(est * 100).toFixed(1)} %, sim +${(sim * 100).toFixed(1)} %`).toBeLessThan(0.3);
  });

  it('a level-58 rogue’s Relentless Strikes (its class’s dps rotation): the gain is within 30 % of the engine’s', { timeout: 120_000 }, () => {
    // (The class's own rotation: the finishers ahead of the builder, as the engine plays them.)
    const lines = CONTENT.classes.Voleur.hero!.rotations!.dps ?? [];
    // (A finisher's count is noisy: 48 seeds, the gain being a few percent.)
    const bare = dpsOf('Voleur', 58, {}, [], lines, 48);
    const relentless = dpsOf('Voleur', 58, { 'Relentless Strikes': 1 }, [], lines, 48);
    const est = relentless.est / bare.est - 1;
    const sim = relentless.sim / bare.sim - 1;
    expect(sim).toBeGreaterThan(0.005);
    expect(Math.abs(est / sim - 1), `est +${(est * 100).toFixed(1)} %, sim +${(sim * 100).toFixed(1)} %`).toBeLessThan(0.3);
  });

  /**
   * The estimate's gain of a talent over the same unit without it, against the engine's: never negative, and not above the engine's by more than
   * `slack` (a share of the damage: a rate the estimate counts twice, or invents, shows here). `within` also holds it to 30 % of the engine's gain.
   */
  function expectGain(cls: string, named: Record<string, number>, lines: string[], seeds = 24, slack = 0.03): { est: number; sim: number } {
    const bare = dpsOf(cls, 58, {}, [], lines, seeds);
    const talent = dpsOf(cls, 58, named, [], lines, seeds);
    const est = talent.est / bare.est - 1;
    const sim = talent.sim / bare.sim - 1;
    expect(est, `est +${(est * 100).toFixed(1)} %, sim +${(sim * 100).toFixed(1)} %`).toBeGreaterThan(-0.001);
    expect(est - sim, `est +${(est * 100).toFixed(1)} %, sim +${(sim * 100).toFixed(1)} %`).toBeLessThan(slack);
    return { est, sim };
  }

  it('a level-58 warrior’s Anger Management (the class’s dps rotation): its rage is counted once: the gain is not above the engine’s', { timeout: 120_000 }, () => {
    expectGain('Guerrier', { 'Anger Management': 1 }, CONTENT.classes.Guerrier.hero!.rotations!.dps ?? []);
  });

  it('a level-58 rogue’s Ruthlessness (its class’s dps rotation): the gain is not above the engine’s', { timeout: 120_000 }, () => {
    expectGain('Voleur', { Ruthlessness: 3 }, CONTENT.classes.Voleur.hero!.rotations!.dps ?? [], 48);
  });

  it('a level-58 rogue’s Blade Flurry (its class’s dps rotation, the one foe): the gain is not above the engine’s', { timeout: 120_000 }, () => {
    expectGain('Voleur', { 'Blade Flurry': 1 }, CONTENT.classes.Voleur.hero!.rotations!.dps ?? [], 24);
  });

  it('a level-58 rogue’s Slice and Dice (the finisher cycle’s self haste): the rotation with it against the one without moves the estimate as it moves the engine, within 5 points', { timeout: 120_000 }, () => {
    const lines = CONTENT.classes.Voleur.hero!.rotations!.dps ?? [];
    const without = lines.filter((l) => l !== 'Slice and Dice');
    const a = dpsOf('Voleur', 58, {}, [], without, 24);
    const b = dpsOf('Voleur', 58, {}, [], lines, 24);
    const est = b.est / a.est - 1;
    const sim = b.sim / a.sim - 1;
    expect(Math.abs(est - sim), `est ${(est * 100).toFixed(1)} %, sim ${(sim * 100).toFixed(1)} %`).toBeLessThan(0.05);
  });

  it('a level-58 hunter’s Improved Aspect of the Hawk (the class’s dps rotation): the gain is not above the engine’s', { timeout: 120_000 }, () => {
    expectGain('Chasseur', { 'Improved Aspect of the Hawk': 5 }, ['Aspect of the Hawk', ...CONTENT.classes.Chasseur.hero!.rotations!.dps ?? []]);
  });

  it('a level-58 mage’s Master of Elements (a fire rotation): the estimate does not lose what the engine gains', { timeout: 120_000 }, () => {
    const lines = ['Fireball', 'Fire Blast'];
    const bare = dpsOf('Mage', 58, {}, [], lines, 24);
    const talent = dpsOf('Mage', 58, { 'Master of Elements': 3 }, [], lines, 24);
    // (A mana return: on a dummy the mage is not out of mana, so the damage barely moves; the estimate must not invent a gain either.)
    expect(talent.est / bare.est - 1).toBeLessThan(0.05);
    expect(talent.est / bare.est - 1).toBeGreaterThanOrEqual(0);
    expect(talent.sim / bare.sim - 1).toBeLessThan(0.05);
  });

  it('a level-58 druid’s Omen of Clarity (a melee rotation): the estimate’s gain is not above the engine’s by more than 30 % of a percent', { timeout: 120_000 }, () => {
    const lines = CONTENT.classes.Druide.hero!.rotations!.dps ?? [];
    const bare = dpsOf('Druide', 58, {}, [], lines, 24);
    const talent = dpsOf('Druide', 58, { 'Omen of Clarity': 1 }, [], lines, 24);
    const est = talent.est / bare.est - 1;
    const sim = talent.sim / bare.sim - 1;
    expect(est).toBeGreaterThanOrEqual(0);
    expect(est - sim, `est +${(est * 100).toFixed(1)} %, sim +${(sim * 100).toFixed(1)} %`).toBeLessThan(0.03);
  });

  it('the estimate of a fight is the same on a second call (the foes counter is put back)', () => {
    const u = hero('Voleur', 45, 'dps');
    const foes = [dummy(45, { armor: 600 }), dummy(45, { armor: 600 })];
    expect(ttk([u], foes)).toBe(ttk([u], foes));
    expect(ttk([u], [foes[0]])).toBe(ttk([u], [foes[0]]));
  });
});

describe('the finisher cycle', () => {
  for (const level of [45, 58]) {
    it(`a level-${level} rogue in greens with no talents: the estimated time to kill the quiet foe is within 20 % of the engine's`, { timeout: 120_000 }, () => {
      const cls = 'Voleur';
      const role = soloStyle(classRoles(CONTENT, cls)) as Role;
      const g = game(1, { cls, race: RACE_OF[cls], level, spells: null, equipment: dollOf(CONTENT, cls, level, 'green', role) });
      const foe = (): ReturnType<typeof creatureUnit> => creatureUnit(CONTENT, quietOf(level), level, { id: 'foe0' });
      const times: number[] = [];
      for (let s = 1; s <= 12; s++) {
        const f = fightOf([heroUnitOf(g)], [foe()], s, false);
        if (f.run(300_000) === 'win') times.push(f.now / 1000);
      }
      const sim = times.reduce((a, b) => a + b, 0) / times.length;
      const est = ttk([heroUnitOf(g)], [foe()]);
      expect(times.length).toBeGreaterThan(8);
      expect(Math.abs(est / sim - 1), `est ${est.toFixed(1)} s, sim ${sim.toFixed(1)} s`).toBeLessThan(0.2);
    });
  }
});
