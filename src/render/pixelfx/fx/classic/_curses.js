// Shared by the warlock's curses (classic/curse-skull, curse-skull-loop, curse-elements, curse-elements-loop, amplify-curse):
// not an effect itself (files starting with _ are helpers). Read from the classic client's own models:
//   curseofagony_head.m2     a red skull with horns popping in over the head, its jaw agape, red stars bursting off it,
//                            a red glow behind, white sparks drawn into it
//   curseofmannoroth_head.m2 Curse of Weakness: a purple skull on crossed purple bones, green stars and a puff of smoke
//   curseoffrailty_head.m2   Curse of Exhaustion: the same in green, violet stars
//   curseelements_impact_head.m2  a small pale cloud over the head with cyan lightning flickering out of it
//   presenceofmind_cast_base.m2   Amplify Curse: a soft ring on the floor swelling from the feet and shrinking back
// Local coordinates as in _lib.js: feet at (0, 0), body `h` px tall, y down.

import { fit, smooth, seg, ease, TAU, WHITE, clamp, mix, hex, rng, bolt, stream } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** The kinds of skull: the head's ramp, the jaw's, the stars' three colours, the smoke's (dark, and the lit one). */
export const KINDS = {
  agony: {
    head: ["#14020a", "#3a050c", "#7a0c0e", "#b8180f", "#e63a12", "#ff7a26", "#ffc45c", "#fff0c4"],
    jaw: ["#14020a", "#3a0510", "#6a0a24", "#9a1238", "#c41c4c", "#ec4a72", "#ffa0b4", "#ffe0e6"],
    star: ["#ffffff", "#ef5323", "#c90000"],
    glow: "#ff2a1a",
    horns: true,
    bones: false,
    smoke: null,
  },
  weakness: {
    head: ["#0e0218", "#260a46", "#46109a", "#6e1ccc", "#9438f0", "#bc70ff", "#e2b4ff", "#fbefff"],
    jaw: ["#0e0218", "#2e0a4e", "#561a80", "#8a24b8", "#b838e0", "#d868f4", "#f0a8ff", "#fff0ff"],
    star: ["#ffffff", "#12ff00", "#baffb5"],
    glow: "#8a2ae0",
    horns: false,
    bones: true,
    smoke: { dark: "#241a30", lit: "#7a18d0" },
  },
  // Shadow Word: Pain's skull (the priest's, the director's): the same plain skull in dark energy, indigo and violet with blue-violet stars.
  pain: {
    head: ["#06020f", "#14083a", "#2a1280", "#4a1cc0", "#7a2cf0", "#a866ff", "#d4a8ff", "#f6ecff"],
    jaw: ["#06020f", "#180a44", "#30168c", "#5424c8", "#8a38f4", "#b878ff", "#dcb4ff", "#faf0ff"],
    star: ["#ffffff", "#2c88f0", "#b12af0"],
    glow: "#5a1ee0",
    horns: false,
    bones: false,
    smoke: null,
  },
  exhaustion: {
    head: ["#020f04", "#05290c", "#0a5018", "#12822a", "#1fb83c", "#4be672", "#9cffb0", "#e6fff0"],
    jaw: ["#020f04", "#0a2a0a", "#124e10", "#1c7e16", "#2eb024", "#5ee04a", "#b0ff90", "#f0ffe0"],
    star: ["#ffffff", "#7800ff", "#d8b5ff"],
    glow: "#20d040",
    horns: false,
    bones: true,
    smoke: { dark: "#1a2a1c", lit: "#30e048" },
  },
};

/** The default palette of the skull effects: the agony's head ramp stands for « the kind's own colours ». */
export const SKULL_DEFAULT = KINDS.agony.head;

/** The colours of a skull effect: the kind's own, or the caller's palette on every ramp when it passes one. */
export function skullColors(o) {
  const K = KINDS[o.kind] ?? KINDS.agony;
  const own = !o.palette || o.palette.join() === SKULL_DEFAULT.join();
  const head = fit(own ? K.head : o.palette, 8);
  const jaw = own ? fit(K.jaw, 8) : head.map((c, i) => head[Math.max(0, i - 1)]);
  return { K, head, jaw, star: K.star.map(hex), glow: hex(own ? K.glow : o.palette[4]), smoke: K.smoke && own ? { dark: hex(K.smoke.dark), lit: hex(K.smoke.lit) } : K.smoke && { dark: head[1], lit: head[3] } };
}

/* ---------- the skull ---------- */

