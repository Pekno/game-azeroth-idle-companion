import { describe, expect, it } from 'vitest';
import { freeSec, openerSec } from '../../src/sim/combat/estimate.ts';
import { openerFor, pullerOf } from '../../src/sim/combat/opener.ts';
import type { CreatureDef } from '../../src/content/types.ts';
import { castTime, creatureUnit, fightCost, newFight, petRotation, petUnit, walkInMs, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Rng } from '../../src/sim/rng.ts';
import { Game } from '../../src/sim/game.ts';
import { simulate } from '../../src/sim/headless.ts';
import { catchUp } from '../../src/sim/offline.ts';
import type { ClassId } from '../../src/sim/types.ts';
import type { SaveV4 } from '../../src/save/schema.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { creatureNamed, dummy, fightOf, hero, mate, plainCreature, rankOf } from './helpers/combat.ts';

/* The pull from range (issue #576): the puller of a party, the spell it opens with, and the monster waiting for it. */

/** The line of the opener `u` would cast on `foe` at the start of a fight, or null. */
const opens = (u: Unit, foe: Unit = dummy(u.level)): string | null => {
  // (Asked before the unit has decided anything, as at the pull: `idle` keeps the new fight from starting a cast and its global cooldown.)
  u.idle = true;
  return openerFor(fightOf([u], [foe]), u, foe)?.line ?? null;
};

describe('who pulls', () => {
  it('the hero alone pulls', () => {
    const h = hero('Mage', 12);
    expect(pullerOf([h])).toBe(h);
  });

  it('a group with a living tank has no puller', () => {
    const group = [hero('Mage', 12), mate('Guerrier', 12, 'tank', 'Bouclidur')];
    expect(pullerOf(group)).toBeNull();
  });

  it('a group with no tank: the first damage dealer with an opener, in party order', () => {
    const priest = mate('Prêtre', 12, 'heal', 'Lumière');
    const warrior = mate('Guerrier', 12, 'dps', 'Cogneur');
    const mage = mate('Mage', 12, 'dps', 'Givre');
    const warlock = mate('Démoniste', 12, 'dps', 'Ombre');
    expect(pullerOf([priest, warrior, mage, warlock])).toBe(mage);
    expect(pullerOf([priest, warrior])).toBeNull();
  });
});

describe('the opener', () => {
  it('a level-12 mage opens with Frostbolt, a level-1 mage with Fireball', () => {
    expect(opens(hero('Mage', 12))).toBe('Frostbolt');
    // (A first-level mage's bar holds the class's starting spell: sim/trainer.ts heroRotation.)
    expect(opens(hero('Mage', 1, 'dps', ['Fireball']))).toBe('Fireball');
  });

  it('the other classes with an entry open from their default rotation', () => {
    expect(opens(hero('Démoniste', 12))).toBe('Shadow Bolt');
    expect(opens(hero('Prêtre', 12))).toBe('Smite');
    expect(opens(hero('Prêtre', 12, 'heal'))).toBe('Smite');
    expect(opens(hero('Chasseur', 12))).toBe('Arcane Shot');
    expect(opens(hero('Chaman', 12))).toBe('Lightning Bolt');
  });

  it('a warrior has none', () => {
    expect(opens(hero('Guerrier', 12))).toBeNull();
  });

  it('nor a mage with an empty mana bar', () => {
    const h = hero('Mage', 12);
    h.mana = 0;
    expect(opens(h)).toBeNull();
  });

  it('a foe immune to Frost makes the mage open with Fireball', () => {
    // (SchoolImmuneMask: bit 4 is frost, immunity.ts.)
    const c: CreatureDef = { ...plainCreature(12), schoolImmune: 1 << 4 };
    expect(opens(hero('Mage', 12), creatureUnit(CONTENT, c, 12, { id: 'foe' }))).toBeNull();
    expect(opens(hero('Mage', 12, 'dps', ['Frostbolt', 'Fireball']), creatureUnit(CONTENT, c, 12, { id: 'foe' }))).toBe('Fireball');
  });
});

