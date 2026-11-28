import { fit, burst, stream, fly, flyV, smooth, seg, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot, body } from "./_lib.js";
import { floorGlow, hazeEllipse } from "./_areas.js";
import { BLIZZARD } from "./blizzard.js";

// Blizzard striking a body, read from the classic client's own model (spells/blizzard_impact_base.m2, played on each target as
// on the area): a chunk of glowing ice (frost3, pale blue to deep blue with a cyan streak) falls onto it, and where it lands a
// blue glow gathers and snowflakes (snowflake2, white, 3 px) are thrown up and fall back on gravity, a ring of radial streaks runs
// out over the floor (shockwave10a) and a patch of pale ice (ice3b_c) lies at the feet. One tick of the channel: it is short, and
// the area's own landings keep falling around it.

const D = 1.0;

export const meta = {
  name: "Blizzard hit (ice on a body)",
  desc: "A tick of Blizzard on a body: a chunk of glowing ice drops onto it and bursts in a blue flash, snowflakes fly up and fall back, a ring of streaks runs out round its feet.",
  tags: ["classic", "mage", "blizzard", "frost", "ice", "impact", "hit", "snow", "character", "one-shot"],
  size: [80, 100],
  origin: [40, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); the burst scales with it
  options: { palette: BLIZZARD, h: 28, seed: 6 },
};

const CYAN = hex("#48d7e4"), VIOLET = hex("#8a56f0"), MIST = hex("#d8eeff");
const SY = 0.32, FALL = 0.16;

// ---- the chunk falling onto the chest
function chunk(p, t, C, cy, s) {
  if (t >= FALL) return;
  const u = t / FALL, top = cy - 46 * s, y = top + (cy - top) * u * u, x = 5 * s * (1 - u);
  const L = 9;
  for (let i = L; i >= 1; i--) {
    const k = i / L, ty = y - i * 1.2, tx = x + 0.25 * i;
    tdot(p, tx, ty, k < 0.3 ? C[6] : k < 0.6 ? C[5] : C[4], (1 - k) * 0.85);
    if (k < 0.5) tdot(p, tx + 1, ty, C[4], (0.5 - k) * 1.2);
  }
  p.line(x + 0.25 * L * 0.7, y - L * 0.84, x, y, (c) => mix(VIOLET, CYAN, c), 0.8);
  tdot(p, x, y, WHITE);
  tdot(p, x, y - 1, C[7]);
  tdot(p, x + 1, y, C[5]);
  tdot(p, x - 1, y, C[3]);
  tdot(p, x, y + 1, C[6]);
  p.glow(x, y, 7, C[5], 0.45);
}

// ---- the burst where it lands: the flash and the glow, the ring on the floor, the spray, the patch of ice
function burstAt(p, t, o, C, cy, s) {
  const u = t - FALL;
  if (u < 0) return;
  if (u < 0.08) {
    const q = 1 - u / 0.08;
    p.circle(0, cy, (4 * q + 1.5) * s, C[6]);
    p.circle(0, cy, (2.5 * q + 0.5) * s, WHITE);
  }
  p.glow(0, cy, 22 * s, C[4], 0.85 * Math.exp(-u * 8));
  p.glow(0, cy, 12 * s, C[6], 0.6 * Math.exp(-u * 11));
  // the ring of streaks on the floor round the feet
  const w = seg(u, 0, 0.4);
  if (w > 0 && w < 1) {
    const r = (3 + 15 * ease.outCubic(w)) * s, a = 1 - w, n = Math.round(10 + r);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU + 0.4, cx = Math.cos(g), sy = Math.sin(g) * SY;
      tdot(p, cx * r, sy * r, w < 0.3 ? C[7] : C[6], a);
      tdot(p, cx * (r - 1.5), sy * (r - 1.5), C[5], a * 0.8);
    }
    p.glowRing(0, 0, r, 3, C[4], 0.22 * a);
  }
  // the spray of snowflakes, with blue sparks between
  burst(8, o.seed + 1, (Rn, i) => {
    const life = Rn.range(0.4, 0.62);
    if (u > life) return;
    const g = -Math.PI / 2 + Rn.range(-1.15, 1.15), sp = Rn.range(55, 100) * s;
    const [x, y] = fly(0, cy, Math.cos(g) * sp, Math.sin(g) * sp, u, 330 * s, 0.8);
    const a = 1 - (u / life) ** 2;
    p.dot(x, y, WHITE, a);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.dot(x + dx, y + dy, C[6], a);
    if (i % 2 === 0) for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p.dot(x + dx, y + dy, C[5], a * 0.7);
    p.light(x, y, C[5], 0.3 * (1 - u / life));
  });
  burst(14, o.seed + 2, (Rn) => {
    const life = Rn.range(0.25, 0.5);
    if (u > life) return;
    const g = Rn.range(0, TAU), sp = Rn.range(50, 110) * s;
    const vx = Math.cos(g) * sp, vy = Math.sin(g) * sp * 0.8;
    const [x, y] = fly(0, cy, vx, vy, u, 220 * s, 2.2), [fx, fy] = flyV(vx, vy, u, 220 * s, 2.2), v = Math.hypot(fx, fy) || 1, L = Math.min(3.5, v / 26), q = u / life;
    p.line(x, y, x - (fx / v) * L, y - (fy / v) * L, q < 0.4 ? C[6] : C[4], 1 - q * q);
  });
  // the patch of ice at the feet, thawing last
  const ice = smooth(0, 0.1, u) * (1 - smooth(0.3, 0.72, u));
  if (ice > 0.02) {
    hazeEllipse(p, 0, 0.5, 10 * s, 3.6 * s, mix(C[4], MIST, 0.55), 0.5 * ice);
    hazeEllipse(p, -1, 0, 6 * s, 2.2 * s, C[6], 0.45 * ice);
    floorGlow(p, 0, 0, 14 * s, 5 * s, C[4], 0.3 * ice);
  }
}

// ---- snow drifting round it as the burst clears
function snow(p, t, o, C, cy, s) {
  stream(t, FALL, 0.5, 30, o.seed + 4, (g) => g.range(0.3, 0.42), (age, life, Rn) => {
    const q = age / life, g = Rn.range(0, TAU), d = Rn.range(5, 13) * s;
    tdot(p, Math.cos(g) * d, cy + Math.sin(g) * d * 0.9 + q * 8, Rn.chance(0.5) ? WHITE : C[6], Math.sin(q * Math.PI) * 0.9);
  });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), s = (o.h ?? 28) / 28, cy = body(o.h ?? 28).chest;
  burstAt(p, t, o, C, cy, s);
  snow(p, t, o, C, cy, s);
  chunk(p, t, C, cy, s);
}
