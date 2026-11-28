import { fit, cycle, seg, smooth, TAU, WHITE } from "../../core/index.js";
import { EVISC } from "./_rogue-bleeds.js";
import { tdot } from "./_lib.js";

// The rogue's Eviscerate wind-up, read from the classic client's own eviscerate_cast_hands.m2 (one on each hand): a ring-glow mote
// 50 times a second, born red, sucked inward to the hand (negative speed) and cooling through orange to yellow as it arrives, each
// shrinking from 4 px to a speck, with a warm glow swelling on the hand. The cast's own is a rush: it gathers for most of a second
// and ends in a small hot flash as the blade comes down. Play it on each hand.

const D = 0.8;

export const meta = {
  name: "Eviscerate hand",
  desc: "A hand gathering for the finisher: red motes sucked into it, cooling through orange to yellow, a warm glow swelling and a hot flash at the end.",
  tags: ["classic", "rogue", "eviscerate", "finisher", "hand", "cast", "gather", "physical", "one-shot"],
  size: [44, 44],
  origin: [22, 24],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: EVISC, seed: 5 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  const env = smooth(0, 0.12, t) * (1 - smooth(0.62, D, t)), build = smooth(0, 0.62, t);
  p.glow(0, 0, 6 + 5 * build, C[3], 0.45 * env);
  p.glow(0, 0, 3 + 2 * build, C[5], 0.5 * env * (0.4 + 0.6 * build));

  // the motes: born on a ring 7 px out, pulled to the hand in 0.3 s, red -> orange -> yellow, shrinking as they go
  const rate = 0.65;
  cycle(t, D, 40, S, 0.3, (age, life, r) => {
    const born = t - age;
    if (born < 0 || born > D - 0.3 || r.next() > rate + 0.35 * build) return;
    const q = age / life, a = r.range(0, TAU), r0 = 4 + 7 * r.next(), size = 2.1 * (1 - q) + 0.4;
    const at = (v) => [Math.cos(a) * r0 * (1 - v * v), Math.sin(a) * r0 * (1 - v * v) * 0.85];
    const [x, y] = at(q), [tx, ty] = at(Math.max(0, q - 0.2)), c = q < 0.35 ? C[3] : q < 0.7 ? C[5] : C[6];
    const al = env * Math.min(1, q * 5);
    p.line(tx, ty, x, y, c, 0.6 * al);
    p.disc(x, y, size, c, 0.5 * al);
    tdot(p, x, y, q < 0.5 ? C[4] : C[7], al);
  });

  // the hot flash as it lets go: a white heart, a short yellow cross
  const f = seg(t, 0.55, 0.72);
  if (f > 0 && f < 1) {
    const L = 3 + 3 * Math.sin(f * Math.PI);
    p.px(0, 0, WHITE);
    for (let k = 1; k <= L; k++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) tdot(p, dx * k, dy * k, k < 2 ? C[7] : C[6], (1 - f) * (1 - k / (L + 1)));
    p.glow(0, 0, 9, C[5], 0.6 * (1 - f));
  }
}
