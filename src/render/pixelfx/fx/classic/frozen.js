import { fit, cycle, burst, seg, ease, smooth, hash, mix, hex, TAU, WHITE, clamp } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { fillTri } from "./ice-block.js";

// A body rooted by frost (Frost Nova, Chains of Ice, Frostbite, a monster's Frost Nova), read from the classic client's own state model
// (spells/frost_nova_state.m2, held at the target's origin for the root's 8 s, with ice_precast_uber_head.m2 on the head and a body
// tint #6666ff): a crown of low ice lumps round the feet (a mesh, 272 facets, 1.4 yd across, 0.7 yd high at most, in the ice texture
// tinted #85bbdd, with a white shockwave plane at its foot), star glints winking on the lumps in bursts, a soft mist breathing up
// off them, and a cold blue cast on the body.
// Here the lumps are that mesh itself (its 156 vertices below, in 1/50 yd), the near lumps over the shins, the far ones behind
// the body, each facet shaded by its normal; star glints wink on them, frost mist rises and a pale blue light tints the legs. The
// lumps push up out of the floor in 0.3 s and hold for as long as the root lasts. It is a hair taller than the client's, so it reads
// round a 28 px body.

const D = 2;

export const meta = {
  name: "Frozen, lasting",
  desc: "A body rooted by frost: low faceted ice lumps pushed up round its feet (the client's own mesh), glints, frost mist, a cold light on the legs. Loops.",
  tags: ["classic", "frost", "ice", "root", "frozen", "frost nova", "chains of ice", "frostbite", "debuff", "character", "loop"],
  size: [64, 64],
  origin: [32, 48],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (px): the crown's size follows it; seed
  options: { palette: null, h: 28, seed: 4 },
};

/** The client's frost, dark to bright: night blue, deep blue, the body tint's #6666ff, ice blue (#85bbdd), pale, white. */
export const FROZEN = ["#0c1440", "#1b2e86", "#4452d6", "#6f8cf0", "#85bbdd", "#b6dcf0", "#e0f2fb", "#ffffff"];
meta.options.palette = FROZEN;

