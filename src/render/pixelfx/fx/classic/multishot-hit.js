import { shower } from "./_shots.js";

// The Multi-Shot landing on a body, read from the classic client's own impact (spells/multishot_impact.m2, on the chest, 0.37 s): a
// shower of tiny specks (a flare, swelling to a hundred a second at 0.27 s, thrown out at 27 px a second in every direction for a
// second, going from blue through gold to green) and a few spinning arms (gradient64flipa, blue, gold, blue). Quiet beside the
// arcane impact: the arrow's own thud (classic/shot-hit) carries the blow and this is the gold in the air round it.

const D = 1.1;

export const meta = {
  name: "Multi-Shot hit (client)",
  desc: "A Multi-Shot landing: a shower of blue, gold and green specks thrown out and a few spinning glint arms, in the air where the arrow bites.",
  tags: ["classic", "projectile", "impact", "hit", "hunter", "multi-shot", "shot", "one-shot"],
  size: [64, 56],
  origin: [32, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = the struck point
  options: { seed: 5 },
};

/** The client's colours: the specks, the arms. */
export const MULTISHOT_HIT = { speck: ["#3c5bfb", "#f5e100", "#93e923"], arm: ["#003cb7", "#e8c500", "#086fc6"] };

export function draw(p, t, o) {
  shower(p, t, o, MULTISHOT_HIT);
}
