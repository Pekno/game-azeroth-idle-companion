// Shared by the druid's nature hands and heals (files starting with _ are helpers, not effects): the classic client's green nature
// precast at the hand (spells/nature_precast_low_hand.m2, whose three ribbons ride the very bones of the paladin's holy precast, so
// the paths are read from _holy.js and only drawn green here), the ramps the druid's heals share and the little things they are
// made of: a butterfly, a leaf-sprite glint, a ring of the cast's shockwave. Local coordinates as in _lib.js: feet at (0, 0).

import { TAU, WHITE, hex, mix, cycle, stream } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { ribbonAt, project } from "./_holy.js";

/** The nature precast's own greens (the client's ribbons #3cff00 and #51ff1b), dark to bright. The default ramp of the hand effects. */
export const NATURE_HAND = ["#06200a", "#0f4a10", "#1f8a14", "#2fc414", "#51ff1b", "#a8ff6a", "#e4ffb8", "#ffffff"];

/** The nature cast's yellow-green flash (#ffea00 to #6cd000 to #c2f300), dark to bright. */
export const NATURE_CAST = ["#102a04", "#2a5a08", "#4c9a08", "#6cd000", "#c2f300", "#ffea00", "#fff59a", "#ffffff"];

/** The restoration impact's greens and yellows (#56f500, #abfa00, #f7f036 on white), dark to bright: Healing Touch and its kin. */
export const RESTORATION = ["#0b2a06", "#1b5c0a", "#35a00c", "#56f500", "#abfa00", "#d8ff6a", "#f7f7a0", "#ffffff"];

/** Rejuvenation's greens (#188000, #00ac31, #5dc40c, #9ce436 on white), dark to bright. */
export const REJUVENATION = ["#04180a", "#0b3f12", "#188000", "#00ac31", "#5dc40c", "#9ce436", "#d6ff9a", "#ffffff"];

/** Rebirth's gold (#ffea63, #faffb5, #fde55f on white), dark to bright. */
export const REBIRTH = ["#2a1c08", "#6a4a10", "#b98a1e", "#e8c23c", "#ffea63", "#faffb5", "#fffde0", "#ffffff"];

/**
 * The hand's three green ribbons at time t of the 1 s loop, a soft translucent band under a one-pixel bright edge, white at the
 * head. `C` is the 8-step ramp dark to bright (the ribbons are its steps 4 and 5, the head its white); px the pixels a yard (the
 * client's 12 drawn three times wider so they read), `k` the pivots' reach, `a` the whole's alpha, `width` and `life` scale the band and
 * its trail, `side` 0 draws all, 1 the far half, 2 the near half.
 */
export function handRibbons(p, t, C, { px = 36, k = 1, a = 1, width = 1, life = 1, side = 0, cx = 0, cy = 0 } = {}) {
  const E = 0.02, LIFE = [0.4, 0.6, 0.5], BASE = [C[4], C[5], C[4]];
  for (let i = 0; i < 3; i++) {
    const L = LIFE[i] * life, n = Math.round(L / E), base = BASE[i];
    let px0 = null, py0 = null;
    for (let j = n; j >= 0; j--) {
      const tt = t - j * E, q = j / n;
      const [x0, y0, d] = project(ribbonAt(i, tt, k), px), x = x0 + cx, y = y0 + cy;
      const f = (1 - q) ** 1.2, back = d > 0 ? 0.7 : 1;
      const c = q < 0.1 ? C[6] : q < 0.35 ? C[5] : q < 0.65 ? base : C[3];
      if (px0 !== null && (side === 0 || (side === 1) === d > 0)) {
        if (f > 0.15) p.disc(x, y, (0.8 + 1.5 * f) * width, base, 0.34 * f * a * back);
        const m = Math.max(1, Math.ceil(Math.hypot(x - px0, y - py0)));
        for (let s = 0; s < m; s++) tdot(p, px0 + ((x - px0) * s) / m, py0 + ((y - py0) * s) / m, c, Math.min(1, 1.15 * f) * a * back);
        if (q < 0.45) p.light(x, y, base, 0.3 * f * a);
      }
      px0 = x;
      py0 = y;
    }
    const [hx, hy, hd] = project(ribbonAt(i, t, k), px), x = hx + cx, y = hy + cy;
    if (side !== 0 && (side === 1) !== hd > 0) continue;
    p.dot(x, y, WHITE, a);
    p.dot(x + 1, y, C[5], 0.6 * a);
    p.dot(x - 1, y, C[5], 0.6 * a);
    p.light(x, y, base, 0.6 * a);
  }
}

/**
 * A butterfly at (x, y), `s` px across with its wings open, flapping at phase `ph` (0..1 a beat: wings fully open at 0, folded at 0.5).
 * Lit like the client's butterfly texture (a bright body, wings with a pale rim and a warm heart), in the ramp C; `a` its alpha.
 */
