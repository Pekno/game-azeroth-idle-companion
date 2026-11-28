import { fit, cycle, burst, seg, ease, smooth, hash, mix, hex, TAU, WHITE, clamp } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";

// Ice Block on its caster, read from the classic client's own aura model (spells/icebarrier_state.m2, held at the caster's base for
// the aura's 10 s, with a body tint #8a75ff, lavender, on the mage): a mesh, a rough boulder of ice, 152 facets, about 4 yd across
// and 3.4 yd high over the ground (it stands 0.9 yd sunk into it), skinned in an ice texture (ice3b_b: a pale blue mottle),
// tinted #85bbdd; round it, big soft glow-dust puffs (dust1, blue to white, 20 a second, 7 to 10 px) drifting up from it, and
// glints. The mage stands inside it, seen through it.
// Here the block is that mesh itself (its 100 vertices below, in 1/50 yd), turned a third of a turn and seen from a little above,
// each facet shaded by its normal: the far facets behind the body, darker, the near ones over it, translucent, so the body shows
// through, the silhouette and the creases lit; a sheen sweeps over it, glints wink on it, mist drifts up round its foot, a pale
// blue light tints the body. It forms in a flash (0 to 0.3 s) and holds for as long as it is asked for. The one-shot ice-shatter
// is its end: the director plays it from where the block stood.
// On purpose: it is drawn at 0.30 of the body's height a yard (the client's would fill the scene), so it is a head taller than the
// body and a third wider; and its facets are seen at a fixed angle: the client's mesh doesn't move.

const D = 2.4;

export const meta = {
  name: "Ice Block",
  desc: "Ice Block: the caster encased in a translucent boulder of ice (the client's own mesh), a sheen sweeping over it, the body seen through. Forms in a flash, then holds. Loops.",
  tags: ["classic", "frost", "ice", "ice block", "block", "aura", "immune", "character", "loop"],
  size: [96, 96],
  origin: [48, 80],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (px): the block's size follows it; seed
  options: { palette: null, h: 28, seed: 7 },
};

/** The client's ice, dark to bright: deep blue, ice blue, the mesh's #85bbdd, pale, white; the lavender of the body tint in the shade. */
export const ICE_BLOCK = ["#0e1640", "#27347e", "#4f5cc8", "#7388f0", "#85bbdd", "#b6dcf0", "#e0f2fb", "#ffffff"];
meta.options.palette = ICE_BLOCK;

