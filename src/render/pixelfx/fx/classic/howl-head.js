import { fit, WHITE } from "../../core/index.js";
import { squiggle, markPop } from "./_warrior-shouts.js";

// Piercing Howl's mark on each enemy it reaches, read from the classic client's own model (spells/piercinghowl_impact_head.m2, played
// on the target's head for two seconds): the squiggle of Demoralizing Shout three times, side by side over the head (the client's
// three quads sit 0.04 yd either side of the middle one and 0.09 yd apart), tinted violet (128, 84, 208) settling to indigo (89, 84, 205);
// each pops in at a quarter of its size, swells to one and a half times in a third of a second and settles at half a second, the two
// outer ones flung a little outward as they pop, then it holds and fades out over the last half second.
// On purpose: bigger than the client's 7 px (drawn 9 px tall, three of them over a 28 px body) and a flash as it lands.

const D = 2.0;
const VIOLET = ["#0c0a2e", "#1e1a5c", "#3a3290", "#5954cd", "#8054d0", "#b090f0", "#d8c4ff", "#ffffff"];

export const meta = {
  name: "Piercing Howl (mark)",
  desc: "Piercing Howl's mark over an enemy's head: three violet squiggle-and-dot marks pop in, swell and settle side by side for two seconds, then fade.",
  tags: ["classic", "shout", "piercing howl", "warrior", "debuff", "slow", "mark", "head", "one-shot"],
  size: [44, 56],
  origin: [22, 48],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // origin = the target's feet; h: its height; palette: the mark's violet
  options: { palette: VIOLET, h: 28, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), head = -o.h * 0.8 - 3;
  const [s, a] = markPop(t);
  const pop = Math.sin(Math.min(1, t / 0.334) * Math.PI * 0.5) * (t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.3));
  if (t < 0.4) {
    p.glow(0, head - 5, 13, C[4], 0.5 * Math.exp(-t / 0.12));
    p.glow(0, head - 5, 5, WHITE, 0.4 * Math.exp(-t / 0.06));
  }
  const H = 9 * s;
  for (const [dx, lean] of [[-6.5, -0.5], [0, 0], [6.5, 0.5]]) squiggle(p, dx + lean * 3 * pop, head - 1.3 * pop, H, C, a, lean);
  if (t > 0.5 && a > 0.05) p.glow(0, head - 6, 12, C[3], 0.16 * a * (0.8 + 0.2 * Math.sin(t * 5)));
}
