import { fit, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Slice and Dice while it lasts, held round the rogue. The client draws it once (classic/slice-and-dice: three ribbons whirl once round
// the chest and drain away; it keeps nothing on the body while the buff lasts); the owner wants it to keep turning until the buff expires
// and to be yellow (2026-11-25), so the same three rings, tipped -22, 0 and +22 degrees and read as the cast's, now orbit for ever: a
// ribbon head on each ring turning once every 0.667 s (the client's own turn), a thick head and a long thin tail of four ribbons, in
// the gold of the rogue's blades. The loop is one turn long (the ring is periodic, so the tails run on across the seam).

const D = 0.667;
const LAYERS = [
  { life: 0.6, w: 1.2, c: 5, k: 0.5 },
  { life: 0.5, w: 1.7, c: 5, k: 0.65 },
  { life: 0.4, w: 2.3, c: 4, k: 0.8 },
  { life: 0.3, w: 3, c: 4, k: 0.95 },
];
const TILT = [-22, 0, 22].map((d) => (d * Math.PI) / 180);
const ELEV = 0.42;

/** Slice and Dice's gold, dark to bright (the cast's cyan ramp turned to yellow). */
export const SLICE_YELLOW = ["#281c03", "#5c4208", "#a87a0a", "#e6b000", "#ffd800", "#fff08a", "#fff9c8", "#ffffff"];

export const meta = {
  name: "Slice and Dice (held)",
  desc: "Slice and Dice while it lasts: three yellow ribbons turn round the rogue's chest on three tipped rings, thick at the head and thin at the tail, for ever. Loops.",
  tags: ["classic", "rogue", "buff", "slice and dice", "ribbons", "orbit", "aura", "chest", "character", "loop"],
  size: [72, 64],
  origin: [36, 46],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (px); reach: how wide the rings are against the client's
  options: { palette: SLICE_YELLOW, h: 28, reach: 1.6, seed: 5 },
};

/** Where ring i's head is at time t: [x, y, depth] (depth > 0 is the near side). */
function head(i, t, h, reach) {
  const r = reach * 12 * 0.7;
  const ph = (t / D) * TAU + i * 0.9;
  const fx = -Math.sin(ph) * r, d0 = Math.cos(ph) * r;
  const up = d0 * Math.sin(TILT[i]), d = d0 * Math.cos(TILT[i]);
  return [fx, -h * 0.47 - up * 0.9 + d * ELEV, d];
}

function streak(p, x0, y0, x1, y1, w, c, a) {
  const m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
  const nx = -(y1 - y0), ny = x1 - x0, nl = Math.hypot(nx, ny) || 1;
  for (let j = 0; j <= m; j++) {
    const f = j / m, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
    tdot(p, x, y, c, a);
    for (let s = 1; s <= Math.floor((w - 0.5) / 2 + 0.5); s++) {
      tdot(p, x + (nx / nl) * s, y + (ny / nl) * s, c, a * 0.6);
      tdot(p, x - (nx / nl) * s, y - (ny / nl) * s, c, a * 0.6);
    }
  }
}

function ribbons(p, t, o, C, back) {
  const h = o.h, reach = o.reach;
  for (let i = 0; i < 3; i++) {
    for (const L of LAYERS) {
      const n = 22;
      let prev = null;
      for (let s = 0; s <= n; s++) {
        const age = (s / n) * L.life;
        const [x, y, d] = head(i, t - age, h, reach);
        if (prev && d > 0 !== back) {
          const u = s / n, a = L.k * (1 - u) ** 1.2 * (back ? 0.6 : 1);
          const w = Math.max(1, L.w * (1 - u * 0.5));
          const c = u < 0.12 && L.c === 4 ? C[5] : C[L.c];
          if (a > 0.04) streak(p, prev[0], prev[1], x, y, w, c, Math.min(1, a));
          if (s % 4 === 0) p.glowLine(prev[0], prev[1], x, y, 2.4, C[4], 0.1 * a);
        }
        prev = [x, y];
      }
    }
  }
}

export function drawBack(p, t, o) {
  ribbons(p, t, o, fit(o.palette, 8), true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, cy = -h * 0.47;
  p.glow(0, cy, h * 0.5, C[3], 0.12);
  ribbons(p, t, o, C, false);
  for (let i = 0; i < 3; i++) {
    const [x, y, d] = head(i, t, h, o.reach);
    if (d <= 0) continue;
    tdot(p, x, y, WHITE, 1);
    tdot(p, x + 1, y, C[5], 0.7);
    tdot(p, x - 1, y, C[5], 0.7);
    p.glow(x, y, 4.5, C[5], 0.4);
  }
}