/** icebarrier_state's mesh: vertices (x, y up, z, in 1/50 yd) then triangles (indices into the vertices). */
const V = [-62,2,90,-21,11,102,-47,34,91,-63,128,-2,-58,32,13,-54,114,43,-11,-35,39,-22,-37,53,-10,-2,58,11,-8,60,11,9,65,7,7,60,20,26,67,5,-6,71,11,16,73,-6,-47,64,-2,-44,54,7,-17,70,1,-41,44,10,26,66,-8,-12,69,32,-39,-80,32,-35,-57,38,11,-77,45,-8,-88,48,11,-89,57,32,-95,58,2,-82,55,20,-99,65,41,-96,52,33,-94,49,7,-73,55,-41,-61,51,-42,-72,62,-15,-77,46,-43,-83,43,-38,-53,87,-37,-71,48,-37,-62,64,28,-69,96,1,-62,87,21,-37,93,64,-41,79,75,-40,66,-38,-23,83,-37,-35,86,-8,-29,99,-37,-47,47,-38,-41,68,24,-51,91,60,-61,74,72,-59,-37,-41,-45,-47,-39,-73,-37,9,-66,-61,13,-39,-64,42,-49,-48,33,-61,-63,76,-50,-78,15,-68,-73,54,-60,-81,-41,-61,-70,-41,-47,-83,-8,-61,-58,-41,-33,-57,70,-68,-64,-3,-75,-66,-40,-73,-11,-40,93,-20,-39,47,-7,43,71,-22,49,99,-30,59,97,-33,48,101,-41,64,86,-19,70,81,-8,43,72,-21,49,99,-33,38,70,-43,-40,46,-39,-31,-85,34,-29,-71,36,-28,44,80,-28,-17,-64,-31,65,8,59,76,45,143,41,58,28,-62,-20,129,71,32,172,22,24,158,-28,-40,118,-53,-71,19,47,-94,-13,8,-16,-43,61,-65,-40,67,32,54,39,48,24,65,-52,-40,86,-38,-40,105];
const T = [0,1,2,3,4,5,6,7,8,6,8,9,10,11,12,9,8,11,9,11,10,13,9,10,13,10,14,15,16,17,18,6,9,16,18,9,16,9,17,17,9,13,12,11,19,12,14,10,20,14,19,20,13,14,12,19,14,8,19,11,8,20,19,21,22,23,24,25,26,24,23,25,21,23,24,27,24,28,27,28,29,26,25,30,23,30,25,24,26,28,26,29,28,26,30,29,31,29,30,31,27,29,32,33,34,35,21,24,33,35,24,33,24,34,34,24,27,36,27,31,36,34,27,34,36,32,23,31,30,22,31,23,22,36,31,37,38,39,37,39,40,41,40,42,41,42,43,44,45,46,47,37,40,45,47,40,45,40,46,46,40,41,48,41,49,48,46,41,46,48,44,50,40,39,40,50,42,50,43,42,49,43,51,49,41,43,50,51,43,39,51,50,39,49,51,38,49,39,38,48,49,52,53,54,52,54,55,56,57,58,55,54,57,55,57,56,59,55,56,59,56,60,61,62,63,64,52,55,62,64,55,62,55,63,63,55,59,58,57,65,58,60,56,66,60,65,66,59,60,58,65,60,54,65,57,54,66,65,53,66,54,53,67,66,68,69,70,1,71,72,1,70,71,68,70,1,2,1,73,2,73,74,72,71,75,76,75,77,1,72,73,72,74,73,72,75,74,78,74,75,78,2,74,70,78,75,69,78,70,69,79,78,80,81,82,81,83,82,80,82,84,85,84,82,86,83,87,88,84,85,86,88,85,89,86,90,89,88,86,89,5,88,89,3,5,90,91,3,80,87,81,81,87,83,90,87,91,86,87,90,89,90,3,5,84,88,80,91,87,3,91,4,5,4,92,80,84,93,5,92,84,93,84,92,93,92,4,80,93,4,80,4,91,7,20,8,7,94,20,94,13,20,94,17,13,17,94,15,0,79,95,79,0,2,79,2,78,83,86,96,85,96,86,85,97,96,96,97,83,85,82,97,82,83,97,67,59,66,67,63,59,63,67,61,95,98,0,99,68,1,98,99,1,98,1,0];

/** The block's yaw (a third of a turn), the camera's pitch, the light's direction (from upper left, in front). */
const YAW = 0.62, PITCH = 0.22, LIGHT = (() => { const l = [-0.5, 0.72, 0.48], n = Math.hypot(...l); return l.map((v) => v / n); })();
const VIEW = [0, Math.sin(PITCH), Math.cos(PITCH)];

/** The mesh's lowest point and its middle (units), for standing it on the floor. */
const MIN_Y = Math.min(...V.filter((_, i) => i % 3 === 1));
const MID = [0, 0, 0].map((_, k) => V.filter((_, i) => i % 3 === k).reduce((a, b) => a + b, 0) / (V.length / 3));
/** Its middle across, once turned by YAW (the bounding box's, so the body stands in the middle of it). */
const CENTRE_X = (() => {
  const xs = [];
  for (let i = 0; i < V.length; i += 3) xs.push((V[i] - MID[0]) * Math.cos(YAW) + (V[i + 2] - MID[2]) * Math.sin(YAW));
  return (Math.min(...xs) + Math.max(...xs)) / 2;
})();

/**
 * The block's facets for a body `h` px tall at scale `k` (1: whole), turned `yaw`: each { pts: [[x, y] × 3] (px, feet at the origin),
 * n: its outward normal (x, up, toward us), front: does it face us, lit: 0..1, cx, cy: its middle (px), out: [dx, dy] its way out from
 * the block's middle (unit) }.
 */
