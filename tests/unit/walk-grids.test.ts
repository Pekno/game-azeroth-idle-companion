import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { validateContent } from '../../src/content/index.ts';
import type { Content, WalkGrid, WalkGrids, ZoneDef } from '../../src/content/types.ts';
import { bit, encodeWalkGrids, packPlane, parseWalkGrids, STEP_DIRS, WALK_CELL } from '../../src/content/walk-grids.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { legMs, rideOf, routeAt, routeBetween, routeMs, type Pt } from '../../src/sim/zone/path.ts';
import { aggroYd, toSegment, zonePoints } from '../../src/sim/zone/spawns.ts';
import { ensureLeg, finishLeg, heroAt, heroNow, legProgress } from '../../src/sim/zone/walk.ts';
import { stepWaitMs } from '../../src/sim/mount.ts';
import { zonePlaces } from '../../tools/walk-grids/places.ts';
import { CONTENT, GRIDS, trainedSave } from './helpers/content.ts';

/*
 * The walk grids (issue #286, docs/content/walk-grids.md): the file in the pictures' store is the world's zones', the paths over it are deterministic, never cross a
 * blocked cell, take a lift where the zone has one, swim where that is quicker, and every place the walks go to is on the land the hero's home is on or a short stub from it.
 * The real grids are read from src/assets/walk-grids.bin.gz (`npm run assets:fetch`).
 */

const RUN = CONFIG.zone.pace.runYps;
const SWIM = CONFIG.zone.walk.swimYps;
const fake = (zone: string): Game => ({ content: CONTENT, player: { zone } }) as unknown as Game;
const straight = (a: Pt, b: Pt): number => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);
const cellAt = (g: WalkGrid, p: Pt): [number, number] => [Math.floor((g.x0 - p[0]) / WALK_CELL), Math.floor((g.y0 - p[1]) / WALK_CELL)];
/** A cell that can be stood on in some layer (the ground's or a floor's, #321). */
const passAny = (g: WalkGrid, k: number): boolean => !!bit(g.pass, k) || (g.floors ?? []).some((f) => !!bit(f, k));
/** The plane of a layer (0: the ground's). */
const planeOf = (g: WalkGrid, layer: number): Uint8Array => (layer ? g.floors![layer - 1] : g.pass);
/** The nodes a walker reaches from `from` (a node: `layer * rows * cols + cell`) by steps in its layer, the floors' steps to the ground and the links, entering only the nodes `ok` accepts. */
const reach = (g: WalkGrid, from: number, ok: (node: number) => boolean = () => true): Set<number> => {
  const N = g.rows * g.cols;
  const edges = new Map<number, number[]>();
  const join = (a: number, b: number): void => {
    (edges.get(a) ?? edges.set(a, []).get(a)!).push(b);
    (edges.get(b) ?? edges.set(b, []).get(b)!).push(a);
  };
  for (const l of g.links) join(l.a, l.b);
  for (const { node, mask } of g.steps ?? []) {
    const cell = node % N;
    const r = Math.floor(cell / g.cols);
    STEP_DIRS.forEach(([dr, dc], d) => {
      if (mask & (1 << d)) join(node, (r + dr) * g.cols + (cell - r * g.cols) + dc);
    });
  }
  const seen = new Set<number>([from]);
  const stack = [from];
  while (stack.length) {
    const k = stack.pop()!;
    const layer = Math.floor(k / N);
    const plane = planeOf(g, layer);
    const kp = k - layer * N;
    const r = Math.floor(kp / g.cols);
    const c = kp - r * g.cols;
    const go = (nk: number): void => {
      if (!seen.has(nk) && ok(nk)) {
        seen.add(nk);
        stack.push(nk);
      }
    };
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        if ((!dr && !dc) || rr < 0 || cc < 0 || rr >= g.rows || cc >= g.cols || !bit(plane, rr * g.cols + cc)) continue;
        if (dr && dc && (!passAny(g, r * g.cols + cc) || !passAny(g, rr * g.cols + c))) continue;
        go(layer * N + rr * g.cols + cc);
      }
    }
    for (const nk of edges.get(k) ?? []) go(nk);
  }
  return seen;
};

describe('the grids file', () => {
  it('is the world’s zones: one grid for each zone with a picture, covering its box', () => {
    const ids = CONTENT.zones.filter((z) => z.extent).map((z) => z.id).sort();
    expect(Object.keys(GRIDS).sort()).toEqual(ids);
    expect(ids.length).toBe(39);
    // (The covering, the planes and the links are the content validator's: assertContent ran on this content.)
    expect(validateContent(CONTENT)).toEqual([]);
  });

  it('is a gzip of the layout parseWalkGrids reads, and the layout round-trips', () => {
    const raw = new Uint8Array(gunzipSync(readFileSync('src/assets/walk-grids.bin.gz')));
    // Compared as buffers: a deep `toEqual` over 8 MB of bytes took 25 s on a CI runner and timed out.
    expect(Buffer.from(encodeWalkGrids(parseWalkGrids(raw))).equals(Buffer.from(raw))).toBe(true);
    const small: WalkGrids = { 'zone:1': { rows: 3, cols: 5, x0: 100.5, y0: -20, pass: packPlane(Uint8Array.from({ length: 15 }, (_, i) => (i % 3 ? 1 : 0))), water: packPlane(new Uint8Array(15)), links: [{ a: 1, b: 2, ms: 1234, kind: 'lift' }] } };
    expect(parseWalkGrids(encodeWalkGrids(small))).toEqual(small);
    expect(() => parseWalkGrids(new Uint8Array(12))).toThrow(/bad magic/);
  });

  it('the validator names a zone with no grid, a grid with no zone, a link to a blocked cell', () => {
    const missing: Content = { ...CONTENT, walkGrids: { ...GRIDS } };
    delete missing.walkGrids!['zone:12'];
    expect(validateContent(missing)).toEqual(['walkGrids.zone:12: the zone has a picture and no walk grid']);
    expect(validateContent({ ...CONTENT, walkGrids: { ...GRIDS, 'zone:nope': GRIDS['zone:12'] } })).toEqual(['walkGrids.zone:nope: no such zone']);
    const g = GRIDS['zone:12'];
    const blocked = (): number => {
      for (let k = 0; ; k++) if (!bit(g.pass, k)) return k;
    };
    const bad = { ...GRIDS, 'zone:12': { ...g, links: [{ a: blocked(), b: 0, ms: 1, kind: 'hand' as const }] } };
    expect(validateContent({ ...CONTENT, walkGrids: bad })[0]).toMatch(/^walkGrids\.zone:12\.links\[0\]/);
  });

  it('a world with no grids walks the straight line: no route, the content decides', () => {
    const { walkGrids: _g, ...rest } = CONTENT;
    expect(validateContent(rest as Content)).toEqual([]);
    expect(routeBetween({ content: rest, player: { zone: 'zone:12' } } as unknown as Game, [-9463, 16], [-9455, -1385])).toBeNull();
  });
});

