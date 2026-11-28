import { fit, burst, fly, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A Fire Blast landing on a body, read from the classic client's own impact (spells/fire_impactdd_chest.m2, on the chest, about
// two seconds): there is no burst, the target is set alight for a moment. A soft yellow-orange flame puff flickers on the chest,
// swelling and reddening (a cloud of the client's alphacloud texture, 0.8 s each), grey smoke rises off it, and little stars of red
// and orange ember are thrown out all round, drifting slowly and falling as they dim. Quieter than a Fireball's burst: a flare
// of fire licking the body (the Fireball's own burst is classic/fireball-hit).

const D = 2.1;

export const meta = {
  name: "Fire Blast hit",
  desc: "A Fire Blast on a body: a yellow-orange flame puff flickering on the chest, grey smoke rising off it, red and orange ember stars thrown out and drifting down.",
  tags: ["classic", "fire", "fire blast", "mage", "impact", "hit", "one-shot"],
  size: [72, 84],
  origin: [36, 44],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"], size: 1, seed: 3 },
};

/** The flame puffs over their life, from the client: yellow, orange, red. */
const PUFF = ["#f9ea40", "#f8801e", "#ff1919"].map(hex);
/** The embers: dark red, then orange, then red again. */
const EMBER = ["#d60000", "#fa9512", "#d60000"].map(hex);
/** The smoke: dark grey, mid grey, pale grey. */
const GREY = ["#404040", "#828282", "#b9b9b9"].map(hex);
const lerp3 = (r, q) => (q < 0.5 ? mix(r[0], r[1], q * 2) : mix(r[1], r[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size;

  // the strike: a quick hot pool as the fire lands, then the glow of the burning puff, fading with it
  p.glow(0, 0, 14 * s, C[4], 0.5 * Math.exp(-t * 7));
  const burn = t < 0.15 ? t / 0.15 : Math.exp(-Math.max(0, t - 0.5) * 2.4);
  p.glow(0, 0, 11 * s, C[3], 0.32 * burn);
  p.glow(0, 0, 5 * s, C[5], 0.3 * burn);

  // the smoke: grey puffs rising off the chest, spinning, swelling and thinning, a second each
  burst(18, S, (R) => {
    const t0 = 0.07 + R.range(0, 0.85), life = R.range(0.7, 1.0);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(-Math.PI * 0.95, -Math.PI * 0.05), d = R.range(0, 3) * s + u * R.range(6, 12) * s;
    p.disc(Math.cos(a) * d, Math.sin(a) * d, (1.2 + 2.6 * Math.min(1, q * 1.6)) * s, lerp3(GREY, q), 0.34 * Math.sin(Math.min(1, q * 1.2) * Math.PI));
  });

  // the flame puffs: yellow-orange clouds blooming on the chest and reddening as they go
  burst(26, S + 1, (R) => {
    const t0 = 0.05 + R.range(0, 0.8), life = 0.8;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), d = R.range(0, 3) * s + u * 3 * s;
    const r = (0.8 + 2.6 * Math.sin(Math.min(1, q * 1.4) * Math.PI * 0.5) - 1.2 * q) * s;
    p.disc(Math.cos(a) * d, Math.sin(a) * d - u * 3, Math.max(0.8, r), lerp3(PUFF, q), 0.7 * Math.sin(Math.min(1, q * 1.3) * Math.PI));
    if (q < 0.5) p.light(Math.cos(a) * d, Math.sin(a) * d, C[5], 0.2);
  });

  // the ember stars: red and orange, thrown out all round at about 20 px a second, falling slowly as they dim; the first third of
  // their life a little cross (the client's flare texture), then a point
  burst(30, S + 2, (R, i) => {
    const t0 = 0.07 + R.range(0, 0.8), life = R.range(0.8, 1.2);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), sp = R.range(12, 28) * s;
    const [x, y] = fly(Math.cos(a) * 2, Math.sin(a) * 2, Math.cos(a) * sp, Math.sin(a) * sp, u, 17, 0.5);
    const c = i % 4 === 0 ? mix(C[6], WHITE, 0.3) : lerp3(EMBER, q);
    const al = (1 - q * q) * (Math.sin(u * 28 + a * 3) > -0.4 ? 1 : 0.5);
    tdot(p, x, y, c, al);
    if (q < 0.35 && i % 2 === 0) {
      tdot(p, x - 1, y, c, al * 0.8);
      tdot(p, x + 1, y, c, al * 0.8);
      tdot(p, x, y - 1, c, al * 0.8);
      tdot(p, x, y + 1, c, al * 0.8);
    }
    if (q < 0.5) p.light(x, y, C[4], 0.22 * (1 - q * 2));
  });
}
