import { fit, burst, seg, ease, sparkle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";

// Arcane Intellect landing on its receiver, read from the classic client's own impact (spells/arcaneintellect_impact_base.m2,
// played at the head, about 1.3 s): a mesh, no particles. Its main texture is an outlined glyph (particles/intellect128_outline):
// one silhouette, a hood swept back into a hook at its top right, an eye of three parts across it (◖ ◡ ◗), lightning bolts
// beneath. The glyph fades in by 0.3 s, swells (its root bone scales ×5.9 by 0.57 s, back to ×1.5 by 1.23 s, when it is gone),
// throbs all along (a child bone pulsing ×0.9–1.45 every 70–100 ms) and drifts up; behind it a lens flare's ring, and star
// sprites spun round it on bones turning about both axes (an atom's orbits). In the client's colours: periwinkle (#6078f3),
// cyan (#41d9ff), lavender (#a9b3fe), a warm white (#fff7c8).
// On purpose: the swell is far milder than ×5.9 (the glyph must stay readable over a 28 px body), the drift a few pixels
// (the client's 2.5 yd would leave the scene), the throb slower so it doesn't flicker at 30 fps.

const D = 1.3;

export const meta = {
  name: "Arcane Intellect",
  desc: "Arcane Intellect: over the head an arcane eye under a hooked hood, bolts beneath, swells out of a ring flash, throbs while stars orbit it, then shrinks and rises as it fades.",
  tags: ["classic", "arcane", "buff", "intellect", "eye", "glyph", "aura", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 86],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: ["#0a0c2a", "#18205a", "#2a3a96", "#4a5ed8", "#6078f3", "#41d9ff", "#c8f4ff", "#ffffff"], h: 28, size: 1, seed: 7 },
};

// The glyph, traced from the client's texture (512 units across, its centre at 256, 256; y down).
const OUTLINE = [
  [400, 70], [350, 46], [280, 40], [210, 54], [150, 84], [92, 122], // the hood's top, to the left
  [132, 164], [100, 190], [94, 236], [116, 272], [150, 304], // the left side, beside the eye
  [250, 316], [370, 300], // the chin, the bolts hang from it
  [404, 268], [436, 214], [400, 200], [366, 150], [316, 110], [380, 96], [400, 70], // the right side, up into the hook
];
/** The bolts beneath (the client's left bolt, its middle 3, its right bolt), one stroke each. */
const BOLTS = [
  [[166, 310], [120, 362], [180, 360], [132, 436]],
  [[250, 318], [222, 356], [276, 356], [244, 404]],
  [[334, 308], [380, 360], [322, 362], [366, 434]],
];
const EYE = [
  [[178, 212], [150, 220], [134, 240], [150, 262], [178, 268], [178, 212]], // ◖
  [[326, 212], [354, 220], [370, 240], [354, 262], [326, 268], [326, 212]], // ◗
];
/** The bowl between them (◡): the lower lid under the iris. */
const LID = [[204, 236], [222, 264], [250, 274], [278, 264], [296, 236]];
const UNIT = 21 / 390; // the glyph is about 21 px tall at full size

/** The glyph's size over time: a spark that swells past full, settles, then shrinks back as it goes. */
function sizeAt(t) {
  if (t < 0.4) return 0.35 + 0.75 * ease.outBack(t / 0.4);
  return 1.1 - 0.1 * seg(t, 0.4, 0.55) - 0.3 * ease.inQuad(seg(t, 0.75, D));
}
/** Its alpha: in by 0.22 s, out from 0.8 s to the end. */
const alphaAt = (t) => ease.outQuad(seg(t, 0, 0.22)) * (1 - ease.inQuad(seg(t, 0.8, D - 0.04)));
/** The throb: a quick uneven pulse, as the client's pulsing bone. */
const throbAt = (t) => 1 + 0.05 * Math.sin(t * 29) * Math.sin(t * 11 + 1);

/** A path through `pts` (texture units) round (cx, cy) at scale k: truly translucent pixels, each once; c may be a function of u along it. */
function path(p, pts, cx, cy, k, c, a) {
  const P = pts.map(([x, y]) => [cx + (x - 256) * UNIT * k, cy + (y - 256) * UNIT * k]);
  let len = 0;
  for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  const seen = new Set();
  let run = 0;
  for (let i = 1; i < P.length; i++) {
    const [x0, y0] = P[i - 1], [x1, y1] = P[i], l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(l * 1.5));
    for (let s = 0; s <= n; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / n), y = Math.round(y0 + ((y1 - y0) * s) / n), key = x * 4096 + y;
      if (seen.has(key)) continue;
      seen.add(key);
      tdot(p, x, y, typeof c === "function" ? c((run + (l * s) / n) / len) : c, a);
    }
    run += l;
  }
}

/** A closed path's inside (texture units) round (cx, cy) at scale k, truly translucent. */
function fill(p, pts, cx, cy, k, c, a) {
  const P = pts.map(([x, y]) => [cx + (x - 256) * UNIT * k, cy + (y - 256) * UNIT * k]);
  const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
    for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
      let inside = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const [xi, yi] = P[i], [xj, yj] = P[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) tdot(p, x, y, c, a);
    }
}

/** The light along a path: a soft line per segment. */
function pathLight(p, pts, cx, cy, k, c, a) {
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    p.glowLine(cx + (x0 - 256) * UNIT * k, cy + (y0 - 256) * UNIT * k, cx + (x1 - 256) * UNIT * k, cy + (y1 - 256) * UNIT * k, 2, c, a);
  }
}

