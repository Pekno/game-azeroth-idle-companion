import { describe, expect, it } from 'vitest';
import { CONTENT, game, trainedSave } from './helpers/content.ts';
import { clipToRim, easeHeading, rimPins } from '../../src/render/minimap.ts';
import { tripWalk } from '../../src/render/trip-walk.ts';
import { destination, heroPlace, metresText, onRoute, pathNote, pictureStep, placeOn, walkLine, walkWords, zoneMapMarks } from '../../src/render/zone-marks.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { routeLine, routeMet } from '../../src/sim/zone/stops.ts';
import { heroNow, homeSpot } from '../../src/sim/zone/walk.ts';
import { Game } from '../../src/sim/game.ts';
import { heroRide, heroRideAhead, heroSeg, heroWaterAhead, legLeft, legOf, questMarks, routeCut, routeMs, routeNow, type Route } from '../../src/sim/zone.ts';
import { rideOf, segMs } from '../../src/sim/zone/path.ts';
import { roadK } from '../../src/sim/mount.ts';
import { WALK_CELL } from '../../src/content/walk-grids.ts';

/*
 * What the views of the real walks read (issue #285): the placement of a world point on a zone's picture, the hero's place and walk, the marks of the maps, the words.
 */

const heroGame = (seed: number, zone = 'zone:40'): Game => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' });
  const g = new Game({ content: CONTENT, seed, save: { ...save, zone, level: 12 } });
  g.settings.invitePolicy = 'none';
  return g;
};

