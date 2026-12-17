import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bit, WALK_CELL } from '../../src/content/walk-grids.ts';
import { routeBetween } from '../../src/sim/zone/path.ts';
import type { Game } from '../../src/sim/game.ts';
import { buildZone, SLOPE_LIMIT, type Place } from '../../tools/walk-grids/build.ts';
import { crossing, WALK_TRI_DEG } from '../../tools/walk-grids/ramps.ts';
import { addLevel, BLOCKED, LAND, WATER, type Terrain } from '../../tools/walk-grids/terrain.ts';
import { isGroundDoodad } from '../../tools/walk-grids/doodads.ts';
import { GROUND_PLACEMENTS, isDeck, isDeckPlacement, rasterize, toWorld, WORLD_HALF, type Placement } from '../../tools/walk-grids/wmos.ts';
import { groundPlacements, NOT_GROUND, STUB_YARDS, withHandEntries, type TownPlace } from '../../tools/walk-grids/towns.ts';

/*
 * The walk grids' tool (issue #302, docs/content/walk-grids.md): what it makes of a terrain, on small synthetic ones (the real terrain is local, a gitignored
 * export): the fatigue water blocked, a deck's floor put on a river, an island the slope limit cut joined by one straight link, or by a hand link.
 */

const ROWS = 30;
const COLS = 80;

/** A flat land of ROWS x COLS cells with its north-west corner at the world's (0, 0); a cell's centre is (-(r + .5) * CELL, -(c + .5) * CELL). */
function flat(): Terrain {
  const n = ROWS * COLS;
  return { rows: ROWS, cols: COLS, x0: 0, y0: 0, cls: new Uint8Array(n).fill(LAND), fatigue: new Uint8Array(n), deck: new Uint8Array(n), slope: new Float32Array(n), area: new Uint16Array(n), triMax: new Float32Array(n), triMin: new Float32Array(n), ramp: new Uint8Array(n), height: new Float32Array(n), surface: new Float32Array(n), levels: new Map(), tiles: 1, missing: 0 };
}
/** A floor over a cell at a height (default: the ground's, 0). */
const stamp = (t: Terrain, r: number, c: number, h = 0): void => {
  t.deck[at(t, r, c)] = 1;
  addLevel(t.levels, at(t, r, c), h);
};
const centre = (r: number, c: number): [number, number] => [-(r + 0.5) * WALK_CELL, -(c + 0.5) * WALK_CELL];
const place = (r: number, c: number, what: string): Place => ({ x: centre(r, c)[0], y: centre(r, c)[1], kind: 'quest', what });
const at = (t: Terrain, r: number, c: number): number => r * t.cols + c;
/** The places: three on the left land and one on the right one, so that the left is the main land. */
const places = (): Place[] => [place(5, 5, 'a'), place(10, 8, 'b'), place(20, 6, 'c'), place(15, 70, 'island')];

