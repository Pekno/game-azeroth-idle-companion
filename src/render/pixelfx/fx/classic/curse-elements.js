import { ELEMENTS_DEFAULT, elements, smooth } from "./_curses.js";

// Curse of the Elements, read from the classic client's own model (curseelements_impact_head.m2): no mesh, only particles at the
// head, for 2.7 s there: a small cluster of pale grey-white smoke puffs hanging slowly round the head (a little cloud), short
// zigzags of cyan lightning thrown out of it, and a cyan glow that blinks on and off behind it in stutters. Here the cloud
// grows in, flickers six times (each a glow and a few longer forks) and thins away.

const D = 2.5;
const FLASHES = [[0.13, 0.17], [0.43, 0.1], [0.97, 0.3], [1.43, 0.1], [1.83, 0.2], [2.0, 0.12]];

export const meta = {
  name: "Curse of the Elements",
  desc: "A curse landing on a head: a small pale cloud over it flickering with cyan lightning and a blinking cyan glow, then thinning away.",
  tags: ["classic", "storm", "curse", "debuff", "elements", "lightning", "warlock", "one-shot"],
  size: [72, 92],
  origin: [36, 78],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  options: { palette: ELEMENTS_DEFAULT, h: 28, seed: 7, D },
};

export function draw(p, t, o) {
  const env = smooth(0, 0.3, t) * (1 - smooth(D - 0.6, D - 0.05, t));
  elements(p, t, { ...o, D }, env, FLASHES);
}