export function butterfly(p, x, y, s, ph, C, a, tilt = 0) {
  if (a <= 0.02) return;
  const open = 0.18 + 0.82 * Math.abs(Math.cos(ph * Math.PI)), w = (s / 2) * open;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const at = (dx, dy) => [x + dx * ct - dy * st, y + dx * st + dy * ct];
  // each wing: an upper lobe and a lower, filled with the ramp, bright on the rim and at the root
  for (const side of [-1, 1]) {
    const fw = Math.max(1, Math.round(w)), top = Math.max(1, Math.round(s * 0.34)), bot = Math.max(1, Math.round(s * 0.22));
    for (let k = 1; k <= fw; k++) {
      const u = k / fw, hu = Math.round(top * Math.sin((0.3 + 0.7 * u) * Math.PI * 0.62)), hb = Math.round(bot * (1 - u * 0.4));
      for (let j = -hu; j <= hb; j++) {
        const rim = k === fw || j === -hu || j === hb;
        const [px, py] = at(side * k, j - 0.5);
        // a darker rim round a bright wing, so it keeps its shape over the glow; a pale heart at the root
        tdot(p, px, py, rim ? C[3] : u < 0.4 ? C[6] : j === 0 ? C[6] : C[5], a * (rim ? 0.95 : 0.9));
      }
    }
  }
  // the body and its two feelers
  for (let j = -1; j <= 1; j++) {
    const [px, py] = at(0, j);
    tdot(p, px, py, j === -1 ? WHITE : C[7], a);
  }
  const [fx, fy] = at(-1, -2), [gx, gy] = at(1, -2);
  tdot(p, fx, fy, C[6], a * 0.7);
  tdot(p, gx, gy, C[6], a * 0.7);
  p.light(x, y, C[5], 0.5 * a);
}

/**
 * A ring of the cast's shockwave: a dotted circle of radius r facing us, a rough rim (the client's ring texture is a wobbly band, not
 * a perfect circle), colour c, alpha a.
 */
export function waveRing(p, x, y, r, c, a, seed = 0, wobble = 0.12) {
  if (a <= 0.02 || r <= 0.4) return;
  const n = Math.max(10, Math.ceil(r * TAU * 1.4));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, rr = r * (1 + wobble * Math.sin(g * 3 + seed * 2.1) * Math.cos(g * 2 + seed));
    tdot(p, x + Math.cos(g) * rr, y + Math.sin(g) * rr * 0.9, typeof c === "function" ? c(g) : c, a);
  }
}

/** Three-stop colour at q (0..1): the client's colour tracks run start, middle, end. */
export function ramp3(stops, q) {
  const a = hex(stops[0]), b = hex(stops[1]), c = hex(stops[2]);
  return q < 0.5 ? mix(a, b, q * 2) : mix(b, c, (q - 0.5) * 2);
}

// ---- Rejuvenation's swirl (spells/rejuvenation_impact_base.m2, 3 s) -------------------------------------------------------------
// Five ribbon heads ride bones that turn on parents that turn (the model's own keys: bone 0 and 1 about the vertical axis, 4.25 turns
// in 3 s with a dwell, bones 2, 6, 7 and 9 about tilted axes, 2 turns in 3 s): the heads orbit a body-high axis at 0.8 to 1 yd
// (10 to 12 px) and the loop closes at 3 s. Keys in ms, quaternions x, y, z, w; the pivots in yards (x forward, y left, z up).