describe('the paths', () => {
  it('Goldshire to the Eastvale Logging Camp is between 1.0 and 1.2 times the straight line, over land', () => {
    const a: Pt = [-9463, 16];
    const b: Pt = [-9455, -1385];
    const r = routeBetween(fake('zone:12'), a, b)!;
    const ratio = r.yd / straight(a, b);
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThanOrEqual(1.2);
    expect(r.waterYd).toBe(0);
    expect(r.pts[0]).toEqual(a);
    expect(r.pts[r.pts.length - 1]).toEqual(b);
  });

  it('Freewind Post is reached over the zone’s rope bridges (their floors are on the grid) or by its lift, either way, never swimming', () => {
    const post: Pt = [-5407, -2420];
    const low: Pt = [-4491, -778];
    for (const [a, b] of [[low, post], [post, low]] as const) {
      const r = routeBetween(fake('zone:400'), a, b)!;
      expect(r.waterYd).toBe(0);
      expect(r.yd).toBeLessThan(straight(a, b) * 3);
      expect(routeMs(r, 1)).toBeCloseTo((r.landYd / RUN) * 1000 + r.rideMs, 6);
    }
  });

  it('the lifts of the dump are links again (#321): the Great Lift and Freewind Post’s carry the hero between the canyon floor and the mesa, in the client’s own time (#490)', () => {
    const g = GRIDS['zone:400'];
    expect(g.links.filter((l) => l.kind === 'lift')).toHaveLength(2);
    // The Great Lift: its foot (-4671, -1850) to the top (-4617, -1852) is 38 yards and one ride, against 1.6 km round by the path.
    const great = routeBetween(fake('zone:400'), [-4671, -1850], [-4617, -1852])!;
    expect(great.segs.filter((s) => s.kind === 'ride')).toHaveLength(1);
    expect(great.yd).toBeLessThan(60);
    // The ride is the move of its cycle in the client's TransportAnimation (10 s), not the 130 yards at run speed (18.7 s).
    expect(great.rideMs).toBeGreaterThanOrEqual(10_000);
    expect(great.rideMs).toBeLessThan(10_100);
    // Freewind Post: the foot of its lift (-5382, -2489) to the village (-5455, -2443).
    const post = routeBetween(fake('zone:400'), [-5382, -2489], [-5455, -2443])!;
    expect(post.segs.filter((s) => s.kind === 'ride')).toHaveLength(1);
    expect(post.yd).toBeLessThan(60);
    // The canyon floor road under the rope bridges is walked, not climbed: the feet of the two lifts are joined by land with no ride.
    const floor = routeBetween(fake('zone:400'), [-5382, -2489], [-4671, -1850])!;
    expect(floor.segs.filter((s) => s.kind === 'ride')).toHaveLength(0);
  });

  it('the ride of a lift is found on the layered grid (#321): rideOf reads a link’s ends as cells, whatever their layer, and tells up from down', () => {
    const g = GRIDS['zone:400'];
    const up = routeBetween(fake('zone:400'), [-4671, -1850], [-4617, -1852])!;
    const i = up.segs.findIndex((x) => x.kind === 'ride');
    expect(i).toBeGreaterThanOrEqual(0);
    const there = rideOf(g, up.pts[i], up.pts[i + 1])!;
    expect(there.lift).toBe(true);
    expect(there.down).toBe(false);
    const down = routeBetween(fake('zone:400'), [-4617, -1852], [-4671, -1850])!;
    const j = down.segs.findIndex((x) => x.kind === 'ride');
    expect(rideOf(g, down.pts[j], down.pts[j + 1])).toEqual({ lift: true, down: true });
  });

  it('Thunder Bluff is climbed by its lifts (#321): from Bloodhoof Village to the inn on the Middle Rise, one ride and no walking up the mesa', () => {
    const z = CONTENT.zones.find((q) => q.id === 'zone:215') as ZoneDef;
    const kauth = z.places!.inns!.find((i) => i.name === 'Innkeeper Kauth')!.at as Pt;
    const pala = z.places!.inns!.find((i) => i.name === 'Innkeeper Pala')!.at as Pt;
    for (const [a, b] of [[kauth, pala], [pala, kauth]] as const) {
      const r = routeBetween(fake('zone:215'), a, b)!;
      expect(r.segs.filter((s) => s.kind === 'ride')).toHaveLength(1);
      expect(r.rideMs).toBeGreaterThan(5000);
      expect(r.yd).toBeLessThan(straight(a, b) * 1.5);
    }
    expect(GRIDS['zone:215'].links.filter((l) => l.kind === 'lift')).toHaveLength(2);
  });

  it('a spot the terrain does not hold (Brill’s innkeeper, indoors) is reached by a short straight stub from the nearest land', () => {
    const g = GRIDS['zone:85'];
    const z = CONTENT.zones.find((q) => q.id === 'zone:85')!;
    const home = z.places!.inns![0].at as Pt;
    // (The Fargodeep Mine’s kobolds, a cave of Elwynn, stood here until the caves’ floors were put on the grid: they are on it now, #302.)
    const off = zonePlaces(z).filter((p) => {
      const [r0, c0] = cellAt(g, [p.x, p.y]);
      return !passAny(g, r0 * g.cols + c0);
    });
    expect(off.length).toBeGreaterThan(0);
    const stubs = off.map((p) => routeBetween(fake('zone:85'), home, [p.x, p.y])!).filter((r) => {
      const last = r.segs[r.segs.length - 1];
      return last.yd > 1 && last.yd <= CONFIG.zone.walk.path.snapYd;
    });
    expect(stubs.length).toBeGreaterThan(0);
    const r = stubs[0];
    const stub = r.segs[r.segs.length - 1];
    expect(stub.kind).toBe('land');
  });

  it('across Stonecairn Lake’s water it swims where that is quicker, and its time is its land yards on foot and its water yards at the swim speed', () => {
    const a: Pt = [-9248, -2456];
    const b: Pt = [-9248, -2540];
    const r = routeBetween(fake('zone:44'), a, b)!;
    expect(r.waterYd).toBeGreaterThan(40);
    expect(r.yd).toBeLessThan(straight(a, b) * 1.2);
    // Quicker than going round on land: the same crossing walked all over land would be at least the straight line at the run speed.
    expect(routeMs(r, 1)).toBeLessThan(((straight(a, b) * 2) / RUN) * 1000);
    expect(routeMs(r, 1)).toBeCloseTo((r.landYd / RUN) * 1000 + (r.waterYd / SWIM) * 1000, 6);
    // A mount shortens the land only: the swim is the swim's.
    expect(routeMs(r, 2)).toBeCloseTo((r.landYd / (RUN * 2)) * 1000 + (r.waterYd / SWIM) * 1000, 6);
    // Across the widest water it goes round when that is quicker: a lake of 700 yards is not swum.
    const wide = routeBetween(fake('zone:44'), [-9340, -1944], [-9340, -2673])!;
    expect(wide.waterYd).toBeLessThan(wide.landYd);
  });

  it('a ghost walks across the water as on the land (issue #302): no swum stretch, its time its yards at the run speed, never longer than the swimmer’s way', () => {
    const a: Pt = [-9248, -2456];
    const b: Pt = [-9248, -2540];
    const swimmer = routeBetween(fake('zone:44'), a, b)!;
    const ghost = routeBetween(fake('zone:44'), a, b, 'zone:44', true)!;
    expect(swimmer.waterYd).toBeGreaterThan(40);
    expect(ghost.waterYd).toBe(0);
    expect(ghost.segs.every((s) => s.kind === 'land')).toBe(true);
    expect(ghost.yd).toBeLessThanOrEqual(swimmer.yd + 1);
    expect(routeMs(ghost, 1)).toBeCloseTo((ghost.yd / RUN) * 1000, 6);
    expect(routeMs(ghost, 1)).toBeLessThan(routeMs(swimmer, 1));
    // The ghost's route is cached apart from the swimmer's: the same pair answers each its own.
    expect(routeBetween(fake('zone:44'), a, b)!.waterYd).toBe(swimmer.waterYd);
  });

  it('the hero’s place on a route follows it by time, and ends on its last point', () => {
    const r = routeBetween(fake('zone:44'), [-9248, -2456], [-9248, -2540])!;
    expect(routeAt(r, 0, 1)).toEqual(r.pts[0]);
    expect(routeAt(r, routeMs(r, 1) + 1000, 1)).toEqual(r.pts[r.pts.length - 1]);
    const mid = routeAt(r, routeMs(r, 1) / 2, 1);
    expect(mid).not.toEqual(r.pts[0]);
    // Every point of the route is a whole yard.
    for (const p of r.pts) expect(p).toEqual([Math.round(p[0]), Math.round(p[1])]);
  });

  /** Pairs of places across the zones: the first inn to the quest spots (every 40th), a spread through each zone. */
  const pairs = (): Array<{ zone: string; a: Pt; b: Pt }> => {
    const out: Array<{ zone: string; a: Pt; b: Pt }> = [];
    for (const id of ['zone:12', 'zone:40', 'zone:400', 'zone:1', 'zone:44', 'zone:141']) {
      const z = CONTENT.zones.find((q) => q.id === id)!;
      const spots = zonePlaces(z).filter((p) => p.kind === 'quest');
      const home = (z.places!.inns?.[0] ?? z.places!.flights![0]).at as Pt;
      for (let i = 0; i < spots.length; i += 12) out.push({ zone: id, a: home, b: [spots[i].x, spots[i].y] }, { zone: id, a: [spots[i].x, spots[i].y], b: [spots[(i + 7) % spots.length].x, spots[(i + 7) % spots.length].y] });
    }
    return out;
  };
  const hashOf = (list: Array<{ zone: string; a: Pt; b: Pt }>, g: Game): string => {
    const h = createHash('sha256');
    for (const p of list) {
      const r = routeBetween(g, p.a, p.b, p.zone);
      h.update(`${p.zone}|${p.a}|${p.b}|${r ? JSON.stringify([r.pts, r.segs]) : 'none'}\n`);
    }
    return h.digest('hex');
  };

  it('is the same path whatever the order of the calls, and cached or not', () => {
    const list = pairs();
    expect(list.length).toBeGreaterThan(100);
    const forward = hashOf(list, fake('zone:12'));
    // The other order, on a game with an empty cache; each path sorted back to the same list.
    const g = fake('zone:12');
    const back = new Map<string, string>();
    for (const p of [...list].reverse()) back.set(`${p.zone}|${p.a}|${p.b}`, JSON.stringify(routeBetween(g, p.a, p.b, p.zone)));
    const h = createHash('sha256');
    for (const p of list) h.update(`${p.zone}|${p.a}|${p.b}|${back.get(`${p.zone}|${p.a}|${p.b}`) === 'null' ? 'none' : (() => { const r = JSON.parse(back.get(`${p.zone}|${p.a}|${p.b}`)!); return JSON.stringify([r.pts, r.segs]); })()}\n`);
    expect(h.digest('hex')).toBe(forward);
    // The second time over the same game is all cache: the same paths.
    expect(hashOf(list, g)).toBe(forward);
  });

  it('the cache is bounded, emptied when full, and never changes an answer', () => {
    const path = CONFIG.zone.walk.path as { cacheMax: number };
    const was = path.cacheMax;
    try {
      path.cacheMax = 3;
      const list = pairs().slice(0, 40).filter((p) => p.zone === 'zone:12');
      const small = hashOf(list, fake('zone:12'));
      path.cacheMax = was;
      expect(hashOf(list, fake('zone:12'))).toBe(small);
    } finally {
      path.cacheMax = was;
    }
  });

  it('never crosses a blocked cell: every stretch between two path cells runs over passable cells of one medium (the stubs at the ends apart)', () => {
    let segments = 0;
    const g0 = fake('zone:12');
    for (const p of pairs()) {
      const grid = GRIDS[p.zone];
      const r = routeBetween(g0, p.a, p.b, p.zone)!;
      // The stretches between the first and the last point of the path's cells: not the stub from the place to its cell, nor the one at the end, nor a lift's ride.
      for (let i = 1; i < r.segs.length - 1; i++) {
        if (r.segs[i].kind === 'ride') continue;
        const [r0, c0] = cellAt(grid, r.pts[i]);
        const [r1, c1] = cellAt(grid, r.pts[i + 1]);
        const wet = r.segs[i].kind === 'water';
        // The cells under Bresenham's line between the two (the same cells the search checked).
        const dr = Math.abs(r1 - r0);
        const dc = Math.abs(c1 - c0);
        const sr = r0 < r1 ? 1 : -1;
        const sc = c0 < c1 ? 1 : -1;
        let err = dc - dr;
        let rr = r0;
        let cc = c0;
        for (;;) {
          const k = rr * grid.cols + cc;
          expect(passAny(grid, k), `${p.zone} ${r.pts[i]}→${r.pts[i + 1]} at cell ${rr},${cc}`).toBe(true);
          // Water is swum only on a water stretch (a stretch from land into water counts as water).
          if (!wet && !(grid.floors ?? []).some((f) => bit(f, k))) expect(bit(grid.water, k)).toBe(0);
          if (rr === r1 && cc === c1) break;
          const e2 = 2 * err;
          if (e2 > -dr) {
            err -= dr;
            cc += sc;
          }
          if (e2 < dc) {
            err += dc;
            rr += sr;
          }
        }
        segments++;
      }
    }
    expect(segments).toBeGreaterThan(500);
  });
});