// Skull units: the cranium's centre is (0, 0), 5.2 wide and 4.6 tall each way, y down; the jaw hangs from y 5.5.
const LIGHT = [-0.58, -0.81];
const HORN = [];
for (let i = 0; i <= 26; i++) {
  const t = i / 26;
  HORN.push([4.6 + 5.0 * Math.sin(1.45 * t), -1.4 - 7.6 * Math.pow(t, 1.8), 1.25 * (1 - t) + 0.4, t]);
}
const BONE_DIR = [0.772, 0.635], BONE_Y = 3.2, BONE_L = 11.4;

// what a point of the skull is: 0 nothing, 1 bone of the head, 2 socket, 3 pupil, 4 nose, 5 tooth, 6 jaw, 7 the mouth's dark, 8 horn, 9 crossed bone
const S = { k: 0, l: 0, v: 0 };

function bone(x, y, sgn) {
  const dx = BONE_DIR[0] * sgn, dy = BONE_DIR[1], px = x, py = y - BONE_Y;
  const a = px * dx + py * dy, b = -px * dy + py * dx;
  let nx = 0, ny = 0, hit = false;
  if (Math.abs(a) <= BONE_L - 1.2 && Math.abs(b) <= 1.15) { hit = true; nx = (-dy * b) / 1.15; ny = (dx * b) / 1.15; }
  else if (Math.abs(a) > BONE_L - 2.6) {
    const e = Math.sign(a);
    for (const side of [-1, 1]) {
      const kx = e * (BONE_L - 1.4), ky = side * 0.85, ddx = a - kx, ddy = b - ky;
      if (ddx * ddx + ddy * ddy <= 1.45 * 1.45) {
        hit = true;
        const lx = ddx / 1.45, ly = ddy / 1.45;
        nx = dx * lx - dy * ly; ny = dy * lx + dx * ly;
        break;
      }
    }
  }
  if (!hit) return false;
  S.k = 9; S.l = nx * LIGHT[0] + ny * LIGHT[1];
  return true;
}

function horn(x, y) {
  const sx = x < 0 ? -1 : 1, ax = Math.abs(x);
  let best = 1e9, bi = -1;
  for (let i = 0; i < HORN.length; i++) {
    const h = HORN[i], d = Math.hypot(ax - h[0], y - h[1]) - h[2];
    if (d < best) { best = d; bi = i; }
  }
  if (best > 0) return false;
  const h = HORN[bi], vx = (ax - h[0]) * sx / h[2], vy = (y - h[1]) / h[2];
  S.k = 8; S.l = vx * LIGHT[0] + vy * LIGHT[1] + h[3] * 0.7;
  return true;
}

/** The skull's point at (x, y) skull units: fills S and returns its kind. `open` is the jaw's drop, `P` the kind's parts. */
function skullAt(x, y, open, P) {
  S.k = 0;
  const ax = Math.abs(x);
  // eyes and the mouth first (they sit on the face)
  const ex = ax - 2.4, ey = y - 0.9;
  const cr = (x * x) / 33.6 + (y * y) / 25;
  const face = cr <= 1 || (y > 0 && y <= 5.4 && ax <= 4.3 - Math.max(0, y - 2.6) * 0.5);
  if (face) {
    if (ex * ex / 4.8 + ey * ey / 4.0 <= 1) {
      if (ex * ex + (y - 1.1) * (y - 1.1) <= 0.4) { S.k = 3; S.l = 1; } else { S.k = 2; S.l = 0; }
      return S.k;
    }
    if (y >= 2.4 && y <= 4.0 && ax <= ((y - 2.4) / 1.6) * 1.0 + 0.2) { S.k = 4; S.l = 0; return 4; }
    if (y >= 4.4 && y <= 5.4 && ax <= 3.0) {
      const m = (((x + 3.0) % 1.2) + 1.2) % 1.2;
      if (Math.abs(m - 0.6) > 0.5) { S.k = 7; S.l = 0; } else { S.k = 5; S.l = y < 4.5 ? 0.9 : 0.2; }
      return S.k;
    }
    S.k = 1;
    const nx = x / 5.8, ny = y / 5.0 + 0.12;
    S.l = nx * LIGHT[0] + ny * LIGHT[1] - (y > 2.6 && ax > 2.6 && y < 5 ? 0.7 : 0) - (y > -0.5 && y < 0.3 && ax > 0.8 ? 0.45 : 0) + (y < -2.4 ? 0.2 : 0);
    return 1;
  }
  // the jaw
  const jt = 5.7 + open, jb = 8.4 + open;
  if (y > 5.4 && y < jt && ax <= 3.0) { S.k = 7; S.l = 0; return 7; }
  if (y >= jt && y <= jb) {
    const hw = 3.1 - (y - jt) * 0.4;
    if (ax <= hw) {
      if (y < jt + 1.0 && ax <= 2.7) {
        const m = (((x + 3.0 + 0.6) % 1.2) + 1.2) % 1.2;
        if (Math.abs(m - 0.6) > 0.5) { S.k = 7; S.l = 0; } else { S.k = 5; S.l = 0.1; }
        return S.k;
      }
      S.k = 6; S.l = (x / 3.4) * LIGHT[0] + ((y - jt) / 3.4 - 0.4) * LIGHT[1] * 0.8;
      return 6;
    }
  }
  if (P.bones && (bone(x, y, 1) || bone(x, y, -1))) return S.k;
  if (P.horns && horn(x, y)) return S.k;
  return 0;
}