function runUntil(g: Game, done: () => boolean, max = 10 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

describe('placing a world point on the zone’s picture', () => {
  it('puts Goldshire’s innkeeper on Elwynn’s picture where the town stands, and the box’s corners on the corners', () => {
    const z = CONTENT.zones.find((q) => q.id === 'zone:12')!;
    const box = z.extent!.box;
    const inn = z.places!.inns!.find((l) => l.name === 'Innkeeper Farley')!;
    const [u, v] = placeOn(box, inn.at);
    expect(u).toBeCloseTo(0.438, 2);
    expect(v).toBeCloseTo(0.658, 2);
    expect(placeOn(box, [box[2], box[3]])).toEqual([0, 0]);
    expect(placeOn(box, [box[0], box[1]])).toEqual([1, 1]);
  });

  it('turns a step north into a step up and a step west into a step left', () => {
    const box = [-1000, -1000, 1000, 1000];
    expect(pictureStep(box, 100, 0, 300, 200)[1]).toBeLessThan(0);
    expect(pictureStep(box, 0, 100, 300, 200)[0]).toBeLessThan(0);
  });
});

describe('the words', () => {
  it('writes metres with a no-break space and the walk in French', () => {
    expect(metresText(1000)).toBe('914 m');
    expect(metresText(2000)).toBe('1 829 m');
    expect(walkWords({ kind: 'giver', yd: 1, ms: 1 })).toBe('En route vers le donneur de quête');
    expect(walkWords({ kind: 'ghost', yd: 1, ms: 1 })).toBe('Retour au corps');
    expect(walkWords({ kind: 'home', yd: 1, ms: 1 })).toBe('Retour à l’auberge');
    expect(walkLine({ kind: 'objective', yd: 100, ms: 65_000 })).toBe('En route vers l’objectif · 91 m · 1 min 05 s');
  });
});

describe('the hero on its walk', () => {
  it('reads the leg under way: yards and time left fall as the hero walks, and its place is on the line of the leg', () => {
    const g = heroGame(5);
    runUntil(g, () => !!legLeft(g) && legLeft(g)!.yd > 60);
    const a = legLeft(g)!;
    const pa = heroPlace(g)!;
    for (let i = 0; i < 100; i++) g.step();
    const b = legLeft(g);
    if (b) {
      expect(b.yd).toBeLessThan(a.yd);
      expect(b.ms).toBeLessThan(a.ms);
    }
    const leg = g.zone.leg!;
    // The way of the stretch it is on: the leg's line when the walk has no path, else along the path.
    if (!leg.route) expect(pa.heading).toEqual([leg.to[0] - leg.from[0], leg.to[1] - leg.from[1]]);
    else expect(pa.heading).toBeTruthy();
    expect(Math.hypot(pa.at[0] - leg.from[0], pa.at[1] - leg.from[1])).toBeLessThanOrEqual(leg.yd + 1);
    expect(destination(g)?.at).toEqual(leg.to);
  });

  it('is nowhere while it fights, and the marks keep to the hero’s zone', () => {
    const g = heroGame(6);
    const box = g.zoneDef().extent!.box;
    runUntil(g, () => g.zone.phase === 'fight');
    expect(legLeft(g)).toBeNull();
    for (const m of zoneMapMarks(g)) {
      expect(m.at[0]).toBeGreaterThan(Math.min(box[0], box[2]) - 800);
      expect(m.at[0]).toBeLessThan(Math.max(box[0], box[2]) + 800);
    }
    expect(zoneMapMarks(g).some((m) => m.kind === 'inn')).toBe(true);
  });
});

describe('the towns on the map', () => {
  it('shows each town of the zone by name with its open pages, a capital on its neighbour’s map', () => {
    const g = game(3, { race: 'orc', cls: 'Guerrier', zone: 'zone:14' } as never);
    const marks = zoneMapMarks(g, 0);
    const orgrimmar = marks.find((m) => m.title.includes('Orgrimmar'));
    expect(orgrimmar?.lines).toContain('Capitale');
    expect(orgrimmar?.lines.join(' ')).toContain('Mannequin');
    const razor = marks.find((m) => m.title.includes('Razor Hill'));
    expect(razor).toBeTruthy();
    expect(razor).not.toBe(orgrimmar);
  });
});

describe('the quests on the map', () => {
  it('marks the quests a giver would offer, and each log quest at its objective or its ender', () => {
    const g = heroGame(7);
    expect(questMarks(g).some((q) => q.kind === 'giver')).toBe(true);
    runUntil(g, () => g.zone.log.length > 0, 20 * 60_000);
    const t = g.zone.log.find((x) => x.zone === g.player.zone);
    if (t) {
      const marks = questMarks(g).filter((q) => q.name === t.plan.name);
      for (const q of marks) expect(['objective', 'ender', 'incomplete']).toContain(q.kind);
    }
  });
});

describe('the quest marks (issue #309)', () => {
  it('shows a « ! » (questAvailable) at each giver and a « ? » (questComplete) at the ender of a ready quest', () => {
    const g = heroGame(7);
    const givers = zoneMapMarks(g, 0).filter((m) => m.kind === 'giver');
    expect(givers.length).toBeGreaterThan(0);
    for (const m of givers) expect(m.ic).toBe('questAvailable');
    runUntil(g, () => g.zone.log.some((t) => t.zone === g.player.zone), 20 * 60_000);
    for (const t of g.zone.log) t.done = true;
    const enders = zoneMapMarks(g, 10_000).filter((m) => m.kind === 'ender');
    expect(enders.length).toBeGreaterThan(0);
    for (const m of enders) expect(m.ic).toBe('questComplete');
    // The objectives of a ready quest are no longer marked: only its ender.
    expect(zoneMapMarks(g, 10_000).filter((m) => m.kind === 'objective' && g.zone.log.some((t) => m.lines.some((l) => l.includes(t.plan.name))))).toEqual([]);
  });
});

describe('the grey « ? » of a quest held and not finished (issue #314)', () => {
  it('marks the ender of an unfinished quest with questIncomplete, under the yellow marks, and drops it once the quest is ready', () => {
    const g = heroGame(7);
    // (A quest that is only a delivery is ready from the start and wears the yellow « ? »: wait for one with objectives and a placed ender.)
    runUntil(g, () => questMarks(g).some((q) => q.kind === 'incomplete'), 60 * 60_000);
    const held = g.zone.log.filter((t) => t.zone === g.player.zone && !t.done);
    expect(held.length).toBeGreaterThan(0);
    const quest = questMarks(g).filter((q) => q.kind === 'incomplete');
    expect(quest.length).toBeGreaterThan(0);
    // An ender with no spot (or in another zone) gives none: every mark names a quest of the log, with its ender in the text.
    for (const q of quest) {
      const t = held.find((x) => x.plan.name === q.name)!;
      expect(t).toBeTruthy();
      expect(q.text).toContain(t.plan.ender);
      expect(q.spots.length).toBeGreaterThan(0);
    }
    const marks = zoneMapMarks(g, 20_000);
    const grey = marks.filter((m) => m.kind === 'incomplete');
    expect(grey.length > 0).toBe(quest.length > 0);
    for (const m of grey) {
      expect(m.ic).toBe('questIncomplete');
      expect(m.title.startsWith('Quête en cours')).toBe(true);
    }
    // Under: the grey marks come first in the list, so every renderer paints them before the yellow ones.
    const firstOther = marks.findIndex((m) => m.kind !== 'incomplete');
    expect(marks.slice(firstOther).some((m) => m.kind === 'incomplete')).toBe(false);
    // A quest ready is the yellow « ? » only.
    for (const t of g.zone.log) t.done = true;
    const after = zoneMapMarks(g, 40_000);
    expect(after.some((m) => m.kind === 'incomplete')).toBe(false);
  });
});

describe('the quest marks held on the minimap’s rim (issue #309)', () => {
  const mid = 84;
  const mk = (kind: string, x: number, y: number) => ({ kind, x, y });
  it('pins the nearest « ! » and the nearest « ? » beyond the round map to the rim, in their own direction', () => {
    const items = [mk('giver', mid + 300, mid), mk('giver', mid, mid - 200), mk('ender', mid - 400, mid), mk('ender', mid - 150, mid), mk('inn', mid + 90, mid)];
    const pins = rimPins(items, mid, mid * 0.92, mid * 0.8);
    expect(pins.map((p) => p.kind)).toEqual(['giver', 'ender']);
    const [g, e] = pins;
    // The nearest giver is the one 200 up; the nearest ender the one 150 left.
    expect(g.x).toBeCloseTo(mid, 5);
    expect(g.y).toBeCloseTo(mid - mid * 0.8, 5);
    expect(e.x).toBeCloseTo(mid - mid * 0.8, 5);
    expect(e.y).toBeCloseTo(mid, 5);
  });

  it('pins nothing for the marks inside the round map and nothing of another kind', () => {
    expect(rimPins([mk('giver', mid + 10, mid), mk('objective', mid + 500, mid)], mid, mid * 0.92, mid * 0.8)).toEqual([]);
  });
});

/* ---------- the paths (issue #286) ---------- */

const RUN = CONFIG.zone.pace.runYps;
const SWIM = CONFIG.zone.walk.swimYps;

/** A synthetic route north along x: 100 yards of land, 50 of water, a lift's ride of 8 s, then 100 of land turning west. */
const ROUTE: Route = {
  pts: [[0, 0], [100, 0], [150, 0], [150, 20], [150, 120]],
  segs: [
    { kind: 'land', yd: 100, ms: 0 },
    { kind: 'water', yd: 50, ms: 0 },
    { kind: 'ride', yd: 20, ms: 8000 },
    { kind: 'land', yd: 100, ms: 0 },
  ],
  yd: 250,
  landYd: 200,
  waterYd: 50,
  rideMs: 8000,
};

describe('the hero on a path', () => {
  it('says which stretch it is on, its way along that stretch, and the path left from where it stands', () => {
    const landMs = (100 / RUN) * 1000;
    const a = onRoute(ROUTE, landMs / 2, 1);
    expect(a.seg).toBe('land');
    expect(a.at).toEqual([50, 0]);
    expect(a.heading).toEqual([100, 0]);
    expect(a.ahead.pts).toEqual([[50, 0], [100, 0], [150, 0], [150, 20], [150, 120]]);
    expect(a.ahead.kinds).toEqual(['land', 'water', 'ride', 'land']);
    const b = onRoute(ROUTE, landMs + ((25 / SWIM) * 1000), 1);
    expect(b.seg).toBe('water');
    expect(b.at).toEqual([125, 0]);
    expect(b.ahead.kinds).toEqual(['water', 'ride', 'land']);
    const c = onRoute(ROUTE, landMs + (50 / SWIM) * 1000 + 4000, 1);
    expect(c.seg).toBe('ride');
    expect(c.heading![0]).toBe(0);
    expect(c.heading![1]).toBeGreaterThan(0);
    const end = onRoute(ROUTE, routeMs(ROUTE, 1) + 5000, 1);
    expect(end.at).toEqual([150, 120]);
    expect(end.ahead.pts.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps the swim at the swim speed whatever the mount: the same moment is on the water for a mounted hero', () => {
    const k = 2;
    const landMs = (100 / (RUN * k)) * 1000;
    expect(onRoute(ROUTE, landMs + 1000, k).seg).toBe('water');
    expect(routeMs(ROUTE, k)).toBeLessThan(routeMs(ROUTE, 1));
  });

  it('writes what the path is made of when it is not plain land, and the walk line says the swim and the lift while the hero is on them', () => {
    const r = onRoute(ROUTE, 0, 1);
    expect(pathNote(r.ahead)).toBe('dont 46 m à la nage · un ascenseur');
    expect(pathNote({ pts: [[0, 0], [100, 0]], kinds: ['land'] })).toBe('');
    expect(pathNote(null)).toBe('');
    expect(pathNote({ pts: [[0, 0], [10, 0], [10, 10], [20, 10]], kinds: ['ride', 'land', 'ride'] })).toBe('2 ascenseurs');
    expect(walkLine({ kind: 'objective', yd: 100, ms: 20_000, seg: 'water' })).toBe('En route vers l’objectif · 91 m · 20 s · à la nage');
    expect(walkLine({ kind: 'giver', yd: 100, ms: 20_000, seg: 'ride' }, false)).toBe('En route vers le donneur de quête · 91 m · dans l’ascenseur');
    expect(walkLine({ kind: 'giver', yd: 100, ms: 20_000, seg: 'land' }, false)).toBe('En route vers le donneur de quête · 91 m');
  });

  it('follows the leg’s route: its place on the path, its heading along the stretch under way, the path ahead ending at the destination; heroSeg reads the swim', () => {
    const g = heroGame(5);
    runUntil(g, () => !!legLeft(g) && legLeft(g)!.yd > 60);
    const leg = g.zone.leg!;
    expect(leg.route).toBeTruthy();
    const p = heroPlace(g)!;
    expect(p.ahead).toBeTruthy();
    expect(p.ahead!.pts[0]).toEqual(p.at);
    expect(p.ahead!.pts[p.ahead!.pts.length - 1]).toEqual(leg.route!.pts[leg.route!.pts.length - 1]);
    expect(p.ahead!.kinds.length).toBe(p.ahead!.pts.length - 1);
    const [h0, h1] = p.heading!;
    const ends = leg.route!.pts;
    expect(ends.some((q, i) => i + 1 < ends.length && ends[i + 1][0] - q[0] === h0 && ends[i + 1][1] - q[1] === h1)).toBe(true);
    expect(heroSeg(g)).toBe(p.seg);
    // A leg forced onto a swim: the hero is « à la nage », the legLeft says it, and the mounted hero is not on its mount.
    const z = g.zone;
    z.leg = { kind: 'objective', from: [0, 0], to: [150, 120], yd: 250, step: z.outing, route: ROUTE };
    z.phase = 'wait';
    z.t = (100 / RUN) * 1000 + 1000;
    expect(heroSeg(g)).toBe('water');
    expect(legLeft(g)!.seg).toBe('water');
    expect(walkLine(legLeft(g)!, false)).toMatch(/à la nage$/);
    z.t = 0;
    expect(heroSeg(g)).toBe('land');
    expect(legLeft(g)!.seg).toBe('land');
  });

  it('reads the lift under the hero (#301): its progress and its way, from the grid’s link stored top platform first; a hand-made link is no lift', () => {
    const g = heroGame(5);
    const grid = CONTENT.walkGrids!['zone:40'];
    const cell = (p: [number, number]): number => Math.floor((grid.x0 - p[0]) / WALK_CELL) * grid.cols + Math.floor((grid.y0 - p[1]) / WALK_CELL);
    const a: [number, number] = [grid.x0 - 400, grid.y0 - 400];
    const b: [number, number] = [a[0], a[1] - 40];
    const route: Route = { pts: [a, b], segs: [{ kind: 'ride', yd: 40, ms: 10_000 }], yd: 0, landYd: 0, waterYd: 0, rideMs: 10_000 };
    const z = g.zone;
    z.leg = { kind: 'objective', from: a, to: b, yd: 40, step: z.outing, route };
    z.phase = 'wait';
    z.t = 2500;
    const links = grid.links.length;
    try {
      grid.links.push({ a: cell(a), b: cell(b), ms: 10_000, kind: 'hand' });
      expect(heroSeg(g)).toBe('ride');
      expect(heroRide(g)).toBeNull();
      grid.links[links] = { a: cell(a), b: cell(b), ms: 10_000, kind: 'lift' };
      expect(rideOf(grid, a, b)).toEqual({ lift: true, down: true });
      expect(rideOf(grid, b, a)).toEqual({ lift: true, down: false });
      expect(rideOf(grid, a, [a[0] + 300, a[1]])).toBeNull();
      expect(routeCut(route, 2500, 1).f).toBeCloseTo(0.25, 5);
      expect(heroRide(g)).toEqual({ p: 0.25, ms: 10_000, down: true });
      // The same lift taken from the other end goes up.
      z.leg = { ...z.leg!, route: { ...route, pts: [b, a] } };
      expect(heroRide(g)).toEqual({ p: 0.25, ms: 10_000, down: false });
      // Past its time the car holds the end of the ride until the leg is done; a walk with no ride has none.
      z.t = 11_000;
      expect(heroRide(g)).toEqual({ p: 1, ms: 10_000, down: false });
      z.leg = { ...z.leg!, route: ROUTE };
      z.t = 0;
      expect(heroRide(g)).toBeNull();
    } finally {
      grid.links.length = links;
    }
  });

  it('tells the lift ahead (#323, #490): the time before its ride starts and its way, on the land stretch before it, never for a hand link', () => {
    const g = heroGame(5);
    const grid = CONTENT.walkGrids!['zone:40'];
    const cell = (p: [number, number]): number => Math.floor((grid.x0 - p[0]) / WALK_CELL) * grid.cols + Math.floor((grid.y0 - p[1]) / WALK_CELL);
    const a: [number, number] = [grid.x0 - 400, grid.y0 - 400];
    const b: [number, number] = [a[0], a[1] - 70];
    const c: [number, number] = [b[0], b[1] - 70];
    // 70 yards of land (10 s at the run speed), then the lift's ride of 8 s, from the bottom `b` up to the top `c`.
    const route: Route = { pts: [a, b, c], segs: [{ kind: 'land', yd: 70, ms: 0 }, { kind: 'ride', yd: 70, ms: 8000 }], yd: 70, landYd: 70, waterYd: 0, rideMs: 8000 };
    const z = g.zone;
    z.leg = { kind: 'objective', from: a, to: c, yd: 70, step: z.outing, route };
    z.phase = 'wait';
    const links = grid.links.length;
    try {
      grid.links.push({ a: cell(c), b: cell(b), ms: 8000, kind: 'lift' });
      z.t = 0;
      const at0 = heroRideAhead(g)!;
      expect(at0.ms).toBe(8000);
      expect(at0.down).toBe(false);
      expect(at0.lead).toBeGreaterThan(8000);
      z.t = 2000;
      expect(heroRideAhead(g)!.lead).toBeCloseTo(at0.lead - 2000, 0);
      // On the ride itself there is no lead any more; a ride down has its own, a hand-made link none.
      z.t = at0.lead + 100;
      expect(heroRideAhead(g)).toBeNull();
      z.t = 0;
      grid.links[links] = { a: cell(b), b: cell(c), ms: 8000, kind: 'lift' };
      expect(heroRideAhead(g)).toMatchObject({ ms: 8000, down: true });
      grid.links[links] = { a: cell(c), b: cell(b), ms: 8000, kind: 'hand' };
      expect(heroRideAhead(g)).toBeNull();
    } finally {
      grid.links.length = links;
    }
  });

  it('tells the water stretches around the hero (#421), read-only: yards ahead and behind, none past a ride, null off a walk', () => {
    const g = heroGame(5);
    const grid = CONTENT.walkGrids!['zone:40'];
    const a: [number, number] = [grid.x0 - 400, grid.y0 - 400];
    const b: [number, number] = [a[0], a[1] - 240];
    const c: [number, number] = [b[0], b[1] - 320];
    const d: [number, number] = [c[0], c[1] - 240];
    const mk = (segs: Route['segs'], pts: Route['pts']): Route => ({ pts, segs, yd: 800, landYd: 480, waterYd: 320, rideMs: 0 });
    const route = mk([{ kind: 'land', yd: 240, ms: 0 }, { kind: 'water', yd: 320, ms: 0 }, { kind: 'land', yd: 240, ms: 0 }], [a, b, c, d]);
    const z = g.zone;
    z.leg = { kind: 'objective', from: a, to: d, yd: 800, step: z.outing, route };
    z.phase = 'wait';
    const yps = 240 / (segMs(route.segs[0], roadK(g)) / 1000);
    z.t = (140 / yps) * 1000;
    const w0 = heroWaterAhead(g)!;
    expect(w0.into).toBeCloseTo(140, 0);
    expect(w0.spans[0].from).toBeCloseTo(100, 0);
    expect(w0.spans[0].to).toBeCloseTo(420, 0);
    z.t = segMs(route.segs[0], roadK(g)) + segMs(route.segs[1], roadK(g)) * (80 / 320);
    expect(heroWaterAhead(g)!.spans[0].from).toBeCloseTo(-80, 0);
    z.t = segMs(route.segs[0], roadK(g)) + segMs(route.segs[1], roadK(g)) + 500;
    expect(heroWaterAhead(g)!.spans[0].to).toBeLessThan(0);
    // A ride before the water: no span past it.
    const withRide = mk([{ kind: 'land', yd: 240, ms: 0 }, { kind: 'ride', yd: 10, ms: 5000 }, { kind: 'water', yd: 320, ms: 0 }], [a, b, c, d]);
    z.leg = { ...z.leg!, route: withRide };
    z.t = 0;
    expect(heroWaterAhead(g)!.spans).toEqual([]);
    // Off a walk: null.
    z.leg = { ...z.leg!, route };
    z.phase = 'fight';
    expect(heroWaterAhead(g)).toBeNull();
    z.phase = 'wait';
    // Pure: nothing moves.
    z.t = 3000;
    const before = JSON.stringify([g.zone, g.rng]);
    for (let i = 0; i < 50; i++) heroWaterAhead(g);
    expect(JSON.stringify([g.zone, g.rng])).toBe(before);
  });

  it('draws the way home on foot along its route, and the ghost along its own', () => {
    const g = heroGame(8);
    const z = g.zone;
    z.phase = 'inn';
    z.walk = 60_000;
    z.t = 30_000;
    z.leg = { kind: 'home', from: [0, 0], to: [150, 120], yd: 250, step: z.outing, done: true, route: ROUTE };
    const trip = legOf(g);
    if (trip?.leg === 'walk') {
      const p = heroPlace(g)!;
      expect(p.ahead).toBeTruthy();
      expect(p.seg).not.toBeNull();
    }
  });
});

describe('the minimap’s path', () => {
  it('stops the line where it leaves the round map, on the rim', () => {
    const cut = clipToRim([[28, 28], [40, 28], [60, 28], [60, 60]], 28, 22);
    expect(cut.out).toBe(true);
    expect(cut.pts[cut.pts.length - 1][0]).toBeCloseTo(50, 5);
    expect(cut.pts[cut.pts.length - 1][1]).toBeCloseTo(28, 5);
    expect(cut.pts.length).toBe(3);
    const inside = clipToRim([[28, 28], [30, 30], [35, 28]], 28, 22);
    expect(inside.out).toBe(false);
    expect(inside.pts.length).toBe(3);
  });

  it('turns the arrow a third of the way round each frame, by the shorter side, so a corner of the path never snaps it', () => {
    expect(easeHeading(0, 1)).toBeCloseTo(0.35, 5);
    expect(easeHeading(3, -3)).toBeGreaterThan(3);
    let h = 0;
    for (let i = 0; i < 30; i++) h = easeHeading(h, 2);
    expect(h).toBeCloseTo(2, 3);
  });
});

describe('the zone change’s walks on the maps (#415)', () => {
  const MIN = 60_000;
  const traveller = (seed: number): Game => {
    const g = new Game({ seed, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), taxi: [], gold: 100_000 } });
    g.settings.invitePolicy = 'none';
    return g;
  };

  it('draws the route walk to an unknown master with the grey taxi, its words, and the arrow on the zone’s picture; the known master turns it white', () => {
    const g = traveller(6);
    expect(g.dispatch({ type: 'travel', zoneId: 'zone:40' })).toBe(true);
    runUntil(g, () => g.zone.phase === 'travel' && routeNow(g)?.leg.kind === 'walk' && !routeNow(g)!.leg.home, 90 * MIN);
    const d = destination(g)!;
    expect(d.ic).toBe('taxiUnknown');
    expect(walkWords(d.walk)).toBe('En route vers le maître de vol');
    const p = heroPlace(g)!;
    expect(p.ahead!.pts.length).toBeGreaterThanOrEqual(2);
    const box = g.zoneDef().extent!.box;
    expect(p.at[0]).toBeGreaterThanOrEqual(box[0]);
    expect(p.at[0]).toBeLessThanOrEqual(box[2]);
    expect(p.at[1]).toBeGreaterThanOrEqual(box[1]);
    expect(p.at[1]).toBeLessThanOrEqual(box[3]);
    // The path leaves from the arrow, held on the picture too.
    expect(p.ahead?.pts[0]).toEqual(p.at);
    const id = tripWalk(g)!.goal;
    if (id.kind === 'master') g.player.taxi.push(id.id);
    expect(destination(g)!.ic).toBe('taxiKnown');
  });

  it('gives a fight approach no icon', () => {
    const g = heroGame(5);
    runUntil(g, () => legLeft(g)?.kind === 'fight' || (g.zone.phase === 'wait' && g.zone.leg?.kind === 'fight'), 30 * MIN);
    const d = destination(g);
    if (d) expect(d.ic).toBeNull();
  });

  it('draws the way home on foot before a flight, with the path ahead', () => {
    const g = traveller(7);
    g.player.hearthCd = 30 * MIN;
    expect(g.dispatch({ type: 'travel', zoneId: 'zone:40' })).toBe(true);
    runUntil(g, () => g.zone.phase === 'travel' && legOf(g)?.leg === 'walk' && !!g.zone.leg?.done, 30 * MIN);
    const d = destination(g)!;
    expect(d).not.toBeNull();
    expect(walkWords(d.walk)).toMatch(/^En route vers le maître de vol|^Retour/);
    expect(heroPlace(g)!.ahead).toBeTruthy();
  });
});

