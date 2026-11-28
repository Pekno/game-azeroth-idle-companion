import { fit, hex, WHITE } from "../../core/index.js";
import { D, pop, stars, sparks, maces, halo } from "./_warrior-stances.js";

// The warrior's Battle Stance, read from the classic client's own model (spells/battlestance_impact_head.m2, on the head for 3 s while the
// caster roars): two crossed spiked maces (mace_1h_spiked_a_02) pop out over the head in an orange-red glow (#f27100 and #f21100),
// swell to 1.65 x in 0.1 s, settle and hold, while red-white-gold four-point stars wink round them and a dozen red sparks fly up at
// 0.1 s; it all shrinks away at 3 s. Shared structure with the defensive and berserker stances: see _warrior-stances.js.
// On purpose: stars wider than the client's, drawn over the whole icon (see _warrior-stances.js).

export const BATTLE = ["#1a0604", "#4a0e08", "#8c1a0c", "#d4320f", "#f27100", "#ff9a3a", "#ffe4ce", "#ffffff"];

export const meta = {
  name: "Battle Stance",
  desc: "A stance taken: two crossed spiked maces pop out over the caster's head in an orange-red glow, red-white-gold stars winking round them, sparks thrown up. Three seconds.",
  tags: ["classic", "warrior", "stance", "battle", "maces", "head", "buff", "character", "one-shot"],
  size: [56, 72],
  origin: [28, 60],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); palette: the glow's ramp, dark to bright
  options: { palette: BATTLE, h: 28, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -(o.h * 0.8 + 12), s = pop(t);
  p.glow(0, cy, 12 * s, C[4], 0.3);
  // a short flare as it pops
  if (t < 0.25) p.glow(0, cy, 13, C[5], 0.4 * (1 - t / 0.25));
  maces(p, 0, cy, s, 1, C);
  stars(p, t, 0, cy, o.seed, [hex("#ff2a10"), WHITE, hex("#fddc00")]);
  sparks(p, t, 0, cy, o.seed + 9, [hex("#ff5a3a"), hex("#ff9a3d")]);
}
