import { fit, burst, smooth, ease, fly, TAU, WHITE, mix, hex, sparkle } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Earth Shock's jolt on the chest, read from the classic client's own model (spells/earthshock_impact_chest.m2: the shaman's Earth Shock on
// its target, and Nature's Swiftness on the caster): a yellow-green flash (three green_glow3 discs 0.9 to 2.2 yd across, yellow #fff045) with a tall
// 8-ray star (star7b, 1.2 by 2.2 yd) and a hair-thin light bar 4 yd tall (star6) through it, all gone in 1 to 1.3 s; ten jagged lightning
// zigzags (zap1, lime #96ff00, 0.2 to 0.5 yd, 0.5 to 1 yd off the chest, spread round it) that each tumble a half to one and a half turns in the first 70 to 170 ms,
// then hold and fade; yellow-green sparks (zap1 particles, 60 a second for 0.47 s, 33 px/s, twinkling, 0.3 s) and leaves, brown and green
// (leafbrown 5 a second, leafgreen 8 a second from 0.33 s, 1.7 and 2.7 px, thrown out and up at 33 px/s then falling under gravity, 1 s, spinning).
// On purpose: the bolts and leaves are drawn a third larger than the client's 12 px a yard and the zigzags longer (a 3 px zigzag is noise), the leaves as 2 to 3 px
// leaf shapes that turn with a lit side, and the leaf emitter's three-second taper is cut to 0.7 s so one jolt does not shed leaves for a fight.

const D = 1.8;
// the client's lime and yellow as a ramp, dark to bright
export const EARTH_SHOCK = ["#0e3a06", "#2a7a0a", "#5ab800", "#96ff00", "#baff00", "#e5ff54", "#fff045", "#ffffff"];
const LEAF_G = ["#3a9a14", "#6ed020", "#b8f858"].map(hex), LEAF_B = ["#a07418", "#e0b030", "#fff070"].map(hex);

export const meta = {
  name: "Earth Shock (impact)",
  desc: "Earth Shock on the chest: a yellow-green flash with a tall star and a thin bar of light, ten lime zigzags that tumble into place and fade, sparks, and leaves flung up.",
  tags: ["classic", "nature", "shock", "earth shock", "nature's swiftness", "shaman", "impact", "character", "one-shot"],
  size: [88, 80],
  origin: [44, 40],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: EARTH_SHOCK, scale: 1.3, seed: 6 },
};

// a short jagged bolt of n segments centred on (cx, cy), rotated by `ang`, length L: lit white at its heart, lime at its ends
function zig(p, cx, cy, ang, L, n, seed, C, a) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n - 0.5, off = i === 0 || i === n ? 0 : (((i * 7 + seed * 13) % 5) - 2) * 0.17 * L;
    const x = u * L, y = off;
    pts.push([cx + x * Math.cos(ang) - y * Math.sin(ang), cy + x * Math.sin(ang) + y * Math.cos(ang)]);
  }
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    p.line(x0, y0, x1, y1, C[3], a);
    p.line(x0 + 0.4, y0 + 0.4, x1 + 0.4, y1 + 0.4, C[5], a * 0.6);
  }
  const m = pts[Math.floor(n / 2)];
  p.dot(m[0], m[1], WHITE, a);
  p.light(m[0], m[1], C[3], 0.35 * a);
}