/** frost_nova_state's ice mesh: vertices (x, y up, z, in 1/50 yd) then triangles (indices into the vertices). */
const V = [-7,0,7,7,0,7,-7,0,-7,7,0,-7,-3,31,36,-12,29,29,-12,11,32,14,-5,9,-5,-1,10,-4,7,16,9,21,18,-3,36,32,-2,37,23,8,34,26,-9,21,21,16,-5,-7,15,-5,-10,19,-5,-14,16,-5,-13,22,-5,-11,21,4,-14,19,13,-14,15,1,-11,19,4,-13,20,1,-15,21,12,-13,16,15,-11,18,16,-13,19,12,-9,20,2,-9,17,10,-8,21,10,-10,22,0,-10,20,-3,-8,2,-5,-27,9,-4,-28,17,-4,-18,17,-4,-25,11,-4,-12,17,2,-14,18,8,-19,11,0,-29,15,7,-13,11,9,-25,15,10,-20,6,7,-19,7,0,-17,4,6,-24,10,6,-15,9,-1,-13,4,-3,-16,-29,12,-18,-28,2,-20,-30,1,-18,-21,-6,-24,-20,-6,-19,-27,-5,-13,-22,-5,-14,-31,-5,-17,-30,5,-13,-26,15,-12,-20,1,-17,-26,5,-13,-28,1,-11,-30,14,-14,-22,17,-18,-25,19,-14,-27,13,-21,-23,12,-22,-22,-4,-30,-3,-5,-42,8,-5,-35,-17,-4,-41,-15,-4,-16,-25,11,-24,-6,5,-44,-22,26,-32,-21,10,-30,-27,5,-29,-20,23,-22,-8,28,-37,-4,23,-24,-17,31,-33,3,21,-32,-7,7,-23,-12,21,-21,-11,4,-18,-2,-1,-19,-9,-6,21,-13,-6,24,-21,-5,18,-19,-5,23,-18,-5,13,-22,5,16,-21,15,19,-15,1,24,-21,5,19,-23,1,18,-20,14,15,-16,17,22,-19,19,20,-13,13,16,-15,2,16,-11,12,20,-17,12,15,-17,1,14,-13,-3,14,-14,-4,12,-26,-4,15,-41,-3,-3,-39,-3,10,-30,-3,-13,-41,12,-9,-42,26,-1,-31,6,15,-36,24,-10,-30,29,8,-37,31,1,-21,24,-2,-24,7,-4,-18,22,8,-28,22,-8,-27,5,-11,-18,0,-6,11,12,6,12,2,3,9,1,6,18,-6,-7,23,-6,-1,17,-5,12,24,-5,8,9,-5,9,14,5,14,19,15,12,25,1,1,12,14,11,21,17,3,19,19,9,13,13,1,17,12,-3,14,5,26,15,-5,21,7,-4,33,-5,-4,33,-14,-4,21,-11,4,18,-4,10,32,-8,5,37,17,2,-18,20,0,-16,-29,-3,-22,-40,11,-2,-45,6,-5,10,-3,0,17,5,11,17,1,15];
const T = [4,5,6,7,8,9,7,9,10,11,12,5,13,10,12,5,12,14,15,16,17,16,18,17,15,17,19,20,19,17,21,18,22,18,21,23,20,23,21,17,18,24,20,17,24,23,24,18,20,24,23,25,19,20,21,25,20,21,22,26,27,26,28,15,29,30,27,21,26,27,25,21,27,31,25,26,30,28,27,28,31,31,29,32,15,19,33,15,33,29,31,19,25,31,32,19,33,19,32,33,32,29,28,29,31,28,30,29,15,30,22,26,22,30,16,22,18,15,22,16,34,35,36,35,37,36,34,36,38,39,38,36,40,37,41,42,38,39,40,42,39,40,41,43,44,43,45,34,46,47,44,40,43,44,42,40,44,48,42,43,47,45,44,45,48,48,46,49,34,38,50,34,50,46,48,38,42,48,49,38,50,38,49,50,49,46,45,46,48,45,47,46,34,47,41,51,52,53,54,55,56,55,57,56,54,56,58,59,58,56,60,57,61,57,60,62,59,62,60,56,57,63,59,56,63,62,63,57,59,63,62,64,58,59,60,64,59,60,61,65,66,65,67,54,52,68,66,60,65,66,64,60,66,51,64,65,68,67,66,67,51,65,61,68,55,61,57,54,61,55,69,70,71,69,72,70,73,69,71,69,73,74,75,72,76,77,76,72,76,77,74,78,72,69,78,69,74,77,78,74,72,78,77,74,73,79,74,79,76,80,75,76,81,80,82,83,84,71,80,76,82,76,79,82,79,85,82,81,83,80,85,81,82,86,84,85,87,73,71,84,87,71,79,73,85,73,86,85,86,73,87,84,86,87,85,84,81,84,83,81,75,83,71,83,75,80,70,75,71,72,75,70,88,89,90,89,91,90,88,90,92,93,92,90,94,91,95,91,94,96,93,96,94,90,91,97,93,90,97,96,97,91,93,97,96,98,92,93,94,98,93,94,95,99,100,99,101,88,102,103,100,94,99,100,98,94,100,104,98,99,103,101,100,101,104,104,102,105,88,92,106,88,106,102,104,92,98,104,105,92,106,92,105,106,105,102,101,102,104,101,103,102,88,103,95,99,95,103,89,95,91,88,95,89,107,108,109,108,110,109,107,109,111,112,111,109,113,110,114,115,111,112,113,115,112,113,114,116,117,116,118,107,119,120,117,113,116,117,115,113,117,121,115,116,120,118,117,118,121,121,119,122,107,111,123,107,123,119,121,111,115,121,122,111,123,111,122,123,122,119,118,119,121,118,120,119,107,120,114,124,125,126,127,128,129,128,130,129,127,129,131,132,131,129,133,130,134,135,131,132,133,135,132,133,134,136,137,136,138,127,125,139,137,133,136,137,135,133,137,124,135,136,139,138,137,138,124,136,134,139,128,134,130,127,134,128,13,140,10,141,140,142,7,140,141,7,141,143,141,142,143,14,144,5,12,10,14,7,10,140,14,10,9,14,9,145,14,145,144,8,144,145,8,145,9,7,144,8,7,143,144,6,144,143,11,4,13,11,13,12,4,140,13,4,142,140,142,4,146,6,146,4,143,142,147,6,143,147,146,147,142,6,147,146,5,144,6,11,5,4,43,41,47,35,41,37,34,41,35,116,114,120,108,114,110,107,114,108,37,40,148,39,148,40,36,37,149,39,36,149,148,149,37,39,149,148,54,58,150,54,150,52,51,58,64,67,52,51,54,68,61,67,68,52,150,53,52,150,58,53,51,53,58,110,113,151,112,151,113,109,110,152,112,109,152,151,152,110,112,152,151,127,131,153,127,153,125,124,131,135,138,125,124,127,139,134,138,139,125,153,126,125,153,131,126,124,126,131,130,133,154,132,154,133,132,155,154,154,155,130,132,129,155,129,130,155];

