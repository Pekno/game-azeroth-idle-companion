import { describe, expect, it } from 'vitest';
import { BAG_SIZES } from '../../src/assets/frames.ts';
import { BAG_GAP, BOX_W, planBags, planWidth, type BagPlan } from '../../src/ui/bag-layout.ts';
import { CLIENT } from './helpers/content.ts';
import { pictureSize, type ClientPicture } from '../../src/assets/types.ts';

/*
 * Where the bag window's frames go (ui/bag-layout.ts): the client's containers stack upward from the backpack and wrap into a
 * column to the left; the picked item's box rides above a stack with room for it, else it has a column of its own; the frames
 * shrink only when the columns would run out of width. Heights are the client's real ones (client.json).
 */

const art = (CLIENT as { art: Record<string, ClientPicture> }).art;
const high = (id: string): number => pictureSize(art[id])[1];
const wide = pictureSize(art.bagFrame)[0];
/** The screen's room: 600 high less the 6 px margin, the HUD's 66 and the 6 px gap (the outing bar's 66 on top of them when it shows), 960 wide less the margins. */
const AVAIL = { up: 600 - 6 - 72, bar: 600 - 6 - 72 - 66 };
const WIDTH = 960 - 6 - 8;
const BOX = 240;

/** The window's blocks: the backpack, then a frame a bag (the bag slots are on the main menu bar's strip, not in the window). */
const heights = (bags: readonly number[]): number[] => [high('bagFrame'), ...bags.map((n) => high(`bag${n}Frame`))];
const plan = (bags: readonly number[], avail: number): BagPlan => planBags({ heights: heights(bags), frameW: wide, avail, width: WIDTH, box: BOX });

/** Every combination of 0 to 4 bags of any size. */
function* combos(): Generator<number[]> {
  yield [];
  for (const a of BAG_SIZES) {
    yield [a];
    for (const b of BAG_SIZES) {
      yield [a, b];
      for (const c of BAG_SIZES) {
        yield [a, b, c];
        for (const d of BAG_SIZES) yield [a, b, c, d];
      }
    }
  }
}

