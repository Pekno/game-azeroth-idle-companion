import { fit, WHITE, seg, ease } from "../../core/index.js";
import { squiggle, markPop } from "./_warrior-shouts.js";

// Demoralizing Shout's mark on each enemy it reaches, read from the classic client's own model (spells/demoralizingshout_impact_head.m2,
// played on the target's head for two seconds): one flat squiggle (a lightning zigzag with a dot under it: the client's `squiggle`
// texture), tinted (19, 86, 210), that pops in at a quarter of its size, swells to one and a half times in a third of a second,
// settles to its own size at half a second, floats a little higher while it pops, holds, and fades out over the last half second.
// On purpose: the client's mark is 0.56 yd (7 px) tall, a speck at this scale: it is drawn 10 px tall (15 at the top of the pop), a
// soft blue light under it and a flash as it lands so it reads from the other side of the screen.

const D = 2.0;
const BLUE = ["#04122e", "#0a2a6e", "#1356d2", "#2a7cf0", "#5aa8ff", "#9ccfff", "#d0ebff", "#ffffff"];

export const meta = {
  name: "Demoralizing Shout (mark)",
  desc: "Demoralizing Shout's mark over an enemy's head: a blue squiggle-and-dot, an exclamation mark of lightning, pops in, swells and settles above it for two seconds, then fades.",
  tags: ["classic", "shout", "demoralizing shout", "warrior", "debuff", "mark", "head", "one-shot"],
  size: [44, 56],
  origin: [22, 48],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // origin = the target's feet; h: its height; palette: the mark's blue
  options: { palette: BLUE, h: 28, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), head = -o.h * 0.8 - 3;
  const [s, a] = markPop(t);
  const H = 10 * s, rise = 1.5 * Math.sin(Math.min(1, t / 0.334) * Math.PI * 0.5) * (t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.3));
  // a flash where it lands
  if (t < 0.4) {
    p.glow(0, head - 5, 11, C[4], 0.55 * Math.exp(-t / 0.12));
    p.glow(0, head - 5, 5, WHITE, 0.45 * Math.exp(-t / 0.06));
  }
  squiggle(p, 0, head - rise, H, C, a);
  // the settled mark bobs a hair
  if (t > 0.5 && a > 0.05) p.glow(0, head - 6, 8, C[3], 0.16 * a * (0.8 + 0.2 * Math.sin(t * 5)));
}
