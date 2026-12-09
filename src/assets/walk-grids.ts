import type { WalkGrids } from '../content/types.ts';
import { parseWalkGrids } from '../content/walk-grids.ts';

/*
 * The zones' walk grids at boot (issue #286): `src/assets/walk-grids.bin.gz`, a managed file of the pictures' store (docs/content/walk-grids.md), fetched as a URL
 * beside the world (only main.ts and the workshop import the URL, the same rule as world.json) and gunzipped here. A file that is missing or not a grid file is an
 * error: a zone's walks follow its grid.
 */
export async function fetchWalkGrids(url: string): Promise<WalkGrids> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`walk-grids: ${url}: ${res.status}`);
  const raw = new Uint8Array(await res.arrayBuffer());
  // (A host that sends the file as `Content-Encoding: gzip` hands it over decoded already.)
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return parseWalkGrids(raw);
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return parseWalkGrids(new Uint8Array(await new Response(stream).arrayBuffer()));
}