describe('the pull: the monster waits for the opener', () => {
  /** A real wolf with no spells: the Mottled Worg of level 12, the Starving Dire Wolf of level 20. */
  const wolf = (level = 12): Unit => creatureUnit(CONTENT, creatureNamed(level === 12 ? 'Mottled Worg' : 'Starving Dire Wolf'), level, { id: 'wolf' });
  const pulled = (party: Unit[], foes: Unit[], seed = 1, opener?: boolean): Fight =>
    newFight({ content: CONTENT, rng: new Rng(seed), party, foes, log: true, logMax: 100_000, ...(opener === undefined ? {} : { opener }) });
  /** The first blow or cast a unit made, as the fight's clock (the buffs laid before the pull are `gain` records). */
  const firstAct = (f: Fight, by: string): number => f.log.find((r) => r.by === by && r.kind !== 'gain')?.t ?? Infinity;

  it('a level-12 mage: the Frostbolt lands, then the wolf enters combat and walks in', () => {
    const h = hero('Mage', 12);
    const w = wolf();
    const f = pulled([h], [w], 1, true);
    const cast = castTime(h, rankOf('Mage', 'Frostbolt', h.rotation.find((r) => r.line === 'Frostbolt')!.spell.rank));
    expect(cast).toBeGreaterThan(0);
    expect(f.pulledAt).toBeNull();
    expect(w.target).toBeNull();
    const first = f.log.find((r) => r.kind !== 'gain')!;
    expect([first.kind, first.t, first.to]).toEqual(['cast', 0, 'wolf']);
    expect([first.by, CONTENT.spells[first.spell].line]).toEqual(['hero', 'Frostbolt']);
    f.advance(cast - 1);
    expect(f.pulledAt).toBeNull();
    expect(w.hp).toBe(w.stats.hpMax);
    f.advance(cast);
    expect(f.pulledAt).toBe(cast);
    expect(w.target).toBe('hero');
    expect(w.hp).toBeLessThan(w.stats.hpMax);
    f.run();
    expect(firstAct(f, 'wolf')).toBeGreaterThanOrEqual(cast + walkInMs(w, h));
  });

  it('an opener that misses still pulls, at the end of the cast', () => {
    let missed = 0;
    for (let seed = 1; seed <= 200 && !missed; seed++) {
      const w = wolf();
      const f = pulled([hero('Mage', 12)], [w], seed, true);
      f.advance(3000);
      if (!f.log.some((r) => r.kind === 'resist' || r.kind === 'miss') || w.hp < w.stats.hpMax) continue;
      missed++;
      expect(f.pulledAt).toBeGreaterThan(0);
      expect(w.target).toBe('hero');
    }
    expect(missed).toBe(1);
  });

  it('in a group with no tank, the others wait for the pull', () => {
    const h = hero('Mage', 12);
    const priest = mate('Prêtre', 12, 'dps', 'Lumière');
    const warrior = mate('Guerrier', 12, 'dps', 'Cogneur');
    const f = pulled([h, warrior, priest], [wolf()], 1, true);
    f.run();
    expect(f.pulledAt).toBeGreaterThan(0);
    for (const u of [warrior, priest]) {
      expect(firstAct(f, u.id)).toBeGreaterThanOrEqual(f.pulledAt!);
      expect(firstAct(f, u.id)).toBeLessThan(f.pulledAt! + 4000);
    }
  });

  it('a warrior has no opener: the same fight as with none asked', () => {
    const play = (opener?: boolean): Fight => {
      const f = pulled([hero('Guerrier', 12)], [wolf()], 3, opener);
      f.run();
      return f;
    };
    const asked = play(true);
    expect(asked.pulledAt).toBe(0);
    expect(asked.log).toEqual(play(false).log);
  });

  it('with opener unset or false a mage’s fight is the same, and pulled at 0', () => {
    const play = (opener?: boolean): Fight => {
      const f = pulled([hero('Mage', 12)], [wolf()], 5, opener);
      f.run();
      return f;
    };
    const unset = play();
    expect(unset.pulledAt).toBe(0);
    expect(unset.log).toEqual(play(false).log);
    expect(unset.log).not.toEqual(play(true).log);
  });

  it('a DPS shaman’s melee waits for the pull: the Lightning Bolt first, his weapon after it', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const f = pulled([hero('Chaman', 10)], [wolf()], seed, true);
      f.run();
      const at = f.pulledAt!;
      const first = f.log.find((r) => r.kind !== 'gain')!;
      expect([first.kind, first.by, first.t, CONTENT.spells[first.spell].line]).toEqual(['cast', 'hero', 0, 'Lightning Bolt']);
      // (Spell 0: a white blow.)
      const swings = f.log.filter((r) => r.by === 'hero' && r.to === 'wolf' && r.spell === 0).map((r) => r.t);
      expect(swings[0], `seed ${seed}`).toBeGreaterThan(at);
      expect(swings[0], `seed ${seed}`).toBeLessThan(at + 5000);
    }
  });

  it('a hunter shoots his bow until the wolf has walked in, and his pet waits for the pull', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const h = hero('Chasseur', 20, 'dps', ['Aimed Shot', 'Arcane Shot', 'Raptor Strike']);
      const pet = petUnit(CONTENT, h, 'npc:2958', 20, 'pet', petRotation(CONTENT, 'npc:2958', 20));
      const w = wolf(20);
      const f = pulled([h, pet], [w], seed, true);
      const melee = new Set(h.rotation.filter((r) => r.spell.dmgClass === 'melee').map((r) => r.spell.id));
      f.run();
      const at = f.pulledAt!;
      expect(firstAct(f, 'pet')).toBeGreaterThanOrEqual(at);
      expect(firstAct(f, 'wolf')).toBeGreaterThanOrEqual(at + CONFIG.combat.closeMs);
      expect(f.log.filter((r) => r.by === 'hero' && r.t < at + walkInMs(w, h, CONFIG.combat.walkIn.deadZone) && melee.has(r.spell))).toEqual([]);
    }
  });

  it('a hunter with no opener to cast (level 3, or no mana) pulls with his bow, hit or miss', () => {
    let missed = 0;
    for (const level of [3, 12]) for (let seed = 1; seed <= 60; seed++) {
      const h = hero('Chasseur', level);
      if (level === 12) h.mana = 0;
      const w = creatureUnit(CONTENT, plainCreature(level), level, { id: 'wolf' });
      const f = pulled([h], [w], seed, true);
      const label = `level ${level}, seed ${seed}`;
      expect([f.pulledAt, w.target, w.idle], label).toEqual([null, null, true]);
      f.run();
      const first = f.log.find((r) => r.kind !== 'gain')!;
      // (Spell 0: a white blow, his Auto Shot.)
      expect([first.by, first.spell, first.t], label).toEqual(['hero', 0, f.pulledAt]);
      if (first.kind === 'miss') missed++;
      expect(firstAct(f, 'wolf'), label).toBeGreaterThanOrEqual(f.pulledAt! + walkInMs(w, h));
    }
    expect(missed).toBeGreaterThan(0);
  });
});

