import { fit, burst, fly, flyV, seg, smooth, ease, TAU, WHITE, mix } from "../../core/index.js";
import { zigzag, crackle, frameRng } from "../lightning/_lib.js";
import { tdot } from "./_lib.js";
import { floorGlow, dotEllipse, floorBand } from "./_areas.js";
import { CLAP } from "./_warrior-area.js";

// Thunder Clap round the warrior, read from the classic client's own cast (spells/thunderclap_cast_base.m2, on the caster's base, plus
// lightning_cast_hand.m2 on both hands): a shockwave10 ring (a white ring of long radial streaks) swells from half a yard to 5.7 yards
// across in 0.4 s, white going to the #68b4e9 blue, over a crackedground decal (the white-grey cracks run out from the feet and fade in
// 0.47 s), a lightningball flash round the body, beam1 shafts of light standing up out of the wave, and little zap1b sparks (blue to
// white, 43 a second) at each hand while it lasts.
// On purpose: the ring is a flat ellipse on the floor (far half behind the body, near half in front) with its streaks drawn as short
// radial ticks inside the rim; the shafts are short curtains standing on the rim; the hand sparks are two-pixel crackles.
// The client's targets and caster also get lightningbolt_impact_chest (thunderclap-spark) and the slowed targets slow_impact_base
// (slow-ground): started by the director, not drawn here.

const D = 0.95, GROW = 0.4;

export const meta = {
  name: "Thunder Clap",
  desc: "A shockwave round the warrior: a white-blue ring with radial streaks races over the floor, white cracks run from his feet, blue sparks crackle at both hands.",
  tags: ["classic", "warrior", "thunder clap", "area", "nova", "shockwave", "storm", "blue", "one-shot"],
  size: [112, 76],
  origin: [56, 56],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // reach: how far the ring runs (px, the game's area is 30); palette: the client's white to blue by default
  options: { palette: CLAP, reach: 32, seed: 31 },
};

const front = (t, R) => R * (0.12 + 0.88 * ease.outCubic(seg(t, 0, GROW)));

// the cracks: nine jagged paths from the feet out over the floor, each reaching its own length, growing with the wave
function cracks(p, t, o, C, R) {
  const fade = 1 - smooth(0.12, 0.62, t), grow = ease.outCubic(seg(t, 0, 0.3));
  if (fade <= 0.01) return;
  const Rn = frameRng(o.seed, 7);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + Rn.range(-0.25, 0.25), L = R * Rn.range(0.55, 0.95) * grow;
    let x = 0, y = 0, prev = [0, 0];
    const n = Math.max(2, Math.round(L / 3.2));
    for (let s = 1; s <= n; s++) {
      const u = s / n, aa = a + Rn.range(-0.38, 0.38), d = (L * u) + Rn.range(-0.4, 0.4);
      x = Math.cos(aa) * d; y = Math.sin(aa) * d * 0.3;
      p.line(prev[0], prev[1], x, y, u < 0.45 ? WHITE : C[6], fade * (1 - u * 0.4));
      p.line(prev[0], prev[1] + 1, x, y + 1, C[4], fade * 0.5 * (1 - u * 0.4));
      prev = [x, y];
      // a short branch off the main crack
      if (s % 3 === 0 && u < 0.85) {
        const b = aa + Rn.sign() * Rn.range(0.5, 0.9), l = Rn.range(2, 5);
        p.line(x, y, x + Math.cos(b) * l, y + Math.sin(b) * l * 0.3, C[4], fade * 0.6);
      }
    }
  }
}

function hands(p, t, o, C) {
  if (t > 0.45) return;
  const f = Math.floor(t * 30), k = 1 - seg(t, 0.1, 0.45);
  for (const [hx, hy, sd] of [[-8, -12, 1], [9, -12, 2]]) {
    const Rn = frameRng(o.seed + sd, f);
    p.glow(hx, hy, 6 + 3 * k, C[5], 0.45 * k);
    for (let i = 0; i < 2; i++) {
      const a = Rn.range(-2.6, -0.5), L = Rn.range(2.5, 5);
      crackle(p, zigzag(Rn, hx, hy, hx + Math.cos(a) * L, hy + Math.sin(a) * L, 0.45, 0.2), 0.7 * k + 0.2, C, 0.25);
    }
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), R = o.reach, r = front(t, R), fade = 1 - smooth(0.34, 0.8, t);
  // the ground first: a pool of blue-white light under the wave, the cracks, the far half of the ring
  floorGlow(p, 0, 0, r + 5, (r + 5) * 0.32, C[4], 0.5 * fade);
  floorGlow(p, 0, 0, r * 0.55, r * 0.18, C[6], 0.45 * (1 - smooth(0, 0.35, t)));
  cracks(p, t, o, C, R);
  ring(p, t, o, C, R, r, fade, true);
}

