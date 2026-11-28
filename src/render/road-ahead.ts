import { W } from './stage.ts';

/*
 * The sight rule of what stands on the road ahead of the group (a resource node, a pack, a visitor): it takes its spot on
 * the ground out of sight, past the right edge, and the road brings it into view; nothing fades in inside the view, but
 * what is already in sight when first placed (the page opened, a walk skipped, a guess that jumped). View state only.
 */

export interface Sighted {
  /** Its spot on the ground (its middle on screen: `gx` − the road walked). It follows the guess until seen, then stays put. */
  gx: number;
  /** Has it come into sight (its edge crossed the right edge)? */
  seen: boolean;
  /** It came into sight without the ground bringing it (the first frame of a page, a skipped walk, a guess that jumped): it fades in from `born` (game time). */
  fade: boolean;
  born: number;
}

/**
 * One frame of an entity not seen yet: its spot follows the guess `gx`; it becomes seen once its near edge (`half` px
 * from its middle, at `screenX`) is inside the view. It fades in only when the ground did not bring it: `moved` is the
 * road walked since the last frame, so an edge that crossed this frame is further than that past the edge before.
 */
export function sight(e: Sighted, gx: number, screenX: number, half: number, moved: number, now: number): void {
  if (e.seen) return;
  e.gx = gx;
  if (screenX - half >= W) return;
  e.seen = true;
  e.fade = screenX - half < W - Math.max(0, moved) - 1;
  if (e.fade) e.born = now;
}

/** How much of it shows: it fades in over `ms` when it did not come with the ground. */
export const sightAlpha = (e: Sighted, now: number, ms: number): number => (e.fade ? Math.max(0, Math.min(1, (now - e.born) / ms)) : 1);
