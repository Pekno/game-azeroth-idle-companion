import { fit, burst, stream, ease, smooth, seg, mix, hex, TAU, WHITE, fly } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";
import { ember, firePuff, hotFirst } from "../fire/_lib.js";

// What Fire Nova leaves on a body it burns, read from the classic client's spells/firenova_state.m2 (a state at the target's base) and
// the spell's body tint (#ff5155): an instant burst of embers (ember: 50 particles in 33 ms, then 150 more, flung out at 30 to 53
// px/s in every direction and lasting 0.5 to 0.8 s, #ff2525 → #ffa42d → #ffdb6d), and two soft red-orange hazes (dust1_a, 0 → 3 px)
// that hang about the body for the 1.5 s the state's Decay lasts, while the body itself glows red.
// Here the embers fly off the chest and rise as embers do, a red wash lies on the body a moment, and a few flame licks come off it.

const D = 1.6;

export const meta = {
  name: "Fire Nova on a body (client)",
  desc: "A body caught by Fire Nova: a burst of embers off the chest, a red flash on the body, a haze and a few flame licks hanging about it before they burn off.",
  tags: ["classic", "fire", "fire nova", "totem", "shaman", "impact", "character", "one-shot"],
  size: [64, 84],
  origin: [32, 68],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height
  options: { palette: SCHOOL.fire, h: 28, seed: 21 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), H = hotFirst(fit(o.palette, 9)), cy = -o.h * 0.5;
  // the flash: the body goes red-hot for an instant
  if (t < 0.3) {
    const k = 1 - t / 0.3;
    p.glow(0, cy, 20, C[3], 0.7 * k);
    p.glow(0, cy, 11, C[5], 0.55 * k * k);
    if (t < 0.07) p.circle(0, cy, 2.4 * (1 - t / 0.07) + 1, WHITE);
  }
  // the first volley of embers (33 ms), flung every way off the chest, and a second, thicker one right after
  burst(26, o.seed + 1, (R) => {
    const t0 = R.range(0, 0.1), life = R.range(0.5, 0.8), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(24, 54);
    const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.85 - 8, u, -16, 2.4);
    ember(p, x, cy + y, 1 - q, 1, [C[7], C[6], C[4], C[2]], R.range(0, 40) + q * 30);
  });
  // flame licks hanging about the body in the haze
  stream(t, 0.05, 0.7, 14, o.seed + 2, (g) => g.range(0.5, 0.8), (age, life, R) => {
    const q = age / life, x = R.range(-7, 7), y = cy + R.range(-6, 8) - q * R.range(6, 14);
    firePuff(p, x, y, 1 - q, 1.4 + 1.2 * R.next(), R.next(), H, 0.1);
  });
  // the haze: two soft red-orange breaths about the body
  const hz = Math.sin(seg(t, 0, D) * Math.PI);
  p.glow(-3, cy + 2, 12, C[3], 0.22 * hz);
  p.glow(4, cy - 3, 10, C[4], 0.18 * hz);
}
