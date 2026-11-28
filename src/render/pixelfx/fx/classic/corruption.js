import { fit, burst, stream, fly, smooth, seg, ease, TAU, WHITE, mix, hex, clamp } from "../../core/index.js";
import { SCHOOL, puff, tdot } from "./_lib.js";

// Corruption's landing (and Siphon Life's: the client gives them the same pair of models), read from the classic client:
// spells/shadow_impactdd_low_chest.m2, a shadow burst on the chest: a thin ring (shadowring, green at its birth, deep
// violet at its end) swells from the chest to ~15 px in three pulses over the first 0.17 s; a fan of green → violet → indigo
// sparks leaves it at 27 px/s, with dark blobs (indigo, violet-grey toon clouds) thrown out the same way and a few green;
// and spells/pestilence_impact_chest.m2 on the head: a spray of sickly green sparks (40 px/s, 0.6 s) and the first puffs of the
// plague cloud (olive, then pale yellow-green) that corruption-loop.js keeps hanging there.
// Here the ring and the blobs are a little bigger than the client's so that they read on a 28 px body.

const D = 1.6;

export const meta = {
  name: "Corruption (shadow burst and plague)",
  desc: "A shadow burst on the chest: a green-violet ring pulses out three times, shadow blobs and sparks fly from it; green sparks and the first plague puffs leave the head.",
  tags: ["classic", "warlock", "corruption", "siphon life", "dot", "shadow", "plague", "impact", "character", "one-shot"],
  size: [64, 84],
  origin: [32, 68],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height; sick: the plague's green, dark to bright
  options: { palette: null, sick: null, h: 28, seed: 21 },
};

/** The client's shadow impact, dark to bright: deep violet, indigo, violet, blue-violet, lilac, pale lilac, near white. */
export const SHADOW = ["#0b0420", "#210d69", "#3f16c2", "#6623e1", "#9a62e0", "#c8a2f6", "#e8d8ff", "#ffffff"];
/** The client's plague: dark green, green, olive, yellow-green, pale lime. */
export const SICK = ["#0e2a02", "#123700", "#316601", "#6a9200", "#a3c440", "#d6ee8a", "#f2ffc0", "#ffffff"];
meta.options.palette = SHADOW;
meta.options.sick = SICK;

const GREEN = hex("#12d100");

/** One pulse of the ring: its life from `t0`, a thin band of two steps, green when born and violet when it fades. */
function ring(p, t, t0, rMax, C, G, cy, a0 = 1) {
  const age = t - t0, L = 0.62;
  if (age < 0 || age > L) return;
  const q = age / L, r = 1 + ease.outCubic(q) * rMax, a = Math.sin(Math.min(1, q * 1.15) * Math.PI) ** 0.8 * a0;
  const n = Math.max(16, Math.ceil(r * TAU * 1.4));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, x = Math.cos(g) * r, y = cy + Math.sin(g) * r;
    // green at birth, violet as it spreads, deep violet at its end
    const c = q < 0.25 ? G[5] : q < 0.5 ? C[4] : q < 0.75 ? C[3] : C[2];
    tdot(p, x, y, c, a);
    if (r > 3 && q < 0.7) tdot(p, x * 0.88, cy + (y - cy) * 0.88, q < 0.3 ? G[3] : C[2], a * 0.7);
  }
  p.glowRing(0, cy, r, 2.5, C[3], 0.22 * a);
  p.glow(0, cy, r + 3, C[3], 0.1 * a);
}