const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Draw the skull over (cx, cy), `u` px a unit, stretched `sx` by `sy` (the client pops it in squashed, then stretched), its jaw
 * dropped `open` units, drawn at alpha `a`. Colours from skullColors; the pupils light the scene.
 */
export function drawSkull(p, col, cx, cy, u, sx, sy, open, a, light = 1) {
  const { K, head, jaw } = col;
  const ux = u * sx, uy = u * sy;
  if (ux < 0.25 || uy < 0.25 || a <= 0.02) return;
  const R = 12.2, x0 = cx - R * ux, x1 = cx + R * ux, y0 = cy - 11.5 * uy, y1 = cy + (12 + open) * uy;
  const P = K;
  p.each(x0, y0, x1, y1, (lx, ly, px, py) => {
    const x = (lx - cx) / ux, y = (ly - cy) / uy;
    const k = skullAt(x, y, open, P);
    if (!k) {
      // a dark rim round the shape
      const dx = 1 / ux, dy = 1 / uy;
      if (skullAt(x - dx, y, open, P) || skullAt(x + dx, y, open, P) || skullAt(x, y - dy, open, P) || skullAt(x, y + dy, open, P)) p.put(px, py, head[1], a);
      return;
    }
    const l = S.l;
    let c;
    // a bone or a horn behind the skull: a dark rim where the skull's edge crosses it
    if (k >= 8) {
      const dx = 1 / ux, dy = 1 / uy;
      const f = (xx, yy) => { const kk = skullAt(xx, yy, open, P); return kk > 0 && kk < 8; };
      if (f(x - dx, y) || f(x + dx, y) || f(x, y - dy) || f(x, y + dy)) { p.put(px, py, head[1], a); return; }
      skullAt(x, y, open, P);
    }
    switch (k) {
      case 1: c = head[cl(Math.round(3.6 + 2.5 * l), 2, 6)]; break;
      case 2: c = head[0]; break;
      case 3: c = head[6]; p.add(px, py, head[6], 0.35 * light * a); break;
      case 4: c = head[0]; break;
      case 5: c = l > 0.5 ? head[6] : head[5]; break;
      case 6: c = jaw[cl(Math.round(3.4 + 2.0 * l), 2, 5)]; break;
      case 7: c = head[0]; break;
      case 8: c = head[cl(Math.round(3.5 + 2.2 * l), 2, 6)]; break;
      default: c = head[cl(Math.round(4.3 + 2.2 * l), 2, 7)]; break;
    }
    p.put(px, py, c, a);
  });
}

/* ---------- the skull's pop and jaw, from the model's own animation ---------- */

/** The squash-and-stretch of the head's pop: wide and flat at 0.1 s, tall and narrow at 0.27 s, settled by 0.47 s. */
export function pop(t) {
  const K = [[0, 0, 0], [0.1, 1.26, 0.79], [0.267, 0.92, 1.12], [0.467, 1, 1]];
  if (t >= 0.467) return [1, 1];
  for (let i = 1; i < K.length; i++)
    if (t <= K[i][0]) {
      const u = ease.outQuad(seg(t, K[i - 1][0], K[i][0]));
      return [K[i - 1][1] + (K[i][1] - K[i - 1][1]) * u, K[i - 1][2] + (K[i][2] - K[i - 1][2]) * u];
    }
  return [1, 1];
}

