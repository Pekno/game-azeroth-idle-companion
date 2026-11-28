import { fit, burst, seg, ease, smooth, TAU, WHITE, sparkle } from "../../core/index.js";
import { floorRing, twinkle, tdot } from "./_lib.js";

// Starfire landing (the owner, 2026-11-25: "little stars, shine projectiles coming from the sky in curves onto the target"; second round, the same
// day: "a single projectile dropping from the sky, with a little more effect"): the client's impact (spells/starfire_area.m2) is a ring and a
// fountain of sparks at the target's feet, which the first version drew; the second let a dozen little stars fall. This one is ONE star of
// violet-blue light that drops out of the sky onto the target in a single swinging curve, with a long streak of its own light and a few
// shed sparks behind it and a soft glow round it, and bursts where it lands: a flash, a big twinkle, sparks thrown up and out, a pale blue ring
// spreading on the floor and a few motes that linger. Origin: the target's feet; h: its height.

const D = 1.3, FLY = 0.5;

export const meta = {
  name: "Starfall",
  desc: "Starfire: one star of violet-blue light drops from the sky onto the target in a swinging curve, trailing light, and bursts in a flash, twinkle, sparks and a floor ring.",
  tags: ["classic", "moon", "starfire", "druid", "star", "falling star", "projectile", "sky", "impact", "one-shot"],
  size: [112, 138],
  origin: [56, 124],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // palette: violet to blue to white; h: the body's height; size: the stars' scale
  options: { palette: ["#10083a", "#2a1a80", "#5030d0", "#8458f0", "#4aa0ff", "#a0d8ff", "#e0f4ff", "#ffffff"], h: 28, size: 1, seed: 11 },
};

/** The star's curve: a quadratic from high in the sky, to one side, swinging over to the chest. */
const at = (h, u) => {
  const x0 = -30, y0 = -112, cx = 12, cy = -66, x1 = 0, y1 = -h * 0.55, v = 1 - u;
  return [v * v * x0 + 2 * v * u * cx + u * u * x1, v * v * y0 + 2 * v * u * cy + u * u * y1];
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), ru = seg(t, FLY - 0.05, 1.05);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 19, 0.3, ru < 0.3 ? C[6] : C[4], (1 - ru) * 0.9, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, k = o.size ?? 1, y1 = -h * 0.55;
  const ru = seg(t, FLY - 0.05, 1.05);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 19, 0.3, ru < 0.3 ? C[6] : C[4], (1 - ru) * 0.9, false);
  const u = t / FLY;
  if (u < 1) {
    const e = ease.inQuad(u) * 0.45 + u * 0.55, [x, y] = at(h, e);
    // the streak: earlier points of its curve, thinner, dimmer and bluer the older they are, with a halo along it
    for (let m = 22; m >= 1; m--) {
      const [tx, ty] = at(h, Math.max(0, e - m * 0.024)), q = m / 23;
      tdot(p, tx, ty, m > 14 ? C[3] : m > 7 ? C[4] : C[5], (1 - q) ** 0.7);
      if (m % 2 === 0) p.glow(tx, ty, (6 - q * 3) * k, C[4], 0.4 * (1 - q));
    }
    // sparks it sheds, drifting off and winking out
    burst(14, o.seed, (R) => {
      const t0 = R.range(0, FLY * 0.9), life = R.range(0.15, 0.3), v = t - t0;
      if (v < 0 || v > life || t0 / FLY > u) return;
      const [sx, sy] = at(h, ease.inQuad(t0 / FLY) * 0.45 + (t0 / FLY) * 0.55), q = v / life;
      tdot(p, sx + R.range(-2, 2) + v * R.range(-8, 8), sy + v * R.range(4, 14), q < 0.4 ? C[6] : C[4], 1 - q);
    });
    // the head: a wide glow, a tight hot one, a bright star
    p.glow(x, y, 17 * k, C[3], 0.6);
    p.glow(x, y, 6 * k, C[5], 0.6);
    sparkle(p, x, y, 4 * k, C[6], C[4], 0.95);
    return;
  }
  // the landing: a flash, a big twinkle, sparks thrown up and out, a few motes that linger
  const q = (t - FLY) / 0.6;
  if (q >= 1) return;
  p.glow(0, y1, 20 * k, C[4], 0.55 * (1 - q) ** 2);
  p.glow(0, y1, 9 * k, C[6], 0.6 * (1 - q));
  if (q < 0.12) p.circle(0, y1, (3 + 3 * q * 8) * k, WHITE);
  twinkle(p, 0, y1, (1 + 4.4 * Math.sin(Math.min(1, q * 1.3) * Math.PI)) * k, C, 1 - q * q);
  burst(14, o.seed + 5, (R) => {
    const a = R.range(0, TAU), d = ease.outCubic(Math.min(1, q * 1.5)) * R.range(8, 20), life = R.range(0.7, 1);
    if (q > life) return;
    tdot(p, Math.cos(a) * d, y1 + Math.sin(a) * d * 0.8 + q * q * 8, q < 0.3 ? C[7] : q < 0.6 ? C[5] : C[3], 1 - q / life);
  });
  burst(5, o.seed + 9, (R) => {
    const x = R.range(-7, 7), y = y1 + R.range(-6, 6) - q * R.range(4, 10);
    if (q > 0.9) return;
    tdot(p, x, y, C[5], (1 - q) * (Math.sin(q * 30 + x) > 0 ? 1 : 0.4));
  });
}
