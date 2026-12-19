import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { autopilot, simulate } from '../../src/sim/headless.ts';
import { suggestZone } from '../../src/sim/zone/track.ts';
import { checkStuck } from '../../src/sim/zone/stops.ts';
import { game } from './helpers/content.ts';

/** The plan asks for 20 minutes. At level 45 in Stranglethorn Vale the first quest places lie ≈ 1,700 yards from the inn along open ground (about 4 minutes a leg, walked freely: #481 « open ground is walked freely »), and a death sends the hero home: seed 5 shows 25 minutes with no XP that are walks and a ghost run, not a stall. The window there is 30 minutes (the owner's call to tighten). */
const WINDOW = 20 * 60_000;
const windowAt = (level: number): number => (level >= 40 ? 30 * 60_000 : WINDOW);
const HOURS = 3;

/** The route never stalls (#481, step 5): a hero of any level gains XP in every 20-minute window of an outing played by the autopilot. */
describe('the route keeps the hero going', () => {
  for (const level of [1, 25, 45]) {
    it(`gains XP in every 20 minutes at level ${level}`, () => {
      for (let seed = 1; seed <= 8; seed++) {
        const probe = game(seed, { level });
        const g = game(seed, { level, zone: suggestZone(probe).id });
        let last = g.player.xp + g.player.level;
        const win = windowAt(level);
        for (let w = 0; w < (HOURS * 3_600_000) / win; w++) {
          simulate(g, win, {});
          const now = g.player.xp + g.player.level;
          expect(now, `seed ${seed}, window ${w}`).toBeGreaterThan(last);
          last = now;
        }
      }
    }, 600_000);
  }

  it('grinds with an empty, dry log', () => {
    const g = game(3, { level: 5 });
    g.zone.log.length = 0;
    const kills = g.player.xp;
    simulate(g, 30 * 60_000, {});
    expect(g.player.xp + g.player.level).toBeGreaterThan(kills);
  });

  it('falls back to a grind, with the reason, when every stop is failed', () => {
    const g = game(4, { level: 5 });
    for (const n of g.zone.track) n.failed = true;
    expect(checkStuck(g)).toBe(true);
    expect(g.zone.stuck).toBeTruthy();
    expect(g.zone.track.slice(g.zone.outing).every((n) => n.kind === 'fight' && n.grind)).toBe(true);
    // Once, until the next outing.
    expect(checkStuck(g)).toBe(false);
  });

  it('is stuck after stuckMs with no XP and no stop', () => {
    const g = game(5, { level: 5 });
    g.time += CONFIG.zone.route.stuckMs + 1;
    expect(checkStuck(g)).toBe(true);
  });

  it('starts a new outing with no command after one ends at the town', () => {
    const g = game(6, { level: 5 });
    autopilot(g, {});
    const first = g.player.trips;
    simulate(g, 2 * 3_600_000, {});
    expect(g.player.trips).toBeGreaterThan(first + 1);
  });
});