function ring(p, t, o, C, R, r, fade, back) {
  const th = Math.max(1.5, 4.5 * (1 - seg(t, 0, 0.5)));
  // the band: white at the rim, blue behind it
  const rx = r + 1, ry = rx * 0.3, thr = th / Math.max(1, rx);
  p.shade(-rx - 2, -ry - 3, rx + 2, ry + 3, (x, y, out) => {
    const d = Math.hypot(x / rx, y / ry);
    if (d > 1.02 || d < 1 - thr * 1.6 - 0.04 || (y < 0) !== back) return;
    const q = (1.02 - d) / (thr * 1.6 + 0.06);
    out.c = q < 0.25 ? (t < 0.3 ? WHITE : C[7]) : q < 0.5 ? C[6] : q < 0.8 ? C[5] : C[4];
    out.a = fade * (1 - q * 0.45);
  });
  // the radial streaks of the shockwave texture, just inside the rim, each its own length
  const n = 34;
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU + Math.sin(i * 12.9) * 0.05, far = Math.sin(g) < 0;
    if (far !== back) continue;
    const Rn = frameRng(o.seed + 3, i), L = Rn.range(2.5, 8) * (0.4 + 0.6 * seg(t, 0, 0.3)) * (1 - seg(t, 0.3, 0.7) * 0.5);
    const c0 = Math.cos(g), s0 = Math.sin(g);
    p.line(c0 * r, s0 * r * 0.3, c0 * (r - L), s0 * (r - L) * 0.3, (u) => (u < 0.3 ? C[6] : C[4]), fade * 0.7);
  }
  // the shafts of light standing on the rim (beam1): short curtains, brightest at the young wave
  const sh = fade * (1 - seg(t, 0.05, 0.45));
  if (sh > 0.02) {
    const m = Math.round(r * 0.9);
    for (let i = 0; i < m; i++) {
      const g = (i / m) * TAU + 0.3, far = Math.sin(g) < 0;
      if (far !== back) continue;
      const Rn = frameRng(o.seed + 5, i), hh = Rn.range(4, 11) * sh + 1, x = Math.cos(g) * r, y = Math.sin(g) * r * 0.3;
      for (let j = 1; j <= hh; j++) p.blend(x, y - j, j < 3 ? C[7] : C[5], sh * (1 - j / (hh + 1)) * (back ? 0.4 : 0.6));
    }
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), R = o.reach, r = front(t, R), fade = 1 - smooth(0.34, 0.8, t);
  ring(p, t, o, C, R, r, fade, false);

  // the flash round the body: the lightningball, a white heart, a shell of light running out
  const cy = -13;
  p.glow(0, cy, 30, C[5], 0.9 * Math.exp(-t * 10));
  if (t < 0.08) {
    p.circle(0, cy, 6 * (1 - t / 0.08) + 2, C[6]);
    p.circle(0, cy, 3.5 * (1 - t / 0.08) + 1, WHITE);
  }
  // a crackle of arcs over the feet and the near floor while the wave is young
  if (t < 0.3) {
    const f = Math.floor(t * 30), Rn = frameRng(o.seed + 9, Math.floor(f / 2)), k = 1 - t / 0.3;
    for (let i = 0; i < 4; i++) {
      const a = Rn.range(0.15, 0.85) * Math.PI, L = Math.min(r, R) * Rn.range(0.45, 0.95);
      crackle(p, zigzag(Rn, Math.cos(a) * 4, Math.sin(a) * 1.2, Math.cos(a) * L, Math.sin(a) * L * 0.3, 0.3, 0.3), 0.75 * k, C, 0.25);
    }
  }
  hands(p, t, o, C);
  // sparks thrown out along the floor, falling, bouncing off nothing
  burst(18, o.seed + 1, (Rn) => {
    const life = Rn.range(0.22, 0.5), tb = Rn.range(0, 0.1), u = t - tb;
    if (u < 0 || u > life) return;
    const g = Rn.range(0, TAU), sp = Rn.range(70, 150) * (R / 32), vx = Math.cos(g) * sp, vy = Math.sin(g) * sp * 0.35 - 30;
    const [x, y] = fly(Math.cos(g) * 4, -3, vx, vy, u, 380, 2.4), [fx, fy] = flyV(vx, vy, u, 380, 2.4), v = Math.hypot(fx, fy) || 1, L = Math.min(4, v / 26), q = u / life;
    if (y > 2) return;
    p.line(x, y, x - (fx / v) * L, y - (fy / v) * L, (c) => (c < 0.4 ? WHITE : C[5]), 1 - q * q);
    p.light(x, y, C[5], 0.35 * (1 - q));
  });
}