const PIV0 = [-0.025, -0.014, 0.376], PIV1 = [-0.025, -0.014, 1.066];
const Q = {
  0: [[0,[0,0,0.707,0.707]],[100,[0,0,0.065,0.998]],[200,[0,0,-0.383,0.924]],[250,[0,0,0.008,1]],[300,[0,0,0.556,0.831]],[350,[0,0,0.882,0.471]],[400,[0,0,1,0]],[600,[0,0,0.924,-0.383]],[800,[0,0,0.707,-0.707]],[1167,[0,0,0.009,-1]],[1334,[0,0,-0.379,-0.926]],[1500,[0,0,-0.707,-0.707]],[1700,[0,0,-0.924,-0.383]],[1900,[0,0,-1,0]],[2000,[0,0,-0.831,-0.556]],[2100,[0,0,-0.383,-0.924]],[2200,[0,0,0.195,-0.981]],[2300,[0,0,0.707,-0.707]],[2392,[0,0,0.981,-0.193]],[2484,[0,0,0.922,0.387]],[2575,[0,0,0.55,0.835]],[2667,[0,0,-0.009,1]],[2750,[0,0,-0.561,0.828]],[2834,[0,0,-0.926,0.379]],[2917,[0,0,-0.98,-0.197]],[3000,[0,0,-0.707,-0.707]]],
  1: [[0,[-0.277,0.267,0.593,0.707]],[200,[-0.362,0.349,0.775,0.383]],[250,[-0.228,0.22,0.488,0.813]],[275,[-0.086,0.083,0.184,0.976]],[300,[0.076,-0.074,-0.164,0.981]],[350,[0.303,-0.292,-0.648,0.634]],[400,[0.392,-0.378,-0.839,0.001]],[600,[0.362,-0.35,-0.775,0.383]],[800,[0.277,-0.268,-0.593,0.707]],[984,[0.151,-0.146,-0.324,0.922]],[1167,[0.003,-0.003,-0.007,1]],[1334,[-0.148,0.143,0.318,0.926]],[1500,[-0.277,0.267,0.593,0.707]],[1700,[-0.362,0.35,0.775,0.383]],[1900,[-0.392,0.378,0.839,-0.001]],[2000,[-0.326,0.315,0.697,0.556]],[2100,[-0.15,0.145,0.321,0.924]],[2200,[0.076,-0.074,-0.164,0.981]],[2300,[0.277,-0.268,-0.593,0.707]],[2392,[0.384,-0.371,-0.823,0.193]],[2484,[0.361,-0.349,-0.773,-0.387]],[2575,[0.216,-0.208,-0.461,-0.835]],[2667,[-0.003,0.003,0.007,-1]],[2750,[-0.22,0.212,0.471,-0.828]],[2834,[-0.363,0.35,0.776,-0.379]],[2917,[-0.384,0.371,0.822,0.197]],[3000,[-0.277,0.267,0.593,0.707]]],
  2: [[0,[-0.704,-0.058,0.027,0.707]],[400,[-0.996,-0.082,0.038,0]],[800,[-0.704,-0.058,0.027,-0.707]],[1167,[-0.009,-0.001,0,-1]],[1500,[0.704,0.058,-0.027,-0.707]],[1900,[0.996,0.082,-0.038,0]],[2300,[0.704,0.058,-0.027,0.707]],[2475,[0.381,0.031,-0.015,0.924]],[2825,[-0.381,-0.031,0.015,0.924]],[3000,[-0.704,-0.058,0.027,0.707]]],
  6: [[0,[0.49,-0.341,0.379,0.707]],[400,[0.693,-0.482,0.536,-0.001]],[800,[0.49,-0.341,0.379,-0.707]],[1167,[0.006,-0.004,0.005,-1]],[1500,[-0.49,0.341,-0.379,-0.707]],[1900,[-0.693,0.482,-0.536,0.001]],[2300,[-0.49,0.341,-0.379,0.707]],[2667,[-0.006,0.004,-0.005,1]],[3000,[0.49,-0.341,0.379,0.707]]],
  7: [[0,[-0.413,0.035,0.573,0.707]],[400,[-0.583,0.05,0.811,0]],[800,[-0.413,0.035,0.573,-0.707]],[1167,[-0.005,0,0.007,-1]],[1500,[0.413,-0.035,-0.573,-0.707]],[1900,[0.583,-0.05,-0.811,0]],[2300,[0.413,-0.035,-0.573,0.707]],[2667,[0.005,0,-0.007,1]],[3000,[-0.413,0.035,0.573,0.707]]],
  9: [[0,[-0.521,-0.25,0.407,0.707]],[400,[-0.737,-0.354,0.576,-0.001]],[800,[-0.521,-0.25,0.407,-0.707]],[1167,[-0.006,-0.003,0.005,-1]],[1500,[0.521,0.25,-0.407,-0.707]],[1900,[0.737,0.354,-0.576,0.001]],[2300,[0.521,0.25,-0.407,0.707]],[2667,[0.006,0.003,-0.005,1]],[3000,[-0.521,-0.25,0.407,0.707]]],
};
// the five heads: their pivot (yards), the parents that carry them (inner first), and the client's colour (its ramp step here)
const HEADS = [
  { at: [-0.594, 0.567, 1.041], via: [[6, PIV1], [0, PIV0]], step: 3 }, // #00ac31
  { at: [-0.104, -0.106, 2.007], via: [[6, PIV1], [0, PIV0]], step: 2 }, // #465b0d (olive: lifted so it shows)
  { at: [0.19, -0.907, 0.72], via: [[7, PIV1], [1, PIV1]], step: 5 }, // #9ce436
  { at: [-0.722, -0.729, 1.03], via: [[1, PIV1]], step: 4 }, // #5dc40c
  { at: [0.156, -0.119, 1.809], via: [[9, PIV1], [2, PIV1]], step: 2 }, // #188000
];

