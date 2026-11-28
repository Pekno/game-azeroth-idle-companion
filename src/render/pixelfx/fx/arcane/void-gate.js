// Void gate: a doorway filled wall to wall with a whirling green void. Smoky fibres wind down a log spiral into a black eye, hard
// ramp steps with their edges dithered; energy crawls along the stone's edge, motes are pulled in along the arms, and the light
// spills out over the jambs and the steps. It fills any outline (`shape`), so the swirl fits an opening in a painted backdrop.
import { fit, cycle, tileFbm, tileNoise, clamp, smooth, ease, mix, TAU, WHITE } from "../../core/index.js";
import { tone } from "./_lib.js";

const D = 6;
// Whole numbers, or the loop shows a seam: the fine fibres' turns per loop (the smoke under them turns once) and the rings drawn into the eye.
// The arms wind one way going in and turn the other: that reads as being drawn inward, and the motes spin the same way.
const TURNS = 2, RINGS = 3;

export const meta = {
  name: "Void gate",
  desc: "A doorway filled with a whirling green void: smoky fibres wind into a black eye, energy crawls along the stone, motes are pulled in and light spills over the jambs.",
  tags: ["arcane", "portal", "gateway", "doorway", "void", "vortex", "swirl", "fel", "loop"],
  size: [144, 136],
  origin: [72, 112],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  options: {
    palette: ["#020a05", "#05200d", "#0a3d16", "#126a22", "#27a42e", "#5cdc42", "#aef97c", "#edffd2"],
    // the opening: a rectangle standing on the origin (px)...
    width: 56,
    height: 76,
    // ...or an outline of your own, [[x, y], ...] around the origin (an opening cut out of a picture)
    shape: null,
    // how far the light repaints the stone round the opening (px; 0: only the additive glow)
    spill: 14,
    seed: 3,
  },
};

const pointIn = (poly, x, y) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j];
    if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) inside = !inside;
  }
  return inside;
};

const toEdge = (poly, x, y) => {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i], dx = bx - ax, dy = by - ay;
    const u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)), ex = ax + dx * u - x, ey = ay + dy * u - y;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best);
};

/** What never changes per pixel, so a frame only reads it: the outline's signed distance and the swirl's polar coordinates. */
function build(o) {
  const hw = o.width / 2, poly = o.shape ?? [[-hw, -o.height], [hw, -o.height], [hw, 0], [-hw, 0]];
  const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]), S = o.spill;
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, a = (maxX - minX) / 2, b = (maxY - minY) / 2;
  const x0 = Math.floor(minX - S), y0 = Math.floor(minY - S), w = Math.ceil(maxX + S) - x0, h = Math.ceil(maxY + S) - y0;
  const edge = new Float32Array(w * h), r = new Float32Array(w * h), th = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = x0 + i + 0.5, y = y0 + j + 0.5, d = toEdge(poly, x, y), k = i + j * w;
      edge[k] = pointIn(poly, x, y) ? d : -d;
      r[k] = Math.hypot((x - cx) / a, (y - cy) / b);
      th[k] = Math.atan2((y - cy) / b, (x - cx) / a);
    }
  // points round the outline, for the crawling light
  const rim = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i], L = Math.hypot(bx - ax, by - ay);
    for (let d = 0; d < L; d += 5) rim.push([ax + ((bx - ax) * d) / L, ay + ((by - ay) * d) / L]);
  }
  return { poly, cx, cy, a, b, x0, y0, w, h, edge, r, th, rim, minY, maxY };
}

const fields = new WeakMap();
const fieldOf = (o) => {
  let f = fields.get(o);
  if (!f) fields.set(o, (f = build(o)));
  return f;
};

