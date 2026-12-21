import { describe, expect, it } from 'vitest';
import { CONTENT, game } from '../helpers/content.ts';
import { startInn } from '../../../src/sim/zone/inn.ts';
import { homeMs, innLeg } from '../../../src/sim/zone/trip.ts';
import { autoTrain, learnable, playedBar, trainSpell, trainWaits } from '../../../src/sim/trainer.ts';
import { townById, townPages } from '../../../src/sim/towns.ts';
import { statOf } from '../../../src/sim/stats.ts';
import { replay } from '../../../src/sim/headless.ts';
import { trainerGame, trainerSave } from '../helpers/towns.ts';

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

  it('replays the same: the journal gives the same night, the same trip and the same purse', () => {
    const save = trainerSave();
    const a = trainerGame(7, save);
    a.dispatch({ type: 'setAutoTrain', on: true });
    // (Until a night with a trip: the first outings end on supplies or a full bag, which go home.)
    for (let i = 0; i < 1_500_000 && !(a.zone.phase === 'inn' && a.zone.trainMs > 0); i++) a.step();
    expect(a.zone.phase).toBe('inn');
    expect(a.zone.trainMs).toBeGreaterThan(0);
    const b = replay({ seed: 7, content: CONTENT, save }, a.journal, a.tick);
    expect([b.tick, b.zone.town, b.zone.trainMs, b.player.gold]).toEqual([a.tick, a.zone.town, a.zone.trainMs, a.player.gold]);
  });

  it('goes once per batch of ranks: the next outing goes home until a new rank is learnable and affordable', () => {
    const g = warrior();
    startInn(g, 'end');
    expect(statOf(g, 'trainTrips')).toBe(1);
    for (let i = 0; i < 20_000 && g.zone.phase === 'inn'; i++) g.advance(20);
    expect(trainWaits(g)).toBe(false);
    g.zone.phase = 'wait';
    startInn(g, 'end');
    expect(statOf(g, 'trainTrips')).toBe(1);
    expect(g.zone.trainMs).toBe(0);
    // A new rank (the hero is two levels higher) and the purse for it: the trip is again.
    g.player.level += 4;
    g.player.gold = 500_000;
    expect(trainWaits(g)).toBe(true);
    g.zone.phase = 'wait';
    startInn(g, 'end');
    expect(statOf(g, 'trainTrips')).toBe(2);
    expect(g.zone.trainMs).toBeGreaterThan(0);
  });

  describe('the purse (#522)', () => {
    // A warrior with the ranks waiting split into the bar's and the others', priced apart so a purse can pay one side only.
    const split = () => {
      const g = warrior();
      const bar = playedBar(g);
      const list = learnable(g).filter((l) => l.price > 0);
      const on = list.filter((l) => bar.includes(l.line.line));
      const off = list.filter((l) => !bar.includes(l.line.line));
      return { g, on, off, all: list.reduce((n, l) => n + l.price, 0) };
    };

    it('goes when the purse pays every rank waiting', () => {
      const { g, all } = split();
      g.player.gold = all;
      g.settings.autoTrain = true;
      expect(trainWaits(g)).toBe(true);
    });

    it('goes when the purse pays a rank of a line on the bar only', () => {
      const { g, on, off } = split();
      expect(on.length).toBeGreaterThan(0);
      expect(off.length).toBeGreaterThan(0);
      const cheap = on.reduce((a, b) => (a.price <= b.price ? a : b));
      g.player.gold = cheap.price;
      g.player.gold = Math.min(g.player.gold, learnable(g).reduce((n, l) => n + l.price, 0) - 1);
      expect(trainWaits(g)).toBe(true);
    });

    it('does not go when the purse pays only ranks off the bar and not the whole list', () => {
      const { g } = split();
      // Buy every rank of a line on the bar (a rank opens the next), leaving the others waiting.
      g.zone.shop = { t: 0 };
      for (let i = 0; i < 40; i++) {
        const bar = playedBar(g);
        const l = learnable(g).find((x) => bar.includes(x.line.line));
        if (!l || !trainSpell(g, l.rank.id)) break;
      }
      g.zone.shop = null;
      const left = learnable(g).filter((l) => l.price > 0);
      expect(left.length).toBeGreaterThan(1);
      g.player.gold = Math.min(...left.map((l) => l.price));
      expect(g.player.gold).toBeLessThan(left.reduce((n, l) => n + l.price, 0));
      expect(trainWaits(g)).toBe(false);
      startInn(g, 'end');
      expect(g.zone.trainMs).toBe(0);
    });

    it('does not go with the setting off, whatever the purse', () => {
      const { g, all } = split();
      g.player.gold = all;
      g.settings.autoTrain = false;
      expect(trainWaits(g)).toBe(false);
    });

    it('spends on the spells before the potions: a purse that covered the list learns it all in one trip', () => {
      // (What the whole list costs, the ranks a rank opens included: a hero with gold to spare learns it all.)
      const rich = warrior();
      const all = autoTrain(rich).spent;
      const g = warrior();
      g.player.supplies.potion = 0;
      startInn(g, 'end');
      // (The fare is paid at the departure; the meal comes before the spells: none asked here.)
      g.player.restock.food = 0;
      g.player.restock.drink = 0;
      g.player.gold = all;
      for (let i = 0; i < 20_000 && !g.zone.shopDone; i++) g.advance(20);
      expect(g.zone.shopDone).toBe(true);
      expect(g.player.supplies.potion).toBe(0);
      expect(learnable(g)).toHaveLength(0);
    });

    it('buys the bar\'s rank first when the purse is short, so the trip is not wasted', () => {
      const { g, on, off } = split();
      const bar = playedBar(g);
      g.player.gold = Math.min(...on.map((l) => l.price));
      expect(g.player.gold).toBe(Math.min(...off.map((l) => l.price)));
      const res = autoTrain(g);
      const bought = learnable(g);
      expect(on.map((l) => l.rank.id)).toContain(res.trained[0]);
      // The 100 copper went to a line of the bar: the cheap off-bar rank (same price, sooner in level order) is still waiting.
      expect(off.some((l) => bought.some((x) => x.rank.id === l.rank.id))).toBe(true);
      expect(bar.length).toBeGreaterThan(0);
    });
  });
});
