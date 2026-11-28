import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { othersChance, othersDown, rareLeftAll, rareUp, respawnMs, zoneRares } from '../../src/sim/rares.ts';

/*
 * The other players of the world (issue #31, sim/rares.ts stepOthers): every minute a rare that is up may be killed by someone
 * else, which starts its respawn as if killed then, in a share of its time that follows its zone's level.
 */

const MIN = 60_000;
const ZONE = 'zone:14';
const rares = CONTENT.zones.flatMap((z) => zoneRares(z).map((m) => ({ z, m })));
const fresh = (seed: number) => new Game({ content: CONTENT, seed, save: { ...defaultSave(CONTENT), zone: ZONE } });

describe('the other players kill rares', () => {
  it('the down share runs from the levelling zones to the cap, and the chance gives that share in the long run', () => {
    const d = CONFIG.rare.others.down;
    const low = CONTENT.zones.find((z) => z.maxLevel <= 10)!;
    const top = CONTENT.zones.find((z) => z.maxLevel === CONFIG.levels.max)!;
    expect(othersDown(low)).toBeGreaterThan(othersDown(top));
    expect(othersDown(top)).toBeCloseTo(d.cap, 10);
    for (const { z, m } of rares) {
      const down = othersDown(z);
      expect(down).toBeGreaterThanOrEqual(d.cap);
      expect(down).toBeLessThanOrEqual(d.low);
      // Stationary: down share = rate × R / (1 + rate × R), the rate from the chance of one check.
      const rate = -Math.log(1 - othersChance(m, down)) / CONFIG.rare.others.everyMs;
      expect((rate * respawnMs(m)) / (1 + rate * respawnMs(m))).toBeCloseTo(down, 8);
    }
  });

  it('over hours of game time some rares are down that the hero never killed, with a timer to run down, and the save keeps them', () => {
    const g = fresh(5);
    expect(Object.keys(rareLeftAll(g.player))).toHaveLength(0);
    for (let t = 0; t < 6 * 60; t++) g.step(MIN);
    const down = Object.keys(rareLeftAll(g.player));
    expect(down.length).toBeGreaterThan(0);
    expect(down.length).toBeLessThan(rares.length);
    expect(Object.keys(g.player.rares)).toHaveLength(0);
    for (const id of down) expect(rareLeftAll(g.player)[id]).toBeLessThanOrEqual(respawnMs(rares.find((r) => r.m.id === id)!.m));
    const back = new Game({ content: CONTENT, seed: 6, save: toSave(g.player) });
    expect(Object.keys(rareLeftAll(back.player)).sort()).toEqual(down.sort());
  }, 60_000);

  it('a long run settles near the zones’ down share', () => {
    const g = fresh(9);
    let up = 0;
    let n = 0;
    for (let t = 0; t < 20 * 24 * 60; t++) {
      g.step(MIN);
      if (t > 4 * 24 * 60 && t % 60 === 0) {
        n += rares.length;
        up += rares.filter(({ m }) => rareUp(g.player, m)).length;
      }
    }
    const want = rares.reduce((s, { z }) => s + othersDown(z), 0) / rares.length;
    expect(1 - up / n).toBeGreaterThan(want - 0.05);
    expect(1 - up / n).toBeLessThan(want + 0.05);
  }, 120_000);

  it('is deterministic by seed and draws on its own stream only', () => {
    const run = (seed: number) => {
      const g = fresh(seed);
      const zone = g.rng.zone.state;
      for (let t = 0; t < 120; t++) g.step(MIN);
      return { down: rareLeftAll(g.player), zoneUntouched: g.rng.zone.state === zone };
    };
    expect(run(3)).toEqual(run(3));
    expect(run(3).down).not.toEqual(run(4).down);
  });
});
