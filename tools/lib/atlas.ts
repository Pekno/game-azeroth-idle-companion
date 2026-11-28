import type { Rgba } from './pixelize.ts';

/* Image cutting for texture atlases: pure, on RGBA buffers. */

/** x, y, width, height, in pixels. */
export type Rect = readonly [number, number, number, number];

export function inside(img: Rgba, [x, y, w, h]: Rect): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(w) && Number.isInteger(h) && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= img.width && y + h <= img.height;
}

/** A copy of the rectangle (which must be inside the image). */
export function cut(img: Rgba, [x, y, w, h]: Rect): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) data.set(img.data.subarray(((y + j) * img.width + x) * 4, ((y + j) * img.width + x + w) * 4), j * w * 4);
  return { width: w, height: h, data };
}

/** Images of the same width, one under the other. */
export function vstack(parts: readonly Rgba[]): Rgba {
  const width = parts[0].width;
  if (parts.some((p) => p.width !== width)) throw new Error('vstack: parts must have the same width');
  const height = parts.reduce((s, p) => s + p.height, 0);
  const data = new Uint8Array(width * height * 4);
  let at = 0;
  for (const p of parts) {
    data.set(p.data, at);
    at += p.data.length;
  }
  return { width, height, data };
}

/** Images pasted at their (x, y) into one image just big enough for them all, each over the ones before; the rest stays transparent. */
export function paste(parts: ReadonlyArray<readonly [Rgba, number, number]>): Rgba {
  const width = Math.max(...parts.map(([p, x]) => x + p.width));
  const height = Math.max(...parts.map(([p, , y]) => y + p.height));
  const data = new Uint8Array(width * height * 4);
  for (const [p, x, y] of parts) {
    for (let j = 0; j < p.height; j++) data.set(p.data.subarray(j * p.width * 4, (j + 1) * p.width * 4), ((y + j) * width + x) * 4);
  }
  return { width, height, data };
}

/**
 * Images drawn at their (x, y) into one image just big enough for them all, each over the ones before where it isn't
 * transparent (so overlapping parts of a figure keep each other's pixels, unlike `paste`).
 */
export function layer(parts: ReadonlyArray<readonly [Rgba, number, number]>): Rgba {
  const width = Math.max(...parts.map(([p, x]) => x + p.width));
  const height = Math.max(...parts.map(([p, , y]) => y + p.height));
  const data = new Uint8Array(width * height * 4);
  for (const [p, x, y] of parts) {
    for (let j = 0; j < p.height; j++) {
      for (let i = 0; i < p.width; i++) {
        const s = (j * p.width + i) * 4;
        if (p.data[s + 3]) data.set(p.data.subarray(s, s + 4), ((y + j) * width + x + i) * 4);
      }
    }
  }
  return { width, height, data };
}

/** The image turned a quarter turn clockwise: its left column becomes its top row. */
export function rotateCw(img: Rgba): Rgba {
  const { width: w, height: h } = img;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) data.set(img.data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (x * h + (h - 1 - y)) * 4);
  }
  return { width: h, height: w, data };
}

/**
 * A backdrop's 3×3 picture from its edge file, as the game frames a tooltip or a dialog with it: 8 square cells in a
 * row (the left and right edges, the top and bottom edges lying on their side with their outer side on the left and
 * the right, then the top-left, top-right, bottom-left and bottom-right corners), laid around an empty middle.
 */
export function edgeNine(img: Rgba): Rgba | string {
  const c = img.height;
  if (img.width < 8 * c) return `expected 8 square cells in a row, got a ${img.width}×${img.height} texture`;
  const cell = (k: number) => cut(img, [k * c, 0, c, c]);
  return paste([
    [cell(4), 0, 0], [rotateCw(cell(2)), c, 0], [cell(5), 2 * c, 0],
    [cell(0), 0, c], [cell(1), 2 * c, c],
    [cell(6), 0, 2 * c], [rotateCw(cell(3)), c, 2 * c], [cell(7), 2 * c, 2 * c],
  ]);
}

/** Tiles of a cols × rows grid, row by row, each `tile` pixels square, pasted into one image; a null tile stays transparent. */
export function grid(tiles: readonly (Rgba | null)[], cols: number, rows: number, tile: number): Rgba {
  if (tiles.length !== cols * rows) throw new Error(`grid: expected ${cols * rows} tiles, got ${tiles.length}`);
  const width = cols * tile;
  const data = new Uint8Array(width * rows * tile * 4);
  tiles.forEach((t, k) => {
    if (!t) return;
    if (t.width !== tile || t.height !== tile) throw new Error(`grid: tile ${k} is ${t.width}×${t.height}, expected ${tile}×${tile}`);
    const x = (k % cols) * tile;
    const y = Math.floor(k / cols) * tile;
    for (let j = 0; j < tile; j++) data.set(t.data.subarray(j * tile * 4, (j + 1) * tile * 4), ((y + j) * width + x) * 4);
  });
  return { width, height: rows * tile, data };
}