describe('every place the walks go to', () => {
  /** The nodes reachable from a node: the passable ones joined by a step, a floor's step or a link (a flood fill, in nodes). */
  const flood = (g: WalkGrid, from: number): number => reach(g, from).size;
  const passable = (g: WalkGrid): number => {
    let n = 0;
    for (let k = 0; k < g.rows * g.cols; k++) n += bit(g.pass, k) + (g.floors ?? []).reduce((m, f) => m + bit(f, k), 0);
    return n;
  };
  /** The yards to the nearest passable cell of a place, by rings. */
  const stub = (g: WalkGrid, p: Pt): number => {
    const [r, c] = cellAt(g, p);
    let best = Infinity;
    for (let R = 0; R < Math.max(g.rows, g.cols) && R * R * WALK_CELL * WALK_CELL <= best * best; R++) {
      for (let dr = -R; dr <= R; dr++) {
        for (let dc = -R; dc <= R; dc += Math.abs(dr) === R ? 1 : 2 * R || 1) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= g.rows || cc >= g.cols || !passAny(g, rr * g.cols + cc)) continue;
          best = Math.min(best, Math.sqrt(dr * dr + dc * dc) * WALK_CELL);
        }
      }
    }
    return best;
  };

  // (Every zone is flooded from its home: about 25 s alone on the owner’s PC, more on a loaded machine or a runner, over the default 20 s.)
  it('the land is one: from a zone’s flight master or inn, every passable cell is reached by steps and links', () => {
    for (const z of CONTENT.zones as ZoneDef[]) {
      const g = GRIDS[z.id];
      // (Alterac has no inn and no flight master: its graveyard is the home a hero there would take, homeSpot.)
      const home = (z.places?.flights?.[0] ?? z.places?.inns?.[0] ?? z.places?.graveyards?.[0])?.at as Pt | undefined;
      expect(home, z.name).toBeDefined();
      const [r, c] = cellAt(g, home!);
      let k = r * g.cols + c;
      if (!bit(g.pass, k)) {
        // (A service NPC may stand on a doorstep: its nearest passable cell.)
        let best = -1;
        for (let R = 1; R < 12 && best < 0; R++) for (let dr = -R; dr <= R; dr++) for (let dc = -R; dc <= R; dc++) if (best < 0 && r + dr >= 0 && c + dc >= 0 && r + dr < g.rows && c + dc < g.cols && bit(g.pass, (r + dr) * g.cols + c + dc)) best = (r + dr) * g.cols + c + dc;
        k = best;
      }
      // (A floor joined to its surface by a step across the corner of a cell that is not passable stays out of the sim's reach: a handful of nodes in the whole world, 2 in the Barrens.)
      const lost = passable(g) - flood(g, k);
      expect(lost, `${z.name}: the nodes the home does not reach`).toBeLessThanOrEqual(8);
    }
  }, 120_000);

  it('every quest spot, inn, flight master and vendor is on that land or within 25 yards of it, but the pinned exceptions that walk a longer stub', () => {
    let places = 0;
    const far: string[] = [];
    const kinds: Record<string, number> = {};
    for (const z of CONTENT.zones as ZoneDef[]) {
      const g = GRIDS[z.id];
      for (const p of zonePlaces(z)) {
        if (p.kind === 'mob' || p.kind === 'node') continue;
        places++;
        if (stub(g, [p.x, p.y]) > CONFIG.zone.walk.path.snapYd) {
          far.push(`${z.name}: ${p.what}`);
          kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
        }
      }
    }
    expect(places).toBeGreaterThan(14_000);
    // The ones the terrain does not hold, a cave or an upper floor far from any ground: the walk is a straight stub of the real distance (docs/content/walk-grids.md).
    expect(far.length, far.join('\n')).toBe(EXCEPTIONS);
  });
});

