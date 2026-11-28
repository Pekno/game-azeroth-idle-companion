import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { cut, grid } from './atlas.ts';
import type { Rgba } from './pixelize.ts';

/*
 * The world map and zone maps exported from the game client (local/client, gitignored).
 * Shared by the client's pictures (tools/pixelize-client.ts, which pixelizes them) and the CMaNGOS
 * importer (which fits the zones onto the world map). Layout only, no names.
 */

export const WORLD_ART = {
  /** Folder of the world map tiles, under local/client. */
  dir: 'worldmap/world',
  file: (n: number) => `world${n}.png`,
  cols: 4,
  rows: 3,
  tile: 256,
  /** The visible part of the stitched tiles (the rest is padding), the size of a zone map too. */
  frame: [1002, 668] as const,
};

/** Zone map files: Zone_<zone id>_<name>_<file>.png, in local/client/zones. */
export const ZONE_FILE = /^Zone_(\d+)_.*\.png$/i;

/** The world map tiles stitched and cut to the frame, or why not (a missing or unreadable tile). */
export function stitchWorld(root: string): Rgba | string {
  const { dir, file, cols, rows, tile, frame } = WORLD_ART;
  const tiles: Rgba[] = [];
  for (let n = 1; n <= cols * rows; n++) {
    const path = join(root, dir, file(n));
    if (!existsSync(path)) return `missing ${path}`;
    try {
      tiles.push(PNG.sync.read(readFileSync(path)));
    } catch (e) {
      return `${path}: ${(e as Error).message}`;
    }
    if (tiles[n - 1].width !== tile || tiles[n - 1].height !== tile) return `${path} is ${tiles[n - 1].width}×${tiles[n - 1].height}, expected ${tile}×${tile}`;
  }
  return cut(grid(tiles, cols, rows, tile), [0, 0, frame[0], frame[1]]);
}
