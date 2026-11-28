// The flame-puff recipe (fire/_lib.js) is adapted from Sprite Fusion's open-source explosion
// (https://www.spritefusion.com/pixel-art-vfx/explosion), MIT License, Copyright (c) 2026 Hugo Duprez.
import { fit, burst, stream, fly, flyV, smooth, seg, ease, noise2, sparkle, TAU, WHITE, mix, hex } from "../../core/index.js";
import { hotFirst, firePuff, smokePuff } from "../fire/_lib.js";
import { SCHOOL, tdot, twinkle } from "./_lib.js";
import { floorGlow, dotEllipse, floorBand, tongue } from "./_areas.js";

const D = 1.2, DROP = 0.13;

export const meta = {
  name: "Ground burst (area one-shot)",
  desc: "A one-shot area on the ground under a pack. kind column: a column of the school's flame drops from the sky, bursts on the ground and the ground burns a moment (Flamestrike). kind glow: the school's light spreads over the ground in a rune-free glow with motes rising (Consecration).",
  tags: ["classic", "area", "flamestrike", "consecration", "ground", "school", "one-shot"],
  size: [128, 150],
  origin: [64, 136],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // w: the area's width in px (the pack's); kind: column | glow
  options: { palette: SCHOOL.fire, w: 56, kind: "column", seed: 7 },
};

const kindOf = (o) => (o.kind === "glow" ? "glow" : "column");
const SMOKE = hex("#3c3542");

// ---- column: the sky column, the blow, the burning ground
function sky(p, t, o, C) {
  if (t >= DROP + 0.04) return;
  const cw = Math.max(7, Math.min(15, o.w * 0.22)), front = -112 + 112 * ease.inQuad(Math.min(1, t / DROP)), top = Math.max(-112, front - 84);
  const out = Math.max(0, 1 - (t - DROP) / 0.04);
  p.shade(-cw - 4, top, cw + 4, front + cw * 0.5 + 2, (x, y, out2) => {
    const u = (y - top) / Math.max(1, front - top), head = y - front;
    // a falling flame: narrow and ragged above, a round hot head
    let half = cw * (0.25 + 0.75 * u) * (0.85 + 0.3 * noise2(y * 0.2, t * 40, o.seed));
    if (head > 0) half = cw * Math.sqrt(Math.max(0, 1 - (head / (cw * 0.5)) ** 2));
    const d = Math.abs(x) / Math.max(0.5, half);
    if (d > 1) return;
    const heat = (1 - d) * 0.8 + u * 0.4 + 0.1 * noise2(x * 0.3, y * 0.2 + t * 60, o.seed + 2);
    out2.a = Math.min(1, (0.2 + u * 1.4)) * out;
    out2.c = heat > 1.05 ? WHITE : heat > 0.85 ? C[7] : heat > 0.65 ? C[6] : heat > 0.45 ? C[5] : heat > 0.25 ? C[4] : C[3];
    out2.l = C[4];
    out2.k = 0.3 * u * out;
  });
  p.glowLine(0, top, 0, front, 14, C[4], 0.35 * out);
  p.glow(0, front, cw * 2.2, C[5], 0.6 * out);
}

