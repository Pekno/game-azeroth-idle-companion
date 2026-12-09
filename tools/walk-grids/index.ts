import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { encodeWalkGrids } from '../../src/content/walk-grids.ts';
import type { WalkGrids } from '../../src/content/types/walk.ts';
import type { ZoneDef } from '../../src/content/types.ts';
import { loadWorld } from '../lib/content.ts';
import { buildZone, SLOPE_LIMIT, type HandLink, type ZoneReport } from './build.ts';
import { readLifts } from './lifts.ts';
import { zonePlaces } from './places.ts';
import { MAPS, readTerrain, tileFile, tilesOf } from './terrain.ts';

/*
 * npm run walk-grids -- export [--dry-run]
 *   The terrain tiles the 39 zones' boxes cover (the client's map ADTs: world/maps/<map>/<map>_<X>_<Y>.adt), through the repo's own wow.export driver, into
 *   local/client/terrain/<map>/. A tile already there is not fetched again; a tile the client does not have (the open sea) is noted in missing.txt, so the next run
 *   does not ask for it again. Nothing to fetch: wow.export is not started.
 * npm run walk-grids -- build [--only zone:12,zone:1] [--slope 60] [--out <file>]
 *   Each zone's grid (build.ts) from those tiles, the lifts of the CMaNGOS dump in local/cmangos/ and the hand links of tools/walk-grids/links.json, written as one
 *   gzipped file to src/assets/walk-grids.bin.gz (a managed path of the pictures' store: `npm run assets:push` sends it) and the report to local/import/walk-grids.json.
 *   With --only the file is not written unless --out says where (a partial file is no game's).
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TERRAIN = join(ROOT, 'local/client/terrain');
const OUT = join(ROOT, 'src/assets/walk-grids.bin.gz');
const REPORT = join(ROOT, 'local/import/walk-grids.json');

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
  if (flag('--dry-run') || !todo.length) return;
  const { start, stop, exportRaw } = await import('../bake-models/wowexport.ts');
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
  } finally {
    await stop();
  }
  mkdirSync(TERRAIN, { recursive: true });
  writeFileSync(known, [...absent].sort().join('\n'));
}

async function build(): Promise<void> {
  const only = opt('--only')?.split(',');
  const slope = Number(opt('--slope') ?? SLOPE_LIMIT);
  const out = opt('--out') ?? (only ? null : OUT);
  const lifts = await readLifts(join(ROOT, 'local/cmangos'));
  const handFile = JSON.parse(readFileSync(join(ROOT, 'tools/walk-grids/links.json'), 'utf8')) as Record<string, HandLink[]>;
  const grids: WalkGrids = {};
  const reports: ZoneReport[] = [];
  for (const z of zones) {
    if (!z.extent || (only && !only.includes(z.id))) continue;
    const t0 = Date.now();
    const terrain = readTerrain(TERRAIN, MAPS[z.extent.map], z.extent.box);
    const [xmin, ymin, xmax, ymax] = z.extent.box;
    const mine = lifts.filter((l) => l.map === z.extent!.map && [l.top, l.bottom].every((p) => p[0] >= xmin && p[0] <= xmax && p[1] >= ymin && p[1] <= ymax));
    const { grid, report } = buildZone(z.id, terrain, zonePlaces(z), mine, handFile[z.id] ?? [], slope);
    grids[z.id] = grid;
    reports.push(report);
    const p = report.places;
    console.log(`${z.name.padEnd(24)} ${report.rows}x${report.cols} pass ${report.passable} water ${report.water} | lifts ${report.lifts} hand ${report.hand} islands ${report.islands.length} | places ${p.total}: on ${p.onMain} <25yd ${p.within25} far ${p.far} (max ${p.farthest} yd) | ${Date.now() - t0} ms`);
  }
  mkdirSync(dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, JSON.stringify({ slope, zones: reports }, null, 1));
  if (!out) return console.log('--only: no file written (--out <file> writes this partial one)');
  const bytes = gzipSync(encodeWalkGrids(grids), { level: 9 });
  writeFileSync(out, bytes);
  console.log(`${out}: ${(bytes.length / 1048576).toFixed(2)} MiB, ${Object.keys(grids).length} zones; the report is ${REPORT}`);
}

if (cmd === 'export') await exportTiles();
else if (cmd === 'build') await build();
else {
  console.log('npm run walk-grids -- export [--dry-run] | build [--only zone:12,zone:1] [--slope 60] [--out <file>]');
  process.exitCode = 1;
}
