/*
 * The frame clocks of the baked sheets (assets/sheets.ts holds each row's timing): a row has its frames evenly spaced
 * over one cycle of the client's clip, so a frame lasts `ms` of time or `px` of ground. Pure; DOM-free.
 */

/** The frame (of `n`) at `now` ms, a frame lasting `ms`; `k` offsets one from another. */
export const frameByTime = (now: number, ms: number, k = 0, n = 4): number => (((Math.floor(now / ms) + k) % n) + n) % n;

/** The frame (of `n`) after `dist` px of ground, a frame covering `px`: the feet never slide. Direction does not matter. */
export const frameByDistance = (dist: number, px: number, k = 0, n = 4): number => (Math.floor(Math.abs(dist) / px) + k) % n;

/** The frame of a one-shot row `since` ms after it began, a frame lasting `ms`: played through, then held on the last one. */
export const frameOnce = (since: number, ms: number, n = 4): number => Math.min(n - 1, Math.max(0, Math.floor(since / ms)));

/**
 * The shortest a frame of a fall lasts (ms): the bake takes a fall's frames over its drop (tools/bake-models landFall),
 * and a few creatures drop in a flash in the client; the fall still shows.
 */
export const FALL_FRAME_MS = 90;

/** The frame of a fall (a creature's `dead` row, a character's `lying`) `since` ms after it began, a frame lasting `ms` (at least FALL_FRAME_MS). */
export const fallFrame = (since: number, ms: number, n = 4): number => frameOnce(since, Math.max(FALL_FRAME_MS, ms), n);
