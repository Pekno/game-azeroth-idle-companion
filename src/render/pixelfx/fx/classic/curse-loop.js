import { fit, smooth, ease, TAU } from "../../core/index.js";
import { SCHOOL, puff, tdot } from "./_lib.js";
import { steady } from "./_auras.js";

const D = 2.4;

export const meta = {
  name: "Curse, lasting",
  desc: "A curse held on a body: shadow seeps off it in thin smoke and drifting motes, a pulse breathes on the chest, and a slow dark ribbon winds down round the body now and then. Loops.",
  tags: ["classic", "shadow", "curse", "debuff", "dot", "warlock", "loop"],
  size: [72, 92],
  origin: [36, 78],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.shadow, h: 28, seed: 6 },
};

const TRAIL = 18, SPAN = 1.7;

// the ribbon: one head winding down from over the head to the waist once per loop (it is gone for the rest of it), a tail of
// fading points behind it that thickens into smoke
function ribbon(p, t, C, h, back) {
  const k0 = ((t / D) % 1) * D / SPAN;
  for (let k = TRAIL - 1; k >= 0; k--) {
    const q = k0 - k * 0.02;
    if (q < 0 || q > 1) continue;
    const th = q * TAU * 1.4 + 1.2, r = 11 - 4 * ease.inQuad(q), x = Math.cos(th) * r, y = -h - 8 + (h * 0.8) * ease.inOutSine(q) + Math.sin(th) * r * 0.3;
    if (Math.sin(th) < 0 !== back) continue;
    const a = Math.min(smooth(0, 0.12, q), 1 - smooth(0.78, 1, q)), u = k / TRAIL, dim = back ? 0.7 : 1;
    if (k === 0) {
      tdot(p, x, y, C[6], a * dim);
      tdot(p, x, y + 1, C[5], a * dim * 0.8);
      p.light(x, y, C[5], 0.35 * a);
    } else if (k < 9) {
      tdot(p, x, y, k < 3 ? C[5] : C[4], a * dim * 0.85);
      tdot(p, x, y + 1, k < 4 ? C[4] : C[3], a * dim * 0.6);
    }
    if (k > 2) puff(p, x, y, 0.8 + u * 1.6, k < 9 ? C[3] : C[2], 0, (1 - u) * 0.4 * a * dim);
  }
}

// shadow seeping up off the body: thin smoke rising, swelling and thinning, most of it in front of the body, a share behind it
function smoke(p, t, o, C, h, back) {
  steady(t, D, 9, o.seed, (g) => g.range(1.1, 1.5), (age, life, R, i) => {
    const q = age / life, x0 = (((i * 0.618 + R.range(0, 0.2)) % 1) - 0.5) * 11, y0 = -R.range(h * 0.2, h * 0.8);
    const x = x0 + Math.sin(q * 5 + R.range(0, TAU)) * 1.5, y = y0 - q * R.range(8, 13);
    if (R.chance(0.35) !== back) return;
    puff(p, x, y, 0.9 + q * 2, q < 0.35 ? C[4] : C[3], q < 0.3 ? C[5] : 0, Math.sin(q * Math.PI) * (back ? 0.6 : 0.5));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  ribbon(p, t, C, h, true);
  smoke(p, t, o, C, h, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, cy = -h * 0.53, ph = (t / D) * TAU;
  ribbon(p, t, C, h, false);
  smoke(p, t, o, C, h, false);
  // a pulse breathing on the chest
  p.glow(0, cy, 13, C[4], 0.28 + 0.08 * Math.sin(ph * 3));
  // lilac motes drifting up off the cursed body
  steady(t, D, 6, o.seed + 9, (g) => g.range(0.9, 1.3), (age, life, R, i) => {
    const q = age / life, x = (((i * 0.618 + R.range(0, 0.2)) % 1) - 0.5) * 12 + Math.sin(q * 6 + R.range(0, TAU)), y = -R.range(h * 0.3, h * 0.9) - q * 10;
    const s = Math.sin(q * Math.PI);
    tdot(p, x, y, R.chance(0.5) ? C[6] : C[5], s * 0.9);
    p.light(x, y, C[5], 0.22 * s);
  });
}
