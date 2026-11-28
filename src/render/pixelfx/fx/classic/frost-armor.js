import { fit, burst, seg, ease, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";

// Frost Armor (and Ice Armor) landing on its caster, read from the classic client's own impact (spells/frostarmor_low_head.m2,
// and icearmor_low_head.m2, the same model, played at the head, 3 s): a mesh, a heater shield standing about a yard over the
// head, facing out, in three layers (a silver crest, item/objectcomponents/shield/shield_crest_a_01silver: a bevelled rim round
// an inner panel; over it, added, an ice texture's pale mottle and a blue glow). Its bone scales it from nothing to ×1.65 wide,
// ×2 tall by 0.1 s, back to ×1.5 by 0.3 s, holds, and at 2.8 s folds in (×0 wide, ×0.75 tall at 3 s), round a pivot under its
// point, so it rises out of the head as it pops. Its particles: a frost puff bursting off it (toonsmoke16, 0–0.17 s), blue
// sparks thrown out and falling (blue_glow2, 0.1–0.2 s), star glints winking on its face in bursts (star4, 0.33–2.4 s), mist and
// snow sinking from it onto the head (toonsmoke16 to 2.2 s, snowflake3 to 1.5 s). With it, on the chest, a little blue burst at
// 0.27 s (frostarmoreffect_impact_chest.m2). In the client's colours: #519cf0, #005aff, white to periwinkle (#b5b8ff).
// On purpose: the shield sits closer over the head (the client's yard would leave a gap of 12 px over a 28 px body), and is a
// little bigger than the client's 7 × 9 px so its rim and panel read; the snow is a few flakes, not the client's dozens; and where the
// client folds it in 0.2 s, it dissolves over 0.8 s from 2.45 s (its face crumbling first, then its rim, each pixel rising off
// as a frost mote) as it narrows and lifts, so it is seen to go (3.3 s in all).

const D = 3.3;

export const meta = {
  name: "Frost Armor",
  desc: "Frost Armor: a frosted silver-blue heater shield pops up over the caster's head in a puff of frost, glints, sheds mist and snow onto them, then dissolves into rising frost motes.",
  tags: ["classic", "frost", "ice", "buff", "armor", "shield", "aura", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 86],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: ["#0a1030", "#14285e", "#1f4f9c", "#2f74d8", "#519cf0", "#9bd0ff", "#dcf2ff", "#ffffff"], h: 28, size: 1, seed: 5 },
};

