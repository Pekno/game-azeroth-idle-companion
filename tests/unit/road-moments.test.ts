import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { fingerprint } from '../../src/sim/headless.ts';

describe('road moments: config and state', () => {
  it('a fresh game has no moment and a clean tally', () => {
    const g = game(1);
    expect(g.zone.moment).toBeNull();
    expect(g.zone.roads).toEqual({ raised: 0, lastAt: -Infinity, seq: 0 });
  });

  it('the config holds the documented values', () => {
    expect(CONFIG.zone.roadMoments).toEqual({
      leadMs: 60_000,
      everyMs: 360_000,
      max: 3,
      gapMs: 90_000,
      timerMs: { rare: 8000, node: 8000, camp: 10_000, pack: 10_000 },
      pvpAroundMs: 40_000,
      pvpWaitMs: 30_000,
      pvpLeave: 0.5,
      risk: { low: 0.5, mid: 1 },
      bot: { ratio: 1.2, maxRisk: 2, nodeMaxMs: 30_000 },
    });
  });

  it('roadChoice with no open moment changes nothing', () => {
    const g = game(2);
    const before = fingerprint(g);
    g.dispatch({ type: 'roadChoice', id: 1, pick: 'go' });
    expect(fingerprint(g)).toBe(before);
    expect(g.zone.moment).toBeNull();
  });
});
