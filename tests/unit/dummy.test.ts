import { describe, expect, it, vi } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { dummyArmor, dummyCreature, dummyDps, dummyLevel, dummyMeter, dummyPetDealt, dummyRunning } from '../../src/sim/dummy.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { beginCatchUp } from '../../src/sim/offline.ts';
import { HERO_ID } from '../../src/sim/combat-party.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { durPoints, hasDurability } from '../../src/sim/scale.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';

/*
 * The Town's training dummy (sim/dummy.ts): a play / stop / reset on the open Town window, the DPS meter of the try kept over the stops, the tries archived,
 * the dummy a median monster of its level that never swings and never dies.
 */

vi.setConfig({ testTimeout: 60_000 });

const TICK = CONFIG.tickMs;
const SEC = 1000;

/** A hero of that class at `level`, in the Town window (opened by hand: the window is what the dummy needs). */
function townHero(cls: ClassId, level = 30, seed = 5): Game {
  const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: cls === 'Chasseur' ? 'nain' : 'humain', gender: 'm', cls }), level };
  const g = new Game({ content: CONTENT, seed, save });
  g.zone.shop = { t: 0 };
  return g;
}

const play = (g: Game, ms: number): void => {
  for (let t = 0; t < ms; t += TICK) g.step();
};

const start = (g: Game): unknown => g.dispatch({ type: 'dummy', act: 'start' });

