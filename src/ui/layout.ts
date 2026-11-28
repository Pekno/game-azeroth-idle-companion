/* How the page's box and the screen's width follow the window (DOM-free: the tests read it; ui/screen.ts applies it). */

/** The narrowest and the widest screen (16:9 and 21:9), the step between widths, and the scene's pixels per screen pixel (1 / FRAME_K). */
export const MIN_SCREEN_W = 1152;
export const MAX_SCREEN_W = 1512;
export const SCREEN_STEP = 12;
export const SCREEN_H = 648;
/** The scene's canvas pixels are shown this many screen pixels wide. */
export const SCENE_K = 3;
/** The page's box (main.css .wrap, index.html): displayed from 960 to 1920 px wide. */
const MIN_DISPLAY = 960;
const MAX_DISPLAY = 1920;

/**
 * The box the page gives the game in a window (what main.css's .wrap computes, mirrored here for the tests and the table in
 * docs/ui.md): the largest box of the window's ratio, taken between 16:9 and 21:9, at most 1920 px wide and at least 960.
 */
export function boxFor(winW: number, winH: number): { width: number; height: number } {
  const width = Math.min(MAX_DISPLAY, Math.max(MIN_DISPLAY, Math.min(winW, (winH * 21) / 9)));
  const height = Math.max((width * 9) / 21, Math.min(winH, (width * 9) / 16));
  return { width, height };
}

/**
 * What a box gives the game: the screen's width in its own pixels (the box's ratio at the screen's height, snapped down to a
 * step, within 16:9 to 21:9), the scale K, and how far the screen is shifted right to sit in the middle of the box (the
 * snapped-off remainder, under one step).
 */
export function layoutFor(boxW: number, boxH: number): { screenW: number; k: number; dx: number } {
  const k = boxH / SCREEN_H || 1;
  // (A pixel of slack: a box rounded to whole pixels, 1679 x 720, is still 21:9.)
  const wide = Math.floor(((SCREEN_H * boxW) / boxH + 1) / SCREEN_STEP) * SCREEN_STEP;
  const screenW = Math.max(MIN_SCREEN_W, Math.min(MAX_SCREEN_W, Number.isFinite(wide) ? wide : MIN_SCREEN_W));
  return { screenW, k, dx: Math.max(0, (boxW - screenW * k) / 2) };
}
