import { fit, hex, burst, fly, seg, smooth, ease, TAU, WHITE, sparkle } from "../../core/index.js";
import { floorRing, twinkle, tdot } from "./_lib.js";

// Moonfire (the owner's reference picture, 2026-11-25: "a ray of purple-white light coming out of a moon onto the target"): a white glowing
// moon orb high above the target with a pale ring round it, a tall beam of violet-white light straight down from it to the target, and
// a pale blue glow and ring on the ground at the target's feet. Not the client's own (its impact is the golden flame cone of
// classic/moonfire-hit, which this replaces for the druid's line; the silver column classic/moonfire stays for Holy Fire).
// The moon fades in with its ring swelling, the beam drops from it fast and holds with light rippling down its edge, the landing flashes on the
// body and the ground glow and ring spread; then the beam thins to a thread, the moon dims and goes. Origin: the target's feet.

const D = 1.5, MOON = -98, ARRIVE = 0.1, DROP = 0.1, HOLD = 0.7, THIN = 1.0;

export const meta = {
  name: "Moonbeam",
  desc: "Moonfire: a glowing white moon with a pale ring high above the target, a tall violet-white beam straight down from it, a pale blue glow and ring on the ground at the target's feet.",
  tags: ["classic", "moon", "moonfire", "druid", "beam", "sky", "ground", "one-shot"],
  size: [72, 132],
  origin: [36, 118],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // palette: violet to white (the beam); h: the body's height
  options: { palette: ["#140a30", "#30206e", "#5a3cb4", "#8a6af0", "#b8a0ff", "#dcd0ff", "#f4f0ff", "#ffffff"], h: 28, seed: 8 },
};

const PALE = hex("#a8d4ff"), PALE2 = hex("#6fa8f0");
const beamT = DROP + ARRIVE;

export function drawBack(p, t, o) {
  const ru = seg(t, beamT, beamT + 0.7), pool = smooth(beamT - 0.02, beamT + 0.12, t) * (1 - smooth(THIN, D, t));
  p.glow(0, 0, 20, PALE2, 0.4 * pool);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 4 + ease.outCubic(ru) * 17, 0.3, ru < 0.3 ? WHITE : PALE, 1 - ru, true);
  if (pool > 0.05) floorRing(p, 0, 0, 9 + 1.5 * Math.sin(t * 7), 0.3, PALE2, 0.5 * pool, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, f = Math.floor(t * 30);
  const moon = smooth(0, ARRIVE, t) * (1 - smooth(THIN + 0.1, D, t));
  // the beam: it drops fast, holds with light rippling down it, then thins to a thread and goes
  if (t >= ARRIVE && t < THIN + 0.1) {
    const bottom = MOON + 6 + (0 - MOON - 6) * ease.outQuad(Math.min(1, (t - ARRIVE) / DROP));
    const w = t < HOLD ? 1 : 1 - seg(t, HOLD, THIN + 0.1);
    const half = Math.round(1.5 * w + 0.4 * (f % 2));
    for (let y = Math.floor(MOON + 6); y <= bottom; y++) {
      const ripple = Math.sin(y * 0.45 - t * 38) > 0.35, widen = 1 + 0.35 * Math.min(1, (y - MOON) / 60);
      const hw = Math.max(0, Math.round(half * widen));
      for (let dx = -hw; dx <= hw; dx++) {
        const e = Math.abs(dx) / Math.max(1, hw);
        const c = e < 0.3 ? WHITE : e < 0.7 ? (ripple ? WHITE : C[6]) : C[4];
        tdot(p, dx, y, c, (e < 0.7 ? 1 : 0.55) * (w > 0.05 ? 1 : 0));
      }
    }
    p.glowLine(0, MOON + 8, 0, bottom, 7, C[3], 0.4 * w);
  }
  // the moon: a bright white orb with a faint shading, a pale ring round it, swelling a little as the beam leaves it
  if (moon > 0.02) {
    const sw = 1 + 0.1 * Math.sin(t * 8);
    p.glow(0, MOON, 22 * sw, C[4], 0.35 * moon);
    p.disc(0, MOON, 6, (d) => (d < 0.5 ? WHITE : d < 0.85 ? C[7] : C[6]), moon);
    p.disc(-2, MOON - 1, 1.5, C[5], 0.5 * moon);
    p.disc(2, MOON + 2, 1, C[5], 0.4 * moon);
    const rr = 10.5 * sw, n = 40;
    for (let k = 0; k < n; k++) tdot(p, Math.cos((k / n) * TAU) * rr, MOON + Math.sin((k / n) * TAU) * rr, k % 5 === 0 ? WHITE : PALE, 0.8 * moon);
  }
  if (t < beamT) return;
  const u = t - beamT;
  // the landing: a flash on the body and a star, light and motes thrown off it, rising
  p.glow(0, -h * 0.5, 22, C[5], 0.9 * Math.exp(-u * 6));
  if (u < 0.14) sparkle(p, 0, -h * 0.55, 8 * (1 - u / 0.14) + 1, C[6], C[4], 0.6);
  const ru = seg(t, beamT, beamT + 0.7);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 4 + ease.outCubic(ru) * 17, 0.3, ru < 0.3 ? WHITE : PALE, 1 - ru, false);
  burst(12, o.seed, (R) => {
    const life = R.range(0.4, 0.8);
    if (u > life) return;
    const a = R.range(0, TAU), sp = R.range(25, 55);
    const [x, y] = fly(0, -h * 0.5, Math.cos(a) * sp, Math.sin(a) * sp * 0.6, u, -25, 4), q = u / life;
    p.dot(x, y, q < 0.3 ? WHITE : q < 0.6 ? C[5] : PALE, 1 - q * q);
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
}