/** The client's scale keys (wide, tall) over time, already divided by its resting ×1.5. */
const KEYS = [
  [0, 0, 0],
  [0.1, 1.1, 1.33],
  [0.2, 1.07, 0.93],
  [0.3, 1, 1],
  [2.6, 1, 1],
  [3.3, 0.6, 1.1], // a softer fold than the client's 0.2 s: it narrows as it dissolves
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

/** The shield's half width at v (0 its top, 1 its point), in units of its half width: cut corners, straight sides, a point. */
function halfAt(v) {
  if (v < 0 || v > 1) return -1;
  if (v < 0.12) return 0.8 + 0.2 * Math.sqrt(v / 0.12);
  if (v < 0.42) return 1;
  return Math.pow(1 - (v - 0.42) / 0.58, 0.75);
}

/** A cheap hash, for the ice's mottle (fixed per pixel, so it doesn't crawl). */
const hash = (x, y, s) => {
  let n = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

/** The frost's cracks on the face: two short diagonal veins and a branch, in the shield's own units (x across, v down). */
const CRACKS = [
  [[-0.55, 0.2], [-0.15, 0.42], [-0.3, 0.62]],
  [[0.55, 0.3], [0.25, 0.5], [0.35, 0.68]],
];
function crack(x, y, top, hh, hw) {
  for (const c of CRACKS)
    for (let i = 1; i < c.length; i++) {
      const [u0, v0] = c[i - 1], [u1, v1] = c[i];
      const x0 = u0 * hw, y0 = top + v0 * hh, x1 = u1 * hw, y1 = top + v1 * hh;
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let s = 0; s <= n; s++) if (Math.round(x0 + ((x1 - x0) * s) / n - 0.5) === x && Math.round(y0 + ((y1 - y0) * s) / n - 0.5) === y) return true;
    }
  return false;
}

/** The client's star glints: when they wink on (its emitters' on/off keys, both sets). */
const GLINTS = [[0.33, 0.5], [0.5, 0.7], [0.7, 0.87], [1.07, 1.23], [1.17, 1.33], [1.47, 1.6], [1.67, 1.8], [1.87, 1.97], [2.0, 2.1], [2.2, 2.27], [2.33, 2.4]];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, S = o.seed, z = o.size;
  const PERI = hex("#b5b8ff");
  const chest = -h * 0.47;
  const HW = 5.5 * z, HH = 14 * z; // half width, height at rest
  const [sw, sh] = scaleAt(t);
  const rise = 3 * ease.inQuad(seg(t, 2.5, D));
  const tipY = -h - rise; // the pivot, under its point, just over the head; it lifts a little as it goes
  const hw = HW * sw, hh = HH * sh;
  const top = tipY - hh, cy = tipY - hh * 0.5;
  const fade = 1 - ease.inOutQuad(seg(t, 2.4, D - 0.05));
  // the dissolve: its pixels go out one by one in a fixed random order, the face first, then the rim
  const dFace = 1.2 * ease.inQuad(seg(t, 2.45, 3.0)), dRim = 1.2 * seg(t, 2.65, D - 0.08); // past 1, so the last motes finish rising

  // the light behind it: a pool of blue, hotter as it pops
  if (hw > 0.5) {
    p.glow(0, cy, 13 * z, C[4], (0.28 + 0.3 * (1 - seg(t, 0.05, 0.4))) * fade);
    p.glow(0, cy, 7 * z, C[5], 0.18 * fade);
  }

  // the frost puff it pops in (0–0.17 s, out at 15 px/s, growing, gone by 1 s)
  burst(14, S, (R, i) => {
    const t0 = R.range(0.02, 0.15), life = R.range(0.5, 0.7);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, g = (i / 14) * TAU + R.range(-0.15, 0.15), sp = R.range(13, 17);
    const d = 4 + sp * life * ease.outCubic(q) * 0.6;
    const x = Math.cos(g) * d * 1.1, y = cy + Math.sin(g) * d * 0.85;
    const c = q < 0.3 ? mix(WHITE, C[7], q / 0.3) : mix(C[7], C[6], (q - 0.3) / 0.7);
    const a = (1 - ease.inQuad(q)) * (0.32 - 0.12 * q);
    const r = (1.2 + 1.6 * q) * z;
    // light, not a disc: a pale disc over a dark scene reads as grey smoke
    p.glow(x, y, r + 2.5, C[5], 0.75 * a);
    tdot(p, x + R.range(-1, 1) * r, y + R.range(-1, 1) * r, c, Math.min(1, a * 2.6));
  });

  // the mist sinking from it onto the head (to 2.2 s), soft and slow
  burst(16, S + 1, (R) => {
    const t0 = R.range(0.1, 1.5), life = R.range(1.0, 1.4);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life;
    const x = R.range(-0.8, 0.8) * HW + Math.sin(q * 3 + R.range(0, TAU)) * 1.2, y = tipY - hh * R.range(0.1, 0.6) + q * R.range(6, 10);
    const a = Math.sin(q * Math.PI) * R.range(0.1, 0.18) * fade;
    p.glow(x, y, 3 + 1.5 * q, C[5], 0.9 * a);
    tdot(p, x, y, mix(C[6], C[7], R.range(0, 1)), Math.min(1, a * 3));
  });

  // the shield
  if (hw > 0.4 && hh > 0.8) {
    const a = 0.5 + 0.5 * fade; // the dissolve does most of the going; the rest softens
    const x0 = Math.floor(-hw - 2), x1 = Math.ceil(hw + 2), y0 = Math.floor(top - 2), y1 = Math.ceil(tipY + 2);
    const inside = (x, y) => {
      const v = (y + 0.5 - top) / hh, u = Math.abs(x + 0.5) / hw;
      return u <= halfAt(v);
    };
    /** Is this pixel gone yet (d the dissolve's progress)? Gone a moment ago, it rises off as a frost mote. */
    const gone = (x, y, d, c) => {
      if (d <= 0) return false;
      const k = hash(x, Math.round(y - top), S + 11);
      if (k >= d) return false;
      const q = (d - k) / 0.18; // how long since it went, in the mote's life
      if (q < 1) {
        tdot(p, x, y - q * 5, q < 0.4 ? C[7] : c, 0.9 * (1 - q));
        p.light(x, y - q * 5, C[5], 0.25 * (1 - q));
      }
      return true;
    };
    // the sheen sweeping across it once, top left to bottom right (0.3–0.9 s)
    const sh0 = seg(t, 0.3, 0.9), band = -1.6 + 3.2 * ease.inOutQuad(sh0);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const on = inside(x, y);
        if (!on) {
          // a dark rim outside so it reads over anything (it thins out with the rim)
          if (inside(x + 1, y) || inside(x - 1, y) || inside(x, y + 1) || inside(x, y - 1)) tdot(p, x, y, C[1], 0.55 * a * (1 - dRim));
          continue;
        }
        const edge = !inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y + 1) || !inside(x, y - 1);
        const v = (y + 0.5 - top) / hh, u = (x + 0.5) / hw;
        if (edge) {
          // the bevelled rim: lit top left, shaded bottom right
          const lit = -u * 0.6 - (v - 0.5) * 0.8;
          const c = lit > 0.25 ? C[7] : lit > -0.25 ? C[6] : C[5];
          if (!gone(x, y, dRim, c)) tdot(p, x, y, c, a);
          continue;
        }
        if (gone(x, y, dFace, C[6])) continue;
        const inner = !inside(x + 2, y) || !inside(x - 2, y) || !inside(x, y + 2) || !inside(x, y - 2);
        // the face: frosted silver-blue, lighter at the top left, the ice's mottle and its cracks in it
        const m = hash(x, y, S);
        const lit = -u * 0.35 - (v - 0.4) * 0.6;
        let c = lit > 0.15 ? mix(C[5], C[6], 0.35) : lit > -0.2 ? C[5] : C[4];
        if (m > 0.8) c = mix(c, C[7], 0.5);
        else if (m < 0.1) c = mix(c, C[3], 0.5);
        if (crack(x - u * 0, y, top, hh, hw)) c = C[7];
        if (inner) c = mix(C[3], C[2], 0.4); // the inner panel's groove
        tdot(p, x, y, c, (inner ? 0.9 : 0.8) * a);
        // the sheen: a pale diagonal band crossing the face
        const d = u * 0.7 + (v - 0.5) * 1.2 - band;
        if (sh0 > 0 && sh0 < 1 && Math.abs(d) < 0.22) p.light(x, y, C[6], 0.55 * (1 - Math.abs(d) / 0.22));
      }
    // the panel's centre ridge: a pale line down the middle, and its light
    for (let y = Math.round(top + hh * 0.22); y <= Math.round(top + hh * 0.72); y++) if (!gone(0, y, dFace, C[6])) tdot(p, 0, y, C[6], 0.45 * a);
    p.glowLine(0, top + hh * 0.2, 0, top + hh * 0.75, 2, C[5], 0.12 * a * fade);
    // the white hero frame as it pops
    if (t > 0.06 && t < 0.18) p.glow(0, cy, 11, WHITE, 0.55 * (1 - seg(t, 0.06, 0.18)));
  }

  // the star glints winking on its face
  GLINTS.forEach(([g0, g1], i) => {
    if (t < g0 || t > g1) return;
    const R = { v: hash(i, 3, S), w: hash(i, 9, S) };
    const q = (t - g0) / (g1 - g0);
    const x = (R.v * 1.4 - 0.7) * HW * sw, y = top + hh * (0.15 + R.w * 0.55);
    twinkle(p, x, y, 1 + Math.round(Math.sin(q * Math.PI) * 1.4), C, Math.sin(q * Math.PI) * fade);
  });

  // the blue sparks thrown off it (0.1–0.2 s), falling
  burst(10, S + 2, (R, i) => {
    const t0 = R.range(0.1, 0.2), life = R.range(0.4, 0.6);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, tt = t - t0, g = (i / 10) * TAU + R.range(-0.3, 0.3), sp = R.range(16, 26);
    const x = Math.cos(g) * sp * tt, y = cy + Math.sin(g) * sp * tt * 0.8 + 40 * tt * tt;
    const c = q < 0.3 ? WHITE : q < 0.65 ? PERI : C[4];
    tdot(p, x, y, c, 1 - q * 0.6);
    p.light(x, y, C[5], 0.4 * (1 - q));
  });

  // the snow sinking from it (to 1.5 s)
  burst(9, S + 3, (R) => {
    const t0 = R.range(0.15, 1.3), life = R.range(1.0, 1.5);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life;
    const x = R.range(-1, 1) * HW + Math.sin(q * 5 + R.range(0, TAU)) * 1.5, y = tipY - hh * R.range(0.2, 0.7) + q * R.range(10, 16);
    tdot(p, x, y, q < 0.5 ? C[7] : C[6], Math.sin(q * Math.PI) * 0.9);
  });

  // the chest's little burst (0.27 s): a ring of blue motes thrown out and slowing, then flakes
  const cb = seg(t, 0.27, 0.8);
  if (cb > 0 && cb < 1) {
    p.glow(0, chest, 6, C[4], 0.35 * (1 - cb));
    burst(10, S + 4, (R, i) => {
      const g = (i / 10) * TAU + R.range(-0.2, 0.2), d = R.range(6, 9) * ease.outCubic(cb);
      tdot(p, Math.cos(g) * d, chest + Math.sin(g) * d * 0.7, cb < 0.4 ? C[6] : C[4], 1 - cb);
    });
  }
}
