import { fit, smooth, seg, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";

const D = 1.2, N = 3, TURNS = 1.7;

export const meta = {
  name: "Stun",
  desc: "A stun on a target: three small stars pop out over its head and circle it on a tilted ring for about a second, ducking behind the head, trailing glitter.",
  tags: ["classic", "stun", "daze", "stars", "debuff", "charge", "hammer of justice", "cheap shot", "one-shot"],
  size: [40, 52],
  origin: [20, 42],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // h: the body's height (feet at the origin); palette: the stars' school (holy gold by default)
  options: { palette: SCHOOL.holy, h: 28, seed: 3 },
};

// the stars: one per slot, on a ring over the head
function stars(t, h, fadeIn, fadeOut) {
  const cy = -h - 3, rx = 9, ry = 3, env = smooth(0, 0.14, t) * (1 - smooth(D - 0.28, D - 0.02, t));
  const sp = smooth(0, 0.18, t); // they fly out of the head: the ring opens as they pop
  return Array.from({ length: N }, (_, i) => {
    const th = TAU * ((TURNS * t) / D + i / N) - 0.6;
    return { i, th, x: Math.cos(th) * rx * sp, y: cy + Math.sin(th) * ry * sp - (1 - sp) * 3, near: Math.sin(th) >= 0, env, cy, rx, ry };
  });
}

// one star of the ring: the glitter left along the ring behind it, then the star itself (a plus that pulses between a small and
// a bigger cross, a white heart, a glow); `s` is a stars() entry, `back` draws the far half only, `pulse` the phase of the pulse
export function star(p, pulse, C, s, back) {
  if (s.near === back || s.env <= 0.02) return;
  const dim = back ? 0.65 : 1;
  for (let k = 1; k <= 7; k++) {
    const th = s.th - k * 0.16, x = Math.cos(th) * s.rx, y = s.cy + Math.sin(th) * s.ry;
    if ((Math.sin(th) >= 0) === back) continue;
    tdot(p, x, y, k < 3 ? C[5] : C[4], Math.min(1, (1 - k / 8) * 1.1) * s.env * dim);
  }
  const arm = 1 + Math.round(0.5 + 0.5 * Math.sin(pulse + s.i * 2.1)), a = s.env * dim;
  for (let d = 1; d <= arm; d++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) p.dot(s.x + dx * d, s.y + dy * d, d === arm && arm > 1 ? C[5] : C[6], a);
  p.dot(s.x, s.y, WHITE, a);
  p.light(s.x, s.y, C[5], 0.5 * a);
  p.glow(s.x, s.y, 5, C[4], 0.22 * a);
}

function draw1(p, t, o, back) {
  const C = fit(o.palette, 8), h = o.h;
  for (const s of stars(t, h)) star(p, t * 22, C, s, back);
}

export function drawBack(p, t, o) {
  draw1(p, t, o, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  draw1(p, t, o, false);
  // the pop: a small white flash over the head as the stars fly out
  const u = seg(t, 0, 0.12);
  if (u > 0 && u < 1) sparkle(p, 0, -h - 3, 4 * (1 - u), C[6], C[5], 0.5);
}