/**
 * The quest spots, inns, flight masters and vendors more than 25 yards from a passable cell, as the world and the grids stand (2026-12-09, after the caves, tunnels
 * and bridges were put on the grid, #302, and the models the islands' evidence named: 22 with the first decks, 50 before): 6 quest spots (an upper floor, the inside of a building whose floor is a hole in the terrain) and 7 services
 * (Brill's innkeepers and vendors, indoors).
 * 2026-12-09, #312: 9 once the M2 doodads' floors (the bridges' planks, the boardwalks, the stairs) were put on the grid too: Dun Morogh's two spots and Tirisfal's seven.
 * 2026-12-09, #318: 7 once Anvilmar's two spots stood on land (its placement is on the list of the places' proof): the Undercity's, below Tirisfal, stay (its floors are another level).
 * Each walks a straight stub of its real distance from the nearest land. A new import or grid that moves it moves this number on purpose.
 */
const EXCEPTIONS = 7;

describe('the places the data lets a walker reach (#317)', () => {
  const autos = (zone: string): number => GRIDS[zone].links.filter((l) => l.kind === 'auto').length;

  it('Durotar’s Shrine of the Dormant Flame is walked to over the secret path, with no automatic link: the client’s triangles hold a chain within 50 degrees that the cells’ average cut', () => {
    expect(autos('zone:14')).toBe(0);
    const r = routeBetween(fake('zone:14'), [1676, -4313], [-246, -4010])!;
    expect(r.segs.some((s) => s.kind === 'ride')).toBe(false);
    expect(r.waterYd).toBe(0);
    // The way is the path's, not the 12 yards of the old straight link: from the flight master it is a walk of 2,288 yards (2,129 with the link).
    expect(r.yd).toBeGreaterThan(2200);
  });

  it('the automatic links left are the places the data does not settle: a count pinned on purpose, each one a place for the owner (#317)', () => {
    const left = Object.keys(GRIDS).reduce((n, z) => n + autos(z), 0);
    expect(left).toBe(0);
  });

  it('Azshara’s two stand-in links are gone: Winterspring’s Hederine places, Rich Thorium Vein points and Orgrimmar’s Ogunaro Wolfrunner are no longer filed under Azshara (#317, 2026-12-14); a zone with an automatic link would have to be a place for the owner', () => {
    for (const z of Object.keys(GRIDS)) expect(autos(z), z).toBe(0);
  });

  it('Wetlands’ Foggy MacKreel keeps an authored link from the Thandol Span’s north end, not an automatic one: a mounted jump in Classic, the ride the real distance (#317, 2026-12-13)', () => {
    expect(autos('zone:11')).toBe(0);
    const hand = GRIDS['zone:11'].links.filter((l) => l.kind === 'hand');
    expect(hand).toHaveLength(1);
    expect(hand[0].ms).toBeGreaterThan(15_000);
    expect(hand[0].ms).toBeLessThan(25_000);
  });

  it('the two cliff nodes have no place in the world: Thousand Needles’ iron butte (-5622,-2317) and Badlands’ Purple Lotus (-6583,-3132), no automatic link left for them (#317, 2026-12-13)', () => {
    expect(autos('zone:400')).toBe(0);
    expect(autos('zone:3')).toBe(0);
    for (const [zone, x, y] of [['zone:400', -5622, -2317], ['zone:3', -6583, -3132]] as const) {
      const z = CONTENT.zones.find((q) => q.id === zone)!;
      expect(zonePlaces(z).some((p) => p.kind === 'node' && Math.hypot(p.x - x, p.y - y) <= 2), zone).toBe(false);
    }
  });

  it('Thousand Needles’ Roguefeather Den is walked to up its ramp from the canyon floor, with no automatic link at all: the one cell the average cut holds a chain of 43.7 degrees (#317)', () => {
    // The harpies stand in `md_warmcave_medium.wmo` (z 10 to 30), on a shelf the cave’s floors share with a ramp of ground that falls 28 yards in 62 to the canyon floor at (-5469, -1707); the client’s
    // own triangles join the ramp’s foot to the floor (the gentlest chain, 4 triangles, 43.7 degrees), the cell’s average (75) cut it. The cluster’s centres are on the plateau above.
    expect(autos('zone:400')).toBe(0);
    const z = CONTENT.zones.find((q) => q.id === 'zone:400')!;
    for (const f of z.places!.flights!) {
      for (const at of [[-5598, -1617], [-5514, -1607], [-5551, -1613]] as Pt[]) {
        const r = routeBetween(fake('zone:400'), f.at as Pt, at)!;
        expect(r.waterYd).toBe(0);
        // Over the canyon and up the ramp (1,100 to 1,600 yards from either flight master, a lift ride for Nyse’s), not the 3,900 yards with 2 rides of the old link.
        expect(r.yd).toBeLessThan(1700);
        expect(r.segs.filter((s) => s.kind === 'ride').length).toBeLessThanOrEqual(1);
      }
    }
  });

  /** The cells of a zone's grid on which `at` stands within a few cells, any layer: whether a spawn of the dump has ground under it. */
  const standsOn = (zone: string, at: Pt): boolean => {
    const g = GRIDS[zone];
    const [r0, c0] = cellAt(g, at);
    for (let r = r0 - 2; r <= r0 + 2; r++) for (let c = c0 - 2; c <= c0 + 2; c++) if (r >= 0 && c >= 0 && r < g.rows && c < g.cols && passAny(g, r * g.cols + c)) return true;
    return false;
  };
  const flightMaster = (zone: string): Pt => {
    const z = CONTENT.zones.find((q) => q.id === zone)!;
    return z.places!.flights![0].at as Pt;
  };

  it('a cluster’s centre that lies over its monsters is reached where they stand (#317): Silithus’s Hive’Regal Hive Lord is walked to in the hive, with no automatic link', () => {
    expect(autos('zone:1377')).toBe(0);
    // The two spawns of the dump (z -85 and -67) are in the hive, 100 yards apart; the centre of their cluster is on the hill above them.
    expect(standsOn('zone:1377', [-8130, 748])).toBe(true);
    const r = routeBetween(fake('zone:1377'), flightMaster('zone:1377'), [-8130, 748])!;
    expect(r.segs.some((s) => s.kind === 'ride')).toBe(false);
  });

  it('Eastern Plaguelands’ Invader’s Scourgestones spot is in the Plaguewood tunnel, reached with no automatic link: the Crypt Fiends and Horrors stand on its floor 80 yards under the hill', () => {
    expect(autos('zone:139')).toBe(0);
    expect(standsOn('zone:139', [2816, -2548])).toBe(true);
    const r = routeBetween(fake('zone:139'), flightMaster('zone:139'), [2816, -2548])!;
    expect(r.segs.some((s) => s.kind === 'ride')).toBe(false);
  });

  it('Mulgore’s Copper Vein cluster is a centre of 345 spawns on a knoll: the veins themselves, on the land and in the cave, are walked to with no automatic link', () => {
    expect(autos('zone:215')).toBe(0);
    for (const at of [[-2266, 325], [-2299, 386], [-2126, 342]] as Pt[]) expect(standsOn('zone:215', at)).toBe(true);
  });

  it('Stranglethorn’s Mosh’Ogg Ogre Mound is entered by its mouth, which lies beyond the zone’s box: the grid reaches it (reach.ts) and the Splinter Fist ogres are walked to with no automatic link', () => {
    const zone = CONTENT.zones.find((q) => q.id === 'zone:33')!;
    const g = GRIDS['zone:33'];
    // The box ends at x -11169; the mound’s mouth is at about (-11100, -90).
    expect(g.x0).toBeGreaterThan(zone.extent!.box[2] + 40);
    expect(autos('zone:33')).toBe(0);
    expect(standsOn('zone:33', [-11179, -113])).toBe(true);
    const r = routeBetween(fake('zone:33'), flightMaster('zone:33'), [-11179, -113])!;
    expect(r.segs.some((s) => s.kind === 'ride')).toBe(false);
  });
});