describe('the grid tool', () => {
  it('a wall the slope limit cuts (or a hole) leaves an island that holds a place: one straight link, listing its places, and the slope limit is 60 everywhere', () => {
    expect(SLOPE_LIMIT).toBe(60);
    for (const wall of ['slope', 'hole']) {
      const t = flat();
      for (let r = 0; r < ROWS; r++) for (let c = 40; c < 43; c++) {
        if (wall === 'slope') t.slope[at(t, r, c)] = SLOPE_LIMIT + 5;
        else t.cls[at(t, r, c)] = BLOCKED;
      }
      const { grid, report } = buildZone('zone:test', t, places(), [], [], SLOPE_LIMIT);
      expect(report.islands).toHaveLength(1);
      expect(report.islands[0].spots.map((p) => p.what)).toEqual(['island']);
      expect(grid.links.map((l) => l.kind)).toEqual(['auto']);
      expect(bit(grid.pass, at(t, 3, 41))).toBe(0);
    }
  });

  it('a hand link of links.json joins the island in place of the automatic link: its own ride, no automatic link', () => {
    const t = flat();
    for (let r = 0; r < ROWS; r++) for (let c = 40; c < 43; c++) t.cls[at(t, r, c)] = BLOCKED;
    const [ax, ay] = centre(10, 38);
    const [bx, by] = centre(10, 44);
    const { grid, report } = buildZone('zone:test', t, places(), [], [{ from: [ax, ay], to: [bx, by], ms: 0, why: 'a test portal' }], SLOPE_LIMIT);
    expect(report.islands).toHaveLength(0);
    expect(grid.links.map((l) => [l.kind, l.ms])).toEqual([['hand', 0]]);
  });

  it('a deck puts a floor over a river or a hill: passable and walked, not swum, and it joins what it joins', () => {
    const t = flat();
    for (let r = 0; r < ROWS; r++) for (let c = 40; c < 60; c++) t.cls[at(t, r, c)] = WATER;
    // The water is a river across the zone; a bridge of three cells wide over it, in the middle.
    const water = buildZone('zone:test', t, places(), [], [], SLOPE_LIMIT);
    expect(water.report.islands).toHaveLength(0);
    expect(bit(water.grid.water, at(t, 12, 50))).toBe(1);
    for (let r = 11; r < 14; r++) for (let c = 38; c < 62; c++) stamp(t, r, c);
    const decked = buildZone('zone:test', t, places(), [], [], SLOPE_LIMIT);
    expect(bit(decked.grid.pass, at(t, 12, 50))).toBe(1);
    expect(bit(decked.grid.water, at(t, 12, 50))).toBe(0);
    expect(bit(decked.grid.water, at(t, 20, 50))).toBe(1);
  });

  it('the water where the fatigue bar runs is blocked, the water along the coast is swum', () => {
    const t = flat();
    for (let r = 0; r < ROWS; r++) for (let c = 40; c < 60; c++) {
      t.cls[at(t, r, c)] = WATER;
      if (c >= 50) t.fatigue[at(t, r, c)] = 1;
    }
    const { grid } = buildZone('zone:test', t, places(), [], [], SLOPE_LIMIT);
    expect(bit(grid.pass, at(t, 12, 45))).toBe(1);
    expect(bit(grid.water, at(t, 12, 45))).toBe(1);
    expect(bit(grid.pass, at(t, 12, 55))).toBe(0);
  });
});

describe('the ramps narrower than a cell (#317)', () => {
  /** A wall of three columns the average cuts, whose triangles hold a strip of one row at `deg` (the other triangles 80 degrees). */
  function walled(deg: number): { t: Terrain; tri: Float32Array } {
    const t = flat();
    const tri = new Float32Array(ROWS * COLS * 4).fill(80);
    for (let r = 0; r < ROWS; r++) for (let c = 40; c < 43; c++) t.slope[at(t, r, c)] = SLOPE_LIMIT + 5;
    // Land cells outside the wall: every triangle is walkable. The strip: the right and left triangles of row 10 (edges 1 and 3), a chain across the cell's centre.
    for (let k = 0; k < ROWS * COLS; k++) if (t.slope[k] === 0) tri.fill(10, k * 4, k * 4 + 4);
    for (let c = 40; c < 43; c++) for (const e of [1, 3]) tri[at(t, 10, c) * 4 + e] = deg;
    // The chain crosses the cell through its centre: the triangles on edges 3, 0 and 1 are joined, so the left, top and right ones are walkable.
    for (let c = 40; c < 43; c++) tri[at(t, 10, c) * 4 + 0] = deg;
    return { t, tri };
  }

  it('the gentlest chain of triangles within the client\'s 50 degrees opens the cells the average cut: the island is no island, no automatic link', () => {
    const { t, tri } = walled(WALK_TRI_DEG - 2);
    const [fx, fy] = centre(10, 45);
    const [tx, ty] = centre(10, 38);
    const c = crossing(t, tri, [fx, fy], [tx, ty], SLOPE_LIMIT)!;
    expect(c.max).toBeLessThanOrEqual(WALK_TRI_DEG);
    expect(c.cells.length).toBe(3);
    const { grid, report } = buildZone('zone:test', t, places(), [], [], SLOPE_LIMIT, () => tri);
    expect(report.islands).toHaveLength(0);
    expect(report.ramps).toBe(3);
    expect(grid.links).toHaveLength(0);
    expect(bit(grid.pass, at(t, 10, 41))).toBe(1);
    expect(bit(grid.pass, at(t, 3, 41))).toBe(0);
  });

  it('a cliff (no chain within 50 degrees) stays what it was: an island and its automatic link, no cell opened', () => {
    const { t, tri } = walled(WALK_TRI_DEG + 15);
    const { grid, report } = buildZone('zone:test', t, places(), [], [], SLOPE_LIMIT, () => tri);
    expect(report.islands).toHaveLength(1);
    expect(report.ramps).toBeUndefined();
    expect(grid.links.map((l) => l.kind)).toEqual(['auto']);
    expect(bit(grid.pass, at(t, 10, 41))).toBe(0);
  });
});

