/*
 * The phases of a lift's ride in the scene (issue #323), from the sim's `heroRide` (how far the ride is, how long it takes, which way it goes). Pure: no picture, no canvas.
 *
 * The client's lift has a wooden landing at its lowest stop: a deck on stilts a dozen yards over the ground, a ramp up to it from the ground and the car at the deck's
 * level. The scene draws that landing (render/road-water.ts) and the group walks the ramp: on the way up it climbs it onto the car, the car rises and takes the group out of
 * the scene (the mesa's top is the road's own ground: the group is back on it, as if the road had gone on); on the way down the group comes into the scene on the car, which
 * lowers onto the landing, and walks down the ramp (the landing's picture turned the other way round, so the ramp leads the way the road goes) and on along the road.
 * What leaves or comes into the scene (the car, the landing, the group) does it by a fade, not a pop.
 *
 * The landing is a feature of the road: it comes up the road to the group before an ascent (`ahead`) and goes by behind it after a descent, and the group walking the ramp
 * is the road going by (render/walk.ts advances the scenery by the walk's share of the landing's length), so the legs, the scenery and the ramp agree.
 */

/** The ramp's walk takes at most this share of a ride (a short ride gives it less than the road's own pace needs). */
export const BOARD_SHARE = 0.3;
/** How long the group fades out of the top stop and into it, ms. */
export const TURN_MS = 700;
/** How far the car rises out of the scene (up) or lowers into it (down), px. */
export const RISE_PX = 80;
/** The car and the landing fade in and out in this many ms. */
export const LIFT_EASE_MS = 260;

export interface LiftView {
  /** A ride is under way (the group is part of the lift's scene). */
  ride: boolean;
  /** How present the landing and the car are, 0 to 1. */
  k: number;
  /** How far the car stands over its lowest stop, px (0, or negative: up). */
  dy: number;
  /** Whether the ride goes down (the landing is then drawn turned about, its ramp on the road's side). */
  down: boolean;
  /** How far the group is along the ramp's walk: 0 at its foot (up) or on the car (down), 1 on the car (up) or at the foot (down). */
  walk: number;
  /** The group is at the lowest stop, on the landing or the car; else it stands on the road's ground. */
  on: boolean;
  /** The group walks the ramp now (legs moving). */
  moving: boolean;
  /** How visible the group is, 0 to 1. */
  alpha: number;
  /** The road walked when the ride ended (px): the landing it leaves behind scrolls with the road from there. */
  x0: number;
  /** Before an ascent, how far up the road the landing's ramp is from the group (px). */
  ahead: number;
}

export const noLift = (): LiftView => ({ ride: false, k: 0, dy: 0, down: false, walk: 1, on: false, moving: false, alpha: 1, x0: 0, ahead: 0 });

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (u: number): number => u * u * (3 - 2 * u);

/** The ride's phase `p` (0 to 1) of `ms` ms going `down` or up, the walk of the ramp taking `boardMs` ms at the road's pace (less on a short ride). */
export function liftOf(p: number, ms: number, down: boolean, boardMs: number): Omit<LiftView, 'x0' | 'ahead'> {
  const t = clamp(p) * ms;
  const board = Math.min(boardMs, ms * BOARD_SHARE);
  const turn = Math.min(TURN_MS, ms * 0.12);
  const base = { ride: true, down, dy: 0, walk: 1, on: true, moving: false, k: 1, alpha: 1 };
  if (!down) {
    // Up: the walk up the ramp onto the car, the rise out of the scene, the group back on the road's ground.
    if (t < board) return { ...base, walk: smooth(t / board), moving: true };
    if (t < ms - turn) {
      const u = (t - board) / Math.max(1, ms - turn - board);
      const gone = smooth(clamp((u - 0.35) / 0.6));
      return { ...base, dy: -RISE_PX * smooth(u), k: 1 - gone, alpha: 1 - gone };
    }
    return { ...base, k: 0, on: false, alpha: clamp((t - (ms - turn)) / turn) };
  }
  // Down: the group fades out of the road's ground, the car lowers onto the landing with it, the walk down the ramp.
  if (t < turn) return { ...base, k: 0, on: false, alpha: 1 - t / turn, walk: 0 };
  if (t < ms - board) {
    const u = (t - turn) / Math.max(1, ms - board - turn);
    const came = smooth(clamp(u / 0.5));
    return { ...base, dy: -RISE_PX * (1 - smooth(u)), k: came, alpha: came, walk: 0 };
  }
  return { ...base, walk: smooth((t - (ms - board)) / board), moving: true };
}