describe('Booty Bay is joined to the road by land (#318)', () => {
  /** The nodes a walk over dry land (land and floors, the water a wall) from `from` reaches, by steps and links. */
  const dryFlood = (g: WalkGrid, from: number): Set<number> => {
    const N = g.rows * g.cols;
    return reach(g, from, (node) => node >= N || bit(g.water, node) === 0);
  };
  const z = CONTENT.zones.find((q) => q.id === 'zone:33') as ZoneDef;
  const g = GRIDS['zone:33'];
  const cellOfAt = (p: number[]): number => {
    const [r, c] = cellAt(g, p as Pt);
    return r * g.cols + c;
  };

  it('the inn, both flight masters and the vendors stand on dry land the Grom’gol flight master reaches on foot, no water crossed', () => {
    const land = dryFlood(g, cellOfAt(z.places!.flights!.find((f) => f.name === 'Thysta')!.at));
    const town = [...z.places!.inns!, ...z.places!.flights!.filter((f) => f.name !== 'Thysta'), ...z.places!.vendors!.filter((v) => ['Kelsey Yance', 'Nixxrax Fillamug', 'Wigcik'].includes(v.name))];
    expect(town.map((p) => p.name).sort()).toEqual(['Gringer', 'Gyll', 'Innkeeper Skindle', 'Innkeeper Thulbek', 'Kelsey Yance', 'Nixxrax Fillamug', 'Wigcik'].sort());
    for (const p of town) expect([0, 1, 2, 3, 4].some((l) => land.has(l * g.rows * g.cols + cellOfAt(p.at))), p.name).toBe(true);
  });

  it('the walk from the inn to Grom’gol swims under 150 yards (466 before the town’s floors), and to the flight master next door none', () => {
    const inn = z.places!.inns!.find((i) => i.name === 'Innkeeper Skindle')!.at as Pt;
    const grom = z.places!.flights!.find((f) => f.name === 'Thysta')!.at as Pt;
    expect(routeBetween(fake('zone:33'), inn, grom)!.waterYd).toBeLessThan(150);
    const gringer = z.places!.flights!.find((f) => f.name === 'Gringer')!.at as Pt;
    expect(routeBetween(fake('zone:33'), inn, gringer)!.waterYd).toBe(0);
  });
});

