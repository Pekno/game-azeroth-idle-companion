import { fit, burst, fly, smooth, TAU, WHITE, mix, hex } from "../../core/index.js";
import { puff, tdot } from "./_lib.js";
import { streak } from "./_areas.js";

// Shadow Word: Pain's landing, read from the classic client's own impact (spells/shadowwordpain_chest.m2, on the chest of the target,
// 0.9 s of its Stand sequence): a violet-magenta fizz is first sucked in to the chest (gradient64flipb, #b12af0 / #ff00d8, from a sphere
// ~15 px wide at 55 px/s, the first sixth of a second), then at 0.23 s the body spits it back out: black ink blobs (blobs_black, deep
// navy #040054 over black, 17 px/s), more magenta and violet sparks (#a669f0 / #ff23fc / #9623ff, 27 px/s), blue-violet twinkling
// stars (star5a, #2c88f0 / #6623e1, spinning, 23 px/s) and, over a second, round puffs of grey smoke (toonsmoke16, black going grey
// then pale) rising off the chest at 8 to 13 px/s. The client has no lasting model for the spell: the game holds its dot-loop on
// the body afterwards. Here the blobs, the stars and the smoke are a little bigger than the client's so that they read on a 28 px body.

const D = 1.6;

export const meta = {
  name: "Shadow Word: Pain (hit)",
  desc: "A violet fizz sucked into the chest, then spat out: ink blobs, magenta sparks and blue-violet stars thrown from it, grey smoke rising off it.",
  tags: ["classic", "priest", "shadow", "shadow word pain", "dot", "impact", "chest", "character", "one-shot"],
  size: [64, 84],
  origin: [32, 68],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // palette: the client's violets, dark to bright (indigo, blue-violet, violet, magenta-violet, magenta, pale, white); h: the body's height
  options: { palette: null, h: 28, seed: 41 },
};

/** The client's tones, dark to bright: the ink's navy, indigo, blue-violet #6623e1, violet #9623ff, #b12af0, #ff23fc's pale cast, white. */
export const PAIN = ["#06020f", "#1a0a5a", "#3a1ba8", "#6623e1", "#9623ff", "#b12af0", "#e6a2ff", "#ffffff"];
meta.options.palette = PAIN;

const MAGENTA = hex("#ff23fc"), INK = hex("#0a0640"), STAR = hex("#2c88f0");
const SMOKE = ["#0c0c16", "#3c3c52", "#9090aa"].map(hex);
const smoke3 = (q) => (q < 0.5 ? mix(SMOKE[0], SMOKE[1], q * 2) : mix(SMOKE[1], SMOKE[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, cy = -o.h * 0.5;

  // the inward fizz: magenta and violet streaks falling in to the chest from ~16 px, in the first sixth of a second
  burst(18, S, (R) => {
    const t0 = R.range(0, 0.1), life = R.range(0.14, 0.2), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), d0 = R.range(11, 17), d = d0 * (1 - q * q), ux = Math.cos(a), uy = Math.sin(a) * 0.85;
    const hot = R.chance(0.45);
    // the head leads toward the chest, the tail trails behind it out in the fizz
    streak(p, ux * d, cy + uy * d, -ux, -uy, 3 + 2 * (1 - q), hot ? MAGENTA : C[5], hot ? C[5] : C[4], C[3], Math.min(1, q * 5) * (1 - q * 0.4));
    p.light(ux * d, cy + uy * d, hot ? MAGENTA : C[4], 0.25 * (1 - q));
  });
  // the flash as it lands: a magenta heart in a violet bloom
  if (t > 0.1 && t < 0.4) {
    const k = 1 - (t - 0.1) / 0.3;
    p.glow(0, cy, 14, C[4], 0.55 * k);
    p.glow(0, cy, 6, MAGENTA, 0.5 * k);
    if (t < 0.2) {
      p.circle(0, cy, 2.6 * (1 - (t - 0.1) / 0.1) + 1, C[6]);
      if (t < 0.16) p.px(0, cy, WHITE);
    }
  }

  // the ink: dark blobs thrown out of the chest from 0.23 s, a deep navy that swells a little as it thins out
  burst(11, S + 1, (R, i) => {
    const t0 = 0.23 + R.range(0, 0.22), life = R.range(0.7, 1.0), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(16, 26);
    const [x, y0] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.9, u, 0, 1.4), y = cy + y0 - u * 3;
    const r = 1.2 + q * 1.6 + (i % 3) * 0.35, al = Math.sin(Math.min(1, q * 1.2) * Math.PI) ** 0.7;
    p.disc(x, y, r + 0.9, C[2], al * 0.55);
    p.disc(x, y, r, i % 2 ? INK : C[0], al * 0.85);
    if (q < 0.5) tdot(p, x - 0.5, y - 0.6, C[3], al * 0.7);
  });

  // the sparks: magenta and violet streaks, quick, then slowing down
  burst(24, S + 2, (R) => {
    const t0 = 0.23 + R.range(0, 0.24), life = R.range(0.4, 0.68), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(30, 48);
    const [x, y0] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.9, u, 0, 2.4), y = cy + y0;
    const hot = R.chance(0.4), vx = Math.cos(a), vy = Math.sin(a) * 0.9;
    streak(p, x, y, vx, vy, 4.5 * (1 - q) + 1.5, hot ? MAGENTA : C[6], hot ? C[5] : C[4], C[2], Math.sin(Math.min(1, q * 1.4) * Math.PI) ** 0.5);
    p.light(x, y, hot ? MAGENTA : C[4], 0.28 * (1 - q));
  });

  // the stars: small blue-violet crosses that twinkle as they drift out and slow
  burst(16, S + 3, (R) => {
    const t0 = 0.25 + R.range(0, 0.3), life = R.range(0.6, 0.95), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(18, 30);
    const [x, y0] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.9, u, 0, 2.2), y = cy + y0 - u * 2;
    const al = Math.sin(q * Math.PI) * (Math.sin(u * 30 + a * 5) > -0.3 ? 1 : 0.4), c = q < 0.4 ? mix(STAR, C[6], 0.4) : q < 0.75 ? C[3] : C[2];
    tdot(p, x, y, c, al);
    if (q < 0.6 && al > 0.5) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) tdot(p, x + dx, y + dy, C[4], al * 0.7);
    if (q < 0.5 && al > 0.8) for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) tdot(p, x + dx, y + dy, C[3], al * 0.5);
    p.light(x, y, STAR, 0.25 * al);
  });

  // the smoke: round puffs rising off the chest, black at their birth, grey, then pale as they swell and thin
  burst(11, S + 4, (R) => {
    const t0 = 0.2 + R.range(0, 0.5), life = R.range(0.8, 1.05), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(-0.4, 0.4) * Math.PI, d = R.range(0, 4);
    const x = Math.sin(a) * d + Math.sin(u * 4 + R.range(0, TAU)) * 1.8 * q, y = cy - Math.cos(a) * d * 0.4 - u * R.range(9, 15);
    puff(p, x, y, 1.6 + q * 2.5, smoke3(q), q < 0.6 ? C[4] : C[6], Math.sin(Math.min(1, q * 1.1) * Math.PI) * 0.62 * (0.5 + 0.5 * smooth(0, 0.3, q)));
  });
}
