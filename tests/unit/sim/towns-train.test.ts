import { describe, expect, it } from 'vitest';
import { CONTENT, game } from '../helpers/content.ts';
import { startInn } from '../../../src/sim/zone/inn.ts';
import { homeMs, innLeg } from '../../../src/sim/zone/trip.ts';
import { learnable, trainSpell, trainWaits } from '../../../src/sim/trainer.ts';
import { townById, townPages } from '../../../src/sim/towns.ts';
import { statOf } from '../../../src/sim/stats.ts';

/* The trip to a class trainer (issue #502). */

// A level-10 Horde warrior with ranks waiting, at the Crossroads (no class trainer in the town).
const warrior = (seed = 1) => {
  const g = game(seed, { race: 'orc', cls: 'Guerrier', zone: 'zone:17' } as never);
  g.player.level = 10;
  g.player.gold = 200_000;
  g.settings.autoTrain = true;
  return g;
};

describe('the trip to a class trainer', () => {
  it('ends an outing at a town with the class trainer, with a train leg, and buys the ranks that night', () => {
    const g = warrior();
    expect(trainWaits(g)).toBe(true);
    startInn(g, 'end');
    const z = g.zone;
    const town = townById(CONTENT, z.town!)!;
    expect(townPages(g, town)).toContain('trainer');
    expect(z.trainMs).toBeGreaterThan(0);
    expect(statOf(g, 'trainTrips')).toBe(1);
    // The legs: first leg, then the train leg, then the night, then the way back (longer by the trip).
    z.t = homeMs(z) + 1;
    expect(innLeg(z).leg).toBe('train');
    expect(learnable(g).length).toBeGreaterThan(0);
    for (let i = 0; i < 20_000 && z.phase === 'inn' && learnable(g).length > 0; i++) g.advance(20);
    expect(learnable(g).length).toBe(0);
  });

  it('does not go with « Apprendre automatiquement » off', () => {
    const g = warrior();
    g.settings.autoTrain = false;
    startInn(g, 'end');
    expect(g.zone.trainMs).toBe(0);
  });

  it('does not go with nothing affordable', () => {
    const g = warrior();
    // (Some ranks are free: take them, then nothing the purse pays is left.)
    g.player.gold = 0;
    g.zone.shop = { t: 0 };
    for (let i = 0; i < 40; i++) {
      const free = learnable(g).find((x) => x.price <= 0);
      if (!free || !trainSpell(g, free.rank.id)) break;
    }
    g.zone.shop = null;
    expect(learnable(g).some((x) => x.price <= 0)).toBe(false);
    expect(learnable(g).length).toBeGreaterThan(0);
    expect(trainWaits(g)).toBe(false);
    startInn(g, 'end');
    expect(g.zone.trainMs).toBe(0);
  });

  it('does not go again once the ranks are bought', () => {
    const g = warrior();
    startInn(g, 'end');
    for (let i = 0; i < 20_000 && g.zone.phase === 'inn'; i++) g.advance(20);
    expect(trainWaits(g)).toBe(false);
    g.zone.phase = 'wait';
    startInn(g, 'end');
    expect(g.zone.trainMs).toBe(0);
  });

  it('is the same in a second game of the same seed', () => {
    const a = warrior(7);
    const b = warrior(7);
    startInn(a, 'end');
    startInn(b, 'end');
    expect([a.zone.town, a.zone.trainMs, a.player.gold]).toEqual([b.zone.town, b.zone.trainMs, b.player.gold]);
  });
});
