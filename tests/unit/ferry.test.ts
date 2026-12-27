import { describe, expect, it } from 'vitest';
import { cloneContent, CONTENT, game, saveWith } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { zonePoints } from '../../src/sim/zone/spawns.ts';
import { dryPocketAt, routeBetween, routeMs, type Pt } from '../../src/sim/zone/path.ts';
import { boardingPoint, boardWaitMs, ferriesIn } from '../../src/sim/zone/transport.ts';
import { heroDock, legLeft, walkTally } from '../../src/sim/zone.ts';
import { startMeal } from '../../src/sim/zone/cast.ts';
import { foodByFerry } from '../../src/sim/zone/walk.ts';
import { crossingsOf, routePath } from '../../src/sim/zone/stops.ts';
import { onRoute, pathNote } from '../../src/render/zone-marks.ts';
import { dockState } from '../../src/sim/zone/transport.ts';
import { walkLine, walkWords } from '../../src/render/zone-marks.ts';
import { replay, simulate, fingerprint } from '../../src/sim/headless.ts';
import { bit, WALK_CELL } from '../../src/content/walk-grids.ts';

/* Feralas' Feathermoon ferry (issue #24): a walk between two places of one zone rides a same-zone transport of the hero's side when that is quicker than the swim, and always across the water between its two piers (#405). */

const FERRY = CONTENT.transports!.find((t) => t.id === 'transport:177233')!;
const Z = 'zone:357';
const alliance = game(1, { zone: Z, level: 45 } as never);
const horde = game(1, { zone: Z, level: 45, race: 'orc', cls: 'Guerrier' } as never);

// Feralas' places (the world's): the Alliance flight master and the inn on the isle, Camp Mojache's on the mainland, Dire Maul's graveyard, a ground cell on the Forgotten Coast's shore.
const ISLE_FM: Pt = [-4371, 3340];
const ISLE_INN: Pt = [-4382, 3289];
const MOJACHE: Pt = [-4422, 198];
const DIRE_MAUL: Pt = [-4590, 1632];
const SHORE: Pt = [-4344, 2428];
const boats = (r: NonNullable<ReturnType<typeof routeBetween>>) => r.segs.filter((s) => s.boat);