function strike(p, t, o, C, H, back) {
  const u = t - DROP, w = o.w;
  if (u < 0) return;
  const n = Math.round(w / 5.5) + 3;
  // the burning ground: tongues all across, taller in the middle, flickering, then guttering out
  const env = smooth(0.0, 0.08, u) * (1 - smooth(0.5, 0.95, u));
  for (let i = 0; i < n; i++) {
    if ((i % 2 === 0) !== back) continue;
    const q = i / (n - 1), x = (q - 0.5) * w * 0.98 + Math.sin(i * 12.9) * 1.4, bell = 1 - Math.abs(q - 0.5) * 1.1;
    const fl = 0.72 + 0.42 * noise2(i * 1.7, u * 16, o.seed + 3), h = (5 + 10 * bell) * env * fl * (back ? 0.85 : 1);
    tongue(p, x, back ? -1 : 0, h, 2.6 + bell, Math.sin(i * 3.1 + u * 9) * 1.4, u * 14 + i, back ? C.map((c, k, a) => a[Math.max(0, k - 1)]) : C, back ? 0.9 : 1);
  }
  if (back) return;
  // the blow: a flash, a ring racing over the ground, a geyser of flame that drops back
  if (u < 0.09) {
    p.circle(0, -2, 13 * (1 - u / 0.09) + 3, C[6]);
    p.circle(0, -2, 8 * (1 - u / 0.09) + 1, WHITE);
  }
  p.glow(0, -8, 38, C[4], 0.8 * Math.exp(-u * 7));
  const gu = seg(u, 0, 0.5), gh = 48 * Math.sin(Math.min(1, gu * 2.6) * Math.PI * 0.5) * (1 - ease.inQuad(Math.max(0, (gu - 0.18) / 0.82)));
  if (gu < 1) {
    const cw = Math.max(5, o.w * 0.12);
    tongue(p, 0, 0, gh, cw, 2, u * 22, C, 1);
    for (const s of [-1, 1]) tongue(p, s * cw * 1.2, 0, gh * 0.55, cw * 0.55, s * 3, u * 25 + s, C, 0.95);
  }
  // flame blown out over the pack and rising
  burst(12, o.seed, (R) => {
    const fl = R.range(0.22, 0.4);
    if (u > fl) return;
    const a = R.range(-Math.PI * 0.95, -Math.PI * 0.05), sp = R.range(40, 100);
    const [x, y] = fly(R.range(-4, 4), -3, Math.cos(a) * sp * (o.w / 40), Math.sin(a) * sp * 0.6 - 10, u, 60, 4.5);
    firePuff(p, x, Math.min(y, 0), 1 - u / fl, R.range(1.8, 3) * (1 + 0.4 * u / fl), R.next(), H, 0.12);
  });
  burst(16, o.seed + 1, (R) => {
    const life = R.range(0.25, 0.55);
    if (u > life) return;
    const a = R.range(-Math.PI * 0.98, -Math.PI * 0.02), sp = R.range(80, 180);
    const vx = Math.cos(a) * sp * (o.w / 50), vy = Math.sin(a) * sp;
    const [x, y] = fly(R.range(-5, 5), -2, vx, vy, u, 520, 1.6), [fx, fy] = flyV(vx, vy, u, 520, 1.6), v = Math.hypot(fx, fy) || 1, L = Math.min(3.5, v / 35);
    if (y > 1) return;
    p.line(x, y, x - (fx / v) * L, y - (fy / v) * L, (c) => (c < 0.4 ? C[7] : C[5]), 1 - (u / life) ** 2);
    p.light(x, y, C[5], 0.3 * (1 - u / life));
  });
  // smoke rising off the scorched ground, after the fire has had its say
  stream(u, 0.1, 0.45, 34, o.seed + 4, (g) => g.range(0.4, 0.58), (age, life, R) => {
    const q = age / life, x = R.range(-o.w / 2, o.w / 2) + Math.sin(q * 4 + R.range(0, TAU)) * 2, y = -3 - q * R.range(14, 24);
    smokePuff(p, x, y, 1 - q, R.range(2.6, 3.8), mix(SMOKE, C[2], 0.3));
  });
  // embers drifting up
  stream(u, 0.05, 0.3, 36, o.seed + 6, (g) => g.range(0.4, 0.62), (age, life, R) => {
    const q = age / life, x = R.range(-o.w / 2, o.w / 2) + Math.sin(q * 7 + R.range(0, TAU)) * 2, y = -R.range(1, 6) - q * R.range(16, 34);
    tdot(p, x, y, q < 0.3 ? C[7] : q < 0.65 ? C[5] : C[3], 1 - q * q);
    p.light(x, y, C[4], 0.25 * (1 - q));
  });
}

function columnFloor(p, t, o, C, back) {
  const u = t - DROP;
  if (u < 0) return;
  const k = smooth(0, 0.05, u) * (1 - smooth(0.4, 1.0, u)), w = o.w;
  if (back) {
    floorGlow(p, 0, 1, w * 0.7 + 10, 9, C[3], 0.8 * k * (0.9 + 0.1 * Math.sin(u * 40)));
    floorGlow(p, 0, 1, w * 0.4 + 6, 5, C[5], 0.7 * k);
  }
  const ru = seg(u, 0, 0.32);
  if (ru > 0 && ru < 1) {
    const r = ease.outCubic(ru) * (w * 0.62 + 6);
    floorBand(p, r, 0.3, 3, [WHITE, C[6], C[5], C[4]], 1 - ru * ru, back);
  }
}

