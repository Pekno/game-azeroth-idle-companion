import type { WalkGrid, WalkGrids, WalkLink } from './types/walk.ts';

/*
 * The walk grids' file (`src/assets/walk-grids.bin.gz`, gzip of this layout, little-endian), pure bytes in and out: the tool writes it (tools/walk-grids), the
 * boot and the tests read it (`parseWalkGrids`, after the gunzip each side has). Layout: magic u32, zone count u32, then per zone: id length u8 and the id, rows u32,
 * cols u32, x0 f64, y0 f64, link count u32, the links (a u32, b u32, ms u32, kind u8), the planes' byte length u32, the pass plane, the water plane, then the levels
 * (issue #321): the number of floor layers u8 (0: none), their planes, the step count u32 and the steps (node u32, mask u8), the preference count u32 and the preferences (cell u32, layer u8).
 */

/** The terrain's own vertex spacing: a map tile is 533.3333 yards of 128 cells (the ADT's 8 × 16 chunks), so a cell is 4.1667 yards. */
export const WALK_TILE = 533.3333333;
export const WALK_CELL = WALK_TILE / 128;

const MAGIC = 0x32524757; // 'WGR2'
/** The eight neighbours a step mask's bits stand for (issue #321): [row, column] offsets. */
export const STEP_DIRS: ReadonlyArray<readonly [number, number]> = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

const KINDS: WalkLink['kind'][] = ['lift', 'hand', 'auto'];

/** A plane's bit. */
export const bit = (plane: Uint8Array, k: number): number => (plane[k >> 3] >> (k & 7)) & 1;

/** A byte per cell (0 or 1) packed into a plane. */
export function packPlane(cells: Uint8Array): Uint8Array {
  const out = new Uint8Array((cells.length + 7) >> 3);
  for (let k = 0; k < cells.length; k++) if (cells[k]) out[k >> 3] |= 1 << (k & 7);
  return out;
}

export function encodeWalkGrids(grids: WalkGrids): Uint8Array {
  const ids = Object.keys(grids).sort();
  let size = 8;
  for (const id of ids) {
    const g = grids[id];
    size += 1 + id.length + 4 + 4 + 8 + 8 + 4 + g.links.length * 13 + 4 + g.pass.length + g.water.length + 1 + (g.floors?.length ?? 0) * g.pass.length + 4 + (g.steps?.length ?? 0) * 5 + 4 + (g.prefs?.length ?? 0) * 5;
  }
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  let p = 0;
  v.setUint32(p, MAGIC, true);
  v.setUint32((p += 4), ids.length, true);
  p += 4;
  for (const id of ids) {
    const g = grids[id];
    // (A zone id is ASCII: `zone:12`.)
    out[p++] = id.length;
    for (let i = 0; i < id.length; i++) out[p++] = id.charCodeAt(i);
    v.setUint32(p, g.rows, true);
    v.setUint32(p + 4, g.cols, true);
    v.setFloat64(p + 8, g.x0, true);
    v.setFloat64(p + 16, g.y0, true);
    v.setUint32(p + 24, g.links.length, true);
    p += 28;
    for (const l of g.links) {
      v.setUint32(p, l.a, true);
      v.setUint32(p + 4, l.b, true);
      v.setUint32(p + 8, l.ms, true);
      out[p + 12] = KINDS.indexOf(l.kind);
      p += 13;
    }
    v.setUint32(p, g.pass.length, true);
    p += 4;
    out.set(g.pass, p);
    p += g.pass.length;
    out.set(g.water, p);
    p += g.water.length;
    out[p++] = g.floors?.length ?? 0;
    for (const plane of g.floors ?? []) {
      out.set(plane, p);
      p += plane.length;
    }
    v.setUint32(p, g.steps?.length ?? 0, true);
    p += 4;
    for (const s of g.steps ?? []) {
      v.setUint32(p, s.node, true);
      out[p + 4] = s.mask;
      p += 5;
    }
    v.setUint32(p, g.prefs?.length ?? 0, true);
    p += 4;
    for (const q of g.prefs ?? []) {
      v.setUint32(p, q.cell, true);
      out[p + 4] = q.layer;
      p += 5;
    }
  }
  return out;
}

/** The grids of a file's bytes (already gunzipped). Throws on a file that is not one: a grid the game asks for and cannot read is an error. */
export function parseWalkGrids(bytes: Uint8Array): WalkGrids {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 8 || v.getUint32(0, true) !== MAGIC) throw new Error('walk-grids: not a walk grids file (bad magic)');
  const n = v.getUint32(4, true);
  const out: WalkGrids = {};
  let p = 8;
  for (let i = 0; i < n; i++) {
    const idLen = bytes[p++];
    const id = String.fromCharCode(...bytes.subarray(p, p + idLen));
    p += idLen;
    const rows = v.getUint32(p, true);
    const cols = v.getUint32(p + 4, true);
    const x0 = v.getFloat64(p + 8, true);
    const y0 = v.getFloat64(p + 16, true);
    const nl = v.getUint32(p + 24, true);
    p += 28;
    const links: WalkLink[] = [];
    for (let l = 0; l < nl; l++) {
      links.push({ a: v.getUint32(p, true), b: v.getUint32(p + 4, true), ms: v.getUint32(p + 8, true), kind: KINDS[bytes[p + 12]] });
      p += 13;
    }
    const len = v.getUint32(p, true);
    p += 4;
    if (len !== (rows * cols + 7) >> 3) throw new Error(`walk-grids: ${id}: a plane of ${len} bytes for ${rows} × ${cols} cells`);
    const g: WalkGrid = { rows, cols, x0, y0, pass: bytes.slice(p, p + len), water: bytes.slice(p + len, p + 2 * len), links };
    p += 2 * len;
    const layers = bytes[p++];
    if (layers) {
      g.floors = [];
      for (let i = 0; i < layers; i++) {
        g.floors.push(bytes.slice(p, p + len));
        p += len;
      }
    }
    const ns = v.getUint32(p, true);
    p += 4;
    if (ns) g.steps = [];
    for (let i = 0; i < ns; i++) {
      g.steps!.push({ node: v.getUint32(p, true), mask: bytes[p + 4] });
      p += 5;
    }
    const nq = v.getUint32(p, true);
    p += 4;
    if (nq) g.prefs = [];
    for (let i = 0; i < nq; i++) {
      g.prefs!.push({ cell: v.getUint32(p, true), layer: bytes[p + 4] });
      p += 5;
    }
    out[id] = g;
  }
  if (p !== bytes.length) throw new Error('walk-grids: trailing bytes');
  return out;
}
