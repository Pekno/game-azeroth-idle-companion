import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT } from '../helpers/content.ts';

describe('CONFIG.bg', () => {
  it('has a tick row for each count of bases held, 1 to 5', () => {
    expect(CONFIG.bg.arathi.tick).toHaveLength(5);
  });
  it('has six brackets from level 10 and the Warsong Gulch row', () => {
    expect(CONFIG.bg.brackets).toHaveLength(6);
    expect(CONFIG.bg.brackets[0]).toEqual([10, 19]);
    expect(CONFIG.bg.twink.share).toEqual([0.15, 0.15, 0.1, 0.05, 0, 0]);
    expect(CONFIG.bg.warsong).toEqual({ win: 3, nearWin: 2, dropMs: 10_000, respawnMs: 23_000, capMs: 7_200_000, longMs: 1_800_000, captureKills: 2, winKills: 1, escorts: 2, defenders: 3 });
  });
  it('has a twink share for each bracket', () => {
    expect(CONFIG.bg.twink.share).toHaveLength(CONFIG.bg.brackets.length);
  });
});

describe('CONFIG.bg rewards (#243)', () => {
  it('has the marks and the reputation numbers', () => {
    expect(CONFIG.bg.marks).toEqual({ win: 3, loss: 1 });
    expect(CONFIG.bg.rep.arathi).toEqual({ everyScore: 200, value: 10 });
    expect(CONFIG.bg.rep.capture).toBe(35);
  });
  it('names the Arathi Highlands for each Arathi Basin faction that has goods', () => {
    const highlands = Object.values(CONTENT.zones).filter((z) => z.name === 'Arathi Highlands').map((z) => z.id);
    expect(highlands).toHaveLength(1);
    const keys = Object.keys(CONFIG.bg.officers);
    expect(keys.sort()).toEqual(['faction:509', 'faction:510']);
    for (const [id, zone] of Object.entries(CONFIG.bg.officers)) {
      expect(CONTENT.pvp!.factions[id].goods.length).toBeGreaterThan(0);
      expect(zone).toBe(highlands[0]);
    }
  });
});

describe('the bg stream is forked last', () => {
  it('leaves every older stream on the seed it had before bg was forked', () => {
    const names = ['zone', 'queue', 'guild', 'loot', 'explore', 'gather', 'wear', 'pvp', 'rez', 'social', 'craft', 'dummy', 'world', 'rivals'] as const;
    for (const seed of [1, 7, 12345]) {
      const g = new Game({ content: CONTENT, seed });
      const root = new Rng(seed);
      const old = names.map(() => root.fork());
      // A stream's state is its seed until something draws: the constructor may have drawn from some, so compare the ones it left alone
      // and the ones' states by replaying: the old fork, advanced as far as the new one, gives the same next draw.
      for (let i = 0; i < names.length; i++) {
        const mine = g.rng[names[i]];
        const state = (r: Rng) => (r as unknown as { s: number }).s;
        let n = 0;
        while (state(old[i]) !== state(mine) && n++ < 200) old[i].next();
        expect(n, names[i]).toBeLessThan(200);
        expect(mine.next()).toBe(old[i].next());
      }
      expect(g.rng.bg).toBeDefined();
    }
  });
});
