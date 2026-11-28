// The jagged crackle (lightning/_lib.js) is adapted from Sprite Fusion's open-source lightning
// (https://www.spritefusion.com/pixel-art-vfx/lightning), MIT License, Copyright (c) 2026 Hugo Duprez.
import { fit, burst, stream, fly, flyV, smooth, seg, ease, sparkle, TAU, WHITE, mix } from "../../core/index.js";
import { zigzag, crackle, frameRng } from "../lightning/_lib.js";
import { SCHOOL, tdot, twinkle, puff } from "./_lib.js";
import { floorGlow, floorBand, dotEllipse, dustOf, hazeEllipse } from "./_areas.js";

const D = 0.8, GROW = 0.42;

export const meta = {
  name: "Nova (caster burst)",
  desc: "A one-shot burst round the caster, ground origin: a ring racing out over the floor (far half behind, near half in front), a flash at the body and things thrown out. kind arcane: a bright ring of arcane light and sparks; shock: a dusty shockwave with grit and optional storm crackle; shout: pulses of the school's light rising off the caster, no dust.",
  tags: ["classic", "nova", "aoe", "arcane explosion", "thunder clap", "shout", "scream", "school", "one-shot"],
  size: [128, 100],
  origin: [64, 76],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // reach: how far the ring runs (px); kind: arcane | shock | shout; crackle: (shock only) storm arcs on the ground
  options: { palette: SCHOOL.arcane, kind: "arcane", reach: 30, crackle: 0, seed: 3 },
};

const front = (t, R) => R * ease.outCubic(seg(t, 0, GROW));
const kindOf = (o) => (o.kind === "shock" || o.kind === "shout" ? o.kind : "arcane");