describe('the bag window’s layout', () => {
  it('the client’s frames are the sizes the layout counts on', () => {
    expect(wide).toBe(64);
    expect(high('bagFrame')).toBe(80);
    expect(BAG_SIZES.map((n) => high(`bag${n}Frame`))).toEqual([32, 39, 45, 52, 59, 66, 73, 80, 85]);
  });

  it('with no bag, the backpack alone, and the box beside it while the outing bar takes the room above', () => {
    const p = plan([], AVAIL.bar);
    expect(p.k).toBe(3);
    expect(p.columns[0]).toEqual([0]);
    // 240 and the gap leave 212 px: the box (240) has a column of its own.
    expect(p.boxColumn).toBe(1);
    expect(p.columns[1]).toEqual([]);
    expect(p.boxMax).toBe(AVAIL.bar);
    // Without the outing bar the box rides above the backpack.
    const up = plan([], AVAIL.up);
    expect(up.boxColumn).toBe(0);
    expect(up.boxMax).toBe(AVAIL.up - 80 * 3 - BAG_GAP);
  });

  it('with nothing picked there is no box: no column of its own, and the room it took goes back to the frames', () => {
    const none = (bags: readonly number[], avail: number): BagPlan => planBags({ heights: heights(bags), frameW: wide, avail, width: WIDTH, box: 0 });
    // With the outing bar up and no bag, the box took a column; without it, the backpack alone.
    const p = none([], AVAIL.bar);
    expect(p).toEqual({ k: 3, columns: [[0]], boxColumn: -1, boxMax: 0 });
    expect(planWidth(p, wide)).toBe(wide * 3);
    // A column's top is the frames', never held back for a box: four 18-cell bags still fit at the usual scale.
    for (const bags of [[], [18], [18, 18, 18, 18]]) {
      const q = none(bags, AVAIL.bar);
      expect(q.boxColumn).toBe(-1);
      expect(q.columns.every((c) => c.length > 0)).toBe(true);
      expect(planWidth(q, wide)).toBeLessThanOrEqual(planWidth(plan(bags, AVAIL.bar), wide));
    }
  });

  it('a short stack carries the box above it', () => {
    const p = planBags({ heights: [15, 32], frameW: 64, avail: 520, width: WIDTH, box: BOX });
    expect(p.boxColumn).toBe(0);
    // What is left above the stack, less the gap before the box.
    expect(p.boxMax).toBe(520 - (15 * 3 + BAG_GAP + 32 * 3) - BAG_GAP);
  });

  it('every stack, at any bags and with or without the outing bar, fits the screen: no column too high, none past the left edge', () => {
    let n = 0;
    let shrunk = 0;
    for (const bags of combos()) {
      for (const avail of [AVAIL.up, AVAIL.bar]) {
        const h = heights(bags);
        const p = plan(bags, avail);
        // Each block once, in order, and the backpack at the right-hand column's foot.
        expect(p.columns.flat()).toEqual(h.map((_, i) => i));
        expect(p.columns[0][0]).toBe(0);
        p.columns.forEach((c, i) => {
          const used = c.reduce((sum, b, j) => sum + h[b] * p.k + (j ? BAG_GAP : 0), 0);
          expect(used).toBeLessThanOrEqual(avail);
          if (i === p.boxColumn) expect(used + (c.length ? BAG_GAP : 0) + BOX).toBeLessThanOrEqual(avail);
        });
        // The box is never cut off where it stands: its room is at least what it needs.
        expect(p.boxMax).toBeGreaterThanOrEqual(BOX);
        expect(planWidth(p, wide)).toBeLessThanOrEqual(WIDTH);
        if (p.k < 3) shrunk++;
        n++;
      }
    }
    expect(n).toBe(2 * (1 + 9 + 81 + 729 + 6561));
    // The usual bags keep the client's scale; only the crowded screens shrink.
    expect(shrunk).toBeGreaterThan(0);
    expect(plan([6, 8, 10, 12], AVAIL.up).k).toBe(3);
    expect(plan([20, 20, 20, 20], AVAIL.bar).k).toBeLessThan(3);
  });

  it('with the Town window open, the frames keep right of it: the room is from its edge and a gap, the scale shrinking before a column would cross it (issue #67)', () => {
    // The window: 256 px from the screen's left (right of the player frame, issue #183), 540 wide (the merchant frame at ×3); the bag window's own right margin 8 px.
    const townRight = 256 + 540;
    for (const screen of [1152, 1512]) {
      const room = screen - 8 - (townRight + BAG_GAP);
      let shrunk = 0;
      for (const bags of combos()) {
        for (const avail of [AVAIL.up, AVAIL.bar]) {
          const open = planBags({ heights: heights(bags), frameW: wide, avail, width: room, box: BOX });
          const shut = planBags({ heights: heights(bags), frameW: wide, avail, width: screen - 8 - 6, box: BOX });
          // The columns never run into the window, and the window's room never gives a bigger scale than the whole screen's.
          expect(planWidth(open, wide), `${screen}: ${bags}`).toBeLessThanOrEqual(room);
          expect(open.k).toBeLessThanOrEqual(shut.k);
          if (open.k < shut.k) shrunk++;
        }
      }
      // (At 1152 the room is 344 px: one column at ×3, two at ×2; at 1512 it is 704: three at ×3.)
      if (screen === 1152) expect(shrunk).toBeGreaterThan(0);
    }
    // The backpack and two 20-cell bags, each in a column of its own under the outing bar, and the box's column: 3 × 192 + 192 + 16 = 784 px at ×3,
    // over the 344 px of room at 1152 and the 704 of 1512: ×2 at both; the vendor's bags alone (four of 8 cells) stay ×3 at 1512.
    const crowded = (width: number) => planBags({ heights: heights([20, 20]), frameW: wide, avail: AVAIL.bar, width, box: BOX }).k;
    expect(crowded(1152 - 8 - (796 + BAG_GAP))).toBe(2);
    expect(crowded(1512 - 8 - (796 + BAG_GAP))).toBe(2);
    expect(planBags({ heights: heights([8, 8, 8, 8]), frameW: wide, avail: AVAIL.bar, width: 1512 - 8 - (796 + BAG_GAP), box: BOX }).k).toBe(3);
  });

  it('the columns grow to the left in order, the stacks wrapping where the next frame would pass the top', () => {
    // Three 20-cell bags with the backpack: 240 + 255, then 255 + 255 in the next column.
    const p = plan([20, 20, 20], AVAIL.up);
    expect(p.k).toBe(3);
    expect(p.columns.slice(0, 2)).toEqual([[0, 1], [2, 3]]);
    expect(planWidth(p, wide)).toBeLessThanOrEqual(WIDTH);
    // A column of a bag alone keeps the frame's width; the box widens only the one it stands in.
    const w = planWidth({ k: 3, columns: [[0, 1], []], boxColumn: 1, boxMax: 400 }, wide);
    expect(w).toBe(64 * 3 + BAG_GAP + BOX_W);
  });
});
