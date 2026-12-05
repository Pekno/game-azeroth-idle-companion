import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT } from '../helpers/content.ts';

describe('CONFIG.bg', () => {
  it('has a tick row for each count of bases held, 1 to 5', () => {
    expect(CONFIG.bg.arathi.tick).toHaveLength(5);
  });
  it('has a twink share for each bracket', () => {
    expect(CONFIG.bg.twink.share).toHaveLength(CONFIG.bg.brackets.length);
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