// ---------------------------------------------------------------- arcane
function arcane(p, t, o, C, back) {
  const R = o.reach, r = front(t, R), fade = 1 - smooth(0.18, 0.66, t), th = Math.max(1, 3.4 * (1 - seg(t, 0, 0.5)));
  if (back) {
    floorGlow(p, 0, 0, r + 6, (r + 6) * 0.3, C[4], 0.55 * fade);
    floorBand(p, r, 0.3, th, [WHITE, C[6], C[5], C[4]], fade, true);
    if (t > 0.05) floorBand(p, r * 0.7, 0.3, 1.5, [C[6], C[5]], fade * 0.8, true);
    return;
  }
  floorBand(p, r, 0.3, th, [WHITE, C[6], C[5], C[4]], fade, false);
  if (t > 0.05) floorBand(p, r * 0.7, 0.3, 1.5, [C[6], C[5]], fade * 0.8, false);
  // light running along the ring's near side
  for (let i = 0; i < 7; i++) {
    const g = 0.25 * TAU + (i / 6) * 0.5 * TAU;
    p.glow(Math.cos(g) * r, Math.sin(g) * r * 0.3, 9, C[5], 0.3 * fade);
  }
  // the flash at the body: a white heart, a star, a shell of light swelling round the chest
  const cy = -13;
  p.glow(0, cy, 34, C[5], 0.95 * Math.exp(-t * 9));
  if (t < 0.07) {
    p.circle(0, cy, 7 * (1 - t / 0.07) + 2, C[6]);
    p.circle(0, cy, 4.5 * (1 - t / 0.07) + 1, WHITE);
  }
  if (t < 0.16) sparkle(p, 0, cy, 11 * (1 - t / 0.16) + 1, C[6], C[5], 0.6);
  const su = seg(t, 0.02, 0.4);
  if (su > 0 && su < 1) {
    const sr = 4 + ease.outCubic(su) * R * 0.85;
    p.ring(0, cy, sr, 1, su < 0.3 ? C[7] : C[5], (1 - su) * 0.5);
    p.glowRing(0, cy, sr, 8, C[5], 0.55 * (1 - su));
    p.glowRing(0, cy, sr, 3, C[7], 0.3 * (1 - su));
  }
  // sparks thrown out, flattened toward the floor, braking
  burst(30, o.seed, (Rn) => {
    const life = Rn.range(0.25, 0.55);
    if (t > life) return;
    const a = Rn.range(0, TAU), sp = Rn.range(70, 150) * (R / 30), vx = Math.cos(a) * sp, vy = Math.sin(a) * sp * 0.5 - 10;
    const [x, y] = fly(0, cy + 4, vx, vy, t, 160, 4), [fx, fy] = flyV(vx, vy, t, 160, 4), v = Math.hypot(fx, fy) || 1, L = Math.min(6, v / 16), q = t / life;
    p.line(x, y, x - (fx / v) * L, y - (fy / v) * L, (c) => (c < 0.35 ? WHITE : c < 0.7 ? C[6] : C[5]), 1 - q * q);
    p.light(x, y, C[5], 0.4 * (1 - q));
  });
  // motes of arcane lifting off the floor after the ring has passed, and a few twinkles
  stream(t, 0.1, 0.38, 40, o.seed + 2, (g) => g.range(0.25, 0.4), (age, life, Rn) => {
    const q = age / life, a = Rn.range(0, TAU), d = Rn.range(0.35, 0.95) * R;
    tdot(p, Math.cos(a) * d, Math.sin(a) * d * 0.3 - q * Rn.range(8, 18), q < 0.4 ? C[7] : C[6], Math.sin(q * Math.PI));
  });
  stream(t, 0.08, 0.4, 14, o.seed + 5, (g) => g.range(0.2, 0.3), (age, life, Rn) => {
    const q = age / life, a = Rn.range(0, TAU), d = Rn.range(0.5, 1) * R;
    twinkle(p, Math.cos(a) * d, Math.sin(a) * d * 0.3 - 3 - q * 5, 1.5 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
  });
}

// ---------------------------------------------------------------- shock
function shock(p, t, o, C, back) {
  const R = o.reach, r = front(t, R), fade = 1 - smooth(0.15, 0.7, t), th = Math.max(2, 7 * (1 - seg(t, 0, 0.5))), dc = dustOf(C);
  const dust = [mix(dc, WHITE, 0.45), dc, mix(dc, C[2], 0.3), mix(dc, C[1], 0.35)];
  if (back) floorGlow(p, 0, 0, r + 4, (r + 4) * 0.3, C[4], 0.3 * fade);
  floorBand(p, r, 0.3, th, dust, fade, back);
  // a lit rim on the wave's leading edge
  dotEllipse(p, 0, 0, r + 0.5, (r + 0.5) * 0.3, C[6], fade * 0.8 * (1 - seg(t, 0.1, 0.4)), back);
  // dust rolling off the front of the wave, near and far
  burst(46, o.seed, (Rn) => {
    const tb = Rn.range(0, 0.18), g = Rn.range(0, TAU), life = Rn.range(0.4, 0.58);
    if (t < tb || t > tb + life || (Math.sin(g) < 0) !== back) return;
    const u = t - tb, q = u / life, rr = front(tb, R) * Rn.range(0.85, 1) + u * R * Rn.range(0.25, 0.5);
    const x = Math.cos(g) * rr, y = Math.sin(g) * rr * 0.3 - 1 - ease.outQuad(q) * Rn.range(5, 11);
    const rz = 2.6 + q * 3.4 * (R / 30 + 0.3);
    hazeEllipse(p, x, y, rz * 1.7, rz, mix(dc, C[2], 0.15 * (1 - q)), Math.sin(Math.min(1, q * 1.15) * Math.PI) * 0.75);
    if (q < 0.45) hazeEllipse(p, x - rz * 0.3, y - rz * 0.3, rz * 0.9, rz * 0.6, mix(dc, WHITE, 0.45), (0.45 - q) * 0.6);
  });
  // grit thrown up off the wave, falling back
  burst(16, o.seed + 3, (Rn) => {
    const tb = Rn.range(0.02, 0.2), g = Rn.range(0, TAU), life = Rn.range(0.35, 0.5);
    if (t < tb || t > tb + life || (Math.sin(g) < 0) !== back) return;
    const u = t - tb, q = u / life, rr = front(tb, R) + u * R * 0.2, gy = Math.sin(g) * rr * 0.3;
    const [dx, dy] = fly(0, 0, 0, -Rn.range(50, 110), u, 520);
    const y = gy + dy;
    if (y > gy + 0.5) return;
    { const gx = Math.cos(g) * rr; tdot(p, gx, y, Rn.chance(0.5) ? C[6] : mix(dc, WHITE, 0.3), 1 - q * q); tdot(p, gx, y - 1, C[6], (1 - q * q) * 0.6); }
  });
  if (back) return;
  // the blow at the feet: a flat white flash and a bank of dust around the caster
  p.glow(0, -3, 30, C[5], 0.7 * Math.exp(-t * 10));
  if (t < 0.06) p.ellipse(0, -1, 9 * (1 - t / 0.06) + 3, 3, WHITE);
  if (t < 0.4)
    for (const [dx, sz] of [[-6, 3.5], [6, 3.8], [0, 4.4]]) {
      const q = t / 0.4;
      hazeEllipse(p, dx * (1 + q * 2.2), -2 - q * 6, (sz + q * 4) * 1.6, sz + q * 3.4, mix(dc, C[2], 0.2), (1 - q) * 0.8);
    }
  // storm crackle running over the ground, re-forking every other frame
  if (o.crackle && t < 0.3) {
    const f = Math.floor(t * 30), Rn = frameRng(o.seed + 9, Math.floor(f / 2)), k = 1 - t / 0.3;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + Rn.range(-0.4, 0.4), L = Math.min(r + 2, R) * Rn.range(0.5, 1);
      crackle(p, zigzag(Rn, Math.cos(a) * 3, Math.sin(a) * 1, Math.cos(a) * L, Math.sin(a) * L * 0.3 - 1, 0.3, 0.3), 0.8 * k, C, 0.3);
    }
  }
}