// ---- glow: the light that spreads over the ground and the motes rising off it
function glowFloor(p, t, o, C, back) {
  const k = smooth(0, 0.08, t) * (1 - smooth(0.62, 1.1, t)), e = ease.outCubic(seg(t, 0, 0.34)), RX = o.w * 0.6 + 6, RY = RX * 0.27;
  if (k <= 0) return;
  const pulse = 0.88 + 0.12 * Math.sin(t * TAU * 2.2);
  if (back) {
    floorGlow(p, 0, 0, RX * e * 1.15, RY * e * 1.3, C[4], 0.75 * k * pulse);
    floorGlow(p, 0, 0, RX * e * 0.8, RY * e * 0.85, C[6], 0.7 * k * pulse);
    floorGlow(p, 0, 0, RX * e * 0.4, RY * e * 0.45, WHITE, 0.4 * k * Math.max(0, 1 - t * 2.5));
  }
  // the rim of light, and a fainter ring inside it
  const a = Math.min(1, k * 1.4);
  const shimmer = (g) => { const v = Math.sin(g * 3 - t * 9); return v > 0.55 ? C[7] : v > -0.3 ? C[6] : C[5]; };
  dotEllipse(p, 0, 0, RX * e, RY * e, shimmer, a * 0.8, back);
  dotEllipse(p, 0, 0, RX * e - 1, (RY * e) - 0.3, C[4], a * 0.4, back);
  // a curtain of light standing on the rim, brightest where the shimmer runs
  if (!back || true) {
    const n = Math.round(RX * e * 1.3);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU, far = Math.sin(g) < 0;
      if (far !== back) continue;
      const x = Math.cos(g) * RX * e, y = Math.sin(g) * RY * e, hh = 5 + 5 * (0.5 + 0.5 * Math.sin(g * 5 + t * 7)), ka = a * (back ? 0.35 : 0.5);
      for (let j = 1; j <= hh; j++) p.blend(x, y - j, j < 3 ? C[6] : C[5], ka * (1 - j / (hh + 1)) * 0.55);
    }
  }
  if (e > 0.5) dotEllipse(p, 0, 0, RX * e * 0.62, RY * e * 0.62, C[5], a * 0.35 * smooth(0.5, 0.8, e), back);
}

function glowMotes(p, t, o, C, back) {
  const RX = o.w * 0.6 + 6, RY = RX * 0.27;
  stream(t, 0.04, 0.5, 120, o.seed, (g) => g.range(0.35, 0.6), (age, life, R) => {
    const e = ease.outCubic(seg(t - age, 0, 0.34)), ang = R.range(0, TAU), rr = Math.sqrt(R.next()) * e;
    const bx = Math.cos(ang) * rr * RX, by = Math.sin(ang) * rr * RY;
    if ((by < 0) !== back) return;
    const q = age / life, rise = R.range(10, 30), y = by - rise * ease.outQuad(q), x = bx + Math.sin(q * 5 + R.range(0, TAU)) * 1.2, a = Math.sin(Math.min(1, q * 1.2) * Math.PI) * (back ? 0.7 : 1);
    const L = Math.round(1 + 2 * (1 - q));
    for (let i = 0; i < L; i++) tdot(p, x, y + i, i === 0 ? (q < 0.5 ? C[7] : C[6]) : C[5], a * (1 - i * 0.28));
    p.light(x, y, C[5], 0.28 * a);
    if (R.chance(0.2)) twinkle(p, x, y - 2, 1.2 * Math.sin(q * Math.PI), C, a * 0.8);
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  if (kindOf(o) === "glow") {
    glowFloor(p, t, o, C, true);
    glowMotes(p, t, o, C, true);
  } else {
    columnFloor(p, t, o, C, true);
    strike(p, t, o, C, hotFirst(fit(o.palette, 9)), true);
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  if (kindOf(o) === "glow") {
    glowFloor(p, t, o, C, false);
    glowMotes(p, t, o, C, false);
    // the first instant: a flash on the ground and a star
    if (t < 0.14) {
      p.glow(0, -3, 26, C[6], 0.9 * (1 - t / 0.14));
      sparkle(p, 0, -3, 7 * (1 - t / 0.14) + 1, C[6], C[5], 0.6);
    }
  } else {
    sky(p, t, o, C);
    columnFloor(p, t, o, C, false);
    strike(p, t, o, C, hotFirst(fit(o.palette, 9)), false);
  }
}
