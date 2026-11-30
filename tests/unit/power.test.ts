import { describe, expect, it } from 'vitest';
import { cloneContent, CONTENT, trainedSave } from './helpers/content.ts';
import { validateContent } from '../../src/content/validate.ts';
import { ENERGY, POWER_MAX, PowerBars, powerNow, RAGE } from '../../src/render/power.ts';
import { rageConversion } from '../../src/sim/combat/power.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { createRun } from '../../src/sim/run.ts';
import { dj } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { applyPosture } from '../../src/sim/posture.ts';

import { hasMana, powerOf } from '../../src/sim/scale.ts';
import type { Mate } from '../../src/sim/types.ts';
import type { ZonePhase } from '../../src/sim/zone.ts';

/*
 * What each class fights with (render/power.ts): the warrior's rage and the rogue's energy drawn from the blows that
 * land and from game time, Classic's rules; a druid's bear and cat in their fights; mana stays the sim's.
 */

const heroGame = (cls: string, race: string, level = 20) => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race, cls, ...(cls === 'Druide' ? { role: 'heal' as const } : cls === 'Guerrier' ? { role: 'tank' as const } : {}) });
  save.level = level;
  const g = new Game({ content: CONTENT, seed: 3, save });
  g.settings.invitePolicy = 'none';
  return g;
};

const fighting = (g: Game) => g.zone.phase === 'fight' || g.zone.phase === 'die';

/** A frame per tick: the sim steps, then the bars, until the zone is in `phase` (or out of a fight). */
function until(g: Game, P: PowerBars, done: (p: ZonePhase) => boolean): void {
  for (let n = 0; !done(g.zone.phase); n++) {
    if (n > 300_000) throw new Error(`stuck in ${g.zone.phase}`);
    g.step();
    P.step(g);
  }
}

const pct = (P: PowerBars, g: Game, m: Mate) => P.of(g, m).pct!;

describe('the classes’ powers', () => {
  it('each class fights with Classic’s: the warrior with rage, the rogue with energy, the others with mana', () => {
    for (const cls of Object.keys(CONTENT.classes)) {
      const want = cls === 'Guerrier' ? 'rage' : cls === 'Voleur' ? 'energy' : 'mana';
      expect(powerOf(CONTENT, cls), cls).toBe(want);
      expect(hasMana(CONTENT, cls), cls).toBe(want === 'mana');
    }
  });

  it('the validation takes only rage or energy as a power: a class with none fights with its mana', () => {
    const c = cloneContent() as unknown as { classes: Record<string, { hero: { power?: string } }> };
    c.classes.Voleur.hero.power = 'focus';
    const errors = validateContent(c).join('\n');
    expect(errors).toMatch(/classes\.Voleur\.hero\.power: expected "rage" or "energy"/);
  });

  it('converts damage into rage with Classic’s conversion value', () => {
    expect(rageConversion(70)).toBeCloseTo(274.7, 1);
    expect(rageConversion(60)).toBeCloseTo(230.6, 1);
    expect(rageConversion(1)).toBeCloseTo(7.5, 1);
  });
});

/** A game inside the Deadmines with the hero (in the given seat) and four strangers: the fight is the engine's, as the zone's. */
function inRun(g: Game, seat: 'tank' | 'dps' = 'dps'): void {
  const others = seat === 'tank' ? ['heal', 'dps', 'dps', 'dps'] as const : ['tank', 'heal', 'dps', 'dps'] as const;
  const mates = [meMate(g, seat), ...others.map((role) => newMember(g, g.rng.queue, role, true))];
  g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
  g.mode = 'dungeon';
}

/** Steps the run (and the bars) until its fight is on. */
function untilRunFight(g: Game, P: PowerBars): void {
  for (let n = 0; g.run!.mode !== 'fight'; n++) {
    if (n > 100_000) throw new Error(`stuck in ${g.run!.mode}`);
    g.step();
    P.step(g);
  }
}

