import { describe, expect, it } from 'vitest';
import { game } from '../helpers/content.ts';
import { catchUp } from '../../../src/sim/offline.ts';
import { simulate } from '../../../src/sim/headless.ts';

/* The catch-up plays the same towns and trips as the live game (issue #502). */

const nights = (g: ReturnType<typeof game>): string[] => {
  const out: string[] = [];
  const say = g.say.bind(g);
  (g as { say: unknown }).say = (...a: Parameters<typeof g.say>) => {
    const t = String(a[0]);
    if (t.includes('la nuit à') || t.includes('passer la nuit') || t.includes('t’entraîner')) out.push(t);
    return say(...a);
  };
  return out;
};

const warrior = () => {
  const g = game(7, { race: 'orc', cls: 'Guerrier', zone: 'zone:17' } as never);
  g.player.level = 10;
  g.player.gold = 200_000;
  g.settings.autoTrain = true;
  return g;
};

describe('the catch-up and the towns', () => {
  it('ends the first outing at the same town as a live outing, with the trip and the ranks', () => {
    const live = warrior();
    const a = nights(live);
    simulate(live, 3 * 3_600_000, {});
    const off = warrior();
    const b = nights(off);
    const r = catchUp(off, 3 * 3_600_000, { dungeonShare: 0 });
    expect(r).not.toBeNull();
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    expect(b[0]).toBe(a[0]);
    expect(b.some((t) => t.includes('t’entraîner'))).toBe(true);
  });
});