export function faces(h, k = 1, yaw = YAW) {
  const s = (h * 0.36 * 0.02) * k, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH);
  // a point (units) to [x px, y px (down), depth]
  const pt = (i) => {
    const X = V[i * 3] - MID[0], Y = V[i * 3 + 1], Z = V[i * 3 + 2] - MID[2];
    const x = X * cy + Z * sy - CENTRE_X, d = -X * sy + Z * cy;
    return [x * s, -((Y - MIN_Y) * cp - d * sp) * s + 2 * Math.min(1, k), d];
  };
  const out = [];
  for (let i = 0; i < T.length; i += 3) {
    const raw = [T[i], T[i + 1], T[i + 2]].map((v) => {
      const X = V[v * 3] - MID[0], Y = V[v * 3 + 1] - MID[1], Z = V[v * 3 + 2] - MID[2];
      return [X * cy + Z * sy, Y, -X * sy + Z * cy];
    });
    const a = raw[0], b = raw[1], c = raw[2];
    let n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    const l = Math.hypot(...n) || 1;
    n = n.map((v) => v / l);
    const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    // outward: away from the mesh's middle
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) n = n.map((v) => -v);
    const pts = [0, 1, 2].map((j) => pt(T[i + j]));
    const mx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3, my = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
    const ox = mx, oy = my - h * 0.5, ol = Math.hypot(ox, oy) || 1;
    out.push({ pts: pts.map(([x, y]) => [x, y]), n, front: n[0] * VIEW[0] + n[1] * VIEW[1] + n[2] * VIEW[2] > 0, lit: clamp(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]), cx: mx, cy: my, out: [ox / ol, oy / ol] });
  }
  return out;
}

/** Fill a triangle (local px) by shader fn(x, y) -> [color, alpha] or null. */
export function fillTri(p, pts, fn) {
  const [a, b, c] = pts;
  const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (Math.abs(d) < 1e-6) return;
  const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]), y0 = Math.min(a[1], b[1], c[1]), y1 = Math.max(a[1], b[1], c[1]);
  p.each(x0 - 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5, (x, y, sx, sy) => {
    const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
    if (l1 < -0.02 || l2 < -0.02 || 1 - l1 - l2 < -0.02) return;
    const r = fn(x, y, l1, l2);
    if (r) p.blendPx(sx, sy, r[0], r[1]);
  });
}

const rnd = (x, y, s) => hash(Math.floor(x), Math.floor(y), s) / 4294967296;

/** The block's edges: the silhouette (a near facet beside a far one) and the creases between near facets that turn sharply. */
function edges(F) {
  const by = new Map();
  F.forEach((f, fi) => {
    for (let j = 0; j < 3; j++) {
      const a = T[fi * 3 + j], b = T[fi * 3 + ((j + 1) % 3)], key = a < b ? a * 1000 + b : b * 1000 + a;
      (by.get(key) ?? by.set(key, []).get(key)).push([fi, f.pts[j], f.pts[(j + 1) % 3]]);
    }
  });
  const sil = [], crease = [];
  for (const list of by.values()) {
    if (list.length < 2) {
      if (F[list[0][0]].front) sil.push([list[0][1], list[0][2]]);
      continue;
    }
    const [A, B] = list, fa = F[A[0]], fb = F[B[0]];
    if (fa.front !== fb.front) sil.push([A[1], A[2]]);
    else if (fa.front && fa.n[0] * fb.n[0] + fa.n[1] * fb.n[1] + fa.n[2] * fb.n[2] < 0.8) crease.push([A[1], A[2], Math.max(fa.lit, fb.lit)]);
  }
  return { sil, crease };
}
const EDGES = new Map();
const edgesOf = (h) => {
  const key = Math.round(h);
  if (!EDGES.has(key)) {
    const F = faces(key);
    EDGES.set(key, { F, ...edges(F) });
  }
  return EDGES.get(key);
};

