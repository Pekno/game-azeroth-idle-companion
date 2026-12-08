import { WALK_CELL } from '../../src/content/walk-grids.ts';

/*
 * The grid operations the build needs: connected components (the same 8 neighbours with no corner cutting the sim's path-finding uses), the nearest cell of a
 * kind, and cell <-> world conversions. A grid here is a byte a cell (the build packs it at the end).
 */

export interface Frame {
  rows: number;
  cols: number;
  x0: number;
  y0: number;
}

/** The cell of a world point (row, col), possibly outside the grid. */
export const cellOf = (f: Frame, x: number, y: number): [number, number] => [Math.floor((f.x0 - x) / WALK_CELL), Math.floor((f.y0 - y) / WALK_CELL)];
/** The world point of a cell's centre. */
export const centreOf = (f: Frame, k: number): [number, number] => {
  const r = Math.floor(k / f.cols);
  return [f.x0 - (r + 0.5) * WALK_CELL, f.y0 - (k - r * f.cols + 0.5) * WALK_CELL];
};
export const inside = (f: Frame, r: number, c: number): boolean => r >= 0 && c >= 0 && r < f.rows && c < f.cols;

/** Components of the cells `pass` marks, 8-connected without cutting a corner; `lab` 0 is no component, `sizes[label]` its cells. */
export function components(f: Frame, pass: Uint8Array): { lab: Int32Array; sizes: number[] } {
  const { rows: H, cols: W } = f;
  const lab = new Int32Array(W * H);
  const sizes = [0];
  const stack = new Int32Array(W * H);
  let L = 0;
  for (let s = 0; s < W * H; s++) {
    if (!pass[s] || lab[s]) continue;
    L++;
    let sp = 0;
    stack[sp++] = s;
    lab[s] = L;
    let n = 0;
    while (sp) {
      const k = stack[--sp];
      n++;
      const r = (k / W) | 0;
      const c = k - r * W;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const rr = r + dr;
          const cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= H || cc >= W) continue;
          const nk = rr * W + cc;
          if (!pass[nk] || lab[nk]) continue;
          if (dr && dc && (!pass[r * W + cc] || !pass[rr * W + c])) continue;
          lab[nk] = L;
          stack[sp++] = nk;
        }
      }
    }
    sizes.push(n);
  }
  return { lab, sizes };
}

/** The nearest cell (by squared distance, then row, then column) within `max` cells whose test passes, or null. */
export function nearestCell(f: Frame, ok: (k: number) => boolean, r: number, c: number, max: number): { k: number; d2: number } | null {
  let best: { k: number; d2: number; r: number; c: number } | null = null;
  for (let R = 0; R <= max; R++) {
    // A ring at Chebyshev distance R; once a cell is found, the next ring may still hold a nearer one (a corner of this ring is farther than the middle of the next).
    if (best && R * R > best.d2) break;
    for (let dr = -R; dr <= R; dr++) {
      for (let dc = -R; dc <= R; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== R) continue;
        const rr = r + dr;
        const cc = c + dc;
        if (!inside(f, rr, cc) || !ok(rr * f.cols + cc)) continue;
        const d2 = dr * dr + dc * dc;
        if (!best || d2 < best.d2 || (d2 === best.d2 && (rr < best.r || (rr === best.r && cc < best.c)))) best = { k: rr * f.cols + cc, d2, r: rr, c: cc };
      }
    }
  }
  return best ? { k: best.k, d2: best.d2 } : null;
}
