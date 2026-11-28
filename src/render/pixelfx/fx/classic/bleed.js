// The beads, drops and drying splats are adapted from Sprite Fusion's open-source blood
// (https://www.spritefusion.com/pixel-art-vfx/blood), MIT License, Copyright (c) 2026 Hugo Duprez.
import { fit, burst, fly, smooth, seg, WHITE, rand } from "../../core/index.js";
import { BLOOD } from "./_blows.js";
import { tdot } from "./_lib.js";

const D = 1.1, G = 400;

export const meta = {
  name: "Bleed",
  desc: "A bleeding wound put on a body: a red cut flashes on it, beads swell at four wounds, run, let go and fall to spatter on the floor into small pools that dry away.",
  tags: ["classic", "bleed", "blood", "dot", "debuff", "rend", "rupture", "garrote", "physical", "one-shot"],
  size: [40, 48],
  origin: [20, 40],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  options: { palette: BLOOD, h: 28, seed: 4 },
};

// the wounds on a body h px tall: where the blood leaves (x, y as fractions of the height), when, and how many drops
const WOUNDS = [
  { x: -3, f: 0.62, t: 0.0, n: 3 },
  { x: 3, f: 0.46, t: 0.07, n: 2 },
  { x: -1, f: 0.8, t: 0.15, n: 2 },
  { x: 4, f: 0.7, t: 0.23, n: 1 },
];

// every drop, with the numbers that fix its whole life (so any t draws the same frame)
function drops(h, seed) {
  const out = [];
  WOUNDS.forEach((w, wi) => {
    for (let k = 0; k < w.n; k++) {
      const r = (i) => rand(seed, wi, k, i);
      const t0 = w.t + k * (0.15 + r(0) * 0.05), x = w.x + (r(1) - 0.5) * 1.6, y = -h * w.f;
      const run = 2 + Math.floor(r(2) * 2.99), floor = 1 + r(3) * 2.5, drift = (r(4) - 0.5) * 3;
      const tLet = t0 + 0.1 + run * 0.03, fall = Math.sqrt((2 * (floor - (y + run))) / G);
      out.push({ x, y, t0, run, floor, drift, tLet, tLand: tLet + fall, wi, k });
    }
  });
  return out;
}

// a pool on the floor at (cx, floor): a dark ellipse with a lit upper rim and a glint, `grow` 0..1 as it spreads, `dry` 1..0 as it dries away
export function pool(p, C, cx, floor, grow, dry) {
  const rx = 1.5 + 2.6 * grow, ry = 0.8 + 0.7 * grow, a = 0.9 * dry;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -5; dx <= 5; dx++) {
      const e = (dx / rx) ** 2 + (dy / ry) ** 2;
      if (e <= 1) tdot(p, cx + dx, floor + dy, dy < 0 && e > 0.4 ? C[4] : e > 0.55 ? C[3] : C[2], a);
    }
  if (grow > 0.5) tdot(p, cx - 1, floor - 0.4, C[5], 0.8 * dry);
}

// the bead swelling at a wound, s 0..1: a point, then a 2 x 2 bead lit top left
export function bead(p, C, x, y, s) {
  p.px(x, y, C[5]);
  if (s > 0.3) (p.px(x + 1, y, C[4]), p.px(x, y + 1, C[4]));
  if (s > 0.65) p.px(x + 1, y + 1, C[3]);
  if (s > 0.2) p.px(x, y, C[7]);
  p.light(x, y, C[4], 0.25 * s);
}

// the bead running down the body from y0 to yy: a dark thread behind a fat bead
export function runDrop(p, C, x, y0, yy) {
  for (let yq = y0; yq < yy; yq++) p.px(x, yq, C[2]);
  p.px(x, yy, C[5]); p.px(x + 1, yy, C[4]); p.px(x, yy + 1, C[4]); p.px(x + 1, yy + 1, C[3]);
  p.px(x, yy, C[7]);
}

// the drop letting go, a teardrop `v` px long stretching as it speeds up
export function fallDrop(p, C, x2, y, v) {
  for (let i = v; i >= 2; i--) p.px(x2, y - i, i === v ? C[2] : C[3]);
  p.px(x2, y - 1, C[4]); p.px(x2 + 1, y - 1, C[3]);
  p.px(x2, y, C[5]); p.px(x2 + 1, y, C[4]);
  p.px(x2, y, C[7]);
  p.light(x2, y, C[4], 0.3);
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  // the pools the drops leave: a dark ellipse with a glint, drying away at the end
  for (const d of drops(o.h, o.seed)) {
    const u = t - d.tLand;
    if (u < 0) continue;
    const grow = smooth(0, 0.18, u), dry = 1 - smooth(0.78, 1.06, t);
    pool(p, C, d.x + d.drift * 0.6, d.floor, grow, dry);
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  // the cut: a red slash across the body that flashes white and settles to a dark line
  const cut = [[-5, -h * 0.72], [5, -h * 0.5]];
  if (t < 0.4) {
    const q = t / 0.4, hot = t < 0.07;
    p.line(cut[0][0], cut[0][1], cut[1][0], cut[1][1], (u) => (hot ? (u > 0.2 && u < 0.8 ? WHITE : C[6]) : q < 0.5 ? C[5] : C[3]), q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4);
    p.glow(0, -h * 0.6, hot ? 16 : 12, C[4], 0.55 * (1 - q) * (1 - q));
  }
  // beads, runs and falling drops
  for (const d of drops(h, o.seed)) {
    const u = t - d.t0;
    if (u < 0 || t >= d.tLand) continue;
    const x = Math.round(d.x);
    if (u < 0.1) {
      // the bead swells at the wound: a point, then a 2 x 2 bead lit top left
      bead(p, C, x, Math.round(d.y), u / 0.1);
    } else if (t < d.tLet) {
      // it runs down the body: a dark thread behind a fat bead
      const s = (u - 0.1) / (d.tLet - d.t0 - 0.1);
      runDrop(p, C, x, Math.round(d.y), Math.round(d.y + d.run * s));
    } else {
      // it lets go and falls in front of the body, a teardrop stretching as it speeds up
      const tau = t - d.tLet, y = Math.round(d.y + d.run + 0.5 * G * tau * tau), x2 = Math.round(x + d.drift * tau * 1.5), v = Math.min(3, 1 + Math.floor(G * tau * 0.01));
      fallDrop(p, C, x2, y, v);
    }
  }
  // the thread a drop leaves on the body, fading
  for (const d of drops(h, o.seed)) {
    const u = t - d.tLet;
    if (u < 0 || u > 0.4) continue;
    for (let yq = Math.round(d.y); yq <= Math.round(d.y + d.run); yq++) p.dot(Math.round(d.x), yq, C[2], 1 - u / 0.4);
  }
  // the splash: specks thrown up off the floor where each drop lands
  for (const d of drops(h, o.seed)) {
    const u = t - d.tLand;
    if (u < 0 || u > 0.18) continue;
    burst(3, d.wi * 10 + d.k + o.seed, (R) => {
      const a = -Math.PI / 2 + R.range(-1.2, 1.2), sp = R.range(25, 50), life = R.range(0.1, 0.18);
      if (u > life) return;
      const [x, y] = fly(d.x + d.drift * 0.6, d.floor, Math.cos(a) * sp, Math.sin(a) * sp, u, 420, 0);
      p.px(x, y, u / life < 0.5 ? C[5] : C[4]);
    });
    if (u < 0.05) p.px(d.x + d.drift * 0.6, d.floor - 1, C[7]);
  }
}
