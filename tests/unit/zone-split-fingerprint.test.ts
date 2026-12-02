import { describe, expect, it } from 'vitest';
import { simulate } from '../../src/sim/headless.ts';
import { game } from './helpers/content.ts';

/** Temporary (deleted when the zone.ts split ends): the seeded play of three hours, pinned before anything moved. */
const fnv = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
};

const PINNED: Record<number, string> = { 1: '43d37303', 2: 'f2b34f3d', 3: '1c7c7ed8' };

describe('zone split fingerprint', () => {
  for (const seed of [1, 2, 3]) {
    it(`seed ${seed} plays the same three hours`, () => {
      const g = simulate(game(seed), 3 * 3600_000, {});
      const p = g.player;
      const s = [g.tick, p.level, p.xp, p.gold, JSON.stringify(p.stats), p.bag.map((i) => i.id).join(','), g.zone.phase, g.zone.outing, g.zone.track.length].join('|');
      expect(fnv(s)).toBe(PINNED[seed]);
    });
  }
});