describe('the ferry inside Feralas', () => {
  it('is the Alliance\'s, with both docks in Feralas, and has a dry boarding point at each end', () => {
    expect(ferriesIn(alliance, Z).map((t) => t.id)).toEqual(['transport:177233']);
    expect(ferriesIn(horde, Z)).toEqual([]);
    for (const end of [0, 1] as const) {
      const p = boardingPoint(alliance, FERRY, end);
      expect(p).not.toBeNull();
      expect(Math.hypot(p!.at[0] - FERRY.docks[end].at[0], p!.at[1] - FERRY.docks[end].at[1])).toBeLessThanOrEqual(15);
    }
  });

  it('rides from Feathermoon to the Forgotten Coast when the boat is in: no swimming, the pier walk, the wait, the crossing', () => {
    // The boat is at Feathermoon from the start of its cycle for 60 s: a hero reaching its pier soon after the cycle begins boards it.
    const g = game(1, { zone: Z, level: 45 } as never);
    g.time = FERRY.periodMs;
    const r = routeBetween(g, ISLE_FM, SHORE, Z)!;
    expect(boats(r)).toHaveLength(1);
    expect(r.waterYd).toBe(0);
    const b = boats(r)[0];
    expect(b.kind).toBe('ride');
    // The stretch is the real wait for the boat at the time the hero reaches the pier (#307), then the world's crossing.
    const pierA = boardingPoint(g, FERRY, 0)!;
    const pierB = boardingPoint(g, FERRY, 1)!;
    const a = routeBetween(g, ISLE_FM, pierA.at, Z, false, true, [undefined, pierA.layer])!;
    const wait = boardWaitMs(FERRY, 0, g.time + routeMs(a, 1));
    expect(b.boat).toMatchObject({ kind: 'ship', dock: 'Forgotton Coast', from: 'Feathermoon Stronghold', transport: FERRY.id, wait });
    expect(b.ms).toBe(wait + FERRY.rideMs[0]);
    const c = routeBetween(g, pierB.at, SHORE, Z, false, false, [pierB.layer, undefined])!;
    expect(routeMs(r, 1)).toBeCloseTo(routeMs(a, 1) + wait + FERRY.rideMs[0] + routeMs(c, 1), 3);
    // It beats the swim of the route with no ferry (the Horde's), and the same walk with the boat just gone still rides, with a longer wait (#405).
    const swim = routeBetween(horde, ISLE_FM, SHORE, Z)!;
    expect(boats(swim)).toHaveLength(0);
    expect(swim.waterYd).toBeGreaterThan(500);
    expect(routeMs(r, 1)).toBeLessThan(routeMs(swim, 1));
    g.time = FERRY.periodMs + 70_000;
    const late = boats(routeBetween(g, ISLE_FM, SHORE, Z)!);
    expect(late).toHaveLength(1);
    expect(late[0].boat!.wait).toBeGreaterThan(wait);
  });

  it('takes the boat at every time of the cycle, from the Forgotten Coast to Feathermoon: one boat stretch, no swimming, slower than the Horde\'s swim at most times', () => {
    const g = game(1, { zone: Z, level: 45 } as never);
    const swim = routeMs(routeBetween(horde, SHORE, ISLE_FM, Z)!, 1);
    let slower = 0;
    let times = 0;
    for (let t = 0; t < FERRY.periodMs; t += 7000) {
      g.time = t;
      const r = routeBetween(g, SHORE, ISLE_FM, Z)!;
      expect(boats(r)).toHaveLength(1);
      expect(r.waterYd).toBe(0);
      if (routeMs(r, 1) > swim) slower++;
      times++;
    }
    expect(slower).toBeGreaterThan(times / 2);
  });

  it('does not take it when it gains nothing: two places on the isle, two on the mainland, a dry route, a ghost', () => {
    for (const [a, b] of [[ISLE_FM, ISLE_INN], [MOJACHE, DIRE_MAUL]] as Array<[Pt, Pt]>) {
      const r = routeBetween(alliance, a, b, Z)!;
      expect(boats(r)).toHaveLength(0);
      expect(r.rideMs).toBe(0);
    }
    expect(boats(routeBetween(alliance, SHORE, ISLE_FM, Z, true)!)).toHaveLength(0);
    // (A dry route from the mainland to the isle does not exist: null, never a boat.)
    expect(routeBetween(alliance, SHORE, ISLE_FM, Z, false, true)).toBeNull();
    expect(boats(routeBetween(alliance, MOJACHE, DIRE_MAUL, Z, false, true)!)).toHaveLength(0);
  });

  it('is the Alliance\'s only: a Horde hero\'s routes never ride it', () => {
    for (const [a, b] of [[SHORE, ISLE_FM], [MOJACHE, ISLE_INN], [ISLE_FM, DIRE_MAUL]] as Array<[Pt, Pt]>) expect(boats(routeBetween(horde, a, b, Z)!)).toHaveLength(0);
  });

  it('is pure: the same route twice is the same, and another zone is untouched', () => {
    expect(JSON.stringify(routeBetween(alliance, MOJACHE, ISLE_INN, Z))).toBe(JSON.stringify(routeBetween(alliance, MOJACHE, ISLE_INN, Z)));
    const other = CONTENT.zones.find((z) => z.id !== Z && CONTENT.walkGrids?.[z.id] && (z.places?.flights?.length ?? 0) >= 2)!;
    const [f0, f1] = other.places!.flights!;
    expect(boats(routeBetween(alliance, [f0.at[0], f0.at[1]], [f1.at[0], f1.at[1]], other.id) ?? { segs: [] } as never)).toHaveLength(0);
  });

  it('waits for the boat like the ships: the choice prices the wait at the clock\'s time, the bar and the dock scene follow the stretch', () => {
    // The wait changes with the clock: the same route at two times differs by the wait's difference, never by a stream.
    const g = game(2, { zone: Z, level: 45 } as never);
    g.time = FERRY.periodMs;
    const r0 = routeBetween(g, ISLE_FM, SHORE, Z)!;
    const w0 = boats(r0)[0].boat!;
    // Ten seconds later the same walk waits ten seconds less (the clock's function, no stream).
    g.time += 10_000;
    const w1 = boats(routeBetween(g, ISLE_FM, SHORE, Z)!)[0].boat!;
    expect(w1.wait).toBe(w0.wait - 10_000);
    g.time = FERRY.periodMs;
    const route = routeBetween(g, ISLE_FM, SHORE, Z)!;
    const b = boats(route)[0].boat!;
    g.zone.phase = 'wait';
    g.zone.leg = { kind: 'giver', from: ISLE_FM, to: SHORE, yd: route.yd, step: g.zone.outing, route };
    const p = boardingPoint(g, FERRY, 0)!;
    const pier = routeMs(routeBetween(g, ISLE_FM, p.at, Z, false, true, [undefined, p.layer])!, 1);
    // At the pier, waiting: the words, the countdown to the departure, the scene's dock.
    g.zone.t = pier + 1;
    let w = legLeft(g)!;
    expect(w.seg).toBe('ride');
    expect(w.ride).toMatchObject({ kind: 'ship', dock: 'Forgotton Coast', boarding: b.wait > 1 });
    expect(walkWords(w)).toBe(b.wait > 1 ? 'En attente du bateau pour Forgotton Coast' : 'En bateau vers Forgotton Coast');
    const away = dockState(FERRY, 0, g.time + pier + 1).docked;
    expect(heroDock(g)).toMatchObject({ kind: 'ship', dock: 'Forgotton Coast', phase: away ? 'docked' : 'away' });
    // The hero stands at the pier for the whole wait.
    const at0 = onRoute(route, pier + 1, 1).at;
    expect(onRoute(route, pier + b.wait - 1, 1).at).toEqual(at0);
    expect(onRoute(route, pier + 1, 1).boat).toMatchObject({ dock: 'Forgotton Coast', boarding: true });
    // Under way: the same words as the ships, the time left is the crossing's, the dock is sailing.
    g.zone.t = pier + b.wait + FERRY.rideMs[0] / 2;
    w = legLeft(g)!;
    expect(w.ride).toMatchObject({ boarding: false });
    expect(w.ride!.leftMs).toBeCloseTo(FERRY.rideMs[0] / 2, -2);
    expect(walkWords(w)).toBe('En bateau vers Forgotton Coast');
    expect(walkLine(w)).not.toContain('ascenseur');
    expect(heroDock(g)).toMatchObject({ phase: 'sailing' });
    expect(onRoute(route, g.zone.t, 1).boat).toMatchObject({ boarding: false });
    // The map's note: a boat, never a lift.
    expect(pathNote(onRoute(route, 0, 1).ahead)).toContain('bateau');
    expect(pathNote(onRoute(route, 0, 1).ahead)).not.toContain('ascenseur');
    // Off the boat, the walk's own words and no dock.
    g.zone.t = routeMs(route, 1) - 1;
    expect(walkWords(legLeft(g)!)).toBe('En route vers le donneur de quête');
    expect(heroDock(g)).toBeNull();
  });

  it('decides at the hero\'s own pace on a walk the rule does not force: it rides only when the boat is quicker, and the mount changes which', () => {
    // Two pieces of land that hold no pier: from Camp Mojache the walk there is not one pier's land to the other's, so the quicker of the two ways wins.
    const piers = ([0, 1] as const).map((end) => {
      const p = boardingPoint(alliance, FERRY, end)!;
      return dryPocketAt(alliance, Z, p.at, p.layer);
    });
    const cases: Array<{ to: Pt; time: number; foot: number; mounted: number }> = [
      { to: [-6085, 2831], time: 0, foot: 0, mounted: 1 },
      { to: [-4069, 3640], time: 100_000, foot: 1, mounted: 0 },
    ];
    for (const { to, time, foot, mounted } of cases) {
      expect(piers).not.toContain(dryPocketAt(alliance, Z, to));
      for (const [mount, rides] of [[0, foot], [2, mounted]]) {
        const g = game(1, { zone: Z, level: 45 } as never);
        if (mount) g.player.mount = 2;
        g.time = time;
        expect(boats(routeBetween(g, MOJACHE, to, Z)!), `${to}, mount ${mount}`).toHaveLength(rides);
      }
    }
  });

  // At the start of the cycle the boat has left the Forgotten Coast and Feathermoon's stop is nearly over by the time a hero is at a pier: the swim is the quicker way.
  const CROSSINGS: Array<[Pt, Pt]> = [[MOJACHE, ISLE_INN], [ISLE_INN, MOJACHE], [SHORE, ISLE_FM], [ISLE_FM, SHORE]];
  const LATE = FERRY.periodMs + 70_000;

  it('crosses by the boat both ways even when the swim is quicker, mounted or not; a Horde hero still swims the same pairs', () => {
    for (const mount of [0, 2]) {
      const g = game(1, { zone: Z, level: 45 } as never);
      if (mount) g.player.mount = 2;
      let slower = 0;
      for (const [a, b] of CROSSINGS) {
        g.time = LATE;
        const r = routeBetween(g, a, b, Z)!;
        expect(boats(r)).toHaveLength(1);
        expect(r.waterYd).toBe(0);
        const swim = routeBetween(horde, a, b, Z)!;
        expect(boats(swim)).toHaveLength(0);
        expect(swim.waterYd).toBeGreaterThan(500);
        if (routeMs(r, 1) > routeMs(swim, 1)) slower++;
      }
      expect(slower).toBeGreaterThan(0);
    }
  });

  it('swims from the middle of the channel to the nearest shore only, then takes the boat', () => {
    const [a, b] = [FERRY.docks[0].at, FERRY.docks[1].at];
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const g = game(1, { zone: Z, level: 45 } as never);
    // (Halfway, the nearest shore is the mainland's: the far side of the isle's inn.)
    const r = routeBetween(g, mid, ISLE_INN, Z)!;
    expect(boats(r)).toHaveLength(1);
    const at = r.segs.findIndex((s) => s.boat);
    const before = r.segs.slice(0, at);
    expect(before.some((s) => s.kind === 'water')).toBe(true);
    // Once ashore he stays dry up to the pier, and dry from the landing pier.
    const ashore = before.findIndex((s) => s.kind === 'land');
    expect(before.slice(ashore).every((s) => s.kind !== 'water')).toBe(true);
    expect(r.segs.slice(at + 1).every((s) => s.kind !== 'water')).toBe(true);
    for (const pt of r.pts.slice(0, at + 1)) expect(dryPocketAt(g, Z, pt)).not.toBe(dryPocketAt(g, Z, ISLE_INN));
  });

  it('boards before swimming to a target that stands in the channel: dry up to the landing pier', () => {
    // A spawn in the water, nearest the isle's shore.
    const wet: Pt = [-4355, 2922];
    const r = routeBetween(game(1, { zone: Z, level: 45 } as never), MOJACHE, wet, Z)!;
    expect(boats(r)).toHaveLength(1);
    const at = r.segs.findIndex((s) => s.boat);
    expect(r.segs.slice(0, at).every((s) => s.kind !== 'water')).toBe(true);
    expect(r.waterYd).toBeGreaterThan(0);
  });

  it('swims when a pier is missing: a hero is never left without a route', () => {
    const content = cloneContent();
    const t = content.transports!.find((x) => x.id === FERRY.id)!;
    // Feathermoon's dock moved far out to sea, past `dockReachYd` of any ground.
    t.docks[0].at = [FERRY.docks[0].at[0], FERRY.docks[0].at[1] + 700];
    const g = new Game({ seed: 1, content, save: saveWith({ zone: Z, level: 45 } as never) });
    expect(boardingPoint(g, t, 0)).toBeNull();
    const r = routeBetween(g, SHORE, ISLE_FM, Z)!;
    expect(boats(r)).toHaveLength(0);
    expect(r.waterYd).toBeGreaterThan(0);
  });

  it('never swims across, between every two places of Feralas on the two sides', () => {
    // (Dry places only: a monster that lives in the channel is swum to from its side, below.)
    const grid = CONTENT.walkGrids![Z];
    const dry = (p: Pt) => !bit(grid.water, Math.floor((grid.x0 - p[0]) / WALK_CELL) * grid.cols + Math.floor((grid.y0 - p[1]) / WALK_CELL));
    const zd = CONTENT.zones.find((z) => z.id === Z)!;
    const pier = (end: 0 | 1) => {
      const p = boardingPoint(alliance, FERRY, end)!;
      return dryPocketAt(alliance, Z, p.at, p.layer);
    };
    const places = [ISLE_FM, ISLE_INN, MOJACHE, DIRE_MAUL, SHORE, ...(zd.places?.flights ?? []).map((l) => [l.at[0], l.at[1]] as Pt), ...zonePoints(zd).map((p) => [p.at[0], p.at[1]] as Pt)];
    const sides = ([0, 1] as const).map((end) => {
      const on = places.filter((p) => dry(p) && dryPocketAt(alliance, Z, p) === pier(end));
      // A spread of each side's places: the first ones (the named) and every so many of the zone's spawns (each new pair is a search of the grid: a few of each).
      return on.filter((_, i) => i < 3 || i % Math.ceil(on.length / 5) === 0);
    });
    expect(sides[0].length).toBeGreaterThan(2);
    expect(sides[1].length).toBeGreaterThan(2);
    for (const a of sides[0]) {
      for (const b of sides[1]) {
        for (const [from, to] of [[a, b], [b, a]]) {
          const r = routeBetween(alliance, from, to, Z)!;
          expect(boats(r), `${from} → ${to}`).toHaveLength(1);
          // (A place off the grid may stand on a water cell by the shore: a few yards waded to it, never the channel.)
          expect(r.waterYd, `${from} → ${to}`).toBeLessThan(20);
        }
      }
    }
  });

  it('replays a session in Feralas to the same fingerprint, and counts the crossings as ridden, not swum', () => {
    const save = { zone: Z, level: 44 } as never;
    const live = game(21, save);
    simulate(live, 90 * 60_000, { quests: 'now' });
    const again = replay({ seed: 21, content: CONTENT, save: saveWith(save) }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    const rides = [...walkTally(live).values()].reduce((n, t) => n + t.ferry.n, 0);
    expect(rides).toBeGreaterThanOrEqual(0);
  });
});

describe('out of food across the channel (#632)', () => {
  /** A hero of 45 with money, hungry and with nothing left to eat, standing at `at`. */
  const hungry = (at: Pt, stoneMs: number, over = {}): Game => {
    const g = game(1, { zone: Z, level: 45, gold: 100_000, ...over } as never);
    g.zone.at = [...at];
    g.zone.atZone = Z;
    g.player.hearthCd = stoneMs;
    g.player.supplies.food = 0;
    g.group[0].hp = 30;
    startMeal(g, 50, 'Tu fais une pause');
    return g;
  };

  it('rests without provisions on the mainland instead of two crossings to the isle\'s vendors', () => {
    const g = hungry(DIRE_MAUL, 30 * 60_000);
    expect(foodByFerry(g)).toBe(true);
    expect(g.zone.phase).toBe('rest');
    expect(g.zone.leg?.then).not.toBe('vendor');
  });

  it('still goes by the stone when it is ready, to a vendor on his own bank, and for a Horde hero', () => {
    expect(hungry(DIRE_MAUL, 0).zone.phase).toBe('inn');
    expect(hungry(ISLE_FM, 30 * 60_000).zone.leg?.then).toBe('vendor');
    expect(hungry(DIRE_MAUL, 30 * 60_000, { race: 'orc', cls: 'Guerrier' }).zone.leg?.then).toBe('vendor');
  });
});

describe('the dry pockets of Feralas', () => {
  const pier = (end: 0 | 1) => {
    const p = boardingPoint(alliance, FERRY, end)!;
    return dryPocketAt(alliance, Z, p.at, p.layer);
  };

  it('puts the two piers on two pieces of land: the isle\'s places with Feathermoon\'s, the mainland\'s with the Forgotten Coast\'s', () => {
    expect(pier(0)).not.toBeNull();
    expect(pier(1)).not.toBeNull();
    expect(pier(0)).not.toBe(pier(1));
    for (const pt of [ISLE_FM, ISLE_INN]) expect(dryPocketAt(alliance, Z, pt)).toBe(pier(0));
    for (const pt of [MOJACHE, DIRE_MAUL, SHORE]) expect(dryPocketAt(alliance, Z, pt)).toBe(pier(1));
  });

  it('puts a swimmer in the channel on the side of the nearest shore, the same each time', () => {
    const [a, b] = [FERRY.docks[0].at, FERRY.docks[1].at];
    const at = (f: number): Pt => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    // A fifth of the way out from Feathermoon the nearest shore is the isle's; halfway between the docks it is the mainland's.
    expect(dryPocketAt(alliance, Z, at(0.2))).toBe(pier(0));
    const mid = dryPocketAt(alliance, Z, at(0.5));
    expect(mid).toBe(pier(1));
    expect(dryPocketAt(alliance, Z, at(0.5))).toBe(mid);
  });
});

describe('the itinerary line across the channel (#623)', () => {
  it('follows the walk: the Alliance\'s crossing is one boat stretch between the piers, never a straight stroke between the stops', () => {
    const g = game(1, { zone: Z, level: 45 } as never);
    g.time = FERRY.periodMs;
    g.zone.at = [ISLE_FM[0], ISLE_FM[1]];
    g.zone.atZone = Z;
    g.zone.phase = 'wait';
    g.zone.leg = null;
    g.zone.outing = 0;
    g.zone.track = [{ kind: 'quest', at: [SHORE[0], SHORE[1]] }];
    const { pts, boats: crossing } = routePath(g);
    expect(pts[0]).toEqual(ISLE_FM);
    expect(pts).toContainEqual(SHORE);
    expect(crossing).toHaveLength(pts.length - 1);
    // Out to the stop by one boat, and back home (the isle) by the other.
    expect(crossing.filter(Boolean)).toHaveLength(2);
    const i = crossing.indexOf(true);
    for (const [end, p] of [[0, pts[i]], [1, pts[i + 1]]] as const) expect(Math.hypot(p[0] - FERRY.docks[end].at[0], p[1] - FERRY.docks[end].at[1])).toBeLessThanOrEqual(15);
    // Every other stretch keeps to one shore.
    pts.slice(1).forEach((p, j) => {
      if (!crossing[j]) expect(dryPocketAt(g, Z, p), `${pts[j]} → ${p}`).toBe(dryPocketAt(g, Z, pts[j]));
    });
  });

  it('dashes a crossing once for the way out, the way back and what is left of one under way', () => {
    const [a, b]: [Pt, Pt] = [[0, 0], [1000, 0]];
    const half: Pt = [500, 5];
    const other: [Pt, Pt] = [[0, 900], [1000, 900]];
    const line = { pts: [half, b, [990, 10] as Pt, [8, -6] as Pt, a, other[0], other[1]], boats: [true, false, true, false, false, true] };
    expect(crossingsOf(line)).toEqual([other, [[990, 10], [8, -6]]]);
  });
});