describe('the dry land the road does not reach (#318)', () => {
  /** A bay across the zone (water, 10 cells wide); the left shore holds the road, the right one a town. */
  const bay = (): Terrain => {
    const t = flat();
    for (let r = 0; r < ROWS; r++) for (let c = 30; c < 40; c++) t.cls[at(t, r, c)] = WATER;
    return t;
  };
  const town = (): Place[] => [place(5, 5, 'a'), place(10, 8, 'b'), place(20, 6, 'c'), place(10, 60, 'inn'), place(12, 62, 'vendor'), place(15, 31, 'on the water')];

  it('a place the road reaches only by water is a pocket of dry land in the report, not an island (the water is passable), and a place in the water is counted wet', () => {
    const { report } = buildZone('zone:test', bay(), town(), [], [], SLOPE_LIMIT);
    expect(report.islands).toHaveLength(0);
    expect(report.landPockets).toHaveLength(1);
    expect(report.landPockets[0].places).toBe(2);
    expect(report.landPockets[0].spots.map((p) => p.what).sort()).toEqual(['inn', 'vendor']);
    expect(report.landPockets[0].cells).toBe(ROWS * 40);
    expect(report.places.wet).toBe(1);
  });

  it('a floor over the bay joins the shores by land: no pocket, nobody wet but the place left on the water', () => {
    const t = bay();
    for (let r = 9; r < 12; r++) for (let c = 28; c < 42; c++) stamp(t, r, c);
    const { report, grid } = buildZone('zone:test', t, town(), [], [], SLOPE_LIMIT);
    expect(report.landPockets).toHaveLength(0);
    expect(bit(grid.water, at(t, 10, 35))).toBe(0);
    expect(report.places.wet).toBe(1);
  });
});

describe('the placements the places prove are ground (#318)', () => {
  const row = (over: Partial<TownPlace>): TownPlace => ({ zone: 'zone:1', zoneName: 'Z', kind: 'inns', what: 'Skindle', x: 1, y: 2, state: 'water', dist: 45, pocketCells: 0, wmos: [], z: [15], floors: [{ file: 'world/wmo/azeroth/buildings/town/town.wmo', uid: 7, dz: 0.1 }], ...over });

  it('a place on water, or on a pocket of dry land, or blocked and farther than a stub, proves the placement whose floor it stands on; a short stub does not', () => {
    expect(Object.keys(groundPlacements([row({})]))).toEqual(['7']);
    expect(Object.keys(groundPlacements([row({ state: 'pocket' })]))).toEqual(['7']);
    expect(Object.keys(groundPlacements([row({ state: 'blocked', dist: STUB_YARDS + 1 })]))).toEqual(['7']);
    expect(groundPlacements([row({ state: 'blocked', dist: STUB_YARDS })])).toEqual({});
    expect(groundPlacements([row({ floors: [] })])).toEqual({});
  });

  it('one placement, not every copy of its model; a deck by name, the Undercity and Orgrimmar are left out', () => {
    const out = groundPlacements([row({}), row({ what: 'Other', floors: [{ file: 'world/wmo/azeroth/collidable doodads/redridge/redridgedocks01/redridgedocks01.wmo', uid: 8, dz: 0 }] }), row({ floors: [{ file: 'world/wmo/lorderon/undercity/undercity.wmo', uid: 9, dz: 0 }] }), row({ floors: [{ file: 'world/wmo/kalimdor/ogrimmar/ogrimmar.wmo', uid: 10, dz: 0 }] })]);
    expect(Object.keys(out)).toEqual(['7']);
    expect(out['7'].why).toContain('Skindle');
    expect(NOT_GROUND.map((n) => n.part)).toEqual(['undercity', 'ogrimmar']);
  });

  it('the committed list: each entry names its model and its evidence, and only its own placement is stamped', () => {
    const ids = Object.keys(GROUND_PLACEMENTS);
    expect(ids.length).toBeGreaterThan(10);
    for (const [uid, e] of Object.entries(GROUND_PLACEMENTS)) {
      expect(e.file, uid).toMatch(/^world\/wmo\/.+\.wmo$/);
      expect(e.why.length, uid).toBeGreaterThan(40);
      expect(isDeckPlacement({ file: e.file, uid: Number(uid), position: [0, 0, 0], rotation: [0, 0, 0], scale: 1024 }), uid).toBe(true);
      expect(isDeckPlacement({ file: e.file, uid: -1, position: [0, 0, 0], rotation: [0, 0, 0], scale: 1024 }) && !isDeck(e.file), uid).toBe(false);
    }
    // Booty Bay's own placement (uid 118213) is on the list: the town the inn stands in.
    expect(GROUND_PLACEMENTS['118213'].file).toBe('world/wmo/azeroth/buildings/stranglethorn_bootybay/bootybay.wmo');
  });

  it('two entries are by hand (#331), each with a fact of the client or the dump: Auberdine’s inn, where the pier meets the town, and Ratchet’s dock', () => {
    const hand = Object.entries(GROUND_PLACEMENTS).filter(([, e]) => e.hand);
    expect(hand.map(([uid, e]) => [uid, e.file])).toEqual([
      ['292313', 'world/wmo/kalimdor/buildings/nightelfinn/dsnightelfinn.wmo'],
      ['451823', 'world/wmo/azeroth/buildings/stranglethorn_bootybay/ratchet_dock.wmo'],
    ]);
    expect(GROUND_PLACEMENTS['292313'].why).toContain('Cerellean Whiteclaw');
    expect(GROUND_PLACEMENTS['451823'].why).toContain('Dizzywig');
  });

  it('`towns --write` keeps the entries written by hand and drops a generated one the rows no longer prove', () => {
    const existing = { '5': { file: 'b.wmo', why: 'generated, stale' }, '3': { file: 'a.wmo', why: 'by hand', hand: true } };
    const rows = { '7': { file: 'a.wmo', why: 'proved' } };
    expect(Object.entries(withHandEntries(rows, existing)).map(([k, e]) => [k, e.file])).toEqual([['3', 'a.wmo'], ['7', 'a.wmo']]);
  });
});