describe('the ships\' docks are reached from the flight master (#329)', () => {
  /**
   * From the zone's flight master to the stop of each ship (`world.transports`), the yards the route swims. A pier over water is a floor over a swum cell, and the search used to
   * charge a step between the two at the land's price, so that a walker zigzagged between the deck and the water under it and the route counted every other cell as swum
   * (2026-12-09: Rut'theran 120, Theramore 66, Menethil 49, Auberdine 148). What is left is the last yards from a pier's end to the ship's stop on the water (10 to 14), and
   * the stretches the search swims because they are quicker by its own costs, not because the land is cut: Booty Bay's bay (110 yards swum, a walk of about 290 round the
   * walkways, 42 s against 37), and Auberdine's two ships, whose piers the town joins by the inn's upper floor (#331: 99 and 221 yards swum across the cove and the notch of
   * the pier's L, against a walk of 410 and 400 yards, `release/next/pier-ends/notes.md`). Ratchet's dock is ground since #331 (94 yards swum before, 18 now).
   * [transport entry, dock, flight master, ceiling in yards swum]
   */
  const DOCKS: Array<[number, number, string, number]> = [
    [20808, 0, 'Bragok', 20], // Ratchet (the Barrens since #329: it stood in Durotar's box; its dock is ground since #331)
    [20808, 1, 'Gringer', 115], // Booty Bay (the bay crossing is the search's own cost: a dry way of about 290 yards)
    [176231, 0, 'Shellei Brondir', 30], // Menethil, the Theramore boat
    [176231, 1, 'Baldruc', 30], // Theramore
    [176244, 0, 'Vesprystus', 45], // Rut'theran
    [176244, 1, 'Caylais Moonfeather', 105], // Auberdine
    [176310, 0, 'Shellei Brondir', 30], // Menethil, the Auberdine boat
    [176310, 1, 'Caylais Moonfeather', 225], // Auberdine's second pier
    [177233, 0, 'Fyldren Moonfeather', 30], // Feathermoon
    [177233, 1, 'Shyn', 30], // the Forgotten Coast
  ];
  for (const [entry, k, fm, ceiling] of DOCKS) {
    const t = CONTENT.transports!.find((q) => q.id === `transport:${entry}`)!;
    const d = t.docks[k];
    it(`${t.name}: ${d.name}'s stop is reached swimming at most ${ceiling} yards from ${fm}`, () => {
      const z = CONTENT.zones.find((q) => q.id === d.zone)!;
      const from = z.places!.flights!.find((f) => f.name === fm)!.at as Pt;
      const r = routeBetween(fake(z.id), from, d.at as Pt)!;
      expect(r.waterYd).toBeLessThanOrEqual(ceiling);
    });
  }
});

