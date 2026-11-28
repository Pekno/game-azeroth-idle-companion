import { fit, rng, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { floorRing, tdot, twinkle } from "./_lib.js";
import { steady } from "./_auras.js";

// Ice Barrier held on its caster while the absorb lasts, read from the classic client's own aura (spells/iceshield_state.m2, on the
// caster's base, Stand 0.7 s then Hold, Decay 1.1 s at its end): its bones scale the shell from nothing to full between 0.2 and 0.3 s,
// then it holds as long as the aura does. The model is billboards (a glow ring and two rings of radial streaks, shockwave10b/d and
// genericglow2b1, tinted #95d1ff, #83bdff, #7abbfd) with, over them, flat ice pieces textured in ice3b_b (a mottled blue ice) in the
// body's shape, and one emitter: soft smoke (toonsmoke16, #51acf3 to #92d0ff to white, 3 to 7 px puffs, at most 0.39 alpha) born on a
// ring round the body and sinking down it at 20 px/s for 1.8 s, swirling slowly. On the cast, a ring of blue sparks closes in on the
// feet (ice_precast_high_base) and the hands flash cyan (ice_precast_high_hand, the director's cast-hand).
// Here, in a side-on scene: a faceted dome of ice (a geodesic cage of irregular crystal facets, each lit by where it faces, turning
// slowly so the facets glint in turn) round the body, a pale rim, mist sinking along it, a few snow glints, and, on the cast, the
// ring of sparks closing on the feet. On purpose: the shell is drawn as ice with edges (the client's is a soft ring) because the owner
// asked for it to reflect that it is icy; it is quieter than the client's (a thin film and edges, the body reads through it); and it
// fades in 0.3 s when the absorb ends where the client's decay takes 1.1 s (the instance's own fade).

const D = 4;
/** The shell's lit tint: the client's mesh blues, #51acf3 in the mist up to white. */
export const ICE = ["#08142e", "#12306a", "#2a5fae", "#51acf3", "#7abbfd", "#95d1ff", "#d4ecff", "#ffffff"];

export const meta = {
  name: "Ice Barrier (held)",
  desc: "Ice Barrier held while the absorb lasts: a turning dome of faceted ice with a pale rim snaps out round the body, mist sinks along it and snow glints wink. Loops.",
  tags: ["classic", "frost", "ice", "barrier", "ward", "absorb", "shield", "mage", "aura", "character", "loop"],
  size: [72, 88],
  origin: [36, 72],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (px)
  options: { palette: ICE, h: 28, seed: 5 },
};

const TILT = 0.28;
const RINGS = [-1.08, -0.38, 0.38, 1.08]; // the rings' latitudes (radians from the equator, up positive)
const PER = 7; // vertices a ring
const LIGHT = (() => {
  const v = [-0.5, 0.6, 0.62], n = Math.hypot(...v);
  return v.map((x) => x / n);
})();

/** The cage: every vertex's lat, lon and its crystal's irregularity, then the edges and the faces (index triples) between them. */
function cage(seed) {
  const R = rng(seed, 41), V = [];
  const at = new Map();
  const add = (key, lat, lon) => {
    at.set(key, V.length);
    V.push({ lat, lon, j: 0.9 + R.next() * 0.18 });
  };
  RINGS.forEach((lat, r) => {
    for (let i = 0; i < PER; i++) add(`${r}.${i}`, lat, ((i + (r % 2) * 0.5) / PER) * TAU + R.range(-0.08, 0.08));
  });
  add("top", Math.PI / 2, 0);
  add("bot", -Math.PI / 2, 0);
  const id = (r, i) => at.get(`${r}.${((i % PER) + PER) % PER}`);
  const E = [], F = [];
  for (let r = 0; r < RINGS.length; r++) for (let i = 0; i < PER; i++) E.push([id(r, i), id(r, i + 1)]);
  for (let r = 0; r + 1 < RINGS.length; r++)
    for (let i = 0; i < PER; i++) {
      if (r % 2 === 0) {
        // ring r at lon i, ring r+1 at i + 1/2
        E.push([id(r, i), id(r + 1, i)], [id(r, i), id(r + 1, i - 1)]);
        F.push([id(r, i), id(r, i + 1), id(r + 1, i)], [id(r + 1, i - 1), id(r + 1, i), id(r, i)]);
      } else {
        E.push([id(r, i), id(r + 1, i)], [id(r, i), id(r + 1, i + 1)]);
        F.push([id(r, i), id(r, i + 1), id(r + 1, i + 1)], [id(r + 1, i), id(r + 1, i + 1), id(r, i)]);
      }
    }
  for (let i = 0; i < PER; i++) {
    E.push([at.get("top"), id(RINGS.length - 1, i)], [at.get("bot"), id(0, i)]);
    F.push([at.get("top"), id(RINGS.length - 1, i), id(RINGS.length - 1, i + 1)], [at.get("bot"), id(0, i + 1), id(0, i)]);
  }
  return { V, E, F };
}

/** A filled triangle of translucent colour (the film on a facet), whole pixels. */
function tri(p, a, b, c, col, alpha) {
  if (alpha <= 0.01) return;
  const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]), y0 = Math.min(a[1], b[1], c[1]), y1 = Math.max(a[1], b[1], c[1]);
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(area) < 0.5) return;
  p.each(x0, y0, x1, y1, (x, y, sx, sy) => {
    const w0 = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area, w1 = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area, w2 = 1 - w0 - w1;
    if (w0 < 0 || w1 < 0 || w2 < 0) return;
    p.blendPx(sx, sy, col, alpha);
  });
}