// ---------------------------------------------------------------- shout
function shout(p, t, o, C, back) {
  const R = o.reach;
  // the floor ring, quick and thin
  const r = front(t, R), fade = 1 - smooth(0.12, 0.6, t);
  floorBand(p, r, 0.3, 1.8, [C[7], C[6], C[5]], fade * 0.9, back);
  if (back) floorGlow(p, 0, 0, r + 4, (r + 4) * 0.3, C[4], 0.35 * fade);
  // pulses rising off the caster: each a ring that climbs the body, widening and fading
  for (let j = 0; j < 3; j++) {
    const u = seg(t, j * 0.1, j * 0.1 + 0.46);
    if (u <= 0 || u >= 1) continue;
    const e = ease.outQuad(u), rr = 7 + e * R * 0.7, cy = -1 - 30 * e, a = Math.pow(1 - u, 1.3), sy = 0.3;
    for (let s = 0; s < 2; s++) {
      const rs = rr - s * 0.9;
      dotEllipse(p, 0, cy, rs, rs * sy, s === 0 ? (u < 0.25 ? WHITE : C[7]) : C[5], a * (s ? 0.7 : 1), back);
    }
    hazeEllipse(p, 0, cy, rr, rr * sy, C[5], a * 0.13);
    if (!back) {
      for (let i = 0; i < 6; i++) {
        const g = (i / 5) * Math.PI + 0.02;
        p.glow(Math.cos(g) * rr, cy + Math.sin(g) * rr * sy, 9, C[5], 0.3 * a);
      }
    }
  }
  if (back) return;
  // the body lit by it, a flash at the chest, motes lifting off
  p.glowLine(0, -2, 0, -26, 12, C[5], 0.7 * Math.exp(-t * 4) * smooth(0, 0.04, t) * (1 - smooth(0.35, 0.75, t)));
  p.glow(0, -13, 26, C[6], 0.7 * Math.exp(-t * 9));
  if (t < 0.05) p.circle(0, -13, 3 * (1 - t / 0.05) + 1, WHITE);
  stream(t, 0.02, 0.25, 44, o.seed, (g) => g.range(0.3, 0.5), (age, life, Rn) => {
    const q = age / life, x = Rn.range(-9, 9) * (1 + q * 0.6), y = -Rn.range(2, 24) - q * Rn.range(10, 24);
    tdot(p, x, y, q < 0.35 ? C[7] : C[6], Math.sin(q * Math.PI));
    p.light(x, y, C[5], 0.25 * Math.sin(q * Math.PI));
  });
  stream(t, 0.05, 0.28, 14, o.seed + 4, (g) => g.range(0.2, 0.3), (age, life, Rn) => {
    const q = age / life;
    twinkle(p, Rn.range(-10, 10), -Rn.range(4, 28) - q * 6, 1.6 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
  });
}

const BY = { arcane, shock, shout };

export function drawBack(p, t, o) {
  BY[kindOf(o)](p, t, o, fit(o.palette, 8), true);
}

export function draw(p, t, o) {
  BY[kindOf(o)](p, t, o, fit(o.palette, 8), false);
}