function qAt(id, ms) {
  const k = Q[id];
  let a = k[0], b = k[k.length - 1], u = 0;
  for (let i = 1; i < k.length; i++) if (ms <= k[i][0]) { a = k[i - 1]; b = k[i]; u = (ms - a[0]) / (b[0] - a[0]); break; }
  const q = a[1].map((v, n) => v + (b[1][n] - v) * u), l = Math.hypot(...q) || 1;
  return q.map((v) => v / l);
}
function rotate(q, v) {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/** Where head i is `s` seconds into the 3 s swirl (wrapped), in yards (x forward, y left, z up). */
export function rejuvAt(i, s) {
  const ms = (((s % 3) + 3) % 3) * 1000;
  let v = HEADS[i].at;
  for (const [id, pv] of HEADS[i].via) {
    const r = rotate(qAt(id, ms), [v[0] - pv[0], v[1] - pv[1], v[2] - pv[2]]);
    v = [pv[0] + r[0], pv[1] + r[1], pv[2] + r[2]];
  }
  return v;
}

/**
 * The swirl's five ribbons at time t: soft translucent bands (the client's 3.3 px crystal-ball ribbon, 35 edges a second living 0.75 s) with a
 * bright edge and a white head. `px` pixels a yard (the client's 12), `grow` true for the impact (no trail before t = 0), `a` alpha,
 * `side` 0 all, 1 far half, 2 near half.
 */
export function rejuvRibbons(p, t, C, { px = 13, grow = true, a = 1, side = 0, width = 1 } = {}) {
  const E = 1 / 35, LIFE = 0.75, n = Math.round(LIFE / E);
  for (let i = 0; i < HEADS.length; i++) {
    const base = C[HEADS[i].step];
    let x0 = null, y0 = null;
    for (let j = n; j >= 0; j--) {
      const tt = t - j * E, q = j / n;
      if (grow && tt < 0) continue;
      const v = rejuvAt(i, tt), x = v[1] * px, y = -v[2] * px + v[0] * px * 0.3, d = v[0];
      const f = (1 - q) ** 1.1, dim = d < 0 ? 0.65 : 1;
      if (x0 !== null && (side === 0 || (side === 1) === d < 0)) {
        p.disc(x, y, (0.7 + 1.4 * f) * width, base, 0.3 * f * a * dim);
        const m = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0)));
        const c = q < 0.1 ? C[7] : q < 0.3 ? C[6] : q < 0.6 ? C[5] : C[4];
        for (let s = 0; s < m; s++) tdot(p, x0 + ((x - x0) * s) / m, y0 + ((y - y0) * s) / m, c, Math.min(1, 1.2 * f) * a * dim);
        if (q < 0.4) p.light(x, y, base, 0.25 * f * a);
      }
      x0 = x;
      y0 = y;
    }
    if (grow && t < 0) continue;
    const v = rejuvAt(i, t), x = v[1] * px, y = -v[2] * px + v[0] * px * 0.3;
    if (side !== 0 && (side === 1) !== v[0] < 0) continue;
    p.dot(x, y, WHITE, a);
    p.glow(x, y, 4, C[5], 0.4 * a);
  }
}

/**
 * The swirl's glints and flashes: 20 flares a second (a 3.3 px bright dot turning dark green, white, lime, 0.3 s) and 29 star flashes a second
 * (a soft 12 to 17 px burst, alpha 0.22) round the body's axis, 13 px up. `a` the alpha, `loop` makes the births wrap every 3 s.
 */
export function rejuvGlints(p, t, C, { a = 1, seed = 4, h = 28, loop = false } = {}) {
  const cy = -h * 0.47, fl = Math.floor(t * 14);
  // the star flashes: a pale burst at the chest that flickers (the flipbook's cells change every frame)
  const f = 0.5 + 0.5 * Math.sin(fl * 2.399);
  p.glow(0, cy, 10 + 3 * f, C[6], 0.13 * a * (0.6 + 0.6 * f));
  p.glow(0, cy, 5, WHITE, 0.07 * a * f);
  const one = (age, life, R) => {
    const q = age / life, s = Math.sin(q * Math.PI);
    const x = R.range(-11, 11), y = cy + R.range(-12, 11);
    tdot(p, x, y, q < 0.35 ? C[5] : q < 0.65 ? WHITE : C[6], s * a);
    tdot(p, x - 1, y, C[5], 0.55 * s * a);
    tdot(p, x + 1, y, C[5], 0.55 * s * a);
    tdot(p, x, y - 1, C[5], 0.55 * s * a);
    tdot(p, x, y + 1, C[5], 0.55 * s * a);
    p.light(x, y, C[5], 0.35 * s * a);
  };
  if (loop) cycle(t, 3, 34, seed, 0.3, one);
  else stream(t, 0, 3, 11, seed, 0.3, one);
}