const PITCH = 0.28, LIGHT = (() => { const l = [-0.5, 0.75, 0.45], n = Math.hypot(...l); return l.map((v) => v / n); })();
const VIEW = [0, Math.sin(PITCH), Math.cos(PITCH)];
/** The mesh's middle across and in depth (its bounding box's), and its lowest point. */
const bounds = (k) => { const a = V.filter((_, i) => i % 3 === k); return [Math.min(...a), Math.max(...a)]; };
const CX = (bounds(0)[0] + bounds(0)[1]) / 2, CZ = (bounds(2)[0] + bounds(2)[1]) / 2, MIN_Y = bounds(1)[0];

const rnd = (x, y, s) => hash(Math.floor(x), Math.floor(y), s) / 4294967296;
const FACES = new Map();

/** The lumps' facets for a body `h` px tall, `up` of the way risen (0..1): { pts, lit, back, cx, cy } for each facet that faces us. */
function facets(h, up) {
  const key = Math.round(h * 4) + ":" + Math.round(up * 20);
  if (FACES.has(key)) return FACES.get(key);
  const s = h * 0.0105, cp = Math.cos(PITCH), sp = Math.sin(PITCH), out = [];
  const pt = (i) => {
    const X = V[i * 3] - CX, Y = (V[i * 3 + 1] - MIN_Y) * up, Z = V[i * 3 + 2] - CZ;
    return [X * s, -(Y * cp - Z * sp) * s + 1, Z];
  };
  for (let i = 0; i < T.length; i += 3) {
    const P = [0, 1, 2].map((j) => {
      const v = T[i + j];
      return [V[v * 3] - CX, V[v * 3 + 1] - MIN_Y, V[v * 3 + 2] - CZ];
    });
    const [a, b, c] = P;
    let n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    const l = Math.hypot(...n) || 1;
    n = n.map((v) => v / l);
    // outward: away from the ring's axis and up (a lump's top faces up, its sides face out)
    const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    if (n[0] * m[0] + n[2] * m[2] + n[1] * (m[1] - 8) < 0) n = n.map((v) => -v);
    if (n[0] * VIEW[0] + n[1] * VIEW[1] + n[2] * VIEW[2] <= 0) continue;
    const pts = [0, 1, 2].map((j) => pt(T[i + j]));
    out.push({ pts: pts.map(([x, y]) => [x, y]), lit: clamp(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]), back: m[2] < 0, cx: (pts[0][0] + pts[1][0] + pts[2][0]) / 3, cy: (pts[0][1] + pts[1][1] + pts[2][1]) / 3, top: m[1] });
  }
  if (FACES.size > 60) FACES.clear();
  FACES.set(key, out);
  return out;
}