describe('the route on the maps (#481, step 12)', () => {
  const MIN = 60_000;
  it('routeLine starts at the hero, passes each stop’s place in order, and ends at the home spot', () => {
    const g = heroGame(5);
    runUntil(g, () => g.zone.phase === 'wait' && !!g.zone.leg && !g.zone.leg.done && g.zone.track.slice(g.zone.outing).filter((n) => n.at).length >= 2, 30 * MIN);
    const line = routeLine(g);
    expect(line.length).toBeGreaterThanOrEqual(3);
    expect(line[0]).toEqual(heroNow(g));
    const home = line[line.length - 1];
    expect(home).toEqual(homeSpot(g, line[line.length - 2]).at);
    // Each of the next stops' places is on the line, in the track's order.
    let from = 0;
    for (const n of g.zone.track.slice(g.zone.outing).filter((x) => x.at).slice(0, CONFIG.zone.route.ahead + 1)) {
      const i = line.findIndex((p, j) => j >= from && p[0] === n.at![0] && p[1] === n.at![1]);
      if (i < 0) continue;
      expect(i).toBeGreaterThanOrEqual(from);
      from = i;
    }
  });

  it('routeMet is only the fights met on the way', () => {
    const g = heroGame(5);
    runUntil(g, () => g.zone.phase === 'wait', 30 * MIN);
    g.zone.track.splice(g.zone.outing + 1, 0, { kind: 'fight', met: true, at: [10, 20] });
    expect(routeMet(g)).toContainEqual([10, 20]);
    expect(routeMet(g).length).toBe(g.zone.track.slice(g.zone.outing).filter((n) => n.met && n.at).length);
  });
});
