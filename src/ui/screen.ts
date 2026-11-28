import { setViewWidth } from '../render/stage.ts';
import { fitCursor } from './cursor.ts';
import { $ } from './kit.ts';
import { layoutFor, SCENE_K } from './layout.ts';
import { onLifeEnd } from './life.ts';

export { boxFor, layoutFor, MAX_SCREEN_W, MIN_SCREEN_W, SCREEN_STEP } from './layout.ts';

/*
 * The game is a screen of fixed height (648) and a width that follows the window's ratio (1152 at 16:9 to 1512 at 21:9, in
 * steps of 12 so the scene's canvas, a third of it, is a multiple of 4 wide), scaled with transform: scale(K).
 * All HUD positions are screen pixels; rel() converts page boxes back to them. The screen's size lives here and nowhere
 * else: read it with screenW() / screenH() when it is needed (never keep it in a module constant), style with the
 * --sw / --sh custom properties on #screen, and subscribe to onScreenResize() for what is laid out by script.
 */

let sw = 1152;
let sh = 648;
let K = 1;
let ready = false;

/** The screen's width in its own pixels (1152 at 16:9, up to 1512 at 21:9; it changes at run time). */
export const screenW = (): number => sw;
/** The screen's height in its own pixels. */
export const screenH = (): number => sh;

const listeners: Array<() => void> = [];
// The HUD of a game torn down by a logout (ui/life.ts) no longer follows the screen.
onLifeEnd(() => (listeners.length = 0));
/** Subscribes to a change of the screen's width (the scene's canvases and the render are already followed: this is for the HUD laid out by script). */
export function onScreenResize(fn: () => void): void {
  listeners.push(fn);
}

function fit(): void {
  const wrap = $('wrap');
  const screen = $('screen');
  const lay = layoutFor(wrap.clientWidth, wrap.clientHeight);
  K = lay.k;
  if (lay.screenW !== sw) setScreenSize(lay.screenW, sh);
  screen.style.transform = `translate(${lay.dx}px,0) scale(${K})`;
  fitCursor(K);
}

/**
 * Sets the screen's size: writes --sw / --sh (px) on #screen, sets the scene's canvases to a third of it (the render's view
 * with it: setViewWidth; a canvas drawn at another size is cleared, the next frame paints it again), and tells the HUD.
 */
export function setScreenSize(w: number, h: number): void {
  const changed = w !== sw;
  sw = w;
  sh = h;
  const s = $('screen').style;
  s.setProperty('--sw', `${w}px`);
  s.setProperty('--sh', `${h}px`);
  const view = setViewWidth(w / SCENE_K);
  for (const c of document.querySelectorAll<HTMLCanvasElement>('canvas.world')) if (c.width !== view) c.width = view;
  if (changed) for (const fn of listeners) fn();
}

/** Scales the screen to its frame. Called before the creation screen, and again (no-op) by the app. */
export function initScreen(): void {
  if (ready) return;
  ready = true;
  // (--sw and --sh are written whatever the width: calc()s in the CSS use them with no fallback.)
  setScreenSize(sw, sh);
  fit();
  new ResizeObserver(fit).observe($('wrap'));
  window.addEventListener('resize', fit);
}

/** A point of the page (a pointer event's clientX and clientY) in screen pixels. */
export function screenPoint(x: number, y: number): { x: number; y: number } {
  const s = $('screen').getBoundingClientRect();
  return { x: (x - s.left) / K, y: (y - s.top) / K };
}

export function rel(el: Element): { x: number; y: number; r: number; b: number } {
  const s = $('screen').getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: (r.left - s.left) / K, y: (r.top - s.top) / K, r: (r.right - s.left) / K, b: (r.bottom - s.top) / K };
}