/** The jaw's drop in units: it snaps open at 0.03 s, chatters, then hangs agape; a loop `t` keeps laughing. */
export function jaw(t, loop = false) {
  if (loop) return 1.2 + 1.2 * smooth(0, 1, 0.5 + 0.5 * Math.sin(t * 2.6)) ;
  const steps = [[0, 0.2], [0.033, 2.4], [0.067, 0.2], [0.333, 0.2], [0.367, 2.4], [0.4, 0.2], [0.433, 2.4]];
  let o = 0.2;
  for (const [tt, v] of steps) if (t >= tt) o = v;
  if (t < 0.5) return o;
  return 2.4 + 0.45 * Math.sin((t - 0.5) * 11) * smooth(0.5, 0.9, t);
}

/* ---------- the stars, smoke and motes round a skull ---------- */

const lerp3 = (a, b, c, q) => (q < 0.5 ? mix(a, b, q * 2) : mix(b, c, (q - 0.5) * 2));

/** A little four-point star at (x, y): a dot, a cross when it is big, in colour c at alpha a. */
function star(p, x, y, big, c, a) {
  tdot(p, x, y, c, a);
  if (big) {
    tdot(p, x - 1, y, c, a * 0.7);
    tdot(p, x + 1, y, c, a * 0.7);
    tdot(p, x, y - 1, c, a * 0.7);
    tdot(p, x, y + 1, c, a * 0.7);
  }
}

/** The stars that burst off the skull as it appears (n of them from t0 for `span` s), then drift off and fade over 0.75 s. */
export function stars(p, t, col, cx, cy, n, t0, span, seed, speed = 15, fall = 0) {
  for (let i = 0; i < n; i++) {
    const R = rng(seed, i), born = t0 + R.range(0, span), age = t - born, life = R.range(0.55, 0.8);
    if (age < 0 || age >= life) continue;
    const q = age / life, ang = R.range(0, TAU), r0 = R.range(5.5, 8), sp = speed * R.range(0.75, 1.25);
    const d = r0 + sp * (1 - Math.exp(-2.2 * age)) / 2.2;
    const x = cx + Math.cos(ang) * d * 1.05, y = cy + Math.sin(ang) * d * 0.9 + fall * age * age;
    const c = lerp3(col.star[0], col.star[1], col.star[2], q);
    const tw = 0.6 + 0.4 * Math.sin(age * 30 + i);
    star(p, x, y, q < 0.5 && R.chance(0.6), c, q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4);
    p.light(x, y, c, 0.28 * (1 - q));
  }
}

/** The puff of smoke at the skull's appearing (Weakness and Exhaustion): dark clouds and a lit one swelling out of it, thinning. */
export function smokePuff(p, t, col, cx, cy, seed, fall = 0) {
  if (!col.smoke) return;
  for (let i = 0; i < 20; i++) {
    const R = rng(seed, i), born = R.range(0, 0.22), life = R.range(0.55, 1.0), age = t - born;
    if (age < 0 || age >= life) continue;
    const q = age / life, ang = R.range(0, TAU), r0 = R.range(0, 3), sp = R.range(10, 15);
    const d = r0 + sp * (1 - Math.exp(-2 * age)) / 2;
    const x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d * 0.85 + fall * age * age;
    const r = 1.6 + q * 3.4, lit = i % 2 === 0;
    p.disc(x, y, r, lit ? col.smoke.lit : col.smoke.dark, (lit ? 0.5 : 0.62) * Math.sin((0.15 + q * 0.85) * Math.PI) * (1 - q * 0.4));
    if (lit) p.light(x, y, col.smoke.lit, 0.22 * (1 - q));
  }
}

/** Sparks drawn into the skull from all round, white, one pixel each (red_glow3 of Agony), from t0 on. */
export function motes(p, t, col, cx, cy, n, t0, t1, seed, c) {
  for (let i = 0; i < n; i++) {
    const R = rng(seed, i), life = R.range(0.5, 0.9), born = t0 + R.range(0, t1 - t0 - 0.3);
    const age = t - born;
    if (age < 0 || age >= life) continue;
    const q = age / life, ang = R.range(0, TAU), r = 9 * (1 - ease.inQuad(q) * 0.92) + 1;
    const x = cx + Math.cos(ang) * r * 1.05, y = cy + Math.sin(ang) * r * 0.85;
    const a = Math.sin(q * Math.PI);
    tdot(p, x, y, q < 0.7 ? WHITE : c, a);
    p.light(x, y, c, 0.22 * a);
  }
}

/** Where the skull sits: over the head, `h` the body's height. */
export const skullCenter = (h) => -h - 13;
export const SKULL_UNIT = 1.1;

export { clamp, smooth, seg, ease, TAU, WHITE, fit, hex, mix };

/* ---------- Curse of the Elements: a small pale cloud over the head, cyan lightning flickering out of it ---------- */

