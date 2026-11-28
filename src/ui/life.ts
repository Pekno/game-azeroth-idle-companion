/*
 * The running game's lifetime. A logout (ui/game-menu.ts) goes back to the character select without reloading the page, so
 * the game that was running is torn down here, and a later one starts on a screen as fresh as a first load's:
 *
 * - `lifeSignal()` is the AbortSignal of the game now running: a listener the game puts on the document, the window or the
 *   screen (which outlive it) is added with `{ signal: lifeSignal() }` and goes with it;
 * - `onLifeEnd(fn)` registers what a module keeps between frames (the key of what it last drew, a cached element), to be put
 *   back as at load;
 * - `snapshotScreen()` keeps the screen's pristine children (taken once, before any game has bound anything to them), and
 *   `endLife()` puts them back: every element the game filled or bound is replaced by a new one.
 */

let ctl = new AbortController();
const ends: Array<() => void> = [];
let pristine: Node[] | null = null;

/** The signal of the game running now: aborted when it is torn down. */
export const lifeSignal = (): AbortSignal => ctl.signal;

/** `fn` runs when the running game is torn down (once per game: it stays registered for the next). */
export function onLifeEnd(fn: () => void): void {
  ends.push(fn);
}

/** Keeps a copy of the screen's children as the page serves them (the game's HUD and windows, empty). Call it once, before the first game. */
export function snapshotScreen(screen: HTMLElement): void {
  if (!pristine) pristine = Array.from(screen.children, (c) => c.cloneNode(true));
}

/** Tears the running game's UI down: its listeners go, the screen's children are replaced by the pristine ones, the modules forget. */
export function endLife(screen: HTMLElement): void {
  ctl.abort();
  ctl = new AbortController();
  if (pristine) screen.replaceChildren(...pristine.map((c) => c.cloneNode(true)));
  for (const fn of ends) fn();
}
