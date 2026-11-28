/*
 * Where the bag window's frames go (ui/windows.ts bagFramed), pure and DOM-free. WoW's rule: the frames stack upward from the
 * backpack at the screen's right, and the one that would run past the top starts a new column to the left. The backpack is
 * the first block of the first column (the bag slots are on the main menu bar's strip, under the window). The picked stone's or
 * supply's box (a bag item has none) rides above the stack of the first column that has room for it (the one nearest the
 * backpack), else it has a column of its
 * own on the left. When the columns would run out of width (four 20-cell bags with the outing bar up leave no room for five
 * frames and a box), the frames are drawn at a smaller scale, never off the screen. With nothing picked there is no box at all
 * (its room is given back to the frames).
 */

/** The gap between two frames and between two columns, in screen pixels. */
export const BAG_GAP = 4;

/** The picked stone's or supply's box, in screen pixels: as wide as a bag frame at the usual scale (64 px × 3). */
export const BOX_W = 192;

/** The scales tried, from the client's usual (FRAME_K) down. */
export const BAG_SCALES: readonly number[] = [3, 2, 1];

export interface BagPlan {
  /** Screen pixels per pixel of the frames: the first of `BAG_SCALES` where everything fits. */
  k: number;
  /** The columns from the right (the backpack's) to the left: each one's blocks from the bottom up, as indices into `heights`. */
  columns: number[][];
  /** The column that holds the box, above its blocks (a column of its own, with no block, when none had the room); -1 with no box. */
  boxColumn: number;
  /** The most the box may be high where it stands: the room left in its column (a column of its own: all of `avail`). */
  boxMax: number;
}

export interface BagFit {
  /** The blocks' heights in pixels of the frames, from the first stacked (the backpack) up, then the next frames in order. */
  heights: readonly number[];
  /** A frame's width in pixels of the frames. */
  frameW: number;
  /**
   * The room, in screen pixels: height from the floor to the top margin, width from the right margin to the left one (while the Town
   * window is open, at the screen's left, the left one is its right edge and a gap: the frames never cover it, issue #67).
   */
  avail: number;
  width: number;
  /** The height the box needs to read without scrolling, in screen pixels; 0: nothing is picked, the window has no box. */
  box: number;
}

/**
 * The columns at each scale in turn, the first that fits the width. The stack of a column never passes `avail`; a block
 * taller than it (never, at the real sizes) stands alone.
 */
export function planBags(o: BagFit): BagPlan {
  let plan!: BagPlan;
  for (const k of BAG_SCALES) {
    const columns: number[][] = [[]];
    const used = [0];
    o.heights.forEach((h, i) => {
      let c = columns.length - 1;
      const need = h * k + (columns[c].length ? BAG_GAP : 0);
      if (columns[c].length && used[c] + need > o.avail) {
        columns.push([]);
        used.push(0);
        c++;
      }
      used[c] += h * k + (columns[c].length ? BAG_GAP : 0);
      columns[c].push(i);
    });
    // No box (nothing picked): no room kept for it, no column of its own.
    if (o.box <= 0) {
      plan = { k, columns, boxColumn: -1, boxMax: 0 };
      if (planWidth(plan, o.frameW) <= o.width) return plan;
      continue;
    }
    // The box: above the first stack with the room for it, else a column of its own.
    let boxColumn = used.findIndex((u) => o.avail - u - BAG_GAP >= o.box);
    let boxMax = boxColumn < 0 ? o.avail : o.avail - used[boxColumn] - BAG_GAP;
    if (boxColumn < 0) {
      columns.push([]);
      boxColumn = columns.length - 1;
    }
    plan = { k, columns, boxColumn, boxMax };
    if (planWidth(plan, o.frameW) <= o.width) return plan;
  }
  return plan;
}

/** The columns' width side by side, in screen pixels: the box widens the column it stands in. */
export function planWidth(plan: BagPlan, frameW: number): number {
  const wide = plan.columns.map((c, i) => Math.max(c.length ? frameW * plan.k : 0, i === plan.boxColumn ? BOX_W : 0));
  return wide.reduce((n, w) => n + w, 0) + BAG_GAP * (plan.columns.length - 1);
}