describe('the walk in: the opener’s range at the monster’s own run', () => {
  /** The plain creature of the level, running at `run` times 7 yd/s. */
  const runner = (level: number, run: number): Unit => creatureUnit(CONTENT, { ...plainCreature(level), run }, level, { id: 'wolf' });
  /** When the monster's first blow comes after the pull, over 20 seeds. */
  const bites = (cls: string, level: number, run: number, lines?: string[]): number[] =>
    Array.from({ length: 20 }, (_, i) => {
      const f = newFight({ content: CONTENT, rng: new Rng(i + 1), party: [hero(cls, level, 'dps', lines)], foes: [runner(level, run)], log: true, logMax: 100_000, opener: true });
      f.run();
      return f.log.find((r) => r.by === 'wolf' && r.kind !== 'gain')!.t - f.pulledAt!;
    });
  // Classic's: a bow at 35 yd, a Frostbolt at 30, a Fireball at 35, blows landing at 5; a run of 8 yd/s for most monsters, 6 for many of the first levels'.
  it.each([
    ['Chasseur', 3, 8 / 7, undefined, 30 / 8],
    ['Chasseur', 3, 6 / 7, undefined, 30 / 6],
    ['Mage', 12, 8 / 7, ['Frostbolt'], 25 / 8],
    ['Mage', 12, 6 / 7, ['Frostbolt'], 25 / 6],
    ['Mage', 12, 8 / 7, ['Fireball'], 30 / 8],
  ] as const)('a %s of level %i, a monster at %f times the base run, %j: its first blow after the walk', (cls, level, run, lines, sec) => {
    const all = bites(cls, level, run, lines && [...lines]);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(1000 * sec - 1);
    expect(Math.max(...all)).toBeLessThanOrEqual(1000 * sec + CONFIG.combat.firstSwingMs[1] + 1);
  });

  it('a hunter shoots his starting bow twice before a monster of the usual run is in his dead zone', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const h = hero('Chasseur', 3);
      const w = runner(3, 8 / 7);
      const f = newFight({ content: CONTENT, rng: new Rng(seed), party: [h], foes: [w], log: true, logMax: 100_000, opener: true });
      f.run();
      const reached = f.pulledAt! + walkInMs(w, h, CONFIG.combat.walkIn.deadZone);
      expect(reached - f.pulledAt!).toBeCloseTo(27_000 / 8, 5);
      expect(f.log.filter((r) => r.by === 'hero' && r.spell === 0 && r.t < reached), `seed ${seed}`).toHaveLength(2);
    }
  });
});

