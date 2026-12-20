import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { giverSpots } from '../../src/sim/zone/log.ts';
import { bestCamp, extrasFor, grindStops, routeSig, routeStops } from '../../src/sim/zone/stops.ts';
import { nodeShare } from '../../src/sim/zone/track.ts';
import { offersAt, listedZone } from '../../src/sim/zone/where.ts';
import { planQuest, takeQuest } from '../../src/sim/zone/quests.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { heroAt } from '../../src/sim/zone/walk.ts';
import { gatherPoint, nodePoints, nodesAlong, nodeUp } from '../../src/sim/zone/spawns.ts';
import { flatGame } from './helpers/no-positions.ts';
import { game } from './helpers/content.ts';

const R = CONFIG.zone.route;
const T = CONFIG.zone.outing;

describe('the route builder', () => {
  it('starts a new level-1 hero at a hub within reach of the zone’s givers', () => {
    const g = game(1);
    const stops = routeStops(g);
    expect(stops[0].kind).toBe('quest');
    const at = stops[0].at!;
    expect(at).toBeTruthy();
    const spots = offersAt(g, g.zoneDef()).flatMap((d) => giverSpots(g, d, listedZone(g, d)?.id));
    expect(spots.some((s) => Math.hypot(s[0] - at[0], s[1] - at[1]) <= CONFIG.zone.walk.hubRadius + s[2])).toBe(true);
  });

  it('puts three quests of the log in increasing chain distance', () => {
    const g = game(2);
    const zd = g.zoneDef();
    const defs = offersAt(g, zd).filter((d) => giverSpots(g, d, listedZone(g, d)?.id).length).slice(0, 3);
    for (const d of defs) takeQuest(g, planQuest(g, d, listedZone(g, d) ?? zd));
    const stops = routeStops(g).filter((n) => n.kind === 'objective' && n.at);
    expect(stops.length).toBeGreaterThan(1);
    // Each stop is the nearest of those left to the one before it.
    let cur = heroAt(g);
    stops.forEach((s, i) => {
      const d = (p: readonly number[]) => Math.hypot(p[0] - cur[0], p[1] - cur[1]);
      for (const later of stops.slice(i + 1)) expect(d(s.at!)).toBeLessThanOrEqual(d(later.at!) + 1e-6);
      cur = s.at!;
    });
  });

  it('grinds the best camp when the log is empty and dry', () => {
    const g = game(3);
    // Nothing to offer or to work: every quest of the zone is done.
    for (const d of g.zoneDef().quests) g.player.questsDone.push(questEntry(d));
    expect(routeStops(g).every((n) => n.grind)).toBe(true);
    const camp = bestCamp(g);
    expect(camp).not.toBeNull();
    const stops = grindStops(camp);
    expect(stops).toHaveLength(R.grindPulls);
    expect(stops.every((n) => n.kind === 'fight' && n.grind && n.mob === camp!.mob && n.at![0] === camp!.at[0])).toBe(true);
  });

  it('leaves the zone stream alone', () => {
    const g = game(4);
    const s = g.rng.zone.state;
    const p = g.rng.pvp.state;
    routeStops(g);
    bestCamp(g);
    expect(g.rng.zone.state).toBe(s);
    expect(g.rng.pvp.state).toBe(p);
  });

  it('plays a world with no positions where the hero stands: stops with no spot', () => {
    const g = flatGame(5);
    const stops = routeStops(g);
    expect(stops.length).toBeGreaterThan(0);
    expect(stops.every((n) => !n.at)).toBe(true);
  });

  it('tells two routes apart by their signature', () => {
    const g = game(6);
    expect(routeSig(routeStops(g))).toBe(routeSig(routeStops(g)));
    expect(routeSig(routeStops(g))).not.toBe(routeSig(grindStops(bestCamp(g))));
  });
});

describe('the extras of a walk', () => {
  it('give today’s per-slot shares over 200,000 yards', () => {
    const g = game(7, { level: 30, zone: 'zone:12' });
    const slots = 200_000 / R.slotYd;
    const got = extrasFor(g, 200_000, 0);
    const count = (k: string) => got.filter((n) => n.kind === k).length;
    expect(count('chest')).toBeGreaterThan((T.chest / T.per) * slots * 0.97);
    expect(count('chest')).toBeLessThan((T.chest / T.per) * slots * 1.03);
    expect(count('adventurer')).toBeGreaterThan((T.adventurer / T.per) * slots * 0.97);
    expect(count('adventurer')).toBeLessThan((T.adventurer / T.per) * slots * 1.03);
    const share = nodeShare(g.zoneDef());
    // A zone with node points has its nodes where they grow (walkLeg splices them): none is rolled (#499, step 12); one with none keeps today's share.
    if (nodePoints(g.zoneDef()).length) expect(count('node')).toBe(0);
    else if (share > 0) {
      expect(count('node')).toBeGreaterThan(share * slots * 0.97);
      expect(count('node')).toBeLessThan(share * slots * 1.03);
    }
  });

  it('draw nothing for no walk, and are the same for the same game', () => {
    expect(extrasFor(game(8), 0)).toEqual([]);
    const a = extrasFor(game(9), 5_000, 100);
    const b = extrasFor(game(9), 5_000, 100);
    expect(a.map((n) => n.kind)).toEqual(b.map((n) => n.kind));
  });
});

describe('nodes met where they grow (#499, step 12)', () => {
  /** A zone with herb points and a path along the first of them. */
  function herbGame() {
    for (let seed = 1; seed < 40; seed++) {
      const g = game(seed);
      const pts = nodePoints(g.zoneDef()).filter((p) => p.node.prof === 'herbalism' && p.pool < 0);
      if (pts.length) return { g, p: pts[0] };
    }
    throw new Error('no zone with herb points');
  }

  it('a herbalist meets the herb point of his path, a non-herbalist does not', () => {
    const { g, p } = herbGame();
    const path: [number, number][] = [[p.at[0] - 20, p.at[1]], [p.at[0] + 20, p.at[1]]];
    expect(nodesAlong(g, path)).toHaveLength(0);
    g.player.professions.herbalism = { skill: 300, max: 300 };
    expect(nodesAlong(g, path).map((q) => q.i)).toContain(p.i);
    // Beyond the track range it is not met.
    expect(nodesAlong(g, [[p.at[0] - 20 - R.trackYd * 2, p.at[1] - R.trackYd * 2], [p.at[0] - 10 - R.trackYd * 2, p.at[1] - R.trackYd * 2]]).map((q) => q.i)).not.toContain(p.i);
  });

  it('a gathered point is not met again before its respawn', () => {
    const { g, p } = herbGame();
    g.player.professions.herbalism = { skill: 300, max: 300 };
    const path: [number, number][] = [[p.at[0] - 20, p.at[1]], [p.at[0] + 20, p.at[1]]];
    gatherPoint(g, g.player.zone, p.i);
    expect(nodeUp(g, g.player.zone, p.i)).toBe(false);
    expect(nodesAlong(g, path).map((q) => q.i)).not.toContain(p.i);
    g.time += (p.respawnMax + 1) * 1000;
    expect(nodeUp(g, g.player.zone, p.i)).toBe(true);
    expect(nodesAlong(g, path).map((q) => q.i)).toContain(p.i);
  });

  it('rolls no node for the scenery or the gatherer in a zone with node points', () => {
    const { g } = herbGame();
    g.player.professions.herbalism = { skill: 300, max: 300 };
    expect(extrasFor(g, 20000).some((n) => n.kind === 'node')).toBe(false);
  });
});