export function create(o) {
  const C = fit(o.palette, 8), h = o.h, S = o.seed;
  const LAV = hex("#8a75ff"), PERI = hex("#b6c8ff");
  let t = 0;
  // how whole it is: it snaps out a touch too big in 0.3 s and settles
  const grow = () => 0.35 + 0.65 * ease.outBack(seg(t, 0, 0.3), 2.2);
  const alive = () => smooth(0, 0.12, t);
  const flash = () => 1 - seg(t, 0.02, 0.2);
  // where the sheen is on the block (its x position in body widths), sweeping every period
  const sheenAt = () => -1.2 + 2.4 * (((t - 0.3) / D) % 1);

  const facets = (p, back) => {
    const K = grow(), A = alive();
    if (A <= 0.01) return;
    const F = K === 1 ? edgesOf(h).F : faces(h, K);
    const sh = sheenAt(), W = h * 0.6;
    for (const f of F) {
      if (f.front === back) continue;
      const { pts, lit } = f;
      fillTri(p, pts, (x, y) => {
        const m = rnd(x * 0.5, y * 0.5, S), mm = rnd(x, y, S + 1);
        if (back) {
          // the far inner walls seen through the ice: dark blue, a little mottle
          const c = lit > 0.5 ? C[2] : m > 0.7 ? C[3] : C[1];
          return [c, (0.28 + 0.1 * m) * A];
        }
        // the near facets: translucent ice, lit on the upper left, mottled pale, a lavender cast in the shade
        const v = lit * 0.85 + (m - 0.5) * 0.22;
        let c = v > 0.78 ? C[6] : v > 0.58 ? C[5] : v > 0.36 ? C[4] : v > 0.18 ? C[3] : mix(C[3], LAV, 0.5);
        if (mm > 0.97) c = C[6];
        let a = 0.08 + 0.2 * lit + (m - 0.5) * 0.08;
        // the sheen: a pale diagonal band sweeping across
        const d = (x * 0.7 - (y + h * 0.5) * 0.5) / W - sh;
        if (Math.abs(d) < 0.14) {
          const g = 1 - Math.abs(d) / 0.14;
          c = mix(c, WHITE, 0.55 * g);
          a += 0.2 * g;
        }
        return [c, a * A];
      });
    }
    return F;
  };

  const lines = (p) => {
    const A = alive();
    if (A <= 0.01) return;
    const K = grow(), E = K === 1 ? edgesOf(h) : (() => { const F = faces(h, K); return { F, ...edges(F) }; })();
    for (const [a, b] of E.sil) p.line(a[0], a[1], b[0], b[1], C[6], A);
    for (const [a, b, lit] of E.crease) p.line(a[0], a[1], b[0], b[1], lit > 0.55 ? C[6] : C[5], (0.3 + 0.35 * lit) * A);
  };

  const glints = (p) => {
    const A = alive();
    if (A <= 0.3) return;
    const F = edgesOf(h).F.filter((f) => f.front && f.lit > 0.55);
    cycle(t, D, 5, S + 3, 0.5, (age, life, R) => {
      const f = F[Math.floor(R.next() * F.length)];
      if (!f) return;
      const q = age / life, k = Math.sin(q * Math.PI);
      twinkle(p, f.cx + R.range(-1.5, 1.5), f.cy + R.range(-1.5, 1.5), 1 + Math.round(k * 1.6), C, k * A);
    });
  };

  // the mist the client's dust puffs make: soft blue-white glows drifting up round the foot of the block
  const mist = (p, back) => {
    const A = alive();
    cycle(t, D, 9, S + 1, 1.6, (age, life, R) => {
      const g = R.range(0, TAU), near = Math.sin(g) > 0;
      if (near === back) return;
      const q = age / life, r = h * R.range(0.28, 0.5);
      const x = Math.cos(g) * r, y = -2 + Math.sin(g) * r * 0.32 - q * R.range(8, 18);
      const a = Math.sin(q * Math.PI) * 0.5 * A;
      p.glow(x, y, 3.5 + 3 * q, C[5], a * 0.7);
      tdot(p, x, y, C[5], Math.min(1, a * 0.9));
    });
  };

  // the flash it forms in: a white heart behind a pop of frost motes thrown out of it
  const pop = (p) => {
    const f = flash();
    if (t > 0.45) return;
    if (f > 0) {
      p.glow(0, -h * 0.55, h * 0.95, WHITE, 0.55 * f);
      p.glow(0, -h * 0.55, h * 0.6, C[5], 0.7 * f);
    }
    burst(16, S + 4, (R, i) => {
      const u = t - R.range(0, 0.06), life = R.range(0.3, 0.45);
      if (u < 0 || u > life) return;
      const q = u / life, g = (i / 16) * TAU + R.range(-0.3, 0.3), sp = R.range(26, 46) * (h / 28);
      const d = sp * ease.outCubic(q) * 0.7;
      tdot(p, Math.cos(g) * d, -h * 0.5 + Math.sin(g) * d * 0.85, q < 0.4 ? WHITE : C[5], 1 - q);
    });
  };

  return {
    update(dt) {
      t += dt;
    },
    drawBack(p) {
      const A = alive();
      // a cold pool of light on the floor under it, and behind
      p.glow(0, -h * 0.45, h * 0.85, C[3], 0.22 * A);
      p.glow(0, -1, h * 0.7, C[4], 0.2 * A);
      mist(p, true);
      facets(p, true);
    },
    draw(p) {
      const A = alive();
      facets(p, false);
      lines(p);
      mist(p, false);
      // the body's chill: a lavender-blue light over it (the client's #8a75ff tint)
      p.glow(0, -h * 0.5, h * 0.5, LAV, 0.16 * A);
      p.glow(0, -h * 0.5, h * 0.35, PERI, 0.1 * A);
      glints(p);
      pop(p);
    },
  };
}