// a leaf: a 2x1 (small) or 3x2 (big) blob turning end over end, a lit side and a dark side
function leaf(p, x, y, spin, big, pal, a) {
  const c = Math.cos(spin), sn = Math.sin(spin), len = big ? 1.5 : 1;
  for (let k = -1; k <= 1; k++) {
    if (!big && k === 0) continue;
    const lx = k * len * c, ly = k * len * sn * 0.7, lit = k * (Math.cos(spin * 0.5) > 0 ? 1 : -1);
    tdot(p, x + lx, y + ly, lit > 0 ? pal[2] : lit < 0 ? pal[0] : pal[1], a);
  }
  if (big) tdot(p, x - sn * 0.6, y + c * 0.6, pal[1], a * 0.8);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, k = o.scale;
  const Y = hex("#fff045");

  // the flash: three yellow discs, gone in 1 to 1.3 s
  const f1 = 1 - smooth(0.05, 1.0, t), f2 = 1 - smooth(0.05, 1.3, t), flash = 1 - smooth(0, 0.18, t);
  p.glow(0, 0, 13 * k, mix(Y, C[3], 0.55), 0.3 * f2);
  p.glow(-1, -1, 8 * k, mix(Y, C[3], 0.3), 0.32 * f1);
  p.glow(0, 0, 5 * k, C[4], 0.3 * f2);
  if (t < 0.18) p.glow(0, 0, 10 * k, mix(WHITE, C[5], 0.4), 0.45 * flash);

  // the tall star and the thin bar of light through it
  const sr = 1 - smooth(0.06, 1.0, t);
  if (sr > 0.02) {
    const arm = 13 * k;
    for (let i = 1; i <= arm; i++) {
      const u = i / arm, a = sr * (1 - u) ** 1.3;
      tdot(p, 0, -i, i < 3 ? WHITE : C[4], a);
      tdot(p, 0, i, i < 3 ? WHITE : C[4], a);
      if (i < arm * 0.5) {
        tdot(p, -i * 0.5, -i * 0.25, C[5], a * 0.6);
        tdot(p, i * 0.5, -i * 0.25, C[5], a * 0.6);
        tdot(p, -i * 0.5, i * 0.25, C[5], a * 0.6);
        tdot(p, i * 0.5, i * 0.25, C[5], a * 0.6);
      }
    }
    // the hair-thin bar, 4 yd tall
    for (let i = 14 * k; i < 24 * k; i++) {
      const a = sr * 0.5 * (1 - (i - 14 * k) / (10 * k));
      tdot(p, 0, -i, C[4], a);
      tdot(p, 0, i, C[4], a);
    }
    sparkle(p, 0, 0, 5 * sr * k, WHITE, C[4], 0.5 * sr);
  }

  // ten zigzags: each tumbles into place in its first 70 to 170 ms, holds (flickering) and fades by 1.0 to 1.3 s
  burst(10, S, (R, i) => {
    const turn = R.range(0.6, 1.5) * TAU * (R.chance(0.5) ? 1 : -1), tin = R.range(0.07, 0.17), end = R.range(1.0, 1.3);
    const u = Math.min(1, t / tin), ang0 = R.range(0, TAU), ang = ang0 + turn * (1 - ease.outQuad(u));
    const r = R.range(0.6, 1.1) * 12 * k, th = ((i + R.range(-0.3, 0.3)) / 10) * TAU + 0.3, L = R.range(0.35, 0.7) * 12 * k;
    const a = (1 - smooth(end * 0.35, end, t)) * (Math.floor(t * 30 + i) % 5 === 0 ? 0.55 : 1);
    if (a <= 0.02) return;
    zig(p, Math.cos(th) * r, Math.sin(th) * r * 0.9, ang, L, 3 + (i % 2), i, C, a);
  });

  // sparks: 60 a second for 0.47 s, thrown out at 33 px/s (+-32%), twinkling, 0.3 s
  burst(28, S + 1, (R, i) => {
    const born = (i / 28) * 0.47, age = t - born, life = 0.3;
    if (age < 0 || age > life) return;
    const a0 = R.range(0, TAU), sp = 33 * R.range(0.68, 1.32) * k;
    const [x, y] = fly(0, 0, Math.cos(a0) * sp, Math.sin(a0) * sp * 0.9, age, 0, 1.4), q = age / life;
    if (Math.floor(age * 40 + i) % 3 === 0) return;
    p.dot(x, y, q < 0.4 ? C[6] : C[5], 1 - q * q);
    p.light(x, y, C[4], 0.4 * (1 - q));
  });

  // leaves: brown (small) and green (big) flung out and up, falling back, turning
  burst(11, S + 2, (R, i) => {
    const big = i % 3 !== 0, born = 0.33 + (i / 11) * 0.45, age = t - born, life = 0.95;
    if (age < 0 || age > life) return;
    const a0 = -Math.PI / 2 + R.range(-1.1, 1.1), sp = 33 * R.range(0.5, 1.4) * k;
    const [x, y] = fly(R.range(-2, 2), R.range(-2, 2), Math.cos(a0) * sp, Math.sin(a0) * sp, age, 83 * k, 0);
    const a = 1 - smooth(0.7, 1, age / life);
    leaf(p, x, y, age * 3 * 2 + i, big, big ? LEAF_G : LEAF_B, a);
    p.light(x, y, big ? C[3] : Y, 0.18 * a);
  });
}