describe('rage', () => {
  it('in a zone fight is the engine’s: the warrior’s Charge and blows, then it drains out of combat', () => {
    const g = heroGame('Guerrier', 'orc');
    const me = g.group[0];
    const P = new PowerBars();
    P.step(g);
    expect(P.of(g, me)).toEqual({ kind: 'rage', pct: 0 });
    until(g, P, (p) => p === 'fight');
    // Whatever the engine says (Charge's rage at the pull, then the blows dealt and taken), frame by frame.
    let peak = 0;
    let steps = 0;
    while (fighting(g) && steps++ < 200_000) {
      g.step();
      P.step(g);
      if (me.power) {
        expect(P.of(g, me)).toEqual({ kind: 'rage', pct: me.power.v });
        peak = Math.max(peak, me.power.v);
      }
    }
    expect(peak).toBeGreaterThan(0);
    // The fight is over: the engine's rage is gone from the Mate, the bar drains at 1.25 a second of game time.
    expect(me.power).toBeUndefined();
    until(g, P, (p) => p !== 'fight' && p !== 'die');
    const t0 = g.time;
    const v0 = pct(P, g, me);
    while (g.time - t0 < 4000 && !fighting(g)) {
      g.step();
      P.step(g);
    }
    if (!fighting(g)) expect(pct(P, g, me)).toBeCloseTo(Math.max(0, v0 - (RAGE.decay * (g.time - t0)) / 1000), 6);
    expect(pct(P, g, me)).toBeLessThanOrEqual(v0);
  });

  it('in a dungeon fight is the engine’s too: the units’ rage, written on the Mates every tick', () => {
    const g = heroGame('Guerrier', 'orc');
    const me = g.group[0];
    const P = new PowerBars();
    inRun(g, 'tank');
    const mate = g.run!.mates.find((m) => m.me)!;
    untilRunFight(g, P);
    let peak = 0;
    for (let n = 0; g.run!.mode === 'fight' && n < 100_000; n++) {
      g.step();
      P.step(g);
      if (mate.power) {
        expect(P.of(g, mate)).toEqual({ kind: 'rage', pct: mate.power.v });
        peak = Math.max(peak, mate.power.v);
      }
    }
    expect(peak).toBeGreaterThan(0);
    // The fight is over: nobody keeps its rage.
    expect(mate.power).toBeUndefined();
    expect(me).toBeDefined();
  });

    it('gives no Charge before level 4: the pull starts the engine’s rage at 0', () => {
    const g = heroGame('Guerrier', 'orc', 2);
    const P = new PowerBars();
    until(g, P, (p) => p === 'fight');
    expect(pct(P, g, g.group[0])).toBe(0);
  });
});

describe('energy', () => {
  it('in a zone fight is the engine’s, and out of it refills to 100, 20 at a time', () => {
    const g = heroGame('Voleur', 'humain');
    const me = g.group[0];
    const P = new PowerBars();
    P.step(g);
    expect(P.of(g, me)).toEqual({ kind: 'energy', pct: POWER_MAX });
    until(g, P, (p) => p === 'fight');
    let low = POWER_MAX;
    let steps = 0;
    while (fighting(g) && steps++ < 200_000) {
      g.step();
      P.step(g);
      if (me.power) {
        expect(P.of(g, me)).toEqual({ kind: 'energy', pct: me.power.v });
        low = Math.min(low, me.power.v);
      }
    }
    // The special blows spent it.
    expect(low).toBeLessThan(POWER_MAX);
    // Out of the fight it ticks back up to whole, 20 every 2 s (× the blows' tempo).
    until(g, P, (p) => p !== 'fight' && p !== 'die');
    expect(me.power).toBeUndefined();
    const v0 = pct(P, g, me);
    const period = ENERGY.tickMs;
    const t0 = g.time;
    while (g.time - t0 < 6 * period && pct(P, g, me) < POWER_MAX && !fighting(g)) {
      g.step();
      P.step(g);
    }
    if (!fighting(g)) expect(pct(P, g, me)).toBeGreaterThanOrEqual(v0);
  });

  it('in a dungeon fight is the engine’s too', () => {
    const g = heroGame('Voleur', 'humain');
    const P = new PowerBars();
    inRun(g);
    const mate = g.run!.mates.find((m) => m.me)!;
    untilRunFight(g, P);
    let low = POWER_MAX;
    for (let n = 0; g.run!.mode === 'fight' && n < 100_000; n++) {
      g.step();
      P.step(g);
      if (mate.power) {
        expect(P.of(g, mate)).toEqual({ kind: 'energy', pct: mate.power.v });
        low = Math.min(low, mate.power.v);
      }
    }
    // The special blows spent it.
    expect(low).toBeLessThan(POWER_MAX);
  });
});