/** The orbits: three tilted ellipses round the glyph, each with two stars; `back` draws only the far halves. */
function orbits(p, t, C, cx, cy, k, a, seed, back) {
  burst(3, seed, (R, i) => {
    const tilt = (i - 1) * 0.9 + R.range(-0.1, 0.1), rx = (12 + i * 1.5) * k, ry = 3.4 * k, spin = (i % 2 ? -1 : 1) * R.range(5.5, 7.5);
    const ct = Math.cos(tilt), st = Math.sin(tilt), g0 = R.range(0, TAU);
    for (let j = 0; j < 2; j++) {
      const g = t * spin + j * Math.PI + g0;
      const far = Math.sin(g) < 0;
      if (far !== back) continue;
      // the star and its short trail along the orbit
      for (let s = 3; s >= 0; s--) {
        const gs = g - Math.sign(spin) * s * 0.16, ex = Math.cos(gs) * rx, ey = Math.sin(gs) * ry;
        const x = cx + ex * ct - ey * st, y = cy + ex * st + ey * ct, q = s / 3;
        const al = a * (far ? 0.55 : 1) * (1 - q * 0.8);
        if (s === 0) {
          if (far) tdot(p, x, y, C[6], al);
          else twinkle(p, x, y, 1, C, al);
        } else tdot(p, x, y, s === 1 ? C[5] : C[4], al * 0.8);
      }
    }
  });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, S = o.seed;
  const head = -h * 0.8;
  const rise = 5 * ease.outQuad(seg(t, 0.2, D));
  const k = sizeAt(t) * throbAt(t) * o.size, a = alphaAt(t);
  const cx = 0, cy = -h - 1 - 11 * o.size - rise;
  const LAV = hex("#a9b3fe"), WARM = hex("#fff7c8");

  // the arrival: a spark at the head and a lift of light up to where the glyph opens
  const ar = seg(t, 0, 0.3);
  if (ar > 0 && ar < 1) {
    p.glow(0, head, 8, C[5], 0.6 * (1 - ar));
    p.glowLine(0, head - 2, cx, cy + 8 * k, 2, C[4], 0.35 * (1 - ar));
  }
  // the lens flare: a ring opening behind the glyph, and its pool of light
  const fr = seg(t, 0.02, 0.5);
  if (fr > 0 && fr < 1) p.glowRing(cx, cy, 4 + 14 * ease.outCubic(fr), C[5], 0.45 * (1 - fr));
  p.glow(cx, cy, 15 * k, C[3], 0.3 * a);

  orbits(p, t, C, cx, cy, Math.max(0.7, k), a, S, true);

  if (a > 0.02) {
    // a dark rim so it reads over anything
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      path(p, OUTLINE, cx + dx, cy + dy, k, C[1], 0.45 * a);
      for (const b of BOLTS) path(p, b, cx + dx, cy + dy, k, C[1], 0.45 * a);
      for (const e of EYE) path(p, e, cx + dx, cy + dy, k, C[1], 0.45 * a);
    }
    // the silhouette: lavender on the hood, periwinkle round the face; the bolts cyan, fading to blue at their tips
    path(p, OUTLINE, cx, cy, k, (u) => (u < 0.3 || u > 0.8 ? mix(LAV, C[6], 0.4) : C[5]), a);
    for (const b of BOLTS) path(p, b, cx, cy, k, (u) => mix(C[6], C[4], u), a);
    // the eye: its corners either side, the lower lid's bowl, and between them the iris round a white pupil
    fill(p, EYE[0], cx, cy, k, C[3], 0.6 * a);
    fill(p, EYE[1], cx, cy, k, C[3], 0.6 * a);
    for (const e of EYE) path(p, e, cx, cy, k, C[6], a);
    path(p, LID, cx, cy, k, WARM, a);
    const ix = cx + (250 - 256) * UNIT * k, iy = cy + (240 - 256) * UNIT * k;
    p.circle(ix, iy, 1.9 * k, C[5], a);
    p.circle(ix, iy, 0.9 * k, WHITE, a);
    // the light: a soft line along the outline and the bolts, a hot one on the eye
    pathLight(p, OUTLINE, cx, cy, k, C[4], 0.2 * a);
    for (const b of BOLTS) pathLight(p, b, cx, cy, k, C[5], 0.22 * a);
    for (const e of EYE) pathLight(p, e, cx, cy, k, C[5], 0.25 * a);
    p.glow(ix, iy, 5 * k, C[5], 0.45 * a);
    p.light(ix, iy, WHITE, 0.5 * a);
  }
  // the white hero frame as it opens, a glint on the hook's tip at its fullest
  if (t > 0.1 && t < 0.2) p.glow(cx, cy, 10, WHITE, 0.5 * (1 - seg(t, 0.1, 0.2)));
  const gl = seg(t, 0.35, 0.7);
  if (gl > 0 && gl < 1) sparkle(p, cx + (400 - 256) * UNIT * k, cy + (70 - 256) * UNIT * k, 4 * Math.sin(gl * Math.PI), C[6], C[5], 0.5);

  orbits(p, t, C, cx, cy, Math.max(0.7, k), a, S, false);

  // motes shed off the glyph as it fades, drifting up
  burst(9, S + 3, (R) => {
    const t0 = R.range(0.55, 1.0), life = R.range(0.25, 0.4);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life;
    tdot(p, cx + R.range(-9, 9) * k, cy + R.range(-8, 8) * k - q * R.range(4, 8), q < 0.5 ? C[6] : C[5], Math.sin(q * Math.PI));
  });
}
