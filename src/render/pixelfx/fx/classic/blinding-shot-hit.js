import { shower } from "./_shots.js";

// The Tranquilizing Shot landing on a body, read from the classic client's own impact (spells/blindingshot_impact.m2, on the chest,
// 0.37 s): the Multi-Shot's two emitters in other colours, a shower of tiny specks (blue, then lavender, then yellow) and a few
// spinning arms (deep blue, pale blue and a mid blue).

const D = 1.1;

export const meta = {
  name: "Tranquilizing Shot hit (client)",
  desc: "A Tranquilizing Shot landing: a shower of blue, lavender and yellow specks thrown out and a few spinning pale-blue glint arms, in the air where the arrow bites.",
  tags: ["classic", "projectile", "impact", "hit", "hunter", "tranquilizing shot", "shot", "one-shot"],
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
export const BLINDING_HIT = { speck: ["#3c5bfb", "#dbbefe", "#f5e100"], arm: ["#000980", "#b1d1ed", "#5280dd"] };

export function draw(p, t, o) {
  shower(p, t, o, BLINDING_HIT);
}
