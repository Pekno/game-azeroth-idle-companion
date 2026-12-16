import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeRuns, type ZoneAreasFile } from '../../src/assets/zone-areas.ts';
import { WALK_TILE } from '../../src/content/walk-grids.ts';
import { chunkAreas } from './areas.ts';
import { MAPS } from './terrain.ts';

/*
 * The zone of every terrain chunk (issue #475, src/assets/zone-areas.ts): the AreaTable id of each MCNK, taken up its parents to the zone (`ParentAreaID` 0),
 * kept when the world has that zone (`zone:<id>`), else none (the sea, a capital, Alterac Valley…). Only the chunk headers are read: a few seconds a continent.
 */

const CHUNK = WALK_TILE / 16;

/** Each area's root (its zone), from the client's AreaTable. */
function roots(csv: string): Map<number, number> {
  const rows = readFileSync(csv, 'utf8').split(/\r?\n/);
  const head = rows[0].split(';');
  const iParent = head.indexOf('ParentAreaID');
  const parent = new Map<number, number>();
  for (const r of rows.slice(1)) {
    const c = r.split(';');
    if (c.length > iParent) parent.set(Number(c[0]), Number(c[iParent]));
  }
  const out = new Map<number, number>();
  for (const id of parent.keys()) {
    let at = id;
    for (let n = 0; n < 8 && parent.get(at); n++) at = parent.get(at)!;
    out.set(id, at);
  }
  return out;
}

export function buildZoneAreas(terrainDir: string, areaCsv: string, zoneIds: readonly string[]): { file: ZoneAreasFile; counts: Record<string, number> } {
  const root = roots(areaCsv);
  const known = new Set(zoneIds);
  const counts: Record<string, number> = {};
  const file: ZoneAreasFile = { cell: CHUNK, maps: {} };
  for (const [id, map] of Object.entries(MAPS)) {
    const dir = join(terrainDir, map);
    if (!existsSync(dir)) throw new Error(`no terrain for ${map}: npm run walk-grids -- export`);
    const tiles = readdirSync(dir)
      .map((f) => new RegExp(`^${map}_(\\d+)_(\\d+)\\.adt$`).exec(f))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => [Number(m[1]), Number(m[2])] as const);
    const X0 = Math.min(...tiles.map((t) => t[0]));
    const X1 = Math.max(...tiles.map((t) => t[0]));
    const Y0 = Math.min(...tiles.map((t) => t[1]));
    const Y1 = Math.max(...tiles.map((t) => t[1]));
    // Rows along x (a tile's Y, from the north), columns along y (its X), as areaAt reads a tile.
    const rows = (Y1 - Y0 + 1) * 16;
    const cols = (X1 - X0 + 1) * 16;
    const cells = new Uint8Array(rows * cols);
    const zones: string[] = [];
    const index = new Map<string, number>();
    for (const [X, Y] of tiles) {
      const t = chunkAreas(terrainDir, map, X, Y);
      if (!t) continue;
      for (let iy = 0; iy < 16; iy++) {
        for (let ix = 0; ix < 16; ix++) {
          const area = t[iy * 16 + ix];
          const zone = area ? `zone:${root.get(area) ?? area}` : null;
          if (!zone || !known.has(zone)) continue;
          if (!index.has(zone)) index.set(zone, zones.push(zone));
          cells[((Y - Y0) * 16 + iy) * cols + (X - X0) * 16 + ix] = index.get(zone)!;
          counts[zone] = (counts[zone] ?? 0) + 1;
        }
      }
    }
    const runs: number[][] = [];
    for (let r = 0; r < rows; r++) runs.push(encodeRuns(cells.subarray(r * cols, (r + 1) * cols)));
    file.maps[id] = { x0: (32 - Y0) * WALK_TILE, y0: (32 - X0) * WALK_TILE, rows, cols, zones, runs };
  }
  return { file, counts };
}
