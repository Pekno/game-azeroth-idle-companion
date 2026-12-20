import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { meetsOf, tripMeets } from '../../src/sim/zone/travel.ts';
import { tripTo } from '../../src/sim/zone.ts';
import { zonePoints } from '../../src/sim/zone/spawns.ts';
import { zoneById } from '../../src/content/index.ts';
import type { TravelRoute } from '../../src/sim/zone/types.ts';

/* Step 8 of #499: a trip knows what its walks will meet (nothing is played yet). */

const BARRENS = 'zone:17';

/** An orc of Durotar with a trip to the Barrens, on foot (no gold for a flight): the route planned from his Town. */
const setup = (level: number): { g: Game; route: TravelRoute } => {
  const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), gold: 0 } });
  g.settings.invitePolicy = 'none';
  g.player.level = level;
  g.zone.travel = { to: BARRENS };
  const t = tripTo(g, zoneById(CONTENT, BARRENS)!)!;
  return { g, route: { ms: t.ms, fare: t.fare, legs: t.legs } };
};

describe('tripMeets', () => {
  it('lists the packs a crossing walk meets, each in a zone of the walk with a mark inside the trip', () => {
    const { g, route } = setup(1);
    const meets = tripMeets(g, route);
    expect(meets.length).toBeGreaterThan(0);
    const zones = new Set(route.legs.flatMap((l) => l.pieces?.map((p) => p.zone) ?? []));
    const end = meetsOf(g).length >= 0 ? route.legs.reduce((s, l) => s + l.ms, 0) : 0;
    for (const m of meets) {
      expect(zones.has(m.zone)).toBe(true);
      expect(m.points.length).toBeGreaterThan(0);
      const pts = zonePoints(zoneById(CONTENT, m.zone)!);
      for (const i of m.points) expect(pts.some((p) => p.i === i)).toBe(true);
      expect(m.at).toBeGreaterThanOrEqual(0);
      expect(m.at).toBeLessThanOrEqual(g.zone.t + 3_600_000 + end);
    }
    expect(meets.map((m) => m.at)).toEqual([...meets.map((m) => m.at)].sort((a, b) => a - b));
  });

  it('a level-60 hero’s trip meets packs only in zones the low hero meets in (his aggro range is shorter and his path bends less, so not the same points)', () => {
    const a = setup(1);
    const b = setup(60);
    const zones = (ms: ReturnType<typeof tripMeets>): string[] => [...new Set(ms.map((m) => m.zone))].sort();
    const low = tripMeets(a.g, a.route);
    const high = tripMeets(b.g, b.route);
    expect(high.length).toBeGreaterThan(0);
    for (const z of zones(high)) expect(zones(low)).toContain(z);
    expect(high.flatMap((m) => m.points).length).toBeLessThanOrEqual(low.flatMap((m) => m.points).length);
  });

  it('is kept on the trip and rebuilt when null', () => {
    const { g, route } = setup(1);
    g.zone.travel!.route = route;
    g.zone.phase = 'travel';
    const first = meetsOf(g);
    expect(g.zone.travel!.meets).toBe(first);
    g.zone.travel!.meets = null;
    expect(meetsOf(g)).toEqual(first);
  });
});