export function draw(p, t, o) {
  const F = fieldOf(o), C = fit(o.palette, 8), ph = t / D, S = o.seed, SP = o.spill;
  const breath = 0.5 + 0.5 * Math.sin(ph * TAU * 2);
  const inside = (x, y) => {
    const i = Math.floor(x) - F.x0, j = Math.floor(y) - F.y0;
    return i >= 0 && j >= 0 && i < F.w && j < F.h && F.edge[i + j * F.w] > 0;
  };

  p.shade(F.x0, F.y0, F.x0 + F.w, F.y0 + F.h, (x, y, out) => {
    const k = Math.floor(x) - F.x0 + (Math.floor(y) - F.y0) * F.w, e = F.edge[k];
    // the stone round the opening, washed green as the light falls on it
    if (e <= 0) {
      if (SP > 0 && -e < SP) {
        const u = 1 + e / SP, flick = 0.8 + 0.2 * tileNoise(((F.th[k] / TAU) + 0.5) * 12 + ph * 12, ph * 6, 12, 6, S + 7);
        p.blend(x, y, u > 0.7 ? C[4] : u > 0.35 ? C[3] : C[2], Math.pow(u, 1.2) * (0.74 + 0.08 * breath) * flick);
      }
      return;
    }
    const r = F.r[k], th = F.th[k], z = -Math.log(Math.max(r, 0.015));
    // smoke wound onto a log spiral, scrolled down it: a tunnel in polar coordinates, whose noise repeats round the angle and in time
    const a = th / TAU;
    const n1 = tileFbm((a - ph) * 6 + z * 2.2, z * 1.1 - ph * RINGS, 6, RINGS, S, 3);
    const n2 = tileFbm((a - ph * TURNS) * 8 + z * 4.6, z * 2 - ph * RINGS * 2, 8, RINGS * 2, S + 31, 2);
    // ridges: the fibres, thin bright lines where the noise crosses its middle
    const f1 = Math.pow(1 - Math.abs(n1) * 2.4, 3), f2 = Math.pow(Math.max(0, 1 - Math.abs(n2) * 3), 4);
    const lit = smooth(0.1, 0.92, Math.min(r, 1));
    let I = 0.06 + 0.2 * lit + 0.46 * Math.max(0, f1) * (0.2 + lit) + 0.36 * f2 * (0.12 + lit) + 0.2 * n1 * lit;
    // the eye falls away into black, the light gathers against the stone
    I *= smooth(0.03, 0.4, r);
    I += 0.3 * Math.exp(-e / 3) * (0.75 + 0.25 * breath);
    // a broken line of energy on the stone's edge, crawling round it
    if (e < 1.2) I = Math.max(I, 0.42 + 0.46 * Math.max(0, tileNoise((a - ph) * 18, ph * 6, 18, 6, S + 13) + 0.45 * Math.sin((a * 5 - ph * 4) * TAU)));
    out.c = tone(C, clamp(I), x, y, 0, 0.72);
    if (I > 0.7) (out.l = C[5]), (out.k = 0.06 + 0.22 * clamp((I - 0.7) * 3));
  });

  // motes drawn in along the arms, spinning faster as they fall, each with a short tail along its path
  cycle(t, D, 34, S * 7 + 1, (g) => g.range(1.1, 2.1), (age, life, r) => {
    const a0 = r.range(0, TAU), r0 = r.range(0.75, 1.25), spin = r.range(2.6, 3.8), big = r.chance(0.2), hue = r.next();
    const pos = (q) => {
      const rho = r0 * (1 - ease.inQuad(q) * 0.94), an = a0 + spin * Math.log(1 / Math.max(0.05, rho));
      return [F.cx + Math.cos(an) * rho * F.a, F.cy + Math.sin(an) * rho * F.b, rho];
    };
    const q = age / life, [x, y, rho] = pos(q), a = Math.min(1, q * 6) * smooth(0.04, 0.2, rho);
    if (a <= 0) return;
    for (let i = 3; i >= 0; i--) {
      const [xx, yy] = pos(Math.max(0, q - i * 0.012));
      if (inside(xx, yy)) p.dot(xx, yy, i === 0 ? (hue < 0.4 ? WHITE : C[7]) : i === 1 ? C[6] : C[5], a * (1 - i * 0.2));
    }
    if (inside(x, y)) p.glow(x, y, big ? 5 : 3, C[6], (big ? 0.5 : 0.28) * a);
  });

  // the light: a cold pool from the whole opening, hot spots racing round the outline, a pool on the steps at its foot
  p.glow(F.cx, F.cy, Math.max(F.a, F.b) * 1.9, C[4], 0.07 + 0.02 * breath);
  const n = F.rim.length;
  for (let i = 0; i < n; i += 1) {
    const u = i / n, hot = Math.pow(0.5 + 0.5 * Math.cos(TAU * (u * 2 - ph * 4)), 4), [x, y] = F.rim[i];
    p.glow(x, y, 6 + 3 * hot, C[4], 0.015 + 0.08 * hot);
  }
  for (let i = -3; i <= 3; i++) p.glow(F.cx + i * 7, F.maxY + 3, 11, mix(C[4], C[5], 0.5), 0.1 + 0.03 * breath);

  // motes spilled over the threshold, drifting up the jambs and out over the steps
  cycle(t, D, 16, S * 7 + 5, (g) => g.range(1.4, 2.6), (age, life, r) => {
    const u = age / life, x = F.cx + r.range(-1, 1) * (F.a + 7) + 3 * Math.sin(age * r.range(2, 4) + r.range(0, TAU));
    const y = F.maxY + r.range(0, 7) - ease.outQuad(u) * r.range(16, 44), a = Math.sin(u * Math.PI);
    if (inside(x, y) || a < 0.2) return;
    p.dot(x, y, a > 0.7 ? C[7] : C[6], a);
    p.glow(x, y, 3, C[5], 0.3 * a);
  });
}