describe('the decks of the client’s WMOs', () => {
  it('are the bridges, docks and caves, not the buildings', () => {
    for (const f of ['world/wmo/azeroth/collidable doodads/elwynn/widebridge/elwynnwidebridge.wmo', 'world/wmo/kalimdor/collidabledoodads/darkshore/darkshoredocks/darkshoredocks01.wmo', 'world/wmo/dungeon/md_cavetunnels/md_cavetunnel01.wmo', 'world/wmo/dungeon/md_mountaincave/md_mushroomcave06.wmo', 'world/wmo/kalimdor/buildings/trollbridge/trollbridge.wmo']) expect(isDeck(f), f).toBe(true);
    for (const f of ['world/wmo/azeroth/buildings/keepwall/wallpost01.wmo', 'world/wmo/kalimdor/collidabledoodads/mulgore/centaurtents/centaurtent02.wmo', 'world/wmo/azeroth/buildings/human/human_inn/human_inn.wmo', 'world/wmo/dungeon/az_blackrock/blackrock2.wmo', 'world/wmo/kalimdor/ogrimmar/ogrimmar.wmo']) expect(isDeck(f), f).toBe(false);
  });

  it('also the models an island\'s evidence named: the hives, the ogre mounds, the Plaguewood tunnel, Thunder Bluff\'s mesas, the Dire Maul compound and Blackrock\'s halls', () => {
    for (const f of ['world/wmo/dungeon/md_hive/exterior_piece05.wmo', 'world/wmo/dungeon/md_ogremound/md_brogremound.wmo', 'world/wmo/dungeon/md_stratholme_plaguewood_tunnel/md_stratholme_plaguewood_tunnel.wmo', 'world/wmo/kalimdor/thunderbluff/uppermesaa.wmo', 'world/wmo/dungeon/kl_diremaul/kl_diremaul.wmo', 'world/wmo/dungeon/az_blackrock/blackrock.wmo']) expect(isDeck(f), f).toBe(true);
  });

  it('the M2 doodads that are ground (#312): the hanging and rope bridges, docks, boardwalks, stairs and stepping stones; not rocks, trees, fences, logs or a bridge\'s lantern', () => {
    for (const f of ['World/Kalimdor/ThousandNeedles/PassiveDoodads/Bridge/ThousandNeedlesBridge.m2', 'World/Azeroth/BurningSteppes/PassiveDoodads/Bridges/BurningRopeBridge.m2', 'World/Kalimdor/Darkshore/PassiveDoodads/Docks/DarkshoreDock01.m2', 'World/Lordaeron/Arathi/PassiveDoodads/Boardwalk/ArathiBoardwalk01.m2', 'World/Generic/NightElf/Passive Doodads/SteppingStones/SteppingStone01.m2']) expect(isGroundDoodad(f), f).toBe(true);
    for (const f of ['World/Kalimdor/ThousandNeedles/PassiveDoodads/Rocks/ThousandRock14.m2', 'World/Kalimdor/Durotar/PassiveDoodads/Rocks/DurotarCliffRock01.m2', 'World/Kalimdor/Durotar/PassiveDoodads/Bridge/TaurenBridge01Lantern.m2', 'World/Azeroth/Stranglethorn/PassiveDoodads/Bridge/JaguarStatue.m2', 'World/Azeroth/Redridge/PassiveDoodads/DockPieces/RedridgeDocksBeam01.m2', 'World/Azeroth/Redridge/PassiveDoodads/Bricks/RedridgeBridgeBrick01.m2', 'World/Kalimdor/Darkshore/PassiveDoodads/DarkshoreLogs/DarkshoreLog01.m2']) expect(isGroundDoodad(f), f).toBe(false);
  });

  it('a placed doodad\'s floor lands where the placement says (the same frame as a deck\'s)', () => {
    // A 4 x 2 yard plank at the model's origin, flat: at the placement's position, turned by nothing, in the tile's axes.
    const p: Placement = { file: 'x.m2', uid: 1, position: [WORLD_HALF - 100, 50, WORLD_HALF - 200], rotation: [0, 90, 0], scale: 1024 };
    const [x, y, h] = toWorld(p, [0, 0, 0]);
    expect([x, y, h]).toEqual([200, 100, 50]);
  });

  it('every hand link of links.json says why it is real (the dump or the client shows it), and where it goes', () => {
    const links = JSON.parse(readFileSync(join(process.cwd(), 'tools/walk-grids/links.json'), 'utf8')) as Record<string, Array<{ from: number[]; to: number[]; ms?: number; why?: string }>>;
    const all = Object.entries(links).flatMap(([zone, l]) => l.map((h) => ({ zone, ...h })));
    expect(all.length).toBeGreaterThan(0);
    for (const h of all) {
      expect(h.why?.length ?? 0, `${h.zone} ${h.from} to ${h.to}`).toBeGreaterThan(40);
      expect(h.from).toHaveLength(2);
      expect(h.to).toHaveLength(2);
    }
  });

  it('a placement turns a WMO’s vertex into the world’s: position, scale and the tile’s rotation order', () => {
    const p: Placement = { file: 'x.wmo', uid: 1, position: [100, 50, 200], rotation: [0, 90, 0], scale: 1024 };
    // ry = 90 is the identity (the tile turns by ry - 90): the file's (x, y, z up) lands at (x, z, -y) of the tile's axes, which are the world's flipped.
    expect(toWorld(p, [0, 0, 0])).toEqual([WORLD_HALF - 200, WORLD_HALF - 100, 50]);
    const [wx, wy, wh] = toWorld(p, [3, 4, 5]);
    expect(wx).toBeCloseTo(WORLD_HALF - (200 - 4), 9);
    expect(wy).toBeCloseTo(WORLD_HALF - (100 + 3), 9);
    expect(wh).toBeCloseTo(55, 9);
    // A scale of 2048 doubles a vertex's offset; a rotation of 180 (a quarter turn once the 90 is taken off) turns its (x, z) to (z, -x).
    const big = toWorld({ ...p, scale: 2048 }, [3, 4, 5]);
    expect(big[2]).toBeCloseTo(60, 9);
    const q = toWorld({ ...p, rotation: [0, 180, 0] }, [3, 0, 0]);
    expect(q[0]).toBeCloseTo(WORLD_HALF - (200 - 3), 9);
  });

  it('a thin triangle covers a joined strip of cells (sampled every yard)', () => {
    const cells = new Set<string>();
    // A plank 2 yards wide and 60 long, running from the north-west corner: x from 0 to -60, y from 0 to -2.
    rasterize([0, 0, 10, -60, 0, 10, -60, -2, 10], 0, 0, 40, 10, (r, c) => cells.add(`${r},${c}`));
    const rows = [...cells].map((s) => Number(s.split(',')[0]));
    expect(Math.min(...rows)).toBe(0);
    expect(Math.max(...rows)).toBe(Math.floor(60 / WALK_CELL));
    for (let r = 0; r <= Math.max(...rows); r++) expect(cells.has(`${r},0`), `row ${r}`).toBe(true);
  });
});