describe('the training dummy', () => {
  it('refuses to start outside the Town window, with a chat line', () => {
    const g = townHero('Guerrier');
    g.zone.shop = null;
    g.takeEvents();
    expect(start(g)).toBe(false);
    expect(dummyRunning(g)).toBe(false);
    expect(JSON.stringify(g.takeEvents())).toContain('mannequin');
    g.zone.shop = { t: 0 };
    expect(start(g)).toBe(true);
    expect(dummyRunning(g)).toBe(true);
  });

  it.each<[ClassId]>([['Guerrier'], ['Mage'], ['Chasseur']])('a %s deals damage in 30 s, and a hunter’s pet is folded into the hero’s meter', (cls) => {
    const g = townHero(cls);
    start(g);
    play(g, 30 * SEC);
    const m = dummyMeter(g);
    expect(m.dealt).toBeGreaterThan(0);
    expect(m.activeMs).toBeGreaterThanOrEqual(29 * SEC);
    const dps = dummyDps(g);
    expect(dps).toBeGreaterThan(1);
    expect(dps).toBeCloseTo((m.dealt / m.activeMs) * 1000, 6);
    // The per-spell breakdown adds up to the damage (and the heals, none here).
    expect([...m.bySpell.values()].reduce((t, s) => t + s.amount, 0)).toBeCloseTo(m.dealt + m.healed, 3);
    if (cls === 'Chasseur') {
      expect(dummyPetDealt(g)).toBeGreaterThan(0);
      expect(dummyPetDealt(g)).toBeLessThan(m.dealt);
    }
    console.log(`${cls} 30: ${dps.toFixed(1)} dps (pet ${Math.round(dummyPetDealt(g))} of ${Math.round(m.dealt)})`);
  });

  it('never dies and never hits back: the hero takes nothing, the dummy stays above half its life', () => {
    const g = townHero('Guerrier', 20);
    start(g);
    play(g, 60 * SEC);
    const f = g.dummy.fight!;
    const hero = f.units.get(HERO_ID)!;
    expect(hero.meter.taken).toBe(0);
    expect(hero.hp).toBe(hero.stats.hpMax);
    const foe = f.units.get(g.dummy.foeId)!;
    expect(foe.alive).toBe(true);
    expect(foe.hp).toBeGreaterThan(foe.stats.hpMax / 2);
    expect(foe.meter.dealt).toBe(0);
    expect(foe.autoMelee).toBe(false);
    expect(hero.meter.absorbed + hero.meter.taken).toBe(0);
    expect(f.over).toBeNull();
    // The party's Mate is untouched.
    expect(g.group[0].hp).toBe(100);
  });

  it('holds the window’s countdown while it runs, and lets it go on after the stop', () => {
    const g = townHero('Guerrier');
    start(g);
    for (let i = 0; i < 100; i++) {
      g.step();
      expect(g.zone.shop!.t).toBe(0);
    }
    g.dispatch({ type: 'dummy', act: 'stop' });
    expect(dummyRunning(g)).toBe(false);
    play(g, 2 * SEC);
    expect(g.zone.shop!.t).toBeGreaterThanOrEqual(2 * SEC - TICK);
  });

  it('stop and start add up to the same try; reset archives it (five at most, newest first)', () => {
    const g = townHero('Guerrier');
    start(g);
    play(g, 10 * SEC);
    g.dispatch({ type: 'dummy', act: 'stop' });
    const first = dummyMeter(g);
    expect(first.dealt).toBeGreaterThan(0);
    // Stopped: the meter is frozen.
    play(g, 2 * SEC);
    expect(dummyMeter(g).dealt).toBe(first.dealt);
    start(g);
    play(g, 10 * SEC);
    const both = dummyMeter(g);
    expect(both.dealt).toBeGreaterThan(first.dealt);
    expect(both.activeMs).toBeGreaterThan(first.activeMs + 9 * SEC);
    expect(g.player.dummyTries).toHaveLength(0);
    // Reset while running: the try is archived, the fight goes on on a fresh meter.
    g.dispatch({ type: 'dummy', act: 'reset' });
    expect(g.player.dummyTries).toHaveLength(1);
    expect(g.player.dummyTries[0]).toMatchObject({ n: 1, level: 30, boss: false, role: g.hero.role, gs: g.gearScore() });
    expect(g.player.dummyTries[0].dealt).toBe(Math.round(both.dealt));
    expect(g.player.dummyTries[0].dps).toBeCloseTo((both.dealt / both.activeMs) * 1000, 6);
    expect(dummyRunning(g)).toBe(true);
    expect(dummyMeter(g).dealt).toBe(0);
    // Stopped and reset with nothing dealt: nothing archived.
    g.dispatch({ type: 'dummy', act: 'stop' });
    g.dispatch({ type: 'dummy', act: 'reset' });
    expect(g.player.dummyTries).toHaveLength(1);
    // Seven more tries: five kept, the newest first.
    for (let i = 0; i < 7; i++) {
      start(g);
      play(g, 2 * SEC);
      g.dispatch({ type: 'dummy', act: 'stop' });
      g.dispatch({ type: 'dummy', act: 'reset' });
    }
    expect(g.player.dummyTries.map((t) => t.n)).toEqual([8, 7, 6, 5, 4]);
  });

  it('the boss setting is three levels above and archives the try; the dummy has the median armor of its level', () => {
    const g = townHero('Guerrier');
    expect(dummyLevel(g)).toBe(30);
    start(g);
    play(g, 5 * SEC);
    g.dispatch({ type: 'dummyLevel', level: 'boss' });
    expect(g.player.dummyTries).toHaveLength(1);
    expect(g.player.dummyTries[0].level).toBe(30);
    expect(dummyLevel(g)).toBe(33);
    // The fight started over at the new level, on a fresh meter.
    expect(dummyRunning(g)).toBe(true);
    const foe = g.dummy.fight!.units.get(g.dummy.foeId)!;
    expect(foe.level).toBe(33);
    expect(foe.rank).toBe('elite');
    expect(foe.stats.armor).toBe(dummyArmor(CONTENT, 33));
    expect(foe.creature!.ctype).toBe(CONTENT.dummy.ctype);
    play(g, 5 * SEC);
    g.dispatch({ type: 'dummy', act: 'reset' });
    expect(g.player.dummyTries[0]).toMatchObject({ level: 33, boss: true });
    // The same setting again changes nothing.
    g.dispatch({ type: 'dummyLevel', level: 'boss' });
    expect(g.player.dummyTries).toHaveLength(2);
    // The armor: the median of the world's creatures at that level.
    const median = (l: number): number => {
      const a = Object.values(CONTENT.creatures).filter((c) => c.ctype !== 8 && c.ctype !== 11 && c.level[0] <= l && l <= c.level[1]).map((c) => c.armor).sort((x, y) => x - y);
      return a.length % 2 ? a[(a.length - 1) / 2] : Math.round((a[a.length / 2 - 1] + a[a.length / 2]) / 2);
    };
    const armors = [10, 30, 60, 63].map((l) => dummyArmor(CONTENT, l));
    expect(armors).toEqual([10, 30, 60, 63].map(median));
    expect(armors.every((a) => a > 0)).toBe(true);
    console.log(`armor at 10/30/60/63: ${armors.join('/')}`);
    // A level no creature has takes the nearest level's.
    expect(dummyArmor(CONTENT, 90)).toBe(dummyArmor(CONTENT, 63));
    expect(dummyCreature(CONTENT, 30, false)).toMatchObject({ rank: 'normal', dmg: [0, 0], casts: [], armor: dummyArmor(CONTENT, 30) });
  });

  it('starts a new try when the hero’s level changes under it', () => {
    const g = townHero('Guerrier');
    start(g);
    play(g, 5 * SEC);
    g.player.level = 31;
    play(g, 2 * SEC);
    expect(g.player.dummyTries).toHaveLength(1);
    expect(g.player.dummyTries[0].level).toBe(30);
    expect(g.dummy.fight!.units.get(g.dummy.foeId)!.level).toBe(31);
  });

  it('stops when the window closes (closeShop), keeping the meters', () => {
    const g = townHero('Guerrier');
    start(g);
    play(g, 5 * SEC);
    const dealt = dummyMeter(g).dealt;
    expect(dealt).toBeGreaterThan(0);
    g.dispatch({ type: 'closeShop' });
    expect(dummyRunning(g)).toBe(false);
    expect(dummyMeter(g).dealt).toBe(dealt);
    // A window lost by another road is noticed the next tick.
    g.zone.shop = { t: 0 };
    start(g);
    g.zone.shop = null;
    g.step();
    expect(dummyRunning(g)).toBe(false);
  });

  it('stops in a dungeon’s mode and at the start of the offline catch-up', () => {
    const g = townHero('Guerrier');
    start(g);
    play(g, 3 * SEC);
    g.mode = 'dungeon';
    g.step();
    expect(dummyRunning(g)).toBe(false);
    g.mode = 'zone';
    start(g);
    play(g, 3 * SEC);
    const dealt = dummyMeter(g).dealt;
    expect(beginCatchUp(g, 60 * 60 * SEC)).not.toBeNull();
    expect(dummyRunning(g)).toBe(false);
    expect(dummyMeter(g).dealt).toBe(dealt);
  });

  it('replays from its journal to the same meter', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Chasseur' }), level: 30 };
    const g = new Game({ content: CONTENT, seed: 9, save: structuredClone(save) });
    g.zone.shop = { t: 0 };
    g.dispatch({ type: 'dummy', act: 'start' });
    play(g, 10 * SEC);
    g.dispatch({ type: 'dummyLevel', level: 'boss' });
    play(g, 10 * SEC);
    g.dispatch({ type: 'dummy', act: 'stop' });
    g.dispatch({ type: 'dummy', act: 'start' });
    play(g, 5 * SEC);
    // (The window is opened by hand: the replay opens it the same way before its first tick.)
    const again = new Game({ content: CONTENT, seed: 9, save: structuredClone(save) });
    again.zone.shop = { t: 0 };
    let j = 0;
    for (let t = 0; t < g.tick; t++) {
      while (j < g.journal.length && g.journal[j].tick === again.tick) again.dispatch(g.journal[j++].cmd);
      again.step();
    }
    const a = dummyMeter(g);
    const b = dummyMeter(again);
    expect(b.dealt).toBe(a.dealt);
    expect(b.activeMs).toBe(a.activeMs);
    expect([...b.bySpell]).toEqual([...a.bySpell]);
    expect(again.player.dummyTries).toEqual(g.player.dummyTries);
    expect(fingerprint(again)).toBe(fingerprint(g));
    // `replay` itself (a game that did not open the window by hand) refuses the start the same way, in both runs.
    const plain = new Game({ content: CONTENT, seed: 9, save: structuredClone(save) });
    plain.dispatch({ type: 'dummy', act: 'start' });
    play(plain, SEC);
    const rep = replay({ seed: 9, content: CONTENT, save: structuredClone(save) }, plain.journal, plain.tick);
    expect(dummyRunning(rep)).toBe(false);
    expect(fingerprint(rep)).toBe(fingerprint(plain));
  });

  it('draws on its own stream: the others are where they would be without it', () => {
    const a = townHero('Mage', 30, 21);
    const b = townHero('Mage', 30, 21);
    start(b);
    // (Under the window's own 8 s without an action, so that nothing else moves in `a`.)
    play(a, 6 * SEC);
    play(b, 6 * SEC);
    expect(dummyMeter(b).dealt).toBeGreaterThan(0);
    // (`wear` too moves: the hero's blows roll their gear's durability, as against a monster.)
    const streams = ['zone', 'queue', 'guild', 'loot', 'explore', 'gather', 'pvp', 'rez', 'social', 'craft'] as const;
    for (const s of streams) expect(b.rng[s].state, s).toBe(a.rng[s].state);
    expect(b.rng.dummy.state).not.toBe(a.rng.dummy.state);
    expect(b.rng.wear.state).not.toBe(a.rng.wear.state);
  });

  it('wears the gear per blow landed, as a monster fight does (issue #69), and never from blows taken', () => {
    const g = townHero('Guerrier');
    const worn = (): number => Object.values(g.player.equipment).reduce((t, it) => t + (it && hasDurability(it) ? durPoints(it) : 0), 0);
    const before = worn();
    expect(before).toBeGreaterThan(0);
    // Every roll of the wear stream succeeds: each blow takes a point off one of the 19 slots (an empty one or one without durability: nothing).
    const chance = vi.spyOn(g.rng.wear, 'chance').mockReturnValue(true);
    start(g);
    play(g, 20 * SEC);
    const blows = chance.mock.calls.length;
    expect(blows).toBeGreaterThan(3);
    expect(worn()).toBeLessThan(before);
    expect(before - worn()).toBeLessThanOrEqual(blows);
    // The rolls are the hero's blows only: the dummy never swings, so nothing is rolled for a blow taken.
    const landed = dummyMeter(g).bySpell.size;
    expect(landed).toBeGreaterThan(0);
  });

  it('keeps the tries with the hero: through the save, numbered on (issue #69)', () => {
    const g = townHero('Mage');
    for (let k = 0; k < 2; k++) {
      start(g);
      play(g, 3 * SEC);
      g.dispatch({ type: 'dummy', act: 'reset' });
      g.dispatch({ type: 'dummy', act: 'stop' });
    }
    expect(g.player.dummyTries.map((t) => t.n)).toEqual([2, 1]);
    const saved = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT), CONTENT);
    expect(saved.dummyTries).toEqual(g.player.dummyTries);
    const again = new Game({ content: CONTENT, seed: 6, save: saved });
    again.zone.shop = { t: 0 };
    expect(again.player.dummyTries).toEqual(g.player.dummyTries);
    again.dispatch({ type: 'dummy', act: 'start' });
    play(again, 3 * SEC);
    again.dispatch({ type: 'dummy', act: 'reset' });
    expect(again.player.dummyTries.map((t) => t.n)).toEqual([3, 2, 1]);
  });
});
