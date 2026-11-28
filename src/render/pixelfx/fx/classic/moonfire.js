import { fit, burst, stream, fly, smooth, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, twinkle, tdot } from "./_lib.js";

const D = 1.1, DROP = 0.07, HOLD = 0.26, THIN = 0.5, TOP = -110;

export const meta = {
  name: "Moonfire",
  desc: "A druid's Moonfire: a narrow beam of silver moonlight drops from the sky onto the target, light rippling down it, a flash and a silver ring where it lands; the beam thins away and motes of moonlight drift up.",
  tags: ["classic", "moon", "arcane", "druid", "beam", "sky", "one-shot"],
  size: [64, 132],
  origin: [32, 118],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.moon, h: 28, seed: 8 },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  const ru = seg(t, DROP, DROP + 0.45);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 4 + ease.outCubic(ru) * 14, 0.3, ru < 0.3 ? WHITE : C[6], 1 - ru, true);
  const pool = smooth(DROP - 0.02, DROP + 0.05, t) * (1 - smooth(HOLD, THIN + 0.2, t));
  p.glow(0, 0, 16, C[4], 0.4 * pool);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, f = Math.floor(t * 30);
  // the beam: it drops fast, holds with light rippling down it, then thins to a thread and goes
  if (t < THIN) {
    const bottom = TOP + (0 - TOP) * ease.outQuad(Math.min(1, t / DROP));
    const w = t < HOLD ? 1 : 1 - seg(t, HOLD, THIN);
    const half = Math.round(1.6 * w + 0.4 * (f % 2));
    for (let y = Math.floor(TOP); y <= bottom; y++) {
      const fadeTop = Math.min(1, (y - TOP) / 30), ripple = Math.sin(y * 0.5 - t * 40) > 0.4;
      for (let dx = -half; dx <= half; dx++) {
        const e = Math.abs(dx) / Math.max(1, half);
        const c = e < 0.2 ? WHITE : e < 0.6 ? (ripple ? WHITE : C[6]) : C[4];
        tdot(p, dx, y, c, fadeTop * (e < 0.6 ? 1 : 0.5) * (w > 0.05 ? 1 : 0));
      }
    }
    p.glowLine(0, TOP + 20, 0, bottom, 6, C[5], 0.4 * w * smooth(0, DROP, t));
  }
  if (t < DROP) return;
  const u = t - DROP;
  // the landing: a flash on the body, a star, light
  p.glow(0, -h * 0.5, 22, C[5], 0.9 * Math.exp(-u * 6));
  if (u < 0.12) sparkle(p, 0, -h * 0.55, 8 * (1 - u / 0.12) + 1, C[6], C[5], 0.6);
  const ru = seg(t, DROP, DROP + 0.45);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 4 + ease.outCubic(ru) * 14, 0.3, ru < 0.3 ? WHITE : C[6], 1 - ru, false);
  // silver motes splashed off the struck body, then drifting up
  burst(12, o.seed, (R) => {
    const life = R.range(0.4, 0.8);
    if (u > life) return;
    const a = R.range(0, TAU), sp = R.range(25, 55);
    const [x, y] = fly(0, -h * 0.5, Math.cos(a) * sp, Math.sin(a) * sp * 0.6, u, -25, 4);
    const q = u / life;
    p.dot(x, y, q < 0.3 ? WHITE : C[6], 1 - q * q);
    p.light(x, y, C[5], 0.3 * (1 - q));
  });
  stream(t, DROP + 0.1, D - 0.45, 10, o.seed + 3, (g) => g.range(0.35, 0.5), (age, life, R) => {
    const q = age / life;
    twinkle(p, R.range(-7, 7), -R.range(4, h) - q * 8, 1.2 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI) * 0.9);
  });
}