describe('the levels (#321)', () => {
  const fake = (grid: unknown): Game => ({ content: { walkGrids: { 'zone:test': grid } }, player: { zone: 'zone:test' } }) as unknown as Game;
  const stampRect = (t: Terrain, r0: number, r1: number, c0: number, c1: number, h: number): void => {
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) stamp(t, r, c, h);
  };
  const withZ = (p: Place, z: number): Place => ({ ...p, z });

  it('a mesa over the plain is a layer of its own: the ground under it is walked too, nothing steps up, and the walk climbs it by its lift only', () => {
    const t = flat();
    stampRect(t, 5, 20, 30, 50, 100);
    const around = [place(5, 5, 'a'), place(10, 8, 'b'), place(20, 6, 'c'), withZ(place(14, 34, 'top'), 100)];
    const lift = { map: 1, name: 'lift', ms: 10_000, top: [...centre(14, 34), 100] as [number, number, number], bottom: [...centre(14, 26), 0] as [number, number, number] };
    const { grid, report } = buildZone('zone:test', t, around, [lift], [], SLOPE_LIMIT);
    expect(report.levels.layers).toBe(1);
    expect(report.levels.both).toBe(300);
    expect(report.levels.steps).toBe(0);
    expect(grid.steps).toEqual([]);
    expect(bit(grid.pass, at(t, 14, 34))).toBe(1);
    expect(bit(grid.floors![0], at(t, 14, 34))).toBe(1);
    expect(report.islands).toHaveLength(0);
    expect(grid.links.map((l) => [l.kind, l.a >= ROWS * COLS, l.b < ROWS * COLS].join()).sort()).toEqual(['lift,true,true']);
    // From the plain to the top: one ride; from the plain across the ground under the mesa: none.
    const up = routeBetween(fake(grid), centre(5, 5), centre(14, 34))!;
    expect(up.segs.filter((s) => s.kind === 'ride')).toHaveLength(1);
    const under = routeBetween(fake(grid), centre(15, 25), centre(15, 55))!;
    expect(under.segs.filter((s) => s.kind === 'ride')).toHaveLength(0);
  });

  it('without a lift the mesa is an island joined by one auto link, still never by its edge', () => {
    const t = flat();
    stampRect(t, 5, 20, 30, 50, 100);
    const { grid, report } = buildZone('zone:test', t, [place(5, 5, 'a'), place(10, 8, 'b'), place(20, 6, 'c'), withZ(place(14, 34, 'top'), 100)], [], [], SLOPE_LIMIT);
    expect(report.islands).toHaveLength(1);
    expect(grid.steps).toEqual([]);
    expect(grid.links.map((l) => l.kind)).toEqual(['auto']);
  });

  it('a rope bridge over a canyon is entered at its ends and not from the canyon floor', () => {
    const t = flat();
    // A plateau at 30 with a canyon of floor -20 across it (cells 21 to 28, walls at 20 and 29), the bridge at 30 over it, in rows 14 and 15.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) t.surface[at(t, r, c)] = c >= 20 && c < 30 ? -20 : 30;
      for (const c of [20, 29]) t.slope[at(t, r, c)] = 80;
    }
    stampRect(t, 14, 16, 18, 32, 30);
    const { grid, report } = buildZone('zone:test', t, [place(5, 5, 'a'), place(10, 8, 'b'), place(20, 6, 'c'), place(5, 25, 'canyon floor')], [], [], SLOPE_LIMIT);
    for (let c = 20; c < 30; c++) expect(bit(grid.floors![0], at(t, 14, c)), `bridge at ${c}`).toBe(1);
    for (let c = 21; c < 29; c++) expect(bit(grid.pass, at(t, 14, c)), `canyon floor at ${c}`).toBe(1);
    expect(bit(grid.floors![0], at(t, 14, 19))).toBe(0);
    // The steps are at the two ends only: the span's cells next to the plateau.
    expect([...new Set(grid.steps!.map((s) => (s.node % (ROWS * COLS)) % COLS))].sort((a, b) => a - b)).toEqual([20, 29]);
    expect(report.levels.both).toBe(16);
    // Across the canyon the walk takes the bridge and climbs nothing; the canyon floor is its own piece (one auto link, none under the bridge).
    const across = routeBetween(fake(grid), centre(14, 10), centre(14, 40))!;
    expect(across.yd).toBeLessThan(31 * WALK_CELL * 1.05);
    expect(across.segs.every((s) => s.kind === 'land')).toBe(true);
    expect(report.islands).toHaveLength(1);
    expect(grid.links.map((l) => l.kind)).toEqual(['auto']);
  });
});
