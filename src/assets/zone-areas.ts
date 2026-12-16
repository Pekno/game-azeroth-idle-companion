/*
 * Which zone a point of the world is in (issue #475): the client's own answer, the AreaTable id each 33-yard chunk of the terrain carries, taken up to its
 * zone. `npm run walk-grids -- zones` writes it from the terrain export into src/assets/zone-maps/areas.json (a managed file of the pictures' store), one grid
 * a continent, each row run-length coded; main.ts and the workshop fetch it at boot and hand it here. The road scene draws the zone under the hero from it.
 * Pure: the tool, the tests and the browser share the codec.
 */

/** One continent as the file holds it: the world yards of its north-west corner (x north, y west, as `WalkGrid`), its size in chunks, the zones by index
 * (a cell's value is its zone's index + 1, 0 none: the sea, a capital, a zone the world lacks), and each row as `[value, count, value, count…]`. */
export interface ZoneAreasPlane {
  x0: number;
  y0: number;
  rows: number;
  cols: number;
  zones: string[];
  runs: number[][];
}

export interface ZoneAreasFile {
  /** A chunk's side, in yards. */
  cell: number;
  /** By map id (0 the Eastern Kingdoms, 1 Kalimdor). */
  maps: Record<string, ZoneAreasPlane>;
}

interface Plane {
  x0: number;
  y0: number;
  rows: number;
  cols: number;
  zones: string[];
  cells: Uint8Array;
}

export interface ZoneAreas {
  cell: number;
  maps: Map<number, Plane>;
}

/** A row as runs: `[value, count…]`. */
export function encodeRuns(row: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < row.length; ) {
    let j = i;
    while (j < row.length && row[j] === row[i]) j++;
    out.push(row[i], j - i);
    i = j;
  }
  return out;
}

/** The file decoded; a row whose runs do not add up to the plane's width, or a value past its zones, is an error. */
export function parseZoneAreas(f: ZoneAreasFile): ZoneAreas {
  const maps = new Map<number, Plane>();
  for (const [id, p] of Object.entries(f.maps)) {
    if (p.runs.length !== p.rows) throw new Error(`zone areas: map ${id} has ${p.runs.length} rows, not ${p.rows}`);
    const cells = new Uint8Array(p.rows * p.cols);
    p.runs.forEach((runs, r) => {
      let c = 0;
      for (let k = 0; k < runs.length; k += 2) {
        if (runs[k] > p.zones.length) throw new Error(`zone areas: map ${id} row ${r} names zone ${runs[k]} of ${p.zones.length}`);
        cells.fill(runs[k], r * p.cols + c, r * p.cols + c + runs[k + 1]);
        c += runs[k + 1];
      }
      if (c !== p.cols) throw new Error(`zone areas: map ${id} row ${r} is ${c} wide, not ${p.cols}`);
    });
    maps.set(Number(id), { x0: p.x0, y0: p.y0, rows: p.rows, cols: p.cols, zones: p.zones, cells });
  }
  return { cell: f.cell, maps };
}

/** The zone of the chunk a point (world yards) stands in on a map, or null: off the terrain, the open sea, a capital or another place the world has no zone for. */
export function zoneIn(z: ZoneAreas, map: number, x: number, y: number): string | null {
  const p = z.maps.get(map);
  if (!p) return null;
  const r = Math.floor((p.x0 - x) / z.cell);
  const c = Math.floor((p.y0 - y) / z.cell);
  if (r < 0 || c < 0 || r >= p.rows || c >= p.cols) return null;
  const v = p.cells[r * p.cols + c];
  return v ? p.zones[v - 1] : null;
}

let current: ZoneAreas | null = null;

/** The boot's file (main.ts, the workshop, the tests' helper). */
export function initZoneAreas(f: unknown): void {
  const file = f as ZoneAreasFile;
  if (!file || typeof file.cell !== 'number' || typeof file.maps !== 'object') throw new Error('zone areas: not a zone areas file (src/assets/zone-maps/areas.json)');
  current = parseZoneAreas(file);
}

/** `zoneIn` on the file given at boot; asked before it, an error (the file is the pictures' store's: `npm run assets:fetch`). */
export function zoneAt(map: number, x: number, y: number): string | null {
  if (!current) throw new Error('zone areas: not loaded (src/assets/zone-maps/areas.json, initZoneAreas)');
  return zoneIn(current, map, x, y);
}