describe('the estimate prices the free time', () => {
  const worg = (): Unit => creatureUnit(CONTENT, creatureNamed('Mottled Worg'), 12, { id: 'wolf' });
  /** `fn` with no opener in the config (restored after). */
  const without = <T,>(key: string, fn: () => T): T => {
    const openers = CONFIG.combat.openers as Record<string, readonly string[]>;
    const held = openers[key];
    delete openers[key];
    try {
      return fn();
    } finally {
      openers[key] = held;
    }
  };

  it('the opener’s cast time, and none for a warrior or an empty mana bar', () => {
    const h = hero('Mage', 12);
    expect(openerSec([h], [worg()])).toBe(castTime(h, h.rotation.find((r) => r.line === 'Frostbolt')!.spell) / 1000);
    expect(openerSec([h], [worg()])).toBeGreaterThan(0);
    expect(openerSec([hero('Guerrier', 12)], [worg()])).toBe(0);
    h.mana = 0;
    expect(openerSec([h], [worg()])).toBe(0);
  });

  it('a mage’s fight costs less with the opener than without it, a warrior’s the same', () => {
    const cost = (cls: string): number => fightCost([hero(cls, 12)], [worg()]);
    expect(cost('Mage')).toBeLessThan(without('Mage:dps', () => cost('Mage')));
    expect(cost('Guerrier')).toBe(without('Mage:dps', () => cost('Guerrier')));
  });

  it('a hunter who pulls with his bow: no cast, then the monster’s walk; a warrior has neither', () => {
    const h = hero('Chasseur', 3);
    expect(openerSec([h], [worg()])).toBe(0);
    expect(freeSec([h], [worg()])).toBeCloseTo(3.75, 2);
    expect(freeSec([hero('Guerrier', 3)], [worg()])).toBe(0);
  });

  it('the mage’s estimated cost is within 15 % of the life lost in 50 pulled fights', () => {
    let lost = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const h = hero('Mage', 12);
      const f = newFight({ content: CONTENT, rng: new Rng(seed), party: [h], foes: [worg()], log: false, opener: true });
      expect(f.run()).toBe('win');
      lost += 1 - h.hp / h.stats.hpMax;
    }
    const est = fightCost([hero('Mage', 12)], [worg()]);
    const sim = lost / 50;
    // (15 %: the estimate-against-fights tolerance of tests/unit/combat-engine.test.ts, not of combat.test.ts as the plan had it.)
    expect(Math.abs(est / sim - 1), `est ${est.toFixed(3)}, sim ${sim.toFixed(3)}`).toBeLessThan(0.15);
  });
});