describe('the ships’ stops are reached on dry land (#331)', () => {
  /** The nodes a walk over dry land (land and floors, the water a wall) from `from` reaches, by steps and links. */
  const dryFlood = (g: WalkGrid, from: number): Set<number> => {
    const N = g.rows * g.cols;
    return reach(g, from, (node) => node >= N || bit(g.water, node) === 0);
  };
  const DRY: Array<[number, number, string]> = [
    [20808, 0, 'Bragok'], // Ratchet: its dock is ground (Wharfmaster Dizzywig's, the Barrens' quest 1492)
    [20808, 1, 'Gringer'], // Booty Bay: the walkways round the bay
    [176231, 0, 'Shellei Brondir'],
    [176231, 1, 'Baldruc'],
    [176244, 0, 'Vesprystus'],
    [176244, 1, 'Caylais Moonfeather'], // Auberdine: the pier meets the town on the inn's upper floor
    [176310, 0, 'Shellei Brondir'],
    [176310, 1, 'Caylais Moonfeather'],
    [177233, 0, 'Fyldren Moonfeather'],
    [177233, 1, 'Shyn'],
  ];
  for (const [entry, k, fm] of DRY) {
    const t = CONTENT.transports!.find((q) => q.id === `transport:${entry}`)!;
    const d = t.docks[k];
    it(`${t.name}: a walk from ${fm} that never swims gets within 15 yards of ${d.name}'s stop`, () => {
      const z = CONTENT.zones.find((q) => q.id === d.zone)!;
      const g = GRIDS[z.id];
      const N = g.rows * g.cols;
      const [fr, fc] = cellAt(g, z.places!.flights!.find((f) => f.name === fm)!.at as Pt);
      // The flight master stands on the layer a floor or the ground gives its cell (a town's floors, Booty Bay's): the flood starts from each of them.
      const flood = new Set<number>();
      for (let layer = 0; layer <= (g.floors?.length ?? 0); layer++) {
        const start = layer * N + fr * g.cols + fc;
        if (bit(planeOf(g, layer), fr * g.cols + fc) && !flood.has(start)) for (const n of dryFlood(g, start)) flood.add(n);
      }
      let best = Infinity;
      for (const node of flood) {
        const cell = node % N;
        const r = Math.floor(cell / g.cols);
        const c = cell - r * g.cols;
        best = Math.min(best, Math.hypot(g.x0 - (r + 0.5) * WALK_CELL - d.at[0], g.y0 - (c + 0.5) * WALK_CELL - d.at[1]));
      }
      expect(best).toBeLessThanOrEqual(15);
    });
  }

  it('Auberdine: the pier’s quest giver (Cerellean Whiteclaw, For Love Eternal) is walked to from the inn, no water crossed', () => {
    const z = CONTENT.zones.find((q) => q.id === 'zone:148')!;
    const inn = z.places!.inns!.find((i) => i.name === 'Innkeeper Shaussiy')!.at as Pt;
    const q = z.quests!.find((x) => x.name === 'For Love Eternal')!;
    const at = (q.at!.giver as unknown as Array<{ at: number[][] }>)[0].at[0];
    expect(routeBetween(fake('zone:148'), inn, [at[0], at[1]] as Pt)!.waterYd).toBe(0);
  });

  it('Ratchet: Wharfmaster Dizzywig (quest 1492’s ender, on the dock) is walked to from the flight master swimming at most 10 yards', () => {
    const z = CONTENT.zones.find((q) => q.id === 'zone:17')!;
    const from = z.places!.flights!.find((f) => f.name === 'Bragok')!.at as Pt;
    expect(routeBetween(fake('zone:17'), from, [-986, -3797])!.waterYd).toBeLessThanOrEqual(10);
  });
});

describe('a leg of the outing', () => {
  const hero = (seed: number): Game => {
    const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' }), zone: 'zone:12', level: 8 } });
    g.settings.invitePolicy = 'none';
    return g;
  };

  it('carries its path: the length is the route’s, the time its land and water, and the hero walks along it', () => {
    const g = hero(3);
    for (let t = 0; g.zone.phase !== 'wait'; t += CONFIG.tickMs) g.step();
    g.zone.track[g.zone.outing] = { kind: 'fight' } as (typeof g.zone.track)[number];
    g.zone.leg = null;
    const leg = ensureLeg(g);
    expect(leg.route).toBeDefined();
    expect(leg.yd).toBe(leg.route!.yd);
    expect(leg.yd).toBeGreaterThanOrEqual(straight(leg.from, leg.to) - 1);
    expect(legMs(leg, 1)).toBeCloseTo(routeMs(leg.route!, 1), 6);
    expect(stepWaitMs(g)).toBeCloseTo(routeMs(leg.route!, 1), 6);
    expect(heroNow(g)).toEqual(leg.from);
    g.zone.t = stepWaitMs(g) / 2;
    expect(legProgress(g)).toBeCloseTo(0.5, 2);
    expect(heroNow(g)).toEqual(routeAt(leg.route!, g.zone.t, 1));
    finishLeg(g);
    expect(heroAt(g)).toEqual(leg.to);
  });
});

