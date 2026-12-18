import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { encodeWalkGrids } from '../../src/content/walk-grids.ts';
import type { WalkGrids } from '../../src/content/types/walk.ts';
import type { ZoneDef } from '../../src/content/types.ts';
import { loadWorld } from '../lib/content.ts';
import { islandEvidence } from './islands.ts';
import { groundFile, groundPlacements, withHandEntries, nearestSpawn, spawnHeights, spawnTables, townsEvidence, writeTowns } from './towns.ts';
import { buildZone, SLOPE_LIMIT, type HandLink, type ZoneReport } from './build.ts';
import { readLifts } from './lifts.ts';
import { reachBox } from './reach.ts';
import { picture } from './picture.ts';
import { zonePlaces } from './places.ts';
import { buildZoneAreas } from './zones.ts';
import { MAPS, readTerrain, readTriSlopes, tileFile, tilesOf } from './terrain.ts';
import { doodadTris, GROUND_DEG, isGroundDoodad, readDoodads, readDoodadWalkable, writeDoodadWalkable, type Doodad } from './doodads.ts';
import { GROUND_PLACEMENTS, isDeckPlacement, readPlacements, readWalkable, deckTris, writeWalkable, type Placement, type Tri } from './wmos.ts';

/*
 * npm run walk-grids -- export [--dry-run]
 *   The terrain tiles the 39 zones' boxes cover (the client's map ADTs: world/maps/<map>/<map>_<X>_<Y>.adt), through the repo's own wow.export driver, into
 *   local/client/terrain/<map>/. A tile already there is not fetched again; a tile the client does not have (the open sea) is noted in missing.txt, so the next run
 *   does not ask for it again. Nothing to fetch: wow.export is not started.
 *   Then the WMOs those tiles place (`wmos.json`) and, of the bridges, docks, caves and tunnels among them (wmos.ts `isDeck`), the triangles one can stand on
 *   (`wmo-walkable/`), through the same wow.export; each is fetched once (`--wmos` reads the placements again).
 * npm run walk-grids -- towns [--grid <file of a build with --no-ground>] [--fetch] [--write]
 *   The places (quest givers and enders, inns, flight masters, vendors, graveyards) that are off the land the road reaches in the last grid (water, blocked, or a pocket of
 *   dry land) and the WMOs whose floors they stand on at their spawn's height (towns.ts), to local/walk-grid/towns.json. A WMO over a place whose floors were not fetched is
 *   listed; `--fetch` fetches them through wow.export (the bake's: do not run it while a bake runs); `--write` writes tools/walk-grids/ground-wmos.json, the placements
 *   the next build puts on the grid (the grid it reads is a build `--no-ground`, the one without those placements: `build --no-ground --out <file>`, then `towns --grid <file> --write`, then the real build).
 * npm run walk-grids -- picture <zone> <x> <y> <yards> [--grid <file>] [--from x,y --to x,y] [--out <png>]
 *   A picture of the grid's levels around a point (picture.ts), with the route between two points: local/walk-grid/screens/levels-<zone>-<x>-<y>.png.
 * npm run walk-grids -- build [--only zone:12,zone:1] [--slope 60] [--out <file>] [--no-doodads] [--no-ground]
 *   Each zone's grid (build.ts) from those tiles, the lifts of the CMaNGOS dump in local/cmangos/ and the hand links of tools/walk-grids/links.json, written as one
 *   gzipped file to src/assets/walk-grids.bin.gz (a managed path of the pictures' store: `npm run assets:push` sends it) and the report to local/import/walk-grids.json.
 *   With --only the file is not written unless --out says where (a partial file is no game's).
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TERRAIN = join(ROOT, 'local/client/terrain');
const OUT = join(ROOT, 'src/assets/walk-grids.bin.gz');
const REPORT = join(ROOT, 'local/import/walk-grids.json');

/** How far a cluster's centre is from the spawns it was made of: `CAMP_RADIUS` (src/content/camps.ts), 50 yards (the quests' places are still clusters). */
const CLUSTER_YARDS = 50;
/** A monster's or a node's place is now its exact spawn point (tools/walk-grids/places.ts); the name search keeps its old reach: a cluster's centre was the mean of its spawns, and one that outgrew `MAX_CAMPS` had its radius grown by half (src/content/camps.ts). */
const NAMED_YARDS = 60;

const [cmd, ...args] = process.argv.slice(2);
const flag = (f: string): boolean => args.includes(f);
const opt = (f: string): string | undefined => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

const zones = (loadWorld() as { zones: ZoneDef[] }).zones;