describe('the zone’s pulls ask for the opener', () => {
  /** A solo level-10 hero of a class, ordinary fights ahead, stopped at the first one. */
  const save = (cls: ClassId): SaveV4 => ({ ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), level: 10, spells: null });
  const start = (s: SaveV4): Game => {
    const g = new Game({ content: CONTENT, seed: 11, save: structuredClone(s) });
    g.combat.logOn = true;
    g.settings.invitePolicy = 'none';
    g.zone.track = Array.from({ length: 400 }, () => ({ kind: 'fight' as const }));
    return g;
  };
  const toFight = (g: Game): Fight => {
    for (let i = 0; i < 30_000 && !g.zone.fight; i++) simulate(g, CONFIG.tickMs);
    return g.zone.fight!.combat;
  };

  it('a mage’s first zone fight starts with his cast, the monster not yet in it', () => {
    const f = toFight(start(save('Mage')));
    // (0 is a fight with no opener; null, one still being opened.)
    expect(f.pulledAt, 'the fight has an opener').not.toBe(0);
    for (let i = 0; i < 500 && f.pulledAt === null; i++) f.advance(f.now + CONFIG.tickMs);
    expect(f.pulledAt).toBeGreaterThan(0);
    const first = f.log.find((r) => r.kind !== 'gain')!;
    expect([first.kind, first.by, first.t]).toEqual(['cast', 'hero', 0]);
  });

  it('a DPS shaman’s first zone fight: no blow of his on the monster before the pull', () => {
    const f = toFight(start(save('Chaman')));
    for (let i = 0; i < 500 && f.pulledAt === null; i++) f.advance(f.now + CONFIG.tickMs);
    expect(f.pulledAt).toBeGreaterThan(0);
    f.advance(f.pulledAt! + 5000);
    const first = f.log.find((r) => r.kind !== 'gain')!;
    expect([first.kind, first.by, first.t, CONTENT.spells[first.spell].line]).toEqual(['cast', 'hero', 0, 'Lightning Bolt']);
    const swings = f.log.filter((r) => r.by === 'hero' && r.spell === 0).map((r) => r.t);
    expect(swings.length).toBeGreaterThan(0);
    expect(swings[0]).toBeGreaterThan(f.pulledAt!);
  });

  it('a warrior’s has no opener', () => {
    expect(toFight(start(save('Guerrier'))).pulledAt).toBe(0);
  });

  it('the offline catch-up plays the same pulls', () => {
    const g = start(save('Mage'));
    const fights = new Set<Fight>();
    const step = g.step.bind(g);
    g.step = (ms: number) => {
      step(ms);
      if (g.zone.fight) fights.add(g.zone.fight.combat);
    };
    expect(catchUp(g, 10 * 60_000, { minMs: 0 })).not.toBeNull();
    const done = [...fights].filter((f) => f.pulledAt !== null);
    expect(done.length).toBeGreaterThan(0);
    for (const f of done) {
      expect(f.pulledAt).toBeGreaterThan(0);
      const first = f.log.find((r) => r.kind !== 'gain')!;
      expect([first.kind, first.by, first.t]).toEqual(['cast', 'hero', 0]);
    }
  });
});