/** The elements' default ramp: dark blue to cyan (the lightning, the glow) to the pale grey-white of the smoke. */
export const ELEMENTS_DEFAULT = ["#05101e", "#0c2c4c", "#1664a0", "#00a8e0", "#00d8ff", "#a8dcec", "#d3fcfe", "#ffffff"];

const intensity = (t, flashes) => {
  let f = 0;
  for (const [t0, d] of flashes) if (t >= t0 && t < t0 + d) f = Math.max(f, Math.sin(((t - t0) / d) * Math.PI));
  return f;
};

/**
 * The cloud at time t: `env` its growth and fade (0..1), `flashes` the [start, length] of the glow's flickers, `loop` the period
 * of a loop (the cloud's swirl then turns a whole number of times), `seed` the sparks'.
 */
export function elements(p, t, o, env, flashes, loop = 0) {
  const C = fit(o.palette, 8), h = o.h, cx = 0, cy = -h - 6;
  const f = intensity(t, flashes);
  const spin = loop ? (t / loop) * TAU : t * 0.9;
  // the glow the flashes breathe behind the cloud
  p.glow(cx, cy, 7 + 4 * f, C[4], (0.1 + 0.65 * f) * env);
  // the cloud: pale puffs round a point, swirling slowly, lit on top and shaded underneath, flushing cyan on a flash
  for (let i = 0; i < 12; i++) {
    const R = rng(o.seed, i), a0 = R.range(0, TAU), rr = R.range(1.2, 5.8), r = R.range(1.5, 2.5);
    const a = a0 + spin * (i % 2 ? 1 : -0.6), x = cx + Math.cos(a) * rr * 1.2, y = cy + Math.sin(a) * rr * 0.7 + Math.sin(spin * 2 + i) * 0.4;
    const rad = r * (0.35 + 0.65 * env), al = 0.7 * env;
    p.disc(x + 0.4, y + 0.9, rad, C[3], al * 0.45);
    p.disc(x, y, rad, mix(C[5], C[4], f * 0.55), al);
    if (rad > 1.4) p.disc(x - rad * 0.25, y - rad * 0.35, rad * 0.58, mix(C[7], C[6], f * 0.3), al * 0.85);
  }
  // lightning: short jagged sparks thrown out of the cloud all the while, longer forks on a flash
  const sparks = (n, t0, t1, seed, len, life) =>
    stream(t, t0, t1, n, seed, life, (age, L, R, i) => {
      const q = age / L, a = R.range(0, TAU), r0 = 3 + R.range(0, 2), d = r0 + len * (1 - Math.exp(-2.6 * age)) / 2.6 * 2 + age * 6;
      const x0 = cx + Math.cos(a) * d * 1.15, y0 = cy + Math.sin(a) * d * 0.85;
      const l = len * (1 - q * 0.5), x1 = x0 + Math.cos(a + R.range(-0.5, 0.5)) * l, y1 = y0 + Math.sin(a + R.range(-0.5, 0.5)) * l * 0.85;
      const pts = bolt(rng(seed, i, 5), x0, y0, x1, y1, { jag: 0.34, depth: 3 });
      const al = (1 - q * q) * env;
      for (let k = 1; k < pts.length; k++) p.line(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], q < 0.4 ? C[7] : C[4], al);
      p.light(x0, y0, C[4], 0.5 * al);
    });
  sparks(9, loop ? 0 : 0.05, loop ? loop : o.D - 0.4, o.seed + 20, 4.5, 0.26);
  for (const [t0, d] of flashes)
    if (t >= t0 && t < t0 + d + 0.2) {
      const age = t - t0;
      for (let j = 0; j < 3; j++) {
        const R = rng(o.seed + 40, Math.round(t0 * 100) + j), a = R.range(-3.0, -0.2) + (j - 1) * 0.5, l = R.range(7, 10), da = age - j * 0.04;
        if (da < 0 || da > 0.2) continue;
        const x0 = cx + Math.cos(a) * 4, y0 = cy + Math.sin(a) * 3, x1 = cx + Math.cos(a) * (4 + l), y1 = cy + Math.sin(a) * (3 + l * 0.8);
        const pts = bolt(rng(o.seed + 41, Math.round(t0 * 100) + j), x0, y0, x1, y1, { jag: 0.3, depth: 4 });
        const al = (1 - da / 0.2) * env;
        for (let k = 1; k < pts.length; k++) {
          p.line(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], da < 0.07 ? C[7] : C[4], al);
          p.glowLine(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], 2, C[3], 0.35 * al);
        }
      }
    }
}
