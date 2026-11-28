import { fit, burst, stream, smooth, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, twinkle, tdot } from "./_lib.js";

const D = 2.6, STRIKE = 0.12, HOLD = 1.3, TOP = -130;

export const meta = {
  name: "Level up",
  desc: "A level gained: a shaft of golden light strikes down onto the hero with a white flash and a ring of light running out over the floor; golden ribbons spiral up round them inside the shaft, motes stream up it and stars twinkle round the head while the light thins and fades.",
  tags: ["classic", "holy", "level", "ding", "pillar", "spiral", "character", "one-shot"],
  size: [96, 156],
  origin: [48, 140],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.holy, h: 28, seed: 11 },
};

// how wide and bright the shaft is at t: it strikes, holds, then thins to nothing
const shaftK = (t) => (t < STRIKE ? 1 : t < HOLD ? 1 - 0.25 * seg(t, STRIKE, HOLD) : 0.75 * (1 - ease.inQuad(seg(t, HOLD, D - 0.4))));

// the ribbons: three golden streams winding up round the hero, each a head and a fading tail
function ribbons(p, t, C, h, back) {
  const env = smooth(STRIKE, STRIKE + 0.15, t) * (1 - smooth(HOLD + 0.3, D - 0.5, t));
  if (env <= 0) return;
  for (let j = 0; j < 3; j++)
    for (let n = 0; n < 2; n++)
      for (let k = 0; k < 16; k++) {
        const q = ((t - STRIKE) * 0.75 + j / 3 + n / 2 - k * 0.012 + 10) % 1;
        const th = q * TAU * 2.2 + (j * TAU) / 3, r = 11 - q * 5;
        const x = Math.cos(th) * r, y = -q * (h + 26) + Math.sin(th) * 2;
        if (Math.sin(th) < 0 !== back) continue;
        const a = env * (1 - smooth(0.7, 1, q)) * (1 - k / 16) * (back ? 0.55 : 1);
        tdot(p, x, y, k === 0 ? WHITE : k < 5 ? C[6] : C[5], a);
        if (k < 6) tdot(p, x, y + 1, k < 2 ? C[6] : C[5], a * 0.8);
        if (k === 0) p.light(x, y, C[5], 0.6 * a);
      }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, K = shaftK(t);
  // the floor glows gold under the shaft
  p.glow(0, 0, 30, C[4], 0.45 * K);
  // the ring of light running out from the strike, far half
  const ru = seg(t, STRIKE * 0.7, STRIKE + 0.55);
  if (ru > 0 && ru < 1) {
    floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 26, 0.28, ru < 0.3 ? WHITE : C[6], 1 - ru, true);
    floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 15, 0.28, C[5], (1 - ru) * 0.7, true);
  }
  // the shaft itself is behind the hero: a column of pixels, brighter at the heart and towards the feet, rippling up
  if (t < D - 0.4) {
    const reach = ease.outQuad(Math.min(1, t / STRIKE)), bottom = 1, top = TOP, cut = top + (bottom - top) * reach;
    const half = Math.round(5 * K + (t > STRIKE && t < STRIKE + 0.1 ? 3 : 0));
    for (let y = Math.floor(top); y <= Math.min(bottom, cut); y++) {
      const up = (bottom - y) / (bottom - top), ripple = 0.88 + 0.12 * Math.sin(y * 0.3 + t * 22);
      for (let dx = -half; dx <= half; dx++) {
        const e = Math.abs(dx) / Math.max(1, half), c = e < 0.25 ? WHITE : e < 0.6 ? C[6] : C[5];
        tdot(p, dx, y, c, Math.min(1, K * ripple * (1 - up * 0.8) * (1 - e * 0.6) * (e < 0.25 ? 1 : 0.75)));
      }
    }
    p.glowLine(0, top + 30, 0, bottom, 10, C[5], 0.35 * K);
  }
  ribbons(p, t, C, h, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  // the strike: a white flash washing the hero
  if (t > STRIKE * 0.6) {
    const u = t - STRIKE * 0.6;
    p.glow(0, -h * 0.5, 34, C[5], 1.2 * Math.exp(-u * 5));
    p.glow(0, -h * 0.5, 14, WHITE, 0.9 * Math.exp(-u * 12));
    if (u < 0.15) sparkle(p, 0, -h - 2, 10 * (1 - u / 0.15) + 1, C[6], C[5], 0.6);
  }
  const ru = seg(t, STRIKE * 0.7, STRIKE + 0.55);
  if (ru > 0 && ru < 1) {
    floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 26, 0.28, ru < 0.3 ? WHITE : C[6], 1 - ru, false);
    floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 15, 0.28, C[5], (1 - ru) * 0.7, false);
  }
  ribbons(p, t, C, h, false);
  // the light holds on the hero, washing them gold while the shaft stands
  const K = shaftK(t);
  if (t > STRIKE) p.glow(0, -h * 0.5, 16, C[5], 0.4 * K);
  // motes streaming up the shaft past the head
  stream(t, STRIKE, HOLD + 0.6, 26, o.seed, (g) => g.range(0.5, 0.9), (age, life, R) => {
    const q = age / life, x = R.range(-5, 5), y = -q * R.range(50, 80);
    p.dot(x, y, R.chance(0.3) ? WHITE : C[6], Math.min(1, K * 1.4) * (1 - q));
    if (q < 0.5) p.dot(x, y + 1, C[5], (1 - q * 2) * K);
  });
  // stars round the head, drifting up and twinkling
  burst(7, o.seed + 2, (R) => {
    const t0 = R.range(0.25, 1.4), life = R.range(0.5, 0.9), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const a = R.range(0, TAU), r = R.range(7, 14);
    twinkle(p, Math.cos(a) * r, -h - 4 + Math.sin(a) * r * 0.5 - q * 8, (R.chance(0.35) ? 2.5 : 1.6) * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
  });
}