/** The burst on the chest: sparks and blobs thrown out. */
function burstAt(p, t, o, C, G, cy) {
  // the flash that opens it: green core in a violet bloom
  if (t < 0.2) {
    const k = 1 - t / 0.2;
    p.glow(0, cy, 14, C[3], 0.6 * k);
    p.glow(0, cy, 7, GREEN, 0.5 * k);
    if (t < 0.06) {
      tdot(p, 0, cy, WHITE);
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) tdot(p, dx, cy + dy, G[6], 0.8);
    }
  }
  ring(p, t, 0.0, 10.5, C, G, cy);
  ring(p, t, 0.07, 8.5, C, G, cy, 0.85);
  ring(p, t, 0.14, 7, C, G, cy, 0.7);
  // blobs thrown out of the chest: indigo and violet smoke, a few green, spreading and thinning
  burst(15, o.seed + 1, (R, i) => {
    const t0 = R.range(0, 0.4), life = R.range(0.55, 0.85), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(16, 30) * 1.1;
    const x = Math.cos(a) * sp * u * (1 - 0.35 * q), y = cy + Math.sin(a) * sp * u * (1 - 0.35 * q) - u * 3;
    const r = 1.2 + q * 2.2 + (i % 3) * 0.35;
    const c = i % 5 === 0 ? mix(G[2], C[2], q) : q < 0.5 ? mix(C[1], C[2], q * 2) : mix(C[2], C[4], (q - 0.5) * 1.4);
    const al = Math.sin(q * Math.PI) ** 0.9 * 0.6;
    puff(p, x, y, r, c, i % 4 === 0 ? mix(c, C[5], 0.5) : 0, al);
  });
  // the client's black blobs: shadow smoke thrown out beside the violet, darker than it
  burst(9, o.seed + 6, (R) => {
    const t0 = R.range(0, 0.25), life = R.range(0.5, 0.8), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(14, 26);
    p.disc(Math.cos(a) * sp * u, cy + Math.sin(a) * sp * u - u * 2, 1.4 + q * 2.2, hex("#08020e"), Math.sin(q * Math.PI) ** 0.8 * 0.7);
  });
  // violet-grey toon clouds, slower and softer
  burst(7, o.seed + 2, (R) => {
    const t0 = R.range(0, 0.3), life = R.range(0.6, 0.9), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(5, 12);
    puff(p, Math.cos(a) * sp * u, cy + Math.sin(a) * sp * u - u * 5, 1.8 + q * 2.4, mix(hex("#6a4a8a"), C[3], 0.4), C[5], Math.sin(q * Math.PI) * 0.4);
  });
  // sparks: green → violet → indigo, leaving at ~27 px/s and slowing, each with its light
  burst(22, o.seed + 3, (R) => {
    const t0 = R.range(0, 0.2), life = R.range(0.5, 0.95), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(24, 40);
    const [x, y0] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp, u, 0, 2.2), y = cy + y0;
    const c = q < 0.3 ? G[6] : q < 0.6 ? C[4] : C[2];
    tdot(p, x, y, c, Math.sin(Math.min(1, q * 1.3 + 0.1) * Math.PI) ** 0.5);
    if (q < 0.5) tdot(p, x - Math.cos(a), y - Math.sin(a), C[3], 0.7);
    p.light(x, y, q < 0.5 ? G[4] : C[3], 0.3 * (1 - q));
  });
}

/** The plague at the head: a spray of green sparks, then the first puffs of the cloud. */
function plague(p, t, o, C, G, hy) {
  if (t < 0.2) p.glow(0, hy, 12, G[3], 0.45 * (1 - t / 0.2));
  burst(20, o.seed + 4, (R) => {
    const t0 = R.range(0, 0.17), life = R.range(0.35, 0.6), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(28, 44);
    const x = Math.cos(a) * sp * u * (1 - 0.3 * q), y = hy + Math.sin(a) * sp * u * (1 - 0.3 * q);
    tdot(p, x, y, q < 0.35 ? G[6] : G[4], 1 - q * q);
    if (q < 0.4) tdot(p, x - Math.cos(a), y - Math.sin(a), G[3], 0.8);
    p.light(x, y, G[3], 0.28 * (1 - q));
  });
  // the cloud's first puffs: dark green at their birth, olive, then pale yellow-green as they swell and rise
  stream(t, 0.05, 0.55, 9, o.seed + 5, (g) => g.range(0.85, 1.0), (age, life, R) => {
    const q = age / life, x = R.range(-5, 5) + Math.sin(q * 3 + R.range(0, TAU)) * 2.4 + q * R.range(-3, 3), y = hy + 1 - q * R.range(6, 14);
    const c = q < 0.35 ? mix(G[1], G[3], q / 0.35) : mix(G[3], G[4], (q - 0.35) / 0.65);
    puff(p, x, y, 1.4 + q * 3, c, q < 0.6 ? G[4] : G[5], Math.sin(Math.min(1, q * 1.1) * Math.PI) * (0.1 + 0.2 * smooth(0, 0.4, q)));
  });
}

export function drawBack(p, t, o) {
  const hy = -o.h * 0.86;
  // the dark halo that blooms behind the head
  const k = smooth(0, 0.2, t) * (1 - smooth(0.7, 1.4, t));
  if (k > 0.01) p.disc(0, hy - 1, 7.5 + 1.5 * k, hex("#07020f"), 0.4 * k);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), G = fit(o.sick, 8);
  burstAt(p, t, o, C, G, -o.h * 0.5);
  plague(p, t, o, C, G, -o.h * 0.95);
}
