import { fit, burst, seg, ease, TAU, WHITE } from "../../core/index.js";
import { DEMORAL } from "./_feral.js";
import { tdot } from "./_lib.js";

// What Demoralizing Roar leaves over each foe it reaches, read from the classic client's own model (spells/demoralizingshout_impact_head.m2,
// on the head): one flat quad that carries the `squiggle` texture (a fat zigzag with a dot under it, like a bolt turned exclamation mark,
// additive) tinted #1356d2, a deep blue. It pops from a quarter size to 1.5 times in 0.33 s, settles to full size by 0.5 s and rises a
// yard-twelfth as it does, then hangs over the head to the end of its 2 s. Here it is 1.7 s, fading over the last 0.4 s, with a few blue
// glints. Over the head (feet at the origin, `h` the foe's height).

const D = 1.7;

export const meta = {
  name: "Roar (hit)",
  desc: "A blue zigzag-and-dot mark pops above a foe's head from small to big, settles and hangs there, glinting, then fades. Over the head.",
  tags: ["classic", "druid", "demoralizing roar", "demoralizing shout", "shout", "debuff", "mark", "head", "one-shot"],
  size: [40, 64],
  origin: [20, 52],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the foe's height (feet at the origin), palette: the client's deep blue, size: scale of the mark (12 px tall)
  options: { palette: DEMORAL, h: 28, size: 1, seed: 7 },
};

// the glyph's centre line in a 9 x 16 box (x right, y down): the fat bolt's strokes, then the dot; [x0, y0, x1, y1, width]
const STROKES = [
  [3.2, 0.8, 6.6, 3.6, 3.4],
  [6.6, 3.6, 5.2, 7.0, 3.2],
  [5.2, 7.0, 1.6, 9.8, 3.2],
  [1.6, 9.8, 3.2, 12.4, 2.8],
];
const DOT = [5.2, 14.9, 1.4];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, S = o.seed;
  // size: from a quarter to 1.5 times in 0.33 s, to 1 at 0.5 s (the client's bone scales); fades at the end
  const sc = t < 0.33 ? 0.24 + 1.26 * ease.outQuad(t / 0.33) : t < 0.5 ? 1.5 - 0.5 * ease.inOutQuad((t - 0.33) / 0.17) : 1;
  const fade = 1 - ease.inQuad(seg(t, D - 0.45, D - 0.02)), a = fade * Math.min(1, t / 0.06);
  if (a <= 0.01) return;
  const gh = 12 * k * sc, u = gh / 16;
  const rise = 1.4 * k * ease.outQuad(seg(t, 0.2, 0.5)), bob = Math.sin(t * 5) * 0.4;
  const cx = 0, cy = -o.h - 4 * k - gh * 0.5 - rise + bob;
  // map the glyph box (centre 4.5, 8) to the screen
  const X = (gx) => cx + (gx - 4.5) * u, Y = (gy) => cy + (gy - 8) * u;
  p.glow(cx, cy, gh * 0.9 + 4, C[3], 0.35 * a);
  p.glow(cx, cy, gh * 0.5, C[5], 0.25 * a);
  // the glyph: a dark rim round a deep-blue body with a light core, additive in the client so it burns brighter where strokes meet
  for (let pass = 0; pass < 3; pass++) {
    for (const [x0, y0, x1, y1, w] of STROKES) {
      const ww = w * u * (pass === 0 ? 1.45 : pass === 1 ? 1 : 0.45);
      p.beam(X(x0), Y(y0), X(x1), Y(y1), Math.max(0.9, ww), pass === 0 ? C[1] : pass === 1 ? C[3] : C[5], a * (pass === 2 ? 0.95 : 1));
    }
    const r = DOT[2] * u * (pass === 0 ? 1.5 : pass === 1 ? 1 : 0.5);
    p.circle(X(DOT[0]), Y(DOT[1]), Math.max(0.6, r), pass === 0 ? C[1] : pass === 1 ? C[3] : C[5], a);
  }
  p.px(X(3.4), Y(1.6), WHITE);
  p.light(cx, cy, C[4], 0.35 * a);
  // glints round it
  burst(5, S, (R) => {
    const t0 = 0.3 + R.range(0, 1.0), life = R.range(0.3, 0.5), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const g = R.range(0, TAU), d = (gh * 0.5 + R.range(1, 4)) * (0.9 + 0.2 * q);
    tdot(p, cx + Math.cos(g) * d * 0.7, cy + Math.sin(g) * d, q < 0.5 ? C[6] : C[5], Math.sin(Math.PI * q) * a);
  });
}
