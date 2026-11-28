import { fit, smooth, seg, ease, TAU, WHITE, rng } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { bodyRing } from "./_auras.js";

// Amplify Curse, read from the classic client's own model (presenceofmind_cast_base.m2, the one Presence of Mind uses): three flat
// quads stacked on the floor at the caster's feet, textured with a soft ring glow (a hole in the middle, a fuzzy halo out), whose
// scale swells from 0.6 to 3.2 (a ring of 4.7 px growing to 25 px) in 0.47 s and shrinks back by 1.5 s. Here the ring is soft light
// with a crisp rim on its inner edge and a thin one far out, tilted onto the floor; violet motes lift off it as it swells and are
// drawn in as it shrinks. The client's own ring is white-grey; the palette is the warlock's shadow violet. `size` scales the ring (the game plays it at 0.7 so it stays off the pet).

const D = 1.9;
const R0 = 4.7, R1 = 25, SY = 0.34;

export const meta = {
  name: "Amplify Curse",
  desc: "A warlock amplifying a curse: a soft ring of violet light on the floor swells from the feet and shrinks back, with violet motes lifting off it.",
  tags: ["classic", "shadow", "curse", "buff", "ring", "warlock", "one-shot"],
  size: [96, 80],
  origin: [48, 56],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: ["#0c0618", "#1c1038", "#3a2270", "#6a44b8", "#9a70e0", "#c8a8f8", "#e8d8ff", "#ffffff"], h: 28, size: 1, seed: 8 },
};

/** The ring's radius at t: out in 0.47 s, back by 1.5 s (the client's own scale keys, eased). */
const radius = (t) => (t < 0.467 ? R0 + (R1 - R0) * ease.outQuad(t / 0.467) : t < 1.5 ? R1 - (R1 - R0) * ease.inOutQuad((t - 0.467) / 1.033) : R0);
const alpha = (t) => smooth(0, 0.08, t) * (1 - smooth(1.45, D - 0.05, t));

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), a = alpha(t);
  if (a <= 0.01) return;
  const r = radius(t) * o.size;
  bodyRing(p, 0, 0, r * 0.42, SY, C[6], a, true);
  bodyRing(p, 0, 0, r * 0.96, SY, C[4], a * 0.5, true, 3);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), a = alpha(t);
  if (a <= 0.01) return;
  const r = radius(t) * o.size;
  // the soft ring: nothing in the hole, a bright inner edge fading out to a fuzzy halo (three quads stacked, so it burns)
  p.each(-r, -r * SY, r, r * SY, (x, y, sx, sy) => {
    const d = Math.hypot(x / r, y / (r * SY));
    if (d > 1 || d < 0.26) return;
    const I = smooth(0.26, 0.44, d) * (1 - smooth(0.42, 1, d));
    const k = I * 1.5 * a, c = k > 0.9 ? C[6] : k > 0.6 ? C[5] : k > 0.35 ? C[4] : C[3];
    p.add(sx, sy, c, Math.min(1, k) * 0.8);
  });
  p.glow(0, 0, r * 0.7, C[3], 0.35 * a);
  bodyRing(p, 0, 0, r * 0.42, SY, C[6], a, false);
  bodyRing(p, 0, 0, r * 0.96, SY, C[4], a * 0.5, false, 3);
  // violet motes lifting off the ring as it swells, drawn back in as it shrinks
  for (let i = 0; i < 14; i++) {
    const R = rng(o.seed, i), ang = R.range(0, TAU), born = R.range(0.05, 0.9), age = t - born, life = 0.7;
    if (age < 0 || age > life) continue;
    const q = age / life, rr = radius(t) * o.size * R.range(0.5, 0.9), x = Math.cos(ang) * rr, y = Math.sin(ang) * rr * SY - q * R.range(10, 22);
    const al = Math.sin(q * Math.PI) * a;
    tdot(p, x, y, q < 0.3 ? WHITE : R.chance(0.5) ? C[6] : C[5], al);
    tdot(p, x, y + 1, C[4], al * 0.6);
    p.light(x, y, C[5], 0.25 * al);
  }
}
