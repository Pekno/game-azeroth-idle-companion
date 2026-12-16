import { existsSync, readFileSync } from 'node:fs';
import { WALK_TILE } from '../../src/content/walk-grids.ts';
import { MAPS, tileFile } from './terrain.ts';

/*
 * The client's own answer to « which area is this point in »: the AreaTable id each map chunk (33 yards) of a terrain tile carries in its MCNK header
 * (`npm run walk-grids -- export` puts the tiles in local/client/terrain/<map>/). The importer reads it to check a `positions.strays` entry (places.ts):
 * the area a spawn point stands in, up through its parents. Only the chunk headers are read, not the heights.
 */

/** A tile's 16 × 16 chunk areas, `[iy * 16 + ix]` (iy along x, from the tile's north edge, ix along y). */
const tiles = new Map<string, Uint16Array | null>();

/** A tile's chunk areas (above), null when the export has no tile there. */
export function chunkAreas(dir: string, map: string, X: number, Y: number): Uint16Array | null {
  const key = `${map}_${X}_${Y}`;
  if (tiles.has(key)) return tiles.get(key)!;
  const file = tileFile(dir, map, X, Y);
  let out: Uint16Array | null = null;
  if (existsSync(file)) {
    const f = readFileSync(file);
    out = new Uint16Array(256);
    let p = 0;
    while (p + 8 <= f.length) {
      const name = f.subarray(p, p + 4).toString('latin1').split('').reverse().join('');
      const size = f.readUInt32LE(p + 4);
      if (name === 'MCNK') {
        const b = p + 8;
        out[f.readUInt32LE(b + 8) * 16 + f.readUInt32LE(b + 4)] = f.readUInt32LE(b + 0x34);
      }
      p += 8 + size;
    }
  }
  tiles.set(key, out);
  return out;
}

/** The AreaTable id of the chunk a point (world x, y in yards) stands in on a map of the terrain export; null when the client has no tile there (the open sea). */
export function areaAt(dir: string, mapId: number, x: number, y: number): number | null {
  const map = MAPS[mapId];
  if (!map) return null;
  const X = Math.floor(32 - y / WALK_TILE);
  const Y = Math.floor(32 - x / WALK_TILE);
  const t = chunkAreas(dir, map, X, Y);
  if (!t) return null;
  const chunk = WALK_TILE / 16;
  const iy = Math.min(15, Math.max(0, Math.floor(((32 - Y) * WALK_TILE - x) / chunk)));
  const ix = Math.min(15, Math.max(0, Math.floor(((32 - X) * WALK_TILE - y) / chunk)));
  return t[iy * 16 + ix] || null;
}
