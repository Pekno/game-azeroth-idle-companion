/*
 * The reading hold: while the pointer moves over a window whose time runs against the player (the quest giver's frame,
 * the Town window, the loot window, the group invitation, a loot roll, the finder's proposal), the UI stops advancing
 * the sim (ui/app.ts `play`): the player reads, the game holds (« lecture » on the speed line). Nothing reaches the sim,
 * it is only given no time, so a seed and its journal still replay the session.
 *
 * The pointer must move over the window: one popping up under a mouse left still doesn't count (an absent player pays
 * its time), and READ_IDLE_MS without a move lets go. A window that no longer waits on the player (shut, the roll
 * called, the proposal accepted) lets go for good: the next one must be moved over again.
 */

import { onLifeEnd } from './life.ts';

/** Real ms without the pointer moving over the window after which the hold lets go (the player left the mouse there). */
const READ_IDLE_MS = 30_000;

/** The window read now: whether it still waits on the player (null: none). */
let read: (() => boolean) | null = null;
/** When the pointer last moved over it (real ms). */
let movedAt = -Infinity;

/** The pointer moving over `el` holds the game while `waits()`: the window is there and its time runs for the player. */
export function holdOver(el: HTMLElement, waits: () => boolean): void {
  el.addEventListener('pointermove', (e) => {
    // A move the browser makes up under a still mouse (the page laid out again) isn't the player's.
    if ((!e.movementX && !e.movementY) || !waits()) return;
    read = waits;
    movedAt = performance.now();
  });
  // Whichever window it was (one drawn again is a new element under the pointer): the next one's move comes after.
  el.addEventListener('pointerleave', letGo);
}

/** Lets go (a teleport closes every window). */
export function letGo(): void {
  read = null;
}

/** Each frame: does the game hold? */
export function readingHold(): boolean {
  if (read && !read()) read = null;
  return !!read && performance.now() - movedAt < READ_IDLE_MS;
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  read = null;
  movedAt = -Infinity;
});