export function create(o) {
  const C = fit(o.palette, 8), h = o.h, S = o.seed;
  const TINT = hex("#6666ff");
  let t = 0;
  // the lumps push up out of the floor, a touch too far, and settle
  const rise = () => ease.outBack(seg(t, 0, 0.3), 1.8);
  const alive = () => smooth(0, 0.1, t);

  const lumps = (p, back) => {
    const up = Math.max(0.05, rise()), A = alive();
    if (A <= 0.01) return;
    for (const f of facets(h, up)) {
      if (f.back !== back) continue;
      fillTri(p, f.pts, (x, y) => {
        const m = rnd(x, y, S);
        const v = f.lit * 1.15 + (m - 0.5) * 0.12 + (f.top > 22 ? 0.1 : 0) - (f.top < 8 ? 0.25 : 0);
        const c = v > 0.85 ? C[6] : v > 0.62 ? C[5] : v > 0.42 ? C[4] : v > 0.22 ? C[3] : v > 0.08 ? C[2] : C[1];
        return [back ? mix(c, C[1], 0.45) : c, (back ? 0.7 : 0.62) * A];
      });
    }
    // a pale rim where a lump meets the floor, and its top edge: a dotted line along the lit tops
    if (!back) {
      const r = h * 0.3;
      for (let i = 0; i < 28; i++) {
        const g = (i / 28) * TAU;
        if (Math.sin(g) < 0) continue;
        tdot(p, Math.cos(g) * r * 1.05, 1 + Math.sin(g) * r * 0.28, C[5], 0.3 * A);
      }
    }
  };

  const mist = (p, back) => {
    const A = alive();
    cycle(t, D, 6, S + 1, 1.5, (age, life, R) => {
      const g = R.range(0, TAU);
      if ((Math.sin(g) > 0) === back) return;
      const q = age / life, r = h * R.range(0.12, 0.34);
      const x = Math.cos(g) * r, y = Math.sin(g) * r * 0.3 - q * R.range(5, 12);
      const a = Math.sin(q * Math.PI) * 0.45 * A;
      p.glow(x, y, 2.5 + 2.5 * q, C[5], a * 0.7);
      tdot(p, x, y, C[5], Math.min(1, a * 0.9));
    });
  };

  // star glints winking on the lumps, in bursts (the client's star4 flickers, 0.1 s on, then off)
  const glints = (p) => {
    const A = alive();
    if (A < 0.3) return;
    const F = facets(h, 1).filter((f) => f.lit > 0.4 && f.top > 10 && !f.back);
    if (!F.length) return;
    cycle(t, D, 5, S + 3, 0.35, (age, life, R) => {
      const f = F[Math.floor(R.next() * F.length)], q = age / life, k = Math.sin(q * Math.PI);
      twinkle(p, f.cx, f.cy, 1 + Math.round(k * 1.3), C, k * A);
    });
  };

  return {
    update(dt) {
      t += dt;
    },
    drawBack(p) {
      const A = alive();
      p.glow(0, -1, h * 0.55, C[3], 0.2 * A);
      mist(p, true);
      lumps(p, true);
    },
    draw(p) {
      const A = alive();
      lumps(p, false);
      mist(p, false);
      // the cold on the legs: the client's #6666ff body tint, as light
      p.glow(0, -h * 0.3, h * 0.45, TINT, 0.2 * A);
      glints(p);
      // the push up out of the floor: a small spray of frost, white at first
      if (t < 0.5) {
        burst(12, S + 4, (R, i) => {
          const u = t - R.range(0, 0.06), life = R.range(0.3, 0.45);
          if (u < 0 || u > life) return;
          const q = u / life, g = (i / 12) * TAU + R.range(-0.3, 0.3), d = h * R.range(0.2, 0.5) * ease.outCubic(q);
          tdot(p, Math.cos(g) * d, -2 + Math.sin(g) * d * 0.4 - 8 * q * (1 - q) * 4, q < 0.4 ? WHITE : C[5], 1 - q);
        });
      }
    },
  };
}
