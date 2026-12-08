import { describe, expect, it } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { simulate } from '../../src/sim/headless.ts';
import { roadK } from '../../src/sim/mount.ts';
import { flightMarks, flightMarksOf, hearthLeftMs, homeMs, travelLeg, travelLegOf, type ZoneState } from '../../src/sim/zone.ts';


/*
 * Flying to another zone starts from the Town by Hearthstone, which is the same stone as the inn's: it casts only when ready, starts its
 * hour, and on its cooldown the group walks home along the road (the way home on foot) before the flight.
 */

const COOLDOWN = CONTENT.hearthstone.cooldownMs;
const I = CONFIG.zone.inn;
const WESTFALL = 'zone:40';
const ELWYNN = 'zone:12';

const heroGame = (seed: number): Game => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' });
  const g = new Game({ content: CONTENT, seed, save: { ...save, zone: WESTFALL, level: 18, equipment: dollOf(CONTENT, 'Druide', 18, 'blue') } });
  g.settings.invitePolicy = 'none';
  return g;
};

describe('the flight and the Hearthstone', () => {
  it('a ready stone is cast: the hour starts, the first leg is the stone', () => {
    const g = heroGame(1);
    simulate(g, 30_000);
    expect(hearthLeftMs(g)).toBe(0);
    g.dispatch({ type: 'travel', zoneId: ELWYNN });
    for (let t = 0; g.zone.phase !== 'travel' && t < 120_000; t += CONFIG.tickMs) g.step();
    expect(g.zone.phase).toBe('travel');
    expect(g.zone.walk).toBe(0);
    expect(g.player.hearthCd).toBe(COOLDOWN);
    expect(travelLegOf(g).leg).toBe('hearth');
    expect(homeMs(g.zone)).toBe(I.hearthMs);
    expect(flightMarksOf(g).town).toBe(I.hearthMs);
  });

  it('a stone on its cooldown is not cast again: the group walks home first, then the flight goes on as before', () => {
    const g = heroGame(2);
    simulate(g, 30_000);
    g.player.hearthCd = 20 * 60_000;
    g.dispatch({ type: 'travel', zoneId: ELWYNN });
    let walked = 0;
    for (let t = 0; g.zone.phase !== 'travel' && t < 120_000; t += CONFIG.tickMs) {
      walked = g.zone.walked;
      g.step();
    }
    // (The cooldown ticks with game time; it was not laid again.)
    expect(g.player.hearthCd).toBeLessThanOrEqual(20 * 60_000);
    // The road walked out so far (#42), at the hero's pace: at least one walk of the outing's.
    expect(walked).toBeGreaterThanOrEqual(CONFIG.zone.pace.waitMs - 1);
    expect(g.zone.walk).toBe(Math.max(1, Math.round(walked / roadK(g))));
    expect(travelLegOf(g).leg).toBe('walk');
    expect(homeMs(g.zone)).toBe(g.zone.walk);
    expect(flightMarksOf(g).town).toBe(g.zone.walk);
    const legs: string[] = ['walk'];
    for (let t = 0; t < 10 * 60_000 && !(g.zone.phase === 'wait' && g.player.zone === ELWYNN); t += CONFIG.tickMs) {
      g.step();
      if (g.zone.phase === 'travel') {
        const { leg } = travelLegOf(g);
        if (legs.at(-1) !== leg) legs.push(leg);
      }
    }
    expect(legs).toEqual(['walk', 'town', 'fly', 'land', 'back']);
    expect(g.zone.walk).toBe(0);
    expect(g.player.hearthCd).toBeGreaterThan(0);
  });

  it('the legs of a flight on foot: the marks shift by the walk, the stone is the first leg otherwise', () => {
    const fly = 20_000;
    const back = I.walkMs;
    expect(flightMarks(fly, back).town).toBe(I.hearthMs);
    const M = flightMarks(fly, back, 9_000);
    expect(M.town).toBe(9_000);
    expect(M.end - M.town).toBe(flightMarks(fly, back).end - I.hearthMs);
    expect(travelLeg({ t: 100, walk: 9_000 } as ZoneState, fly, back)).toEqual({ leg: 'walk', p: 100 / 9_000 });
    expect(travelLeg({ t: 100, walk: 0 } as ZoneState, fly, back).leg).toBe('hearth');
    expect(travelLeg({ t: 9_000, walk: 9_000 } as ZoneState, fly, back).leg).toBe('town');
  });
});
