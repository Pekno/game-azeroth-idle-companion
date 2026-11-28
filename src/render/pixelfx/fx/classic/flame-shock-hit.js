import { fit, burst, fly, noise, seg, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A Flame Shock landing on a body, read from the classic client's own impact (spells/flameshock_impact_chest.m2, on the chest, 3.7 s
// of sequence but nothing left after 1.3 s): a dark-amber eight-pointed star and a gold square glow flash on the chest and fade out
// over a second (star7b, star6), a yellow glow behind them (yellow_glow3), and twenty-odd crackling streaks (zap1, the client's
// electric arc, dyed deep red and orange) on bones that spin 200 to 560 degrees in a tenth of a second, so the arcs whip round the
// chest at random angles, each fading out by a second to a second and a third; sixty more orange streaks a second fly off it for
// half a second (33 px/s, 0.3 s each). A shock of fire that crackles, not a burst of flame: the damage over time it leaves is
// the director's own, and the hand's cast is classic/fire-hand.
// On purpose: the arcs are jagged lines re-rolled twelve times a second (the client's turn too fast for a frame to follow), and the
// flash is a little brighter than its tint, so the star reads at the game's size.

const D = 1.3;
const ARC = ["#960000", "#ff7800", "#ffaa45"].map(hex);

export const meta = {
  name: "Flame Shock hit",
  desc: "A Flame Shock on a body: a dark-amber star and gold flash on the chest, orange arcs whipping round it at random angles, orange streaks flying off, all gone in a second.",
  tags: ["classic", "fire", "flame shock", "shaman", "shock", "impact", "hit", "one-shot"],
  size: [64, 64],
  origin: [32, 32],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"], size: 1, seed: 4 },
};

// a jagged arc from (x0, y0) to (x1, y1): three segments knocked sideways by noise, re-rolled by `f`
function arc(p, x0, y0, x1, y1, f, S, c, a) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  let px = x0, py = y0;
  for (let k = 1; k <= 3; k++) {
    const u = k / 3, j = k < 3 ? noise(f * 3.7 + k * 5.3, S) * L * 0.22 : 0;
    const qx = x0 + dx * u + nx * j, qy = y0 + dy * u + ny * j;
    p.line(px, py, qx, qy, c, a);
    px = qx;
    py = qy;
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size;
  const f = Math.floor(t * 12);

  // the flash: the gold glow and the dark amber star, fading out over a second
  const fa = 1 - seg(t, 0, 1.03);
  if (fa > 0) {
    p.glow(0, 0, 18 * s, C[4], 0.6 * fa);
    p.glow(0, 0, 6 * s, C[6], 0.7 * fa * fa);
    const arm = (10 - 5 * seg(t, 0, 1.03)) * s;
    for (let k = 0; k < 8; k++) {
      const g = (k / 8) * TAU + 0.2, L = arm * (k % 2 ? 0.55 : 1);
      p.line(Math.cos(g) * 1.2, Math.sin(g) * 1.2, Math.cos(g) * L, Math.sin(g) * L, k % 2 ? C[4] : C[5], fa);
    }
    if (t < 0.2) p.circle(0, 0, (2.6 - 8 * t) * s, WHITE);
    else p.circle(0, 0, 1.1 * s, C[6], fa);
  }

  // the arcs: twenty-odd streaks whipping round the chest, each at a new angle every twelfth of a second, gone by 1 to 1.3 s
  burst(15, S, (R, i) => {
    const t0 = R.range(0, 0.2), life = R.range(0.9, 1.25) - t0 * 0.3;
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life;
    const a = noise(f * 1.3 + i * 9.1, S + i) * TAU * 2 + i, L = (5 + 7 * Math.abs(noise(f + i * 3, S + 7)) + R.range(0, 3)) * s * (1 - q * 0.4);
    const al = Math.min(1, (1 - q) * 1.3), d0 = R.range(0, 2) * s;
    const c = q < 0.3 ? ARC[2] : q < 0.8 ? ARC[1] : ARC[0];
    arc(p, Math.cos(a) * d0, Math.sin(a) * d0, Math.cos(a) * L, Math.sin(a) * L, f + i, S + i, c, al);
    if (q < 0.7) p.glow(Math.cos(a) * L * 0.55, Math.sin(a) * L * 0.55, 3 * s, C[3], 0.25 * al);
  });

  // the streaks flung off: orange, 33 px/s for a third of a second, in the first half second
  burst(30, S + 1, (R) => {
    const t0 = R.range(0, 0.47), life = 0.3 * R.range(0.8, 1.1);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), sp = R.range(26, 44) * s;
    const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.9, t - t0, 0, 0);
    const [x2, y2] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.9, Math.max(0, t - t0 - 0.05), 0, 0);
    p.line(x2, y2, x, y, q < 0.4 ? C[6] : ARC[1], 1 - q);
    tdot(p, x, y, q < 0.5 ? C[7] : C[5], 1 - q);
  });
}