describe('the paths go around the camps that out-level the hero (#499, step 6; every camp since #514, below)', () => {
  const grid = GRIDS['zone:12'];
  const zd = CONTENT.zones.find((z) => z.id === 'zone:12')!;
  const standable = (p: Pt): boolean => {
    const [r, c] = cellAt(grid, p);
    return r >= 0 && c >= 0 && r < grid.rows && c < grid.cols && !!bit(grid.pass, r * grid.cols + c) && !bit(grid.water, r * grid.cols + c);
  };
  // A camp with open ground 150 yards each side of it along the x axis: the straight line between the two ends runs through it.
  const found = zonePoints(zd).map((p) => ({ p, a: [p.at[0] - 150, p.at[1]] as Pt, b: [p.at[0] + 150, p.at[1]] as Pt })).find(({ p, a, b }) => {
    if (!standable(a) || !standable(b) || !standable(p.at)) return false;
    const mid = (p.mob.level[0] + p.mob.level[1]) / 2;
    return mid >= 3 && mid <= 40;
  })!;
  const lvl = (mid: number): Game => ({ content: CONTENT, player: { zone: 'zone:12', level: mid } }) as unknown as Game;
  const mid = Math.round((found.p.mob.level[0] + found.p.mob.level[1]) / 2);

  it('bends around a camp 5 levels above him, further and longer than the way of a hero 10 levels over it', () => {
    const wary = routeBetween(lvl(mid - 5), found.a, found.b)!;
    const bold = routeBetween(lvl(mid + 10), found.a, found.b)!;
    expect(wary.yd).toBeGreaterThan(bold.yd);
    // The danger is a cost on the path: the real yards are reported, and the way keeps clear of the camp's aggro range.
    const range = aggroYd(found.p.mob, mid - 5);
    const near = (r: ReturnType<typeof routeBetween>): number => Math.min(...r!.pts.map((q) => straight(q, found.p.at)));
    expect(near(wary)).toBeGreaterThan(near(bold));
    expect(near(wary)).toBeGreaterThan(Math.min(range, 150) * 0.5);
  });
});

describe('every camp that attacks him on sight is skirted, by the range it pulls from (#514)', () => {
  const C = WALK_CELL;
  const SIZE = 61;
  const X0 = 1000;
  const at = (r: number, c: number): Pt => [Math.round(X0 - (r + 0.5) * C), Math.round(X0 - (c + 0.5) * C)];
  const camp = at(30, 30);
  /** A zone of SIZE x SIZE cells, `open` the cells that can be stood on, with one monster of level `mobLevel` standing at the middle. */
  const world = (open: (r: number, c: number) => boolean, mobLevel: number, aggro?: 'horde'): Content => {
    const cells = new Uint8Array(SIZE * SIZE);
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) cells[r * SIZE + c] = open(r, c) ? 1 : 0;
    const grid: WalkGrid = { rows: SIZE, cols: SIZE, x0: X0, y0: X0, pass: packPlane(cells), water: packPlane(new Uint8Array(SIZE * SIZE)), links: [] };
    const mob = { id: 'm', name: 'Camp', level: [mobLevel, mobLevel], detect: 18, ...(aggro ? { aggro } : {}) };
    const zone = { id: 'zone:camp', name: 'Camp', mobs: [mob], spawns: { mobs: [[0, 1, 1, 60, 60, camp[0], camp[1]]], sets: [] } } as unknown as ZoneDef;
    return { ...CONTENT, zones: [zone], walkGrids: { 'zone:camp': grid } };
  };
  const heroAt = (content: Content, level: number): Game => ({ content, player: { zone: 'zone:camp', level } }) as unknown as Game;
  const west = at(30, 4);
  const east = at(30, 56);
  /** How near the way comes to the camp (its segments, not only its points: a straight way has two). */
  const near = (r: ReturnType<typeof routeBetween>): number => Math.min(...r!.pts.slice(1).map((q, i) => toSegment(camp, r!.pts[i], q).d));
  const open = (): Content => world(() => true, 20);

  it('goes around a camp of his own level, and a monster is no less a camp for being under him', () => {
    const own = routeBetween(heroAt(open(), 20), west, east)!;
    expect(near(own)).toBeGreaterThanOrEqual(aggroYd({ level: [20, 20], detect: 18 }, 20));
    expect(own.yd).toBeGreaterThan(straight(west, east));
    const under = routeBetween(heroAt(open(), 30), west, east)!;
    expect(near(under)).toBeGreaterThanOrEqual(aggroYd({ level: [20, 20], detect: 18 }, 30));
  });

  it('the circle a lower monster is skirted by is the smaller one its range makes: a yard less for each level under him, 5 yards at the least', () => {
    const near20 = near(routeBetween(heroAt(open(), 20), west, east)!);
    const near30 = near(routeBetween(heroAt(open(), 30), west, east)!);
    const near60 = near(routeBetween(heroAt(open(), 60), west, east)!);
    expect(aggroYd({ level: [20, 20], detect: 18 }, 30)).toBe(8);
    expect(aggroYd({ level: [20, 20], detect: 18 }, 60)).toBe(5);
    expect(near30).toBeLessThan(near20);
    // (A cell of slack: the way hugs the cells the cost marks, 3 yards between a range of 8 and one of 5.)
    expect(near60).toBeLessThanOrEqual(near30 + C);
    // (The way never comes inside the range the cost is laid over, and does not go wider than it either: a cell wide each side.)
    for (const [level, n] of [[20, near20], [30, near30], [60, near60]] as const) expect(n).toBeLessThan(aggroYd({ level: [20, 20], detect: 18 }, level) + 3 * C);
  });

  it('goes through it when there is no way round: the way is a corridor, and he is not turned back', () => {
    const corridor = world((r) => r === 30, 20);
    const way = routeBetween(heroAt(corridor, 20), west, east)!;
    expect(way).toBeTruthy();
    expect(near(way)).toBeLessThan(C);
    expect(way.pts[way.pts.length - 1]).toEqual(east);
  });

  it('reaches a camp he is sent to: a place inside the range is still the way’s end', () => {
    const way = routeBetween(heroAt(open(), 20), west, camp)!;
    expect(way.pts[way.pts.length - 1]).toEqual(camp);
    expect(way.yd).toBeGreaterThan(0);
  });

  it('does not skirt a monster that does not attack him on sight: the straight way, the other side’s enemy is not his', () => {
    const horde = routeBetween(heroAt(world(() => true, 20, 'horde'), 20), west, east)!;
    expect(near(horde)).toBeLessThan(C);
  });
});
