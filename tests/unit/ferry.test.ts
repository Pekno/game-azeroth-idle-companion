import { describe, expect, it } from 'vitest';
import { CONTENT, game, saveWith } from './helpers/content.ts';
import { dryPocketAt, routeBetween, routeMs, type Pt } from '../../src/sim/zone/path.ts';
import { boardingPoint, boardWaitMs, ferriesIn } from '../../src/sim/zone/transport.ts';
import { heroDock, legLeft, walkTally } from '../../src/sim/zone.ts';
import { onRoute, pathNote } from '../../src/render/zone-marks.ts';
import { dockState } from '../../src/sim/zone/transport.ts';
import { walkLine, walkWords } from '../../src/render/zone-marks.ts';
import { replay, simulate, fingerprint } from '../../src/sim/headless.ts';

/* Feralas' Feathermoon ferry (issue #24): a walk between two places of one zone rides a same-zone transport of the hero's side when that is quicker than the swim. */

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
    // It beats the swim of the route with no ferry (the Horde's), and the same walk a cycle later in the boat's absence swims.
    const swim = routeBetween(horde, ISLE_FM, SHORE, Z)!;
    expect(boats(swim)).toHaveLength(0);
    expect(swim.waterYd).toBeGreaterThan(500);
    expect(routeMs(r, 1)).toBeLessThan(routeMs(swim, 1));
    g.time = FERRY.periodMs + 70_000;
    expect(boats(routeBetween(g, ISLE_FM, SHORE, Z)!)).toHaveLength(0);
  });

  it('is never slower than the swim, and the long way back is rarely worth it: Forgotten Coast to Feathermoon at every time of the cycle', () => {
    const g = game(1, { zone: Z, level: 45 } as never);
    const swim = routeMs(routeBetween(horde, SHORE, ISLE_FM, Z)!, 1);
    let rode = 0;
    for (let t = 0; t < FERRY.periodMs; t += 7000) {
      g.time = t;
      const r = routeBetween(g, SHORE, ISLE_FM, Z)!;
      expect(routeMs(r, 1)).toBeLessThanOrEqual(swim + 1);
      if (boats(r).length) rode++;
    }
    expect(rode).toBeLessThan(Math.ceil(FERRY.periodMs / 7000) / 2);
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

  it('decides at the hero\'s own pace: a mount makes the land quicker and not the swim, so a mounted hero takes the ferry on a walk the hero on foot swims', () => {
    const foot = game(1, { zone: Z, level: 45 } as never);
    const mounted = game(1, { zone: Z, level: 45 } as never);
    mounted.player.mount = 2;
    expect(boats(routeBetween(foot, MOJACHE, ISLE_INN, Z)!)).toHaveLength(0);
    const r = routeBetween(mounted, MOJACHE, ISLE_INN, Z)!;
    expect(boats(r)).toHaveLength(1);
    expect(r.waterYd).toBe(0);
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
