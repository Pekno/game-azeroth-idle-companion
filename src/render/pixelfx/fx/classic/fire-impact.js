import { fit, burst, seg, sparkle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A fire spell's direct hit, read from the classic client's own impact (spells/fire_impactdd_high_chest.m2, on the chest, a second):
// a ring of fire opening to 12 px in a quarter second, a wide orange shockwave opening to 27 px and gone in a quarter, gold flare
// streaks and fire-plume streaks snapping out (33 and 50 px/s) in the same instant, then yellow, orange and grey clouds rising
// off the heart slowly with a pale smoke over them. It is Conflagrate's.

const D = 1.3;

export const meta = {
  name: "Fire impact",
  desc: "A fire hit on a body: a ring of fire and a wide orange shockwave opening, gold streaks snapping out, yellow-orange clouds rising and greying, pale smoke over them.",
  tags: ["classic", "fire", "conflagrate", "warlock", "impact", "hit", "one-shot"],
  size: [72, 64],
  origin: [34, 38],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"], size: 1, seed: 5 },
};

const CLOUD = ["#ffde00", "#ec9436", "#8c8c8c"].map(hex);
const lerp3 = (r, q) => (q < 0.5 ? mix(r[0], r[1], q * 2) : mix(r[1], r[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size;

  // the flash: a gold star and a pool of orange light
  p.glow(0, 0, 20 * s, C[4], 0.7 * Math.exp(-t * 9));
  p.glow(0, 0, 8 * s, C[6], 0.65 * Math.exp(-t * 14));
  if (t < 0.18) sparkle(p, 0, 0, (9 * (1 - t / 0.18) + 2) * s, C[6], C[5], 0.75);
  if (t < 0.06) {
    p.circle(0, 0, (4.5 * (1 - t / 0.06) + 1.5) * s, C[6]);
    p.circle(0, 0, (2.2 * (1 - t / 0.06) + 0.5) * s, WHITE);
  }

  // the ring of fire: a thick ring of flame, opening fast to 12 px, orange with a gold inner edge (the client's firering)
  const fr = seg(t, 0.03, 0.3);
  if (fr > 0 && fr < 1) {
    const r = (2 + 10 * (1 - (1 - fr) * (1 - fr))) * s, n = Math.ceil(r * TAU * 1.6);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU, al = 1 - fr * fr;
      tdot(p, Math.cos(g) * r, Math.sin(g) * r * 0.92, fr < 0.5 ? C[6] : C[5], al);
      tdot(p, Math.cos(g) * (r + 1), Math.sin(g) * (r + 1) * 0.92, C[4], al * 0.9);
      tdot(p, Math.cos(g) * (r + 2), Math.sin(g) * (r + 2) * 0.92, C[2], al * 0.7);
    }
  }
  // the shockwave: a faint wide orange ring opening to 27 px in a quarter second
  const sw = seg(t, 0.08, 0.34);
  if (sw > 0 && sw < 1) {
    const r = (4 + 22 * sw) * s, n = Math.ceil(r * TAU * 1.3);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * r, Math.sin(g) * r * 0.92, sw < 0.5 ? C[5] : C[3], 0.8 * Math.sin(sw * Math.PI));
    }
    p.glow(0, 0, r, C[4], 0.12 * Math.sin(sw * Math.PI));
  }

  // the streaks: gold flares and fire plumes snapping out from the heart, red-edged
  burst(30, S, (R, i) => {
    const t0 = R.range(0.0, 0.14), life = R.range(0.18, 0.32);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), reach = (i % 3 ? R.range(8, 14) : R.range(12, 20)) * s;
    const d1 = 3 * s + reach * Math.min(1, q * 2.2), tip = d1 * (0.3 + 0.7 * q), c = q < 0.3 ? C[7] : q < 0.6 ? C[6] : q < 0.85 ? C[4] : C[2];
    p.line(Math.cos(a) * tip * 0.55, Math.sin(a) * tip * 0.55, Math.cos(a) * d1, Math.sin(a) * d1, c, 1 - q * q);
    p.light(Math.cos(a) * d1, Math.sin(a) * d1, C[4], 0.25 * (1 - q));
  });

  // the clouds: yellow to orange to grey, rising off the heart slowly, swelling and thinning
  burst(14, S + 1, (R) => {
    const t0 = R.range(0.02, 0.3), life = R.range(0.5, 0.85);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), d = R.range(0, 8) * s + u * R.range(6, 16);
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.8 - u * R.range(8, 16), r = (2.4 + 2.4 * q) * s;
    p.disc(x, y, r, lerp3(CLOUD, q), 0.7 * Math.sin(Math.min(1, q * 1.1 + 0.08) * Math.PI));
    if (q < 0.5) p.glow(x, y, r + 2, C[4], 0.14 * (1 - q * 2));
  });
  // the pale smoke over them, rising higher and lingering
  burst(7, S + 2, (R) => {
    const t0 = R.range(0.15, 0.5), life = R.range(0.6, 0.85);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, x = R.range(-7, 7) * s + Math.sin(u * 4 + R.range(0, 6)) * 2, y = -4 - u * R.range(10, 18), r = (2.6 + 2.6 * q) * s;
    p.disc(x, y, r, mix(hex("#ebdcae"), hex("#9a9a98"), q), 0.34 * Math.sin(Math.min(1, q * 1.1) * Math.PI));
  });
}
