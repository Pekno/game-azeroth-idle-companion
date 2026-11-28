import { fit } from "../../core/index.js";
import { HAND_RED, handHeat } from "./_warrior-shouts.js";

// Death Wish while it lasts, at each hand: read from the classic client's own model (spells/deathwish_state_hand.m2, a state held on both
// hands, its Stand sequence one second long): red smoke puffs spun off the hand (20 a second, 0.7 s, shrinking), faint gold-then-red rings
// (5 a second, 1.2 s) and its own starburst, eight rays red then orange then gold, swelling from a point to 5 px and back over 1.5 s,
// 2.5 a second twinkling a few px from the hand.
// On purpose: one and a half times the client's size, a slow beat in the glow; the director plays it on each hand.

const D = 1.0;

export const meta = {
  name: "Death Wish hand (held)",
  desc: "A warrior's hand burning while Death Wish lasts: a red pool with a gold heart, smoke puffs, rings and starbursts that swell red to gold. Loops, one per hand.",
  tags: ["classic", "death wish", "rage", "warrior", "hand", "aura", "star", "loop"],
  size: [44, 44],
  origin: [22, 22],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // origin = one hand; grow: the size of the client's particles; puffs, rings, stars: per second
  options: { palette: HAND_RED, puffs: 20, rings: 5, stars: 3, grow: 1.5, k: 1, seed: 6 },
};

export function draw(p, t, o) {
  handHeat(p, t, fit(o.palette, 8), o, "loop");
}
