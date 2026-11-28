import { fit, burst, seg, lerp, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { BEFUDDLE } from "./repentance-loop.js";

// Repentance taking hold of a head, read from the start of the classic client's own state model (spells/shadowwordbefuddle_head.m2,
// the first 0.9 s of its Stand sequence): in the first 0.17 s two emitters draw about forty violet-white sparkles in from a sphere
// a yard across (inward at 40 px/s, half a second each, blue-violet at birth, violet, then white), then the three stars light
// over the head (a violet eight-pointed flash, 4 to 7 px, from 0.23 to 0.87 s) and start their race. The lasting ring is
// classic/repentance-loop, which starts at the same moment; this is only the gathering and the flash.
// On purpose: the sparkles are drawn in from a 15 px sphere (the client's 18 px, a yard and a half at 12 px a yard) and they are
// a little bigger than the client's under-pixel ones.

const D = 0.8;

export const meta = {
  name: "Repentance",
  desc: "Repentance taking hold of a head: violet sparkles drawn in from all round, then a violet star flash lighting where the ring of stars begins.",
  tags: ["classic", "holy", "arcane", "paladin", "repentance", "incapacitate", "befuddle", "sparkle", "one-shot"],
  size: [48, 64],
  origin: [24, 54],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  options: { palette: BEFUDDLE, h: 28, size: 1, seed: 9 },
};

/** The sparkles' colours over their life, from the client: blue-violet, violet, white. */
const SPARK = ["#68b6f2", "#b800f5", "#ffffff"].map(hex);
const lerp3 = (q) => (q < 0.5 ? mix(SPARK[0], SPARK[1], q * 2) : mix(SPARK[1], SPARK[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size, h = o.h, S = o.seed;
  const cx = 0, cy = -h * 0.8 - 3;
  if (t >= D) return;

  // the sparkles: born in the first 0.17 s on a sphere round the head, drawn in at 40 px/s over half a second, thinning in then out
  burst(40, S, (R, i) => {
    const b = (i / 40) * 0.17, life = 0.5, age = t - b;
    if (age < 0 || age >= life) return;
    const q = age / life, g = R.range(0, TAU), rr = R.range(0.5, 1) * 15 * z, r = rr * (1 - q);
    const x = cx + Math.cos(g) * r * 0.9, y = cy + Math.sin(g) * r;
    const al = Math.sin(q * Math.PI) ** 0.7;
    const c = lerp3(q);
    tdot(p, x, y, c, al);
    if (q > 0.3 && q < 0.8) { tdot(p, x + 1, y, c, al * 0.6); tdot(p, x, y + 1, c, al * 0.6); }
    p.light(x, y, C[4], 0.3 * al);
  });

  // the flash where the ring's stars light: a violet eight-pointed star over the head from 0.17 s, brightest at 0.3 s, out by 0.8 s
  const u = seg(t, 0.17, 0.8);
  if (u > 0 && u < 1) {
    const a = u < 0.2 ? u / 0.2 : 1 - ((u - 0.2) / 0.8) ** 1.4, R = lerp(3, 8, Math.min(1, u * 3)) * z * (1 - u * 0.4);
    for (let k = 0; k < 8; k++) {
      const g = (k * Math.PI) / 4, L = R * (k % 2 ? 0.55 : 1);
      for (let i = 1; i <= Math.ceil(L); i++) tdot(p, cx + Math.cos(g) * i, cy + Math.sin(g) * i, i < L * 0.4 ? C[6] : C[5], a * (1 - i / (L + 1)));
    }
    p.circle(cx, cy, 1.6 * z, WHITE, a);
    p.glow(cx, cy, R * 1.6, C[3], 0.6 * a);
    p.glow(cx, cy, R * 0.6, C[6], 0.6 * a);
  }
}
