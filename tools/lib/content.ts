import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { WalkGrids } from '../../src/content/types.ts';
import { parseWalkGrids } from '../../src/content/walk-grids.ts';
import { assertContent, BASE, buildContent, type Content } from '../../src/content/index.ts';

/*
 * The game's committed data, read from disk for the tools (Node): the world (src/content/world.json, the CMaNGOS
 * import), its walk grids (src/assets/walk-grids.bin.gz) and the client's pictures (src/assets/client.json, the pixelizer's output). The browser fetches the same
 * files (src/main.ts).
 */

const read = (rel: string): unknown => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));

/** src/content/world.json, unchecked. */
export const loadWorld = (): unknown => read('../../src/content/world.json');

/** src/assets/client.json, unchecked. */
export const loadClient = (): unknown => read('../../src/assets/client.json');

/** src/assets/walk-grids.bin.gz (the zones' walkable grids, the pictures' store's: `npm run assets:fetch`), parsed; a missing file throws. */
export const loadWalkGrids = (): WalkGrids => parseWalkGrids(new Uint8Array(gunzipSync(readFileSync(new URL('../../src/assets/walk-grids.bin.gz', import.meta.url)))));

/** The base, the world and its walk grids, validated: what the game plays. */
export const loadContent = (): Content => assertContent(buildContent(BASE, loadWorld(), loadWalkGrids()));
