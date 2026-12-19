import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { homeSpot, planZoneRoute, tripTo } from '../../src/sim/zone.ts';
import { townStop } from '../../src/sim/zone/route.ts';
import { zoneById } from '../../src/content/index.ts';

/* #470: the Hearthstone lands at the bind, and the walk from there to the zone's flight master is the first leg of a zone change, priced and played. */

const CONTENT_RUN = 7;
const RACES = ['humain', 'nain', 'elfe-de-la-nuit', 'orc', 'mort-vivant', 'tauren'];
const TO = (g: Game) => zoneById(CONTENT, ['zone:40', 'zone:14', 'zone:85'].find((z) => z !== g.player.zone && (z !== 'zone:40' || g.hero.race.id !== 'orc'))!)!;

describe('the walk from the bind to the flight master', () => {
  for (const race of RACES) {
    it(`${race}: the first leg starts at the start spot and the trip's time includes the walk`, () => {
      const g = new Game({ seed: 5, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls: 'Voleur' }), gold: 100_000 } });
      const home = homeSpot(g);
      const master = townStop(g, g.zoneDef())!;
      const gap = Math.hypot(home.at[0] - master.place.at[0], home.at[1] - master.place.at[1]);
      const t = tripTo(g, TO(g))!;
      expect(t).not.toBeNull();
      expect(gap).toBeGreaterThan(60);
      const first = t.legs[0];
      expect(first).toMatchObject({ kind: 'walk', home: true, fromAt: [home.at[0], home.at[1]], toAt: master.place.at });
      expect(first.ms).toBeGreaterThan((gap / CONTENT_RUN) * 1000 * 0.99);
      expect(t.ms).toBe(t.lead + t.legs.reduce((s, l) => s + l.ms, 0));
      // No Town street beat before the walk: the lead is the stone's cast alone.
      expect(t.lead).toBe(CONFIG.zone.inn.hearthMs);
      expect(t.ms).toBeGreaterThan(t.lead + t.legs.slice(1).reduce((s, l) => s + l.ms, 0));
      const plan = planZoneRoute(g, g.zoneDef(), TO(g), g.time + t.lead)!;
      expect(plan.legs[0]).toMatchObject({ home: true, ms: first.ms });
    });
  }
});

describe('the home walk is drawn from its own ends', () => {
  it('tripWalk reads the home leg by its two points, not by names', async () => {
    const { tripWalk } = await import('../../src/render/trip-walk.ts');
    const g = new Game({ seed: 5, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'mort-vivant', cls: 'Voleur' }), gold: 100_000 } });
    g.settings.invitePolicy = 'none';
    g.dispatch({ type: 'travel', zoneId: 'zone:14' });
    for (let i = 0; i < 40_000 && !(g.zone.phase === 'travel' && g.zone.travel?.route); i++) g.step();
    const r = g.zone.travel!.route!;
    expect(r.legs[0].home).toBe(true);
    for (let i = 0; i < 60_000; i++) {
      g.step();
      const w = tripWalk(g);
      if (w && g.zone.travel?.route?.legs[0].home && w.goal.kind === 'master') return;
    }
    throw new Error('the home walk was never read');
  });
});

describe('a reroute during the home walk', () => {
  const start = () => {
    const g = new Game({ seed: 5, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'mort-vivant', cls: 'Voleur' }), gold: 100_000 } });
    g.settings.invitePolicy = 'none';
    g.dispatch({ type: 'travel', zoneId: 'zone:14' });
    for (let i = 0; i < 40_000 && !(g.zone.phase === 'travel' && g.zone.travel?.route); i++) g.step();
    return g;
  };
  it('keeps the walk before it starts, and is refused once the hero walks', () => {
    const cast = CONFIG.zone.inn.hearthMs;
    const g = start();
    expect(g.zone.travel!.route!.legs[0].home).toBe(true);
    g.zone.t = cast - 500;
    g.dispatch({ type: 'travel', zoneId: 'zone:40' });
    expect(g.zone.travel!.to).toBe('zone:40');
    expect(g.zone.travel!.route!.legs[0].home).toBe(true);
    const g2 = start();
    expect(g2.zone.travel!.route!.legs[0].ms).toBeGreaterThan(2000);
    g2.zone.t = cast + 1000;
    g2.dispatch({ type: 'travel', zoneId: 'zone:40' });
    expect(g2.zone.travel!.to).toBe('zone:14');
    expect(g2.zone.travel!.route!.legs[0].home).toBe(true);
  });
});

describe('the lead of a trip while the stone is on its cooldown', () => {
  it('is the walk home from where the hero stands, whatever the road walked', () => {
    const g = new Game({ seed: 5, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), gold: 100_000 } });
    g.player.hearthCd = 60_000;
    const near = tripTo(g, TO(g))!;
    // An hour of road walked (a route has no length, #481: the outing's walks add up past the planner's horizon): the lead is still the walk home that is played.
    g.zone.walked = 3_600_000;
    const far = tripTo(g, TO(g))!;
    expect(far.hearth).toBe(false);
    expect(far.lead).toBe(near.lead);
    expect(far.lead).toBeLessThan(60_000);
  });
});
