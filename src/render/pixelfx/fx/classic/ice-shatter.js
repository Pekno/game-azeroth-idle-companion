import { fit, burst, seg, ease, smooth, hash, mix, TAU, WHITE, rng } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { faces, fillTri, ICE_BLOCK } from "./ice-block.js";

// The end of Ice Block: the block bursts into its own facets. The client's aura just ends (its bones fold, 1 s of Decay, the mist
// stops); here the block's 152 facets (ice-block's mesh) are thrown out from its middle, spinning, fall to the floor, rest a moment
// and melt, in a flash of white and a puff of frost, with a few glints. It starts where ice-block stands, whole.

const D = 1.5;

export const meta = {
  name: "Ice Block, shattering",
  desc: "The end of Ice Block: the boulder bursts into its facets, thrown out spinning, falling and melting, in a flash and a puff of frost.",
  tags: ["classic", "frost", "ice", "ice block", "shatter", "break", "end", "character", "one-shot"],
  size: [128, 108],
  origin: [64, 80],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  options: { palette: ICE_BLOCK, h: 28, seed: 7 },
};

const GRAVITY = 220;
const rnd = (x, y, s) => hash(Math.floor(x), Math.floor(y), s) / 4294967296;

/** Where facet `i` is at t, and how it is turned: [dx, dy, angle, scale, alpha], or null when it has melted. */
function piece(f, i, t, k, S) {
  const R = rng(S, i, 5);
  const sp = R.range(14, 38) * k, kick = R.range(8, 30) * k, spin = R.range(-7, 7);
  const u = Math.max(0, t - R.range(0, 0.05));
  // out from the middle, up a little, then down under gravity to the floor (y = 0 at the feet, a few px under for the perspective)
  const floor = R.range(-1, 2) - f.cy;
  let dx = f.out[0] * sp * u * (1 - 0.35 * seg(u, 0, 0.9)), dy = f.out[1] * sp * u - kick * u + 0.5 * GRAVITY * k * u * u;
  let rest = false;
  if (dy > floor) {
    dy = floor;
    rest = true;
  }
  const melt = seg(t, 0.55 + R.range(0, 0.35), D - 0.05);
  if (melt >= 1) return null;
  return [dx, dy, rest ? spin * 0.2 : spin * u, 1 - 0.55 * melt, 1 - ease.inQuad(melt), rest];
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, S = o.seed, k = h / 28;
  const F = faces(h, 1);
  const LAV = mix(C[3], C[2], 0.4);
  // the flash, the white heart the block bursts from
  const flash = 1 - seg(t, 0, 0.22);
  if (flash > 0) {
    p.glow(0, -h * 0.55, h * 0.95, WHITE, 0.5 * flash);
    p.glow(0, -h * 0.55, h * 0.6, C[5], 0.55 * flash);
  }
  // the cold light lingers where it stood
  p.glow(0, -h * 0.3, h * 0.7, C[4], 0.14 * (1 - smooth(0.3, 1.1, t)));
  F.forEach((f, i) => {
    const r = piece(f, i, t, k, S + 1);
    if (!r) return;
    const [dx, dy, ang, sc, a, rest] = r;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const pts = f.pts.map(([x, y]) => {
      const rx = (x - f.cx) * sc, ry = (y - f.cy) * sc;
      return [f.cx + dx + rx * ca - ry * sa, f.cy + dy + rx * sa + ry * ca];
    });
    // the facet's turn changes which side it shows: its light swings as it tumbles
    const lit = Math.max(0, Math.min(1, f.lit + 0.3 * Math.sin(ang * 1.7 + i)));
    fillTri(p, pts, (x, y) => {
      const m = rnd(x * 0.5, y * 0.5, S);
      if (!f.front) return [lit > 0.5 ? C[3] : C[2], 0.55 * a];
      const v = lit * 0.85 + (m - 0.5) * 0.2;
      const c = v > 0.7 ? C[6] : v > 0.5 ? C[5] : v > 0.3 ? C[4] : mix(C[3], LAV, 0.5);
      return [c, (rest ? 0.5 : 0.6) * a];
    });
    // a pale edge, so each shard reads as a shard
    if (a > 0.55 && lit > 0.45)
      for (let e = 0; e < 3; e++) {
        const A = pts[e], B = pts[(e + 1) % 3];
        p.line(A[0], A[1], B[0], B[1], C[6], 1);
      }
  });
  // frost motes thrown out and settling, and the mist that rises off the floor
  burst(26, S + 2, (R, i) => {
    const t0 = R.range(0, 0.12), life = R.range(0.5, 0.9), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, g = R.range(0, TAU), sp = R.range(20, 50) * k;
    const x = Math.cos(g) * sp * ease.outCubic(q) * 0.8, y = Math.min(2, -h * 0.5 + Math.sin(g) * sp * ease.outCubic(q) * 0.6 + 60 * u * u * k);
    tdot(p, x, y, q < 0.3 ? WHITE : q < 0.6 ? C[6] : C[5], 1 - q * q);
    if (i % 4 === 0) twinkle(p, x, y, 1 + Math.round((1 - q) * 1.2), C, 1 - q);
  });
  burst(8, S + 3, (R) => {
    const t0 = R.range(0.05, 0.4), life = R.range(0.7, 1.1), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, x = R.range(-1, 1) * h * 0.6, y = -2 - q * R.range(6, 14);
    const a = Math.sin(q * Math.PI) * 0.4;
    p.glow(x, y, 3.5 + 3 * q, C[5], a * 0.7);
    tdot(p, x, y, C[5], Math.min(1, a * 0.9));
  });
}
