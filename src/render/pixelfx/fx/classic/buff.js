import { fit, burst, stream, smooth, seg, ease, sparkle, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, twinkle, envelope } from "./_lib.js";
import { bodyRing, riseMote } from "./_auras.js";

const D = 0.95, RISE = 0.58;

export const meta = {
  name: "Buff",
  desc: "A buff landing on its receiver, in the school's light: a flash at the feet, a ring of light climbing the body from the feet to over the head with two fainter rings behind it and a veil of light left in its wake, twinkles on the body.",
  tags: ["classic", "buff", "blessing", "aura", "shout", "mark of the wild", "fortitude", "character", "one-shot"],
  size: [56, 80],
  origin: [28, 66],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.holy, h: 28, seed: 9 },
};

// the leading ring's height at time tt after `delay`: it climbs from the feet to just over the head, fast then slow
const ringY = (t, delay, h) => -Math.sin(Math.min(1, Math.max(0, (t - delay) / RISE)) * 1.35) / Math.sin(1.35) * (h + 5);

// one climbing ring, far half (back) or near half
function ring(p, t, C, h, delay, k, back) {
  const u = (t - delay) / RISE;
  if (u <= 0 || u >= 1.15) return;
  const y = ringY(t, delay, h), r = 9 - 2.5 * Math.min(1, u), a = k * smooth(0, 0.08, u) * (1 - smooth(0.55, 1.0, u));
  bodyRing(p, 0, y, r, 0.3, (g) => (Math.sin(g * 4 + t * 10) > 0.3 ? C[6] : C[5]), a, back);
  if (!back) {
    bodyRing(p, 0, y, r, 0.3, WHITE, a * 0.6 * k, false, 6);
    p.glow(0, y, 11, C[5], 0.25 * a);
  }
}

// the veil the leading ring leaves behind it: a translucent curtain of light, in streaks, thinning with age and height
function veil(p, t, C, h) {
  if (t > D - 0.05) return;
  const top = ringY(t, 0, h), fade = 1 - smooth(0.4, D - 0.1, t);
  p.each(-9, Math.floor(top), 9, 1, (x, y, sx, sy) => {
    const below = (y - top) / (h + 5), ax = Math.abs(x) / 9;
    if (ax >= 1 || y > 0) return;
    const streak = 0.55 + 0.45 * Math.sin(x * 1.9 + y * 0.12 - t * 9), edge = 1 - ax * ax;
    const a = 0.24 * edge * streak * (1 - below * 0.55) * fade * smooth(0, 0.08, t);
    if (a > 0.005) p.blendPx(sx, sy, ax < 0.35 ? C[6] : C[5], a);
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  const env = envelope(t, 0, D - 0.05, 0.12);
  p.glow(0, -1, 17, C[4], 0.3 * env);
  ring(p, t, C, h, 0.2, 0.4, true);
  ring(p, t, C, h, 0.1, 0.6, true);
  ring(p, t, C, h, 0, 0.9, true);
  const ru = seg(t, 0, 0.35);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 10, 0.3, C[6], 1 - ru, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  veil(p, t, C, h);
  // the flash at the feet where it lands
  if (t < 0.25) {
    p.glow(0, -2, 15, C[5], 0.9 * Math.exp(-t * 11));
    p.glow(0, -3, 7, WHITE, 0.7 * Math.exp(-t * 20));
  }
  const ru = seg(t, 0, 0.35);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 10, 0.3, ru < 0.3 ? WHITE : C[6], 1 - ru, false);
  ring(p, t, C, h, 0.2, 0.4, false);
  ring(p, t, C, h, 0.1, 0.6, false);
  ring(p, t, C, h, 0, 0.9, false);
  // the body takes the light as the ring passes: a glow that follows it up, then settles and fades
  const lead = Math.max(-h, ringY(t, 0, h)), settle = smooth(0.1, 0.35, t) * (1 - smooth(0.45, D - 0.05, t));
  p.glow(0, -h * 0.5, 14, C[5], 0.3 * settle);
  if (t < RISE + 0.1) p.glow(0, lead, 10, C[6], 0.35 * (1 - smooth(0.3, RISE + 0.1, t)));
  // motes lifted off the body in the ring's wake
  stream(t, 0.1, 0.5, 14, o.seed + 5, (g) => g.range(0.3, 0.42), (age, life, R) => {
    const q = age / life, x = R.range(-8, 8), y = -R.range(0.1, 0.8) * h - q * 9;
    riseMote(p, x, y, C, Math.sin(q * Math.PI) * 0.9);
  });
  // twinkles pop on the body just after the ring has passed their height
  burst(4, o.seed, (R) => {
    const f = R.range(0.2, 0.9), t0 = ringTime(f) + R.range(0.02, 0.08), life = R.range(0.22, 0.32), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    twinkle(p, R.range(-6, 6), -f * h, 1 + 0.7 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI) * 0.9);
  });
  // a glint over the head as it tops out
  const g = seg(t, RISE * 0.75, RISE * 0.75 + 0.3);
  if (g > 0 && g < 1) sparkle(p, 0, -h - 5, 4 * Math.sin(g * Math.PI), C[6], C[5], 0.5);
}

// when the leading ring reaches fraction f of the body's height
function ringTime(f) {
  // invert the climb
  return RISE * Math.asin(Math.min(0.98, (f * 1) / 1.17) * Math.sin(1.35)) / 1.35;
}
