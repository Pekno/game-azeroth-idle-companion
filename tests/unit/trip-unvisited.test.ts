import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { glidesIn, takesOff, flightMarksOf, landed, legOf, routeNow, travelLegOf, travelRoute } from '../../src/sim/zone.ts';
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
    expect(r.legs.find((l) => !l.home)!.from).toContain('Shadowprey');
    expect(r.legs[r.legs.length - 1].to).toContain('Thunder Bluff');
    expect(takesOff(g)).toBe(false);
    expect(glidesIn(g)).toBe(false);
  });

  it('every leg of the trip is a stretch of the route or a Town leg, the walked route draws no flyer, and the minimap follows the walk', () => {
    const g = hero();
    g.dispatch({ type: 'travel', zoneId: MULGORE });
    const seen = new Set<string>();
    const spots = new Set<string>();
    for (let i = 0; i < 200_000 && !landed(g); i++) {
      g.step();
      if (g.zone.phase !== 'travel') continue;
      const l = legOf(g)!;
      seen.add(l.leg);
      // The `fly` leg of a route with no flight is a stretch of the route the scene draws (a walk), and the Town legs are walked (`flies` false): never a flyer.
      expect(takesOff(g) || glidesIn(g)).toBe(false);
      if (travelLegOf(g).leg === 'fly') expect(routeNow(g)?.leg.kind).toBe('walk');
      if (routeNow(g)?.leg.kind === 'walk' && i % 50 === 0) spots.add(heroPlace(g)!.at.join(','));
    }
    // The home walk is the departure (#470): no Town street beat plays before it.
    expect(seen.has('fly')).toBe(true);
    expect(seen.has('town')).toBe(false);
    expect(spots.size).toBeGreaterThan(5);
  });
});

describe('a trip to a zone never visited, more known masters (#417)', () => {
  it('with other masters known, it still ends on a walk to Thunder Bluff and never flies into the start zone', () => {
    const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), zone: DESOLACE, taxi: [SHADOWPREY, 'taxi:29'], gold: 100_000 } as never });
    g.settings.invitePolicy = 'none';
    g.dispatch({ type: 'travel', zoneId: MULGORE });
    for (let i = 0; i < 20_000 && !(g.zone.phase === 'travel' && g.zone.travel?.route); i++) g.step();
    const legs = travelRoute(g)!.legs;
    const last = legs[legs.length - 1];
    expect(last.kind).toBe('walk');
    expect(last.to).toContain('Thunder Bluff');
    // Whatever the route flies, it never flies into Desolace, the start zone (the real world's lines from Shadowprey: only Thunder Bluff, Sun Rock Retreat and Camp Mojache, so a walk of 8 min beats them).
    for (const l of legs.filter((x) => x.kind === 'fly')) expect(l.to).not.toContain('Desolace');
  });
});

describe('what the scene draws for a route table (#417)', () => {
  const withRoute = (kinds: readonly string[]): Game => {
    const g = hero();
    g.dispatch({ type: 'travel', zoneId: MULGORE });
    for (let i = 0; i < 20_000 && !(g.zone.phase === 'travel' && g.zone.travel?.route); i++) g.step();
    g.zone.travel!.route = { ms: kinds.length * 60_000, fare: 0, legs: kinds.map((k) => ({ kind: k as 'walk', ms: 60_000, from: 'A', to: 'B', fromAt: [0, 0], toAt: [100, 100] })) };
    return g;
  };
  // What `drawFlightTown` flies is exactly these two answers (zone-scene.ts: `takesOff` for the `town` leg, `glidesIn` for the `land` leg).
  it('the departure Town takes off on the first leg being a flight, the arrival Town glides in on the last', () => {
    const rows: Array<[string[], boolean, boolean]> = [
      [['walk'], false, false],
      [['wait', 'ride'], false, false],
      [['fly'], true, true],
      [['fly', 'walk'], true, false],
      [['walk', 'fly'], false, true],
      [['fly', 'walk', 'fly'], true, true],
    ];
    for (const [kinds, out, into] of rows) {
      const g = withRoute(kinds);
      expect([kinds.join('>'), takesOff(g), glidesIn(g)]).toEqual([kinds.join('>'), out, into]);
    }
  });
  it('a hero who knows a master nearer Mulgore: a fly to it, then a walk to Thunder Bluff (a route stretch each, the Town walked in)', () => {
    const g = withRoute(['fly', 'walk']);
    const legs = travelRoute(g)!.legs;
    expect(legs.map((l) => l.kind)).toEqual(['fly', 'walk']);
    const M = flightMarksOf(g);
    const seen: string[] = [];
    for (const t of [M.fly + 30_000, M.fly + 90_000]) { g.zone.t = t; seen.push(routeNow(g)!.leg.kind); }
    expect(seen).toEqual(['fly', 'walk']);
    expect(takesOff(g)).toBe(true);
    expect(glidesIn(g)).toBe(false);
  });
  it('the hero place moves across a walk leg and holds at its ends', () => {
    const g = withRoute(['walk']);
    const M = flightMarksOf(g);
    const at = (f: number): number[] => { g.zone.t = M.fly + 60_000 * f; return heroPlace(g)!.at; };
    const a = at(0.1), b = at(0.5), c = at(0.9);
    expect(a[0]).toBeLessThan(b[0]);
    expect(b[0]).toBeLessThan(c[0]);
  });
});
