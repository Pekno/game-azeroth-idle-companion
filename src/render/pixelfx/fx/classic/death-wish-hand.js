import { fit } from "../../core/index.js";
import { HAND_RED, handHeat } from "./_warrior-shouts.js";

// Death Wish's cast at the hand, read from the classic client's own model (spells/deathwish_state_hand.m2, put on both hands when the
// spell is cast and kept while it lasts): the red smoke puffs of the rage hand (half as many: 20 a second), faint gold-to-red rings (5 a
// second) and, Death Wish's own, a starburst of eight rays red going orange going gold, swelling from a point to 5 px over 0.75 s and
// shrinking back, 2.5 a second a few px from the hand. Here it is the burst of that, half a second of emission, ending empty.
// On purpose: larger than the client's (1.5 times: its stars are 5 px), a glow under it, and more stars (6 a second) for the short burst;
// the director plays it on each hand.

const D = 2.0;

export const meta = {
  name: "Death Wish hand (flash)",
  desc: "A warrior's hand flaring for Death Wish: a red pool with a gold heart, red smoke puffs, drifting rings and starbursts that swell red to orange to gold and fade. One per hand.",
  tags: ["classic", "death wish", "rage", "warrior", "hand", "cast", "star", "one-shot"],
  size: [44, 44],
  origin: [22, 22],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = one hand; grow: the size of the client's particles; puffs, rings, stars: per second
  options: { palette: HAND_RED, puffs: 20, rings: 5, stars: 6, grow: 1.5, k: 1, seed: 6 },
};

export function draw(p, t, o) {
  handHeat(p, t, fit(o.palette, 8), o, "shot", 0.5);
}
