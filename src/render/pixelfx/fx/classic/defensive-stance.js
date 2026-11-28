import { fit, hex, WHITE } from "../../core/index.js";
import { D, pop, stars, sparks, shield, halo } from "./_warrior-stances.js";

// The warrior's Defensive Stance, read from the classic client's own model (spells/defensivestance_impact_head.m2, on the head for 3 s
// while the caster roars): a militia shield (gold-rimmed, orange field, a silver winged crest) pops out over the head, swells to 1.65 x
// in 0.1 s, settles and holds, while blue-white-cyan four-point stars (#002aff / #4800ff, white, #00f6ff) wink round it and a dozen
// pale yellow sparks fly up at 0.1 s; it shrinks away at 3 s. Shared structure with the other stances: see _warrior-stances.js.
// On purpose: stars wider than the client's, drawn over the whole icon (see _warrior-stances.js).

export const DEFENSE = ["#050b2a", "#0e1f7a", "#1f3df0", "#3a66ff", "#00a8ff", "#00f6ff", "#c8fcff", "#ffffff"];

export const meta = {
  name: "Defensive Stance",
  desc: "A stance taken: a gold-rimmed shield pops out over the caster's head, blue-white-cyan stars winking round it, pale sparks thrown up, shrinking away after three seconds.",
  tags: ["classic", "warrior", "stance", "defensive", "shield", "head", "buff", "character", "one-shot"],
  size: [56, 72],
  origin: [28, 60],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); palette: the stars' and the glow's ramp, dark to bright
  options: { palette: DEFENSE, h: 28, seed: 5 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -(o.h * 0.8 + 12), s = pop(t);
  // the glow is warm (the shield's gold) with a blue edge, the stars are the cold ones
  p.glow(0, cy, 12 * s, C[3], 0.22);
  p.glow(0, cy, 8 * s, hex("#f3d532"), 0.14);
  if (t < 0.25) p.glow(0, cy, 13, hex("#fff3c0"), 0.45 * (1 - t / 0.25));
  shield(p, 0, cy, s, 1);
  stars(p, t, 0, cy, o.seed, [C[3], WHITE, C[5]]);
  sparks(p, t, 0, cy, o.seed + 9, [hex("#f3d532"), hex("#f3e17d")]);
}