async function exportTiles(): Promise<void> {
  const known = join(TERRAIN, 'missing.txt');
  const absent = new Set(existsSync(known) ? readFileSync(known, 'utf8').split('\n').filter(Boolean) : []);
  const todo: Array<{ map: string; x: number; y: number }> = [];
  const seen = new Set<string>();
  for (const z of zones) {
    if (!z.extent) continue;
    const map = MAPS[z.extent.map];
    const { x0, x1, y0, y1 } = tilesOf(z.extent.box);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const key = `${map}_${x}_${y}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!existsSync(tileFile(TERRAIN, map, x, y)) && !absent.has(key)) todo.push({ map, x, y });
      }
    }
  }
  console.log(`${seen.size} tiles cover the zones, ${todo.length} to fetch (${absent.size} known absent from the client)`);
  const placed = readPlacements(TERRAIN);
  const wantPlaced = flag('--wmos') || !placed;
  const decks = new Set((placed ? Object.values(placed).flat() : []).filter(isDeckPlacement).map((p) => p.file.toLowerCase()));
  const missingDecks = [...decks].filter((d) => !readWalkable(TERRAIN, d));
  console.log(`${wantPlaced ? 'the placed WMOs are to read' : `${Object.values(placed!).flat().length} placed WMOs known`}, ${missingDecks.length} of ${decks.size} decks to fetch`);
  const doodads = readDoodads(TERRAIN);
  const wantDoodads = flag('--doodads') || !doodads;
  const missingGround = [...new Set((doodads ? Object.values(doodads).flat() : []).filter((p) => isGroundDoodad(p.file)).map((p) => p.file.toLowerCase()))].filter((d) => !readDoodadWalkable(TERRAIN, d));
  console.log(`${wantDoodads ? 'the placed doodads are to read' : `${Object.values(doodads!).flat().length} placed doodads known`}, ${missingGround.length} ground models to fetch`);
  if (flag('--dry-run') || (!todo.length && !wantPlaced && !missingDecks.length && !wantDoodads && !missingGround.length)) return;
  const { start, stop, exportRaw, mapWmos, wmoWalkable, mapDoodads, m2Collision } = await import('../bake-models/wowexport.ts');
  await start();
  try {
    for (const t of todo) {
      try {
        await exportRaw(`world/maps/${t.map}/${t.map}_${t.x}_${t.y}.adt`, join(TERRAIN, t.map));
      } catch (e) {
        absent.add(`${t.map}_${t.x}_${t.y}`);
        console.log(`no tile ${t.map}_${t.x}_${t.y}: ${(e as Error).message}`);
      }
    }
    mkdirSync(TERRAIN, { recursive: true });
    writeFileSync(known, [...absent].sort().join('\n'));
    await exportWmos(wantPlaced, { mapWmos, wmoWalkable });
    await exportDoodads(wantDoodads, { mapDoodads, m2Collision });
  } finally {
    await stop();
  }
}

/** The M2 doodads of the zones' tiles and the collision of the ground ones among them (doodads.ts), through the running wow.export. */
async function exportDoodads(want: boolean, wx: Pick<typeof import('../bake-models/wowexport.ts'), 'mapDoodads' | 'm2Collision'>): Promise<void> {
  let placed = readDoodads(TERRAIN);
  if (want || !placed) {
    const tiles: Record<string, Set<string>> = {};
    for (const z of zones) {
      if (!z.extent) continue;
      const map = MAPS[z.extent.map];
      const { x0, x1, y0, y1 } = tilesOf(z.extent.box);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) (tiles[map] ??= new Set()).add(`${x},${y}`);
    }
    const out: Record<string, Doodad[]> = {};
    for (const [map, set] of Object.entries(tiles)) {
      const list = [...set].map((s) => s.split(',').map(Number) as [number, number]);
      out[map] = [];
      // A request holds sixty tiles: the continent's placements are some hundred thousand.
      for (let i = 0; i < list.length; i += 60) out[map].push(...(await wx.mapDoodads(map, list.slice(i, i + 60))).doodads);
      console.log(`${map}: ${set.size} tiles, ${out[map].length} placed doodads`);
    }
    mkdirSync(TERRAIN, { recursive: true });
    writeFileSync(join(TERRAIN, 'doodads.json'), JSON.stringify(out));
    placed = out;
  }
  const files = [...new Set(Object.values(placed).flat().filter((p) => isGroundDoodad(p.file)).map((p) => p.file.toLowerCase()))].sort();
  for (const file of files) {
    if (readDoodadWalkable(TERRAIN, file)) continue;
    const c = await wx.m2Collision(file, GROUND_DEG);
    writeDoodadWalkable(TERRAIN, { file, groups: [{ index: 0, tris: c.tris }] });
  }
  console.log(`${files.length} ground doodad models`);
}

/** The WMOs of the zones' tiles and the floors of the decks among them, through the running wow.export. */
async function exportWmos(wantPlaced: boolean, wx: Pick<typeof import('../bake-models/wowexport.ts'), 'mapWmos' | 'wmoWalkable'>): Promise<void> {
  let placed = readPlacements(TERRAIN);
  if (wantPlaced || !placed) {
    const tiles: Record<string, Set<string>> = {};
    for (const z of zones) {
      if (!z.extent) continue;
      const map = MAPS[z.extent.map];
      const { x0, x1, y0, y1 } = tilesOf(z.extent.box);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) (tiles[map] ??= new Set()).add(`${x},${y}`);
    }
    const out: Record<string, Placement[]> = {};
    for (const [map, set] of Object.entries(tiles)) {
      out[map] = (await wx.mapWmos(map, [...set].map((s) => s.split(',').map(Number) as [number, number]))).wmos;
      console.log(`${map}: ${set.size} tiles, ${out[map].length} placed WMOs`);
    }
    mkdirSync(TERRAIN, { recursive: true });
    writeFileSync(join(TERRAIN, 'wmos.json'), JSON.stringify(out));
    placed = out;
  }
  const files = [...new Set(Object.values(placed).flat().filter(isDeckPlacement).map((p) => p.file.toLowerCase()))].sort();
  for (const file of files) {
    if (readWalkable(TERRAIN, file)) continue;
    const w = await wx.wmoWalkable(file);
    for (const g of w.groups) if (g.error) console.log(`${file}: group ${g.index}: ${g.error}`);
    writeWalkable(TERRAIN, w);
  }
  console.log(`${files.length} deck WMOs`);
}

async function towns(): Promise<void> {
  const { parseWalkGrids } = await import('../../src/content/walk-grids.ts');
  const { gunzipSync } = await import('node:zlib');
  const grids = parseWalkGrids(new Uint8Array(gunzipSync(readFileSync(opt('--grid') ?? OUT))));
  const heights = await spawnHeights(join(ROOT, 'local/cmangos'));
  let ev = townsEvidence(zones, grids, TERRAIN, heights);
  if (ev.missing.length && flag('--fetch')) {
    const { start, stop, wmoWalkable } = await import('../bake-models/wowexport.ts');
    await start();
    try {
      for (const file of ev.missing) {
        const w = await wmoWalkable(file);
        for (const g of w.groups) if (g.error) console.log(`${file}: group ${g.index}: ${g.error}`);
        writeWalkable(TERRAIN, w);
      }
    } finally {
      await stop();
    }
    ev = townsEvidence(zones, grids, TERRAIN, heights);
  }
  const ground = groundPlacements(ev.rows);
  const file = join(ROOT, 'local/walk-grid/towns.json');
  mkdirSync(dirname(file), { recursive: true });
  writeTowns(file, ev.rows, ground);
  if (flag('--write')) writeFileSync(groundFile(ROOT), JSON.stringify(withHandEntries(ground, GROUND_PLACEMENTS), null, 2) + '\n');
  const by: Record<string, number> = {};
  for (const r of ev.rows) by[r.state] = (by[r.state] ?? 0) + 1;
  console.log(`${ev.rows.length} places off the road's land (${Object.entries(by).map(([k, v]) => `${v} ${k}`).join(', ')}), ${Object.keys(ground).length} placements stood on${flag('--write') ? ' (written)' : ''}: ${file}`);
  if (ev.missing.length) console.log(`${ev.missing.length} WMOs over a place have no floors fetched (--fetch):\n  ${ev.missing.join('\n  ')}`);
}

const deckCache = new Map<string, Tri[]>();
const decksOf = (map: string): Tri[] => deckCache.get(map) ?? (deckCache.set(map, flag('--no-decks') ? [] : [...deckTris(TERRAIN, map, !flag('--no-ground')), ...(flag('--no-doodads') ? [] : doodadTris(TERRAIN, map))]), deckCache.get(map)!);

async function build(): Promise<void> {
  const only = opt('--only')?.split(',');
  const slope = Number(opt('--slope') ?? SLOPE_LIMIT);
  const out = opt('--out') ?? (only ? null : OUT);
  const lifts = await readLifts(join(ROOT, 'local/cmangos'), join(ROOT, 'local/client/TransportAnimation.csv'));
  const { heights, points } = await spawnTables(join(ROOT, 'local/cmangos'));
  const handFile = JSON.parse(readFileSync(join(ROOT, 'tools/walk-grids/links.json'), 'utf8')) as Record<string, HandLink[]>;
  const grids: WalkGrids = {};
  const reports: ZoneReport[] = [];
  for (const z of zones) {
    if (!z.extent || (only && !only.includes(z.id))) continue;
    const t0 = Date.now();
    const [xmin, ymin, xmax, ymax] = z.extent.box;
    const mine = lifts.filter((l) => l.map === z.extent!.map && [l.top, l.bottom].every((p) => p[0] >= xmin && p[0] <= xmax && p[1] >= ymin && p[1] <= ymax));
    // A place's height is its spawn's in the dump (by the rounded x, y; the first when several stand there), for which floor of a cell it is on (#321).
    const heightOf = (p: { x: number; y: number }): number | undefined => heights.get(`${z.extent!.map}:${Math.round(p.x)},${Math.round(p.y)}`)?.[0];
    // A place that is the centre of a cluster stands on no spawn of its own: its nearest spawn within a cluster's radius is kept (a monster's or a node's of the same name), for the build to ask which piece it stands on (build.ts).
    const placed = zonePlaces(z).map((p) => {
      const zz = heightOf(p);
      const named = p.kind === 'mob' || p.kind === 'node';
      const near = zz === undefined ? nearestSpawn(points, z.extent!.map, p.x, p.y, named ? NAMED_YARDS : CLUSTER_YARDS, named ? p.what : undefined) : null;
      return { ...p, z: zz, ...(near ? { spawn: { x: near[0], y: near[1], z: near[2] } } : {}) };
    });
    // The grid's box holds the caves and tunnels the zone's places stand in, to their mouths (reach.ts).
    const box = flag('--no-reach') ? z.extent.box : reachBox(TERRAIN, MAPS[z.extent.map], z.extent.box, placed, (p) => p.z);
    const terrain = readTerrain(TERRAIN, MAPS[z.extent.map], box, decksOf(MAPS[z.extent.map]));
    const { grid, report } = buildZone(z.id, terrain, placed, mine, handFile[z.id] ?? [], slope, () => readTriSlopes(TERRAIN, MAPS[z.extent!.map], box, terrain));
    grids[z.id] = grid;
    reports.push(report);
    const p = report.places;
    console.log(`${z.name.padEnd(24)} ${report.rows}x${report.cols} pass ${report.passable} water ${report.water} | decks ${report.decked} lifts ${report.lifts} hand ${report.hand} islands ${report.islands.length} dry-pockets ${report.landPockets.length} | places ${p.total}: on ${p.onMain} (wet ${p.wet}) <25yd ${p.within25} far ${p.far} (max ${p.farthest} yd) | ${Date.now() - t0} ms`);
  }
  const report = opt('--report') ?? REPORT;
  mkdirSync(dirname(report), { recursive: true });
  writeFileSync(report, JSON.stringify({ slope, zones: reports }, null, 1));
  if (!out) return console.log('--only: no file written (--out <file> writes this partial one)');
  const bytes = gzipSync(encodeWalkGrids(grids), { level: 9 });
  writeFileSync(out, bytes);
  console.log(`${out}: ${(bytes.length / 1048576).toFixed(2)} MiB, ${Object.keys(grids).length} zones; the report is ${report}`);
}

if (cmd === 'picture') {
  const [zone, x, y, yards] = args;
  const pt = (s?: string): [number, number] | undefined => (s ? (s.split(',').map(Number) as [number, number]) : undefined);
  picture({ gridFile: opt('--grid') ?? OUT, zone, x: Number(x), y: Number(y), yards: Number(yards), out: opt('--out') ?? join(ROOT, 'local/walk-grid/screens', `levels-${zone.replace(':', '')}-${x}-${y}.png`), from: pt(opt('--from')), to: pt(opt('--to')) });
} else if (cmd === 'export') await exportTiles();
else if (cmd === 'build') await build();
else if (cmd === 'towns') await towns();
else if (cmd === 'zones') {
  // The zone of every terrain chunk (issue #475): src/assets/zone-maps/areas.json, a managed file (`npm run assets:push`).
  const out = opt('--out') ?? join(ROOT, 'src/assets/zone-maps/areas.json');
  const { file, counts } = buildZoneAreas(TERRAIN, join(ROOT, 'local/client/AreaTable.csv'), zones.map((z) => z.id));
  const missing = zones.filter((z) => !counts[z.id]).map((z) => z.id);
  if (missing.length) throw new Error(`zones with no chunk on the terrain: ${missing.join(', ')}`);
  const json = JSON.stringify(file);
  writeFileSync(out, json);
  console.log(`${out}: ${(json.length / 1024).toFixed(0)} KB, ${zones.length} zones on ${Object.keys(file.maps).length} maps`);
}
else if (cmd === 'islands') {
  const rep = JSON.parse(readFileSync(opt('--report') ?? REPORT, 'utf8')) as { zones: ZoneReport[] };
  const out = islandEvidence(ROOT, zones, rep.zones, TERRAIN, decksOf, MAPS, opt('--only')?.split(','));
  const file = join(ROOT, 'local/walk-grid/islands.json');
  writeFileSync(file, JSON.stringify(out, null, 1));
  console.log(`${out.length} islands: ${file}`);
} else {
  console.log('npm run walk-grids -- export [--dry-run] | zones [--out <file>] | build [--only zone:12,zone:1] [--slope 60] [--out <file>] [--report <file>]');
  process.exitCode = 1;
}
