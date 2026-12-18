/*
 * The phases of a lift's ride in the scene (issues #323, #490), from the sim's `heroRide` (how far the ride is, which way it goes). Pure: no picture, no canvas.
 *
 * A lift has two stops, both the client's (render/road-water.ts): the landing at the bottom, a deck on stilts with a ramp up to the car, and the top's walkway, a deck out
 * over nothing from the cliff's edge to the car (the owner, #490: « you should see the lift's deck, in the air (...) there shouldn't be any land beneath it »). Each stop
 * is a feature of the road: the group walks the ramp or the walkway on the road, at the road's pace, before the ride (to the car, `ahead`) and after it (off the car, the
 * stop going by behind). The ride itself is the car's way: it leaves its stop and the scene (up or down), the scene changes from one stop to the other while the car is out
 * of sight (dithered, `cover`), and it comes into the scene to the other stop. The road stands still all the while.
 */

/** The stops: the landing at the bottom, the walkway at the top. */
export type LiftStop = 'landing' | 'top';

/** The car leaves its stop in this share of the ride, the scene changes in the next `SWAP_SHARE`, the car comes in in the rest. */
export const LEAVE_SHARE = 0.4;
export const SWAP_SHARE = 0.12;

export interface LiftView {
  /** A ride is under way (the group is in the car). */
  ride: boolean;
  /** The ride goes down (the stops drawn turned about: the road's way is from the top's cliff to the car, and from the car down the landing's ramp). */
  down: boolean;
  /** The stop the car is at: outside a ride, the one on the road (before the ride the one it leaves, after it the one it came to, until it has gone by); in a ride, the one it
   *  leaves or comes to; null none (and in the swap). */
  stop: LiftStop | null;
  /** How much of the top's walkway is shown over the landing, 0 to 1: during a ride it changes while the car is out of sight, dithered. */
  cover: number;
  /** In a ride, the car's way: `leave` its stop, the `swap` of stops out of sight, `come` to the other one; null outside a ride. */
  phase: 'leave' | 'swap' | 'come' | null;
  /** How far out of the scene the car is, 0 at its stop, 1 out of sight (eased: it sets off slowly and comes to rest slowly). */
  out: number;
  /** How visible the group is: 0 while the car is out of sight. */
  alpha: number;
  /** The road walked when the stop was last placed (px): a stop left behind scrolls with the road from there. */
  x0: number;
  /** Before a ride, how far up the road the car stands from the group (px): the group reaches it as the ride starts. */
  ahead: number;
}

export const noLift = (): LiftView => ({ ride: false, down: false, stop: null, cover: 0, phase: null, out: 0, alpha: 1, x0: 0, ahead: 0 });

const clamp = (v: number): number => Math.max(0, Math.min(1, v));

/** The ride's view at its share `p` (0 to 1), going `down` or up. */
export function liftOf(p: number, down: boolean): Omit<LiftView, 'x0' | 'ahead'> {
  const t = clamp(p);
  const [from, to]: LiftStop[] = down ? ['top', 'landing'] : ['landing', 'top'];
  const base = { ride: true, down, alpha: 1 };
  if (t < LEAVE_SHARE) {
    const u = t / LEAVE_SHARE;
    return { ...base, phase: 'leave', stop: from, out: u * u, cover: down ? 1 : 0 };
  }
  if (t < LEAVE_SHARE + SWAP_SHARE) {
    const u = (t - LEAVE_SHARE) / SWAP_SHARE;
    return { ...base, phase: 'swap', stop: null, out: 1, alpha: 0, cover: down ? 1 - u : u };
  }
  const u = (t - LEAVE_SHARE - SWAP_SHARE) / (1 - LEAVE_SHARE - SWAP_SHARE);
  return { ...base, phase: 'come', stop: to, out: (1 - u) * (1 - u), cover: down ? 0 : 1 };
}
