import { burst, fly, sparkle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A fire blast landing on a body, read from the classic client's own impact (spells/fireblast_impact_chest.m2, on the chest, 1.6 s:
// Scatter Shot's, the hunter's arrow wearing a fire missile): two shock rings opening on the chest (yellow through orange to deep
// red, one to 16 px in a third of a second, the other to 21 in half a second), a fountain of lava sparks (a hundred a second for the
// first third, thrown up and out at 64 px a second and falling, yellow to orange to white), a few hot chunks that arc higher and
// fall back red, flame clouds (orange to a dark red) swelling to 11 px and drifting, and a grey-orange smoke rising and thinning.
// A harder, shorter burst than the fire blast's flicker (classic/fire-blast-hit is fire_impactdd_chest, another model).

const D = 1.5;

export const meta = {
  name: "Fire blast impact (client)",
  desc: "A fire blast landing on a body: two orange shock rings opening, lava sparks fountaining and falling, a few hot chunks arcing, flame clouds swelling and a grey-orange smoke rising.",
  tags: ["classic", "fire", "fire blast", "impact", "hit", "hunter", "scatter shot", "one-shot"],
  size: [84, 88],
  origin: [42, 48],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = the struck point; size scales the burst
  options: { size: 1, seed: 6 },
};

/** The client's fire: the rings, the sparks, the chunks, the clouds, the smoke (three steps each, over a particle's life). */
const RING = ["#fadc12", "#fd8300", "#c60000"].map(hex);
const SPARK = ["#fadc11", "#faa20a", "#ffffff"].map(hex);
const CHUNK = ["#ffde00", "#ce812f", "#640000"].map(hex);
const CLOUD = ["#ffc923", "#dd4e00", "#bf3600"].map(hex);
const SMOKE = ["#f9b117", "#edb872", "#888888"].map(hex);
const lerp3 = (r, q) => (q < 0.5 ? mix(r[0], r[1], q * 2) : mix(r[1], r[2], (q - 0.5) * 2));

/** A ring of dots round the heart: radius from a to b over `life` from t0, fading, with the client's colours. */
function ring(p, t, t0, life, a, b, s, k) {
  if (t < t0 || t > t0 + life) return;
  const q = (t - t0) / life, r = (a + (b - a) * Math.sqrt(q)) * s, n = Math.ceil(r * TAU * 1.3), al = Math.sin(Math.min(1, q * 1.2) * Math.PI * 0.5 + Math.PI * 0.5 * 0) * (1 - q) * k + 0.1 * (1 - q);
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU;
    tdot(p, Math.cos(g) * r, Math.sin(g) * r * 0.9, lerp3(RING, q), Math.min(1, al));
  }
  p.glowRing(0, 0, r, 2.4, lerp3(RING, q), 0.3 * (1 - q));
}

export function draw(p, t, o) {
  const S = o.seed, s = o.size;
  // the flash at the blow
  p.glow(0, 0, 16 * s, RING[1], 0.65 * Math.exp(-t * 8));
  p.glow(0, 0, 7 * s, WHITE, 0.6 * Math.exp(-t * 14));
  if (t < 0.14) sparkle(p, 0, 0, (7 * (1 - t / 0.14) + 2) * s, WHITE, SPARK[0], 0.55);

  // the two shock rings: the quick one to 16 px, the broad one to 21
  ring(p, t, 0.03, 0.34, 3.5, 15.7 * 0.8, s, 0.9);
  ring(p, t, 0.0, 0.47, 4, 21 * 0.75, s, 0.8);

  // the flame clouds: orange puffs swelling on the heart (5 to 11 px) and drifting out
  burst(8, S + 2, (R) => {
    const t0 = R.range(0, 0.2), life = 0.55;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), d = R.range(0, 3) * s + u * 17 * s * R.range(0.5, 1);
    const r = (3 + 3.2 * Math.min(1, q * 1.4)) * s;
    p.disc(Math.cos(a) * d, Math.sin(a) * d - u * 5, r, lerp3(CLOUD, q), 0.55 * (1 - q * q));
    if (q < 0.45) p.disc(Math.cos(a) * d, Math.sin(a) * d - u * 5, r * 0.5, SPARK[0], 0.5 * (1 - q * 2.2));
  });

  // the lava sparks: a fountain thrown up and out in the first third of a second, falling
  burst(30, S + 4, (R, i) => {
    const t0 = R.range(0, 0.34), life = 0.57 * R.range(0.8, 1.15);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = -Math.PI / 2 + R.range(-1.45, 1.45), sp = 64 * R.range(0.55, 1.1) * s;
    const [x, y] = fly(0, -1, Math.cos(a) * sp, Math.sin(a) * sp, u, 190, 1.05);
    tdot(p, x, y, lerp3(SPARK, q), (1 - q * q) * (i % 3 ? 1 : 0.7));
    if (q < 0.5) p.light(x, y, SPARK[1], 0.25 * (1 - q * 2));
  });

  // the hot chunks: three that arc higher and fall back, yellow going to dark red
  burst(3, S + 6, (R) => {
    const t0 = R.range(0, 0.12), life = 1.0;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = -Math.PI / 2 + R.range(-0.5, 0.5), sp = 85 * R.range(0.8, 1.15) * s;
    const [x, y] = fly(0, -1, Math.cos(a) * sp, Math.sin(a) * sp, u, 230, 0.4), c = lerp3(CHUNK, q);
    p.disc(x, y, 1.4 * s, c, 0.9 * (1 - q * q));
    p.px(Math.round(x), Math.round(y), c);
    p.light(x, y, CHUNK[1], 0.3 * (1 - q));
  });

  // the smoke: grey-orange puffs rising and swelling, thinning over the second
  burst(9, S + 5, (R) => {
    const t0 = 0.12 + R.range(0, 0.4), life = 0.95;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(-Math.PI * 0.95, -Math.PI * 0.05), d = R.range(0, 4) * s + u * R.range(5, 12) * s;
    p.disc(Math.cos(a) * d, Math.sin(a) * d - u * 6, (2.6 + 2.6 * q) * s, lerp3(SMOKE, q), 0.32 * Math.sin(Math.min(1, q * 1.15) * Math.PI));
  });
}
