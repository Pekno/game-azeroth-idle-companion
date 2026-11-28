// The beads, drops and drying pools are adapted from Sprite Fusion's open-source blood
// (https://www.spritefusion.com/pixel-art-vfx/blood), MIT License, Copyright (c) 2026 Hugo Duprez.
import { fit, fly, smooth, rand } from "../../core/index.js";
import { BLOOD } from "./_blows.js";
import { tdot } from "./_lib.js";
import { pool, bead, runDrop, fallDrop } from "./bleed.js";

const D = 2.4, G = 400, SWELL = 0.35;

export const meta = {
  name: "Bleed, lasting",
  desc: "A bleeding wound held on a body: beads swell at four wounds, run, let go and fall to spatter on the floor into small pools that dry away, over and over. Loops.",
  tags: ["classic", "bleed", "blood", "dot", "debuff", "rend", "rupture", "garrote", "physical", "loop"],
  size: [40, 48],
  origin: [20, 40],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: BLOOD, h: 28, seed: 4 },
};

// the wounds on a body h px tall: where the blood leaves (x, y as fractions of the height) and when in the loop (a fraction of it)
const WOUNDS = [
  { x: -3, f: 0.62, ph: 0.0 },
  { x: 3, f: 0.46, ph: 0.27 },
  { x: -1, f: 0.8, ph: 0.52 },
  { x: 4, f: 0.7, ph: 0.76 },
];

// each wound lets go of one drop per loop, with the numbers that fix its whole life: the bead swells for SWELL, runs, falls, lands (uLand
// after it began), and its pool takes about a second to dry, so a life is under the loop's length and the next one starts clean
function drops(h, seed) {
  return WOUNDS.map((w, wi) => {
    const r = (i) => rand(seed, wi, i);
    const t0 = (w.ph + r(0) * 0.04) * D, x = w.x + (r(1) - 0.5) * 1.6, y = -h * w.f;
    const run = 2 + Math.floor(r(2) * 2.99), floor = 1 + r(3) * 2.5, drift = (r(4) - 0.5) * 3;
    const runT = 0.15 + run * 0.1, fall = Math.sqrt((2 * (floor - (y + run))) / G);
    return { x, y, t0, run, floor, drift, runT, uLet: SWELL + runT, uLand: SWELL + runT + fall, wi };
  });
}

// how far into its life a drop is at t: seconds since it began, the loop wrapping round
const age = (t, d) => (((t - d.t0) % D) + D) % D;

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  // the pools the drops leave: a dark ellipse with a glint, spreading then drying away
  for (const d of drops(o.h, o.seed)) {
    const v = age(t, d) - d.uLand;
    if (v < 0 || v > 0.9) continue;
    pool(p, C, d.x + d.drift * 0.6, d.floor, smooth(0, 0.2, v), 1 - smooth(0.35, 0.9, v));
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ds = drops(h, o.seed);
  // the wounds themselves, a dark mark each with a wet gleam
  for (const d of ds) {
    tdot(p, Math.round(d.x) - 1, Math.round(d.y) + 1, C[2], 0.8);
    tdot(p, Math.round(d.x), Math.round(d.y), C[3], 0.9);
    tdot(p, Math.round(d.x) + 1, Math.round(d.y) - 1, C[2], 0.7);
  }
  for (const d of ds) {
    const u = age(t, d), x = Math.round(d.x);
    if (u < SWELL) bead(p, C, x, Math.round(d.y), u / SWELL);
    else if (u < d.uLet) {
      // it runs down the body, a dark thread behind a fat bead
      const s = (u - SWELL) / d.runT;
      runDrop(p, C, x, Math.round(d.y), Math.round(d.y + d.run * s * s * (3 - 2 * s)));
    } else if (u < d.uLand) {
      // it lets go and falls in front of the body, a teardrop stretching as it speeds up
      const tau = u - d.uLet, y = Math.round(d.y + d.run + 0.5 * G * tau * tau), x2 = Math.round(x + d.drift * tau * 1.5);
      fallDrop(p, C, x2, y, Math.min(3, 1 + Math.floor(G * tau * 0.01)));
    }
    // the thread it leaves on the body, fading
    const w = u - d.uLet;
    if (w > 0 && w < 0.4) for (let yq = Math.round(d.y); yq <= Math.round(d.y + d.run); yq++) p.dot(x, yq, C[2], 1 - w / 0.4);
    // the splash: three specks thrown up off the floor where it lands
    const v = u - d.uLand;
    if (v >= 0 && v < 0.18) {
      for (let k = 0; k < 3; k++) {
        const a = -Math.PI / 2 + (rand(o.seed, d.wi, 10 + k) - 0.5) * 2.4, sp = 25 + rand(o.seed, d.wi, 20 + k) * 25, life = 0.1 + rand(o.seed, d.wi, 30 + k) * 0.08;
        if (v > life) continue;
        const [sx, sy] = fly(d.x + d.drift * 0.6, d.floor, Math.cos(a) * sp, Math.sin(a) * sp, v, 420, 0);
        p.px(sx, sy, v / life < 0.5 ? C[5] : C[4]);
      }
      if (v < 0.05) p.px(d.x + d.drift * 0.6, d.floor - 1, C[7]);
    }
  }
}