/** A one-pixel line that blends (translucent), not dithered. */
function edge(p, x0, y0, x1, y1, c, a) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let s = 0; s <= n; s++) tdot(p, x0 + ((x1 - x0) * s) / n, y0 + ((y1 - y0) * s) / n, c, a);
}

export function create(o) {
  const mesh = cage(o.seed), n = mesh.V.length;
  let age = 0;

  /** The vertices at this age, projected: [x, y, depth, lit]. */
  function project(k, rx, ry, cy) {
    const phi = age * 0.42;
    return mesh.V.map((v) => {
      const lon = v.lon + phi, c = Math.cos(v.lat);
      const X = rx * k * c * Math.sin(lon) * v.j, Y = ry * k * Math.sin(v.lat) * v.j, Z = c * Math.cos(lon) * v.j;
      return [X, cy - (Y * Math.cos(TILT) - Z * ry * k * Math.sin(TILT)), Y * Math.sin(TILT) / (ry * k || 1) + Z * Math.cos(TILT), 0, [Math.sin(lon) * c, Math.sin(v.lat), Z]];
    });
  }

  function geom() {
    const h = o.h, rx = h * 0.56, ry = h * 0.7, cy = -h * 0.5 - 1;
    // the shell snaps out a touch too big at 0.15 s and settles by 0.5 s (the client's bones: nothing to full between 0.2 and 0.3 s)
    const k = age < 0.12 ? 0 : 0.35 + 0.65 * ease.outBack(seg(age, 0.12, 0.5), 2.2);
    return { h, rx, ry, cy, k, form: smooth(0.12, 0.45, age) };
  }

  function layer(p, C, back) {
    const g = geom(), { rx, ry, cy, k, form } = g;
    if (k <= 0.02) return;
    const P = project(k, rx, ry, cy);
    const sw = (age * 0.9) % 4;
    // the film: faint across a facet that faces us, brighter where the light falls on it
    mesh.F.forEach((f, fi) => {
      const [a, b, c] = f.map((i) => P[i]);
      const nrm = [(a[4][0] + b[4][0] + c[4][0]) / 3, (a[4][1] + b[4][1] + c[4][1]) / 3, (a[4][2] + b[4][2] + c[4][2]) / 3];
      const len = Math.hypot(...nrm) || 1, z = nrm[2] / len;
      if (z > 0 === back) return;
      const lit = Math.max(0, (nrm[0] * LIGHT[0] + nrm[1] * LIGHT[1] + nrm[2] * LIGHT[2]) / len);
      // a glint passing from one facet to the next round the dome
      const g1 = Math.max(0, 1 - Math.abs(((fi / mesh.F.length) * 4 - sw + 6) % 4 - 2) * 2.2);
      const base = back ? 0.03 : 0.04 + 0.08 * lit * lit;
      tri(p, a, b, c, g1 > 0.5 && !back ? C[6] : lit > 0.55 ? C[5] : C[4], (base + 0.2 * g1 * (back ? 0.4 : 1)) * form);
    });
    // the edges: pale where they face the light, deeper blue on the far side
    for (const [i, j] of mesh.E) {
      const a = P[i], b = P[j], z = (a[2] + b[2]) / 2;
      if (z > 0 === back) continue;
      const lit = Math.max(0, ((a[4][0] + b[4][0]) * LIGHT[0] + (a[4][1] + b[4][1]) * LIGHT[1] + (a[4][2] + b[4][2]) * LIGHT[2]) / 2);
      const c = back ? C[3] : lit > 0.5 ? C[7] : lit > 0.15 ? C[6] : C[5];
      edge(p, a[0], a[1], b[0], b[1], c, (back ? 0.22 : 0.3 + 0.3 * lit) * form);
    }
    // the rim, a pale one-pixel outline of the dome
    if (!back) {
      const m = Math.ceil(Math.max(rx, ry) * k * TAU * 1.2);
      for (let j = 0; j < m; j++) {
        const a = (j / m) * TAU, x = Math.cos(a) * rx * k * 1.02, y = cy + Math.sin(a) * ry * k * 1.02, lit = Math.cos(a + 2.36);
        tdot(p, x, y, lit > 0.2 ? C[7] : C[5], (0.45 + 0.35 * Math.max(0, lit)) * form);
      }
      p.glowRing(0, cy, (rx + ry) * 0.5 * k, 5, C[4], 0.28 * form);
    }
  }

  return {
    update(dt) {
      age += dt;
    },
    drawBack(p) {
      const C = fit(o.palette, 8), g = geom();
      if (g.k <= 0.02) return;
      p.glow(0, g.cy, g.rx * 1.5, C[3], 0.1 * g.form);
      layer(p, C, true);
      // the mist behind the body, sinking
      mist(p, C, g, true);
    },
    draw(p) {
      const C = fit(o.palette, 8), g = geom(), { h, rx, ry, cy, k, form } = g;
      // the flash it springs from, a white heart on the chest, and the ring of sparks closing on the feet (the client's precast base)
      if (age < 0.5) {
        const u = age / 0.5;
        if (age > 0.1) p.glow(0, cy, 20, C[5], 0.8 * Math.exp(-(age - 0.1) * 9));
        p.glow(0, cy, 10, WHITE, 0.6 * Math.exp(-Math.max(0, age - 0.12) * 14) * (age > 0.1 ? 1 : 0));
        const m = 12;
        for (let j = 0; j < m; j++) {
          const a = (j / m) * TAU + 0.3, d = 22 * (1 - ease.outCubic(u)) + 3;
          tdot(p, Math.cos(a) * d, -2 + Math.sin(a) * d * 0.3, u < 0.5 ? C[7] : C[5], 1 - u * 0.7);
          p.light(Math.cos(a) * d, -2 + Math.sin(a) * d * 0.3, C[5], 0.35 * (1 - u));
        }
        floorRing(p, 0, 0, 3 + 20 * (1 - ease.outCubic(u)), 0.3, u < 0.4 ? C[6] : C[5], 0.7 * (1 - u), false);
      }
      layer(p, C, false);
      mist(p, C, g, false);
      if (k > 0.5) {
        // snow glints winking on the dome, one or two at a time
        steady(age, D, 6, o.seed + 3, 0.5, (a, life, R) => {
          const q = a / life, s = Math.sin(q * Math.PI), th = R.range(0, TAU), rr = R.range(0.35, 0.95);
          twinkle(p, Math.cos(th) * rx * k * rr, cy + Math.sin(th) * ry * k * rr * 0.9, 1 + Math.round(s * 1.2), C, s * 0.85 * form);
        });
        // the dome's shine, a bright curl up on the left
        for (let a = 3.55; a < 4.1; a += 0.06) tdot(p, Math.cos(a) * rx * k * 0.84, cy + Math.sin(a) * ry * k * 0.84, a > 3.7 && a < 3.95 ? WHITE : C[6], 0.6 * form);
      }
      void h;
    },
  };

  /** The client's smoke: soft white-blue puffs born on a ring round the body, sinking down it as they swirl. */
  function mist(p, C, g, back) {
    if (g.k < 0.5) return;
    const { rx, ry, cy, form } = g;
    steady(age, D, 11, o.seed + 1, (r) => r.range(1.6, 2.0), (a, life, R) => {
      const q = a / life, th = R.range(0, TAU) + a * 0.9;
      const front = Math.cos(th) > 0;
      if (front === back) return;
      const x = Math.sin(th) * rx * 1.08, y = cy - ry * 0.95 + q * ry * 1.9 + Math.cos(th) * 1.5;
      const r = 1.6 + 2.4 * Math.sin(Math.min(1, q * 2.5) * Math.PI / 2) + q * 1.2;
      const al = Math.sin(q * Math.PI) ** 1.2 * 0.42 * form * (back ? 0.6 : 1);
      p.glow(x, y, r + 1.5, q < 0.5 ? C[4] : C[5], al * 0.9);
      tdot(p, x, y, q < 0.4 ? C[5] : C[6], Math.min(1, al * 3));
    });
  }
}
