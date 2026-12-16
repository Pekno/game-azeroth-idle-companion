import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { placeOfName, tripWalk } from '../../src/render/trip-walk.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { sideNodes } from '../../src/sim/flights.ts';
import { ridable } from '../../src/sim/zone/transport.ts';
import { routeNow, travelLegOf } from '../../src/sim/zone.ts';

/* #415: the walk legs of a zone change, read by the render. */

const MIN = 60_000;
const hero = (seed: number): Game => {
  const g = new Game({ seed, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), taxi: [], gold: 100_000 } });
  g.settings.invitePolicy = 'none';
  return g;
};
const until = (g: Game, done: () => boolean, max = 90 * MIN): void => {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, ${travelLegOf(g).leg})`);
    g.step();
  }
};

describe('tripWalk', () => {
  it('reads the route walk to a master the hero does not know', () => {
    const g = hero(6);
    expect(tripWalk(g)).toBeNull();
    expect(g.dispatch({ type: 'travel', zoneId: 'zone:40' })).toBe(true);
    expect(tripWalk(g)).toBeNull();
    until(g, () => g.zone.phase === 'travel' && routeNow(g)?.leg.kind === 'walk' && !routeNow(g)!.leg.home);
    const a = tripWalk(g)!;
    expect(a).not.toBeNull();
    expect(a.goal.kind).toBe('master');
    if (a.goal.kind === 'master') expect(a.goal.known).toBe(false);
    expect(a.ahead!.pts.length).toBeGreaterThanOrEqual(2);
    expect(a.ahead!.pts[a.ahead!.pts.length - 1]).toEqual(a.to);
    for (let i = 0; i < 150; i++) g.step();
    const b = tripWalk(g);
    if (b) {
      expect(b.at).not.toEqual(a.at);
      expect(b.yd).toBeLessThan(a.yd);
      expect(b.ms).toBeLessThan(a.ms);
    }
  });

  it('is null on the fly leg', () => {
    const g = hero(6);
    g.player.taxi = sideNodes(CONTENT, 'alliance').map((n) => n.id);
    g.dispatch({ type: 'travel', zoneId: 'zone:1' });
    until(g, () => g.zone.phase === 'travel' && routeNow(g)?.leg.kind === 'fly');
    expect(tripWalk(g)).toBeNull();
  });
});

describe('placeOfName', () => {
  it('resolves a master, a dock, a zone, and nothing else', () => {
    const g = hero(6);
    const m = sideNodes(CONTENT, 'alliance').find((n) => !g.player.taxi.includes(n.id))!;
    expect(placeOfName(g, m.name)?.goal).toMatchObject({ kind: 'master', id: m.id, known: false });
    g.player.taxi.push(m.id);
    expect(placeOfName(g, m.name)?.goal).toMatchObject({ kind: 'master', known: true });
    const masters = new Set(sideNodes(CONTENT, 'alliance').map((n) => n.name));
    const dock = ridable(g).flatMap((t) => t.docks).find((d) => !masters.has(d.name))!;
    expect(dock).toBeDefined();
    expect(placeOfName(g, dock.name)?.goal).toEqual({ kind: 'dock', name: dock.name });
    const zd = CONTENT.zones.find((z) => z.extent && !sideNodes(CONTENT, 'alliance').some((n) => n.name === z.name))!;
    expect(placeOfName(g, zd.name)?.goal).toEqual({ kind: 'zone', name: zd.name });
    expect(placeOfName(g, 'Nowhere At All')).toBeNull();
  });
});
