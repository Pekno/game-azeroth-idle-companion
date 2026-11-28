import { fit, burst, seg, ease, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";

// Mage Armor landing on its caster, read from the classic client's own impact (spells/magearmor_impact_head.m2, played at the
// head, 3 s): a mesh, a plate standing over the head, facing out (spells/magearmor: a violet rounded plate, a bevelled rim, a
// ring of glowing cyan runes and a glyph at its heart), drawn in violet (#9300e8) with a white flash fading by 0.43 s, in the
// same scale keys as Frost Armor's shield (it pops up out of the head, holds, folds at 2.8 s). Its particles: rune circles
// growing behind it (teleporttarget, violet to white, to 14 px, a burst to 0.27 s then one every third of a second to 2.1 s),
// sparks bursting out of it and slowing (sparkle, 0.07–0.6 s, 40 px/s, drag 3.35, white to violet), star glints winking on its
// face in bursts (star8b, 0.33–2.4 s), and two violet ribbons trailing off bones spun round it on two axes (an atom's orbits).
// On purpose: as Frost Armor, the plate sits close over the head and is drawn as a shield (straight sides, a soft point) so it
// reads as one at 13 px; its runes turn slowly round the ring; and it dissolves over 0.8 s from 2.45 s (its face first, then its
// rim, each pixel rising off as a violet mote) as it narrows and lifts, so it is seen to go (3.3 s in all).

const D = 3.3;

export const meta = {
  name: "Mage Armor",
  desc: "Mage Armor: a violet shield ringed with cyan runes pops up over the head in sparks and rune circles, two trails orbit it, then it dissolves into rising violet motes.",
  tags: ["classic", "arcane", "buff", "armor", "shield", "ward", "runes", "aura", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 86],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: {
    palette: ["#12062a", "#2a0c58", "#4a1490", "#7424c8", "#9a40ec", "#c48af8", "#eed6ff", "#ffffff"],
    rune: ["#1b5f9c", "#3ee3e5", "#c8fbff"],
    h: 28,
    size: 1,
    seed: 9,
  },
};

/** The client's scale keys (wide, tall) over time, divided by its resting size (as Frost Armor's). */
const KEYS = [
  [0, 0, 0],
  [0.1, 1.12, 1.3],
  [0.2, 1.06, 0.94],
  [0.3, 1, 1],
  [2.6, 1, 1],
  [3.3, 0.6, 1.1],
];
function scaleAt(t) {
  for (let i = 1; i < KEYS.length; i++) {
    const [t1, w1, h1] = KEYS[i];
    if (t <= t1) {
      const [t0, w0, h0] = KEYS[i - 1], u = (t - t0) / (t1 - t0);
      return [w0 + (w1 - w0) * u, h0 + (h1 - h0) * u];
    }
  }
  return [0, 0];
}

/** The plate's half width at v (0 its top, 1 its point), in units of its half width: rounded corners, straight sides, a soft point. */
function halfAt(v) {
  if (v < 0 || v > 1) return -1;
  if (v < 0.14) return 0.72 + 0.28 * Math.sqrt(v / 0.14);
  if (v < 0.6) return 1;
  const q = (v - 0.6) / 0.4;
  return Math.sqrt(Math.max(0, 1 - q * q)) * 0.85 + 0.15 * (1 - q);
}

/** A cheap hash (fixed per pixel, so nothing crawls). */
const hash = (x, y, s) => {
  let n = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

/** The glyph at the plate's heart (the client's: a hooked stroke, a zigzag down), in pixels from its centre. */
const GLYPH = [[0, -3], [1, -3], [1, -2], [0, -1], [-1, 0], [0, 1], [1, 1], [0, 2], [-1, 3]];

/** The client's star glints: when they wink on (its emitter's on/off keys). */
const GLINTS = [[0.33, 0.5], [0.7, 0.87], [1.17, 1.33], [1.67, 1.8], [2.0, 2.1], [2.33, 2.4]];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), R3 = fit(o.rune, 3), h = o.h, S = o.seed, z = o.size;
  const HW = 6 * z, HH = 13 * z; // half width, height at rest
  const [sw, sh] = scaleAt(t);
  const rise = 3 * ease.inQuad(seg(t, 2.5, D));
  const tipY = -h - rise; // its point, just over the head; it lifts a little as it goes
  const hw = HW * sw, hh = HH * sh;
  const top = tipY - hh, cy = tipY - hh * 0.52;
  const fade = 1 - ease.inOutQuad(seg(t, 2.4, D - 0.05));
  const dFace = 1.2 * ease.inQuad(seg(t, 2.45, 3.0)), dRim = 1.2 * seg(t, 2.65, D - 0.08);
  const flash = 1 - seg(t, 0.05, 0.43); // the mesh's white, fading

  // the light behind it: a violet pool, hotter as it pops
  if (hw > 0.5) {
    p.glow(0, cy, 13 * z, C[4], (0.26 + 0.3 * (1 - seg(t, 0.05, 0.4))) * fade);
    p.glow(0, cy, 6 * z, R3[1], 0.1 * fade);
  }

  // the rune circles growing behind it: a burst as it pops, then one every third of a second
  const ring = (t0, life, rMax, spin, k) => {
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, r = rMax * ease.outCubic(q);
    if (r < 1.5) return;
    const a = (q < 0.3 ? q / 0.3 : 1 - (q - 0.3) / 0.7) * 0.5 * k * fade;
    const c = q < 0.5 ? mix(C[5], C[7], q / 0.5) : mix(C[7], C[3], (q - 0.5) / 0.5);
    const n = Math.max(10, Math.round(r * 4)), turn = spin * (t - t0);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU + turn;
      if (Math.floor(((g / TAU) * 14 + 100)) % 3 === 2) continue; // gaps between the runes
      const x = Math.cos(g) * r, y = cy + Math.sin(g) * r * 0.9;
      tdot(p, x, y, c, a);
      p.light(x, y, C[4], 0.3 * a);
    }
  };
  ring(0.0, 1.1, 14 * z, 1.1, 1);
  for (let t0 = 0.27, i = 0; t0 < 2.13; t0 += 0.33, i++) ring(t0, 1.2, 12 * z, i % 2 ? 0.7 : -0.7, 0.55);

  // the two violet trails orbiting it (the ribbons on bones spun round two axes)
  const orbit = (period, tilt, phase, front) => {
    const ta = Math.min(1, t / 0.25) * fade;
    if (ta <= 0) return;
    for (let k = 9; k >= 0; k--) {
      const tt = t - k * 0.02;
      if (tt < 0) continue;
      const g = (tt / period) * TAU + phase, ex = Math.cos(g) * 10 * z, ez = Math.sin(g);
      const x = ex * Math.cos(tilt), y = cy + ex * Math.sin(tilt) + ez * 3 * z;
      if (ez >= 0 !== front) continue; // the near half over the plate, the far half under it
      const q = k / 9;
      tdot(p, x, y, q < 0.25 ? WHITE : q < 0.6 ? C[6] : C[5], ta * Math.min(1, 1.3 * (1 - q)));
      p.light(x, y, C[4], 0.6 * ta * (1 - q));
    }
  };

  // the sparks bursting out of it and slowing (0.07–0.6 s, out at 40 px/s, drag 3.35)
  burst(18, S + 2, (R, i) => {
    const t0 = R.range(0.07, 0.45), life = R.range(0.55, 0.75);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, tt = t - t0, g = (i / 18) * TAU + R.range(-0.25, 0.25), sp = R.range(34, 46) * z;
    const d = 3 + (sp / 3.35) * (1 - Math.exp(-3.35 * tt));
    const x = Math.cos(g) * d, y = cy + Math.sin(g) * d * 0.85;
    const c = q < 0.35 ? WHITE : q < 0.7 ? C[6] : C[4];
    tdot(p, x, y, c, 1 - q * 0.7);
    p.light(x, y, C[4], 0.45 * (1 - q));
  });

  // the far halves of the orbits, under the plate
  const ORBITS = [[0.9, 0.45, 0], [1.05, -0.5, Math.PI]];
  for (const [pe, ti, ph] of ORBITS) orbit(pe, ti, ph, false);

  // the plate
  if (hw > 0.4 && hh > 0.8) {
    const a = 0.5 + 0.5 * fade;
    const x0 = Math.floor(-hw - 2), x1 = Math.ceil(hw + 2), y0 = Math.floor(top - 2), y1 = Math.ceil(tipY + 2);
    const inside = (x, y) => {
      const v = (y + 0.5 - top) / hh, u = Math.abs(x + 0.5) / hw;
      return u <= halfAt(v);
    };
    const gone = (x, y, d, c) => {
      if (d <= 0) return false;
      const k = hash(x, Math.round(y - top), S + 11);
      if (k >= d) return false;
      const q = (d - k) / 0.18;
      if (q < 1) {
        tdot(p, x, y - q * 5, q < 0.4 ? C[7] : c, 0.9 * (1 - q));
        p.light(x, y - q * 5, C[4], 0.25 * (1 - q));
      }
      return true;
    };
    // the rune ring: a circle round the heart, its runes turning slowly (bright dashes, dim gaps)
    const rr = Math.min(hw, hh * 0.5) * 0.66, spin = t * 0.9;
    const runeAt = (x, y) => {
      const dx = x + 0.5, dy = y + 0.5 - cy, d = Math.hypot(dx / (hw / HW), dy / (hh / HH));
      if (Math.abs(d - rr) > 0.6) return 0;
      const g = Math.atan2(dy, dx) - spin, k = ((g / TAU) * 12 + 100) % 1;
      return k < 0.68 ? 2 : 1;
    };
    const glyph = new Set(GLYPH.map(([gx, gy]) => `${Math.round(gx * sw)},${Math.round(cy + gy * sh)}`));
    const pulse = 0.8 + 0.2 * Math.sin(t * 7);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const on = inside(x, y);
        if (!on) {
          if (inside(x + 1, y) || inside(x - 1, y) || inside(x, y + 1) || inside(x, y - 1)) tdot(p, x, y, C[1], 0.6 * a * (1 - dRim));
          continue;
        }
        const edge = !inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y + 1) || !inside(x, y - 1);
        const v = (y + 0.5 - top) / hh, u = (x + 0.5) / hw;
        if (edge) {
          // the bevelled rim: lavender lit top left, violet shaded bottom right
          const lit = -u * 0.6 - (v - 0.5) * 0.8;
          let c = lit > 0.25 ? C[6] : lit > -0.25 ? C[5] : C[4];
          if (flash > 0) c = mix(c, WHITE, 0.8 * flash);
          if (!gone(x, y, dRim, c)) tdot(p, x, y, c, a);
          continue;
        }
        if (gone(x, y, dFace, C[5])) continue;
        // the face: deep violet, lighter at the top left, a faint mottle; the runes glow cyan on it
        const m = hash(x, y, S);
        const lit = -u * 0.35 - (v - 0.4) * 0.6;
        let c = lit > 0.15 ? C[4] : lit > -0.2 ? C[3] : mix(C[3], C[2], 0.5);
        if (m > 0.86) c = mix(c, C[5], 0.4);
        const rune = runeAt(x, y), gl = glyph.has(`${x},${y}`);
        if (rune === 2 || gl) c = mix(R3[1], R3[2], gl ? 0.5 * pulse : 0.15);
        else if (rune === 1) c = mix(c, R3[0], 0.6);
        if (flash > 0) c = mix(c, WHITE, 0.75 * flash);
        tdot(p, x, y, c, 0.92 * a);
        if (rune === 2 || gl) p.light(x, y, R3[1], (gl ? 0.35 : 0.22) * pulse * a * fade);
      }
    // the white hero frame as it pops
    if (t > 0.06 && t < 0.18) p.glow(0, cy, 11, WHITE, 0.55 * (1 - seg(t, 0.06, 0.18)));
  }

  for (const [pe, ti, ph] of ORBITS) orbit(pe, ti, ph, true);

  // the star glints winking on its face
  GLINTS.forEach(([g0, g1], i) => {
    if (t < g0 || t > g1) return;
    const u = hash(i, 3, S), w = hash(i, 9, S);
    const q = (t - g0) / (g1 - g0);
    const x = (u * 1.4 - 0.7) * HW * sw, y = top + hh * (0.15 + w * 0.55);
    twinkle(p, x, y, 1 + Math.round(Math.sin(q * Math.PI) * 1.4), C, Math.sin(q * Math.PI) * fade);
  });
}
