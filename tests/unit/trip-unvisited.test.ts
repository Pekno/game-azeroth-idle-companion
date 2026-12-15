import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { flies, landed, legOf, routeNow, travelLegOf, travelRoute } from '../../src/sim/zone.ts';
import { heroPlace } from '../../src/render/zone-marks.ts';

/* Issue #417: Desolace → Mulgore with Mulgore never visited: one coherent route, every leg with its scene, a minimap that follows the walk. */

const DESOLACE = 'zone:405';
const MULGORE = 'zone:215';
const SHADOWPREY = 'taxi:38';

const hero = (): Game => {
  const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), zone: DESOLACE, taxi: [SHADOWPREY], gold: 100_000 } as never });
  g.settings.invitePolicy = 'none';
  return g;
};

describe('a trip to a zone never visited (#417)', () => {
  it('is one route: no flight back into the start zone, the walk from the start Town to the destination Town', () => {
    const g = hero();
    expect(g.dispatch({ type: 'travel', zoneId: MULGORE })).toBe(true);
    for (let i = 0; i < 20_000 && !(g.zone.phase === 'travel' && g.zone.travel?.route); i++) g.step();
    const r = travelRoute(g)!;
    expect(r).toBeTruthy();
    const startZone = CONTENT.flights!.nodes.filter((n) => n.zone === DESOLACE).map((n) => n.name);
    for (const l of r.legs.filter((x) => x.kind === 'fly')) expect(startZone).not.toContain(l.to);
    expect(r.legs.every((l) => l.kind !== 'fly')).toBe(true);
    expect(r.legs[0].from).toContain('Shadowprey');
    expect(r.legs[r.legs.length - 1].to).toContain('Thunder Bluff');
    expect(flies(g)).toBe(false);
  });

  it('every moment of the trip has its scene and the minimap follows the walk', () => {
    const g = hero();
    g.dispatch({ type: 'travel', zoneId: MULGORE });
    const seen = new Set<string>();
    const spots = new Set<string>();
    for (let i = 0; i < 200_000 && !landed(g); i++) {
      g.step();
      if (g.zone.phase !== 'travel') continue;
      const l = legOf(g)!;
      seen.add(l.leg);
      // The flight leg is either a flyer over the map or a stretch of the route the scene draws (a walk, a dock, a crossing): never nothing.
      if (travelLegOf(g).leg === 'fly' && travelRoute(g)) expect(routeNow(g)).not.toBeNull();
      if (routeNow(g)?.leg.kind === 'walk' && i % 50 === 0) spots.add(heroPlace(g)!.at.join(','));
    }
    expect(seen.has('town') && seen.has('fly')).toBe(true);
    expect(spots.size).toBeGreaterThan(5);
  });
});