describe('the druid’s forms', () => {
  it('a partner’s bear keeps its rage and a cat its energy between fights, and both are back to mana after a drink', () => {
    const g = heroGame('Druide', 'tauren');
    const mate = (name: string, role: Mate['role']) => ({ name, cls: 'Druide', race: 'tauren', gender: 'm', role, traits: [], known: [], hp: 100, mana: 100 }) as Mate;
    const bear = mate('Ourson', 'tank');
    const cat = mate('Griffe', 'dps');
    g.group.push(bear, cat);
    const P = new PowerBars();
    P.step(g);
    // Met out of a fight, in their form: the bear's rage at 0, the cat's energy whole; the hero heals alone, with their mana.
    expect(P.of(g, bear)).toEqual({ kind: 'rage', pct: 0 });
    expect(P.of(g, cat)).toEqual({ kind: 'energy', pct: POWER_MAX });
    expect(P.of(g, g.group[0])).toEqual({ kind: 'mana', pct: null });
    until(g, P, (p) => p === 'fight');
    expect(P.of(g, bear)).toEqual({ kind: 'rage', pct: 0 });
    expect(powerNow(g, cat)).toBe('energy');
    expect(P.of(g, g.group[0])).toEqual({ kind: 'mana', pct: null });
    until(g, P, (p) => p !== 'fight' && p !== 'die');
    expect(P.of(g, bear).kind).toBe('rage');
    expect(P.of(g, cat).kind).toBe('energy');
    // A drink at the rest takes them out of their form (`drank`) until it ends: their mana.
    bear.drank = true;
    cat.drank = true;
    P.step(g);
    expect(P.of(g, bear)).toEqual({ kind: 'mana', pct: null });
    expect(P.of(g, cat)).toEqual({ kind: 'mana', pct: null });
    delete cat.drank;
    P.step(g);
    expect(P.of(g, cat)).toEqual({ kind: 'energy', pct: POWER_MAX });
  });

  it('the hero’s bar follows their posture out of a fight, and is back to mana once it is dropped', () => {
    const g = heroGame('Druide', 'tauren');
    g.settings.invitePolicy = 'none';
    const P = new PowerBars();
    const me = g.group[0];
    applyPosture(g, 'Cat Form');
    P.step(g);
    expect(P.of(g, me)).toEqual({ kind: 'energy', pct: POWER_MAX });
    applyPosture(g, 'Bear Form');
    P.step(g);
    expect(P.of(g, me)).toEqual({ kind: 'rage', pct: 0 });
    // A drink drops the posture (zone.ts): mana.
    applyPosture(g, null);
    P.step(g);
    expect(P.of(g, me)).toEqual({ kind: 'mana', pct: null });
  });

  it('leaves a mage’s mana to the sim', () => {
    const g = heroGame('Mage', 'gnome');
    const P = new PowerBars();
    until(g, P, (p) => p === 'fight');
    expect(P.of(g, g.group[0])).toEqual({ kind: 'mana', pct: null });
  });
});
