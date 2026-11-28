// Shared by the warrior's three stances (files starting with _ are helpers, not effects): battle-stance, defensive-stance and
// berserker-stance, each read from the classic client's own model (spells/battlestance_impact_head.m2, defensivestance_impact_head.m2,
// berzerkerstance_impact_head.m2), which all share one 3 s structure on the caster's head:
//   - an icon mesh (two crossed spiked maces, a shield, a dwarf's head) a yard over the head attach point: it pops from nothing to 1.65 x
//     in 0.1 s, settles to 1.5 x by 0.3 s, holds, wobbles at 2.8 s and shrinks away by 3.0 s, with an additive glow quad behind it;
//   - small four-point stars (star4, 5 to 6 px at their peak, spinning) that wink in and out round it in short windows (0.33 to 0.5 s,
//     0.7 to 0.87, 1.17 to 1.33, 1.67 to 1.8, 2.0 to 2.1, 2.33 to 2.4 for two emitters and the gaps for the others), 0.2 s each;
//   - a burst of about eleven tiny sparks (flare, 0.7 px) thrown up and out at 0.1 s, falling back over 0.6 s.
// The berserker's has no stars: a soft red-orange-yellow smoke (toonsmoke16, additive, 2 to 5 px) rises round the head for 2.2 s.
// The caster plays "BattleRoar" (animation 55) while the icon shows.
// On purpose: the client's stars are 1.7 to 2.5 px wide, lost at this size, so they are drawn a little wider (a 5 px cross with a white
// heart) and scattered over the whole icon; the icon is 11 px (the client's 0.93 yd at 12 px a yard) drawn from polygons so it can
// pop and shrink smoothly; the smoke is drawn as soft discs at 1.5 x the client's size.

import { burst, stream, fly, seg, smooth, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";

export const D = 3.0;

/** The icon's scale over the sequence, 1 = the client's held 1.5 x: a pop with an overshoot, a hold, a wobble and a shrink. */
export function pop(t) {
  if (t < 0.1) return 1.1 * ease.outQuad(seg(t, 0, 0.1));
  if (t < 0.2) return 1.1 - 0.17 * seg(t, 0.1, 0.2);
  if (t < 0.3) return 0.93 + 0.07 * seg(t, 0.2, 0.3);
  if (t < 2.8) return 1;
  if (t < 2.9) return 1 + 0.04 * seg(t, 2.8, 2.9);
  return 1.04 * (1 - ease.inQuad(seg(t, 2.9, 3.0)));
}

/** The windows (s) the star emitters are on, two sets of them (the client's `on` keys). */
const WIN_A = [[0.334, 0.5], [0.7, 0.867], [1.167, 1.334], [1.667, 1.8], [2.0, 2.1], [2.334, 2.4]];
const WIN_B = [[0.5, 0.7], [1.067, 1.234], [1.467, 1.6], [1.867, 1.967], [2.2, 2.267]];

/**
 * The winking stars: `rate` a second inside the windows, each 0.2 s, a four-point star that grows to `big` px of arm and back,
 * across the colours `cols` (start, mid, end), scattered over a 12 x 10 px box round (cx, cy).
 */
export function stars(p, t, cx, cy, seed, cols, rate = 22.5, big = 2.4) {
  [WIN_A, WIN_B].forEach((wins, wi) => {
    wins.forEach(([w0, w1], k) => {
      stream(t, w0, w1, rate, seed + wi * 40 + k * 3, 0.2, (age, life, R) => {
        const q = age / life, x = cx + R.range(-6, 6), y = cy + R.range(-5, 5);
        const arm = Math.max(0.5, Math.sin(q * Math.PI) * big), a = Math.min(1, Math.sin(q * Math.PI) * 1.6);
        const c = q < 0.3 ? cols[0] : q < 0.7 ? cols[1] : cols[2];
        for (let d = 1; d <= Math.round(arm); d++) {
          const cc = d === Math.round(arm) ? c : mix(c, WHITE, 0.5);
          tdot(p, x - d, y, cc, a * 0.9);
          tdot(p, x + d, y, cc, a * 0.9);
          tdot(p, x, y - d, cc, a * 0.9);
          tdot(p, x, y + d, cc, a * 0.9);
        }
        p.dot(x, y, WHITE, a);
        p.light(x, y, cols[2], 0.35 * a);
      });
    });
  });
}

/** The burst of sparks at 0.1 s: eleven tiny motes thrown out over the upper half, slowing and falling back over 0.6 s. */
export function sparks(p, t, cx, cy, seed, cols) {
  burst(11, seed, (R) => {
    const t0 = 0.1 + R.range(0, 0.1), age = t - t0, life = R.range(0.45, 0.65);
    if (age < 0 || age > life) return;
    const a0 = -Math.PI + R.range(0, Math.PI), sp = R.range(22, 44) * 1.8, q = age / life;
    const [x, y] = fly(cx, cy, Math.cos(a0) * sp, Math.sin(a0) * sp * 0.8, age, 85, 2.2);
    const c = q < 0.25 ? WHITE : q < 0.6 ? cols[1] : cols[0];
    tdot(p, x, y, c, 1 - q * q);
    if (q < 0.5) tdot(p, x - Math.cos(a0), y - Math.sin(a0) * 0.8, cols[0], (1 - q) * 0.6);
    p.light(x, y, cols[1], 0.3 * (1 - q));
  });
}

/** A line of `n` px thick `w` as a solid bar between two points (rounded to the pixel grid by the painter). */
const bar = (p, x0, y0, x1, y1, w, c, a = 1) => p.beam(x0, y0, x1, y1, w, c, a);

/** Two crossed spiked maces, 11 px across at s = 1: the client's mace_1h_spiked_a_02 twice, steel heads, red-lit handles. */
export function maces(p, cx, cy, s, a, C) {
  if (s <= 0.05) return;
  for (const dir of [1, -1]) {
    // a handle from the bottom corner to the top corner, a steel head near its top with spikes on it, a pommel at the foot
    const bx = cx - dir * 5.2 * s, by = cy + 5.8 * s, tx = cx + dir * 5.2 * s, ty = cy - 5.8 * s;
    const at = (u) => [bx + (tx - bx) * u, by + (ty - by) * u];
    const [h0x, h0y] = at(0.06), [h1x, h1y] = at(0.66), [m0x, m0y] = at(0.56), [m1x, m1y] = at(0.9);
    bar(p, h0x, h0y, h1x, h1y, 1.4 * s, C[4], a);
    bar(p, m0x, m0y, m1x, m1y, 3.2 * s, hex("#5d6678"), a);
    bar(p, m0x - dir * 0.7 * s, m0y + 0.4 * s, m1x - dir * 0.7 * s, m1y + 0.4 * s, 1.1 * s, hex("#d4dae8"), a);
    // the spikes: a dot out of each side of the head, one at its tip
    const [sx, sy] = at(0.72);
    tdot(p, sx - 2.4 * s, sy + 0.4 * s * dir, hex("#ffffff"), a * 0.9);
    tdot(p, sx + 2.4 * s, sy - 0.4 * s * dir, hex("#ffffff"), a * 0.9);
    tdot(p, tx + dir * 0.8 * s, ty - 0.6 * s, hex("#e6ecf4"), a);
    tdot(p, bx, by, C[5], a * 0.9);
  }
}

/** A kite shield, 8 x 10 px at s = 1: the client's militia shield, a gold rim round a blue band, an orange-red field and a silver winged crest. */
export function shield(p, cx, cy, s, a) {
  if (s <= 0.05) return;
  const pts = (k, dy = 0) => [[-4 * k, -5 * k + dy], [4 * k, -5 * k + dy], [4.3 * k, 0.8 * k + dy], [0, 5.6 * k + dy], [-4.3 * k, 0.8 * k + dy]].map(([x, y]) => [cx + x * s, cy + y * s]);
  p.poly(pts(1), hex("#e0b020"), a);
  p.poly(pts(0.82, 0.1), hex("#2a50c8"), a);
  p.poly(pts(0.62, 0.2), hex("#c8400c"), a);
  // the crest: two pale wings spread from a stem
  bar(p, cx, cy - 2.6 * s, cx, cy + 3.4 * s, 1 * s, hex("#e6edf8"), a);
  bar(p, cx - 0.4 * s, cy - 0.2 * s, cx - 2.2 * s, cy - 2.2 * s, 0.9 * s, hex("#f4d878"), a);
  bar(p, cx + 0.4 * s, cy - 0.2 * s, cx + 2.2 * s, cy - 2.2 * s, 0.9 * s, hex("#f4d878"), a);
  // the lit rim, top left
  bar(p, cx - 3.8 * s, cy - 4.7 * s, cx + 3.6 * s, cy - 4.7 * s, 0.7 * s, hex("#fff3a8"), a);
  bar(p, cx - 4 * s, cy - 4.4 * s, cx - 4.1 * s, cy + 0.6 * s, 0.7 * s, hex("#fff3a8"), a * 0.8);
}

/** A bearded dwarf's head, 11 x 12 px at s = 1: a dark helm, a grey face with pale eyes, a beard black at the middle and red at the flanks. */
export function dwarf(p, cx, cy, s, a) {
  if (s <= 0.05) return;
  const P = (pts) => pts.map(([x, y]) => [cx + x * s, cy + y * s]);
  // the red-lit beard and hair at the flanks
  p.poly(P([[-3.4, -1.5], [-5.6, 1.2], [-4.6, 4.2], [-2.6, 3]]), hex("#d82200"), a);
  p.poly(P([[3.4, -1.5], [5.6, 1.2], [4.6, 4.2], [2.6, 3]]), hex("#d82200"), a);
  // the beard's dark middle, ragged at the bottom
  p.poly(P([[-3.2, 0.4], [3.2, 0.4], [3.4, 3.6], [2, 5.6], [0.8, 4.4], [0, 6], [-0.8, 4.4], [-2, 5.6], [-3.4, 3.6]]), hex("#20182a"), a);
  // the helm: a dark dome with a pale rim
  p.poly(P([[-4.2, -2], [-3, -5], [0, -6.2], [3, -5], [4.2, -2], [3, -1.2], [-3, -1.2]]), hex("#262648"), a);
  bar(p, cx - 3.4 * s, cy - 4.6 * s, cx + 3.4 * s, cy - 4.6 * s, 0.7 * s, hex("#5a5a90"), a * 0.9);
  // the face
  p.rect(cx - 2.6 * s, cy - 1.2 * s, 5.2 * s, 2.4 * s, hex("#8c8c9a"), a);
  tdot(p, cx - 1.3 * s, cy - 0.3 * s, hex("#101018"), a);
  tdot(p, cx + 1.3 * s, cy - 0.3 * s, hex("#101018"), a);
  tdot(p, cx - 1.3 * s, cy - 0.3 * s - 1, hex("#ffe8d0"), a * 0.8);
  tdot(p, cx + 1.3 * s, cy - 0.3 * s - 1, hex("#ffe8d0"), a * 0.8);
}

/** Light behind the icon: a wide soft glow of the stance's colour and a tight white-hot heart. */
export function halo(p, cx, cy, s, C, k = 0.5, r = 10) {
  p.glow(cx, cy, r * s, C[4], k);
  p.glow(cx, cy, r * 0.5 * s, C[6], k * 0.6);
}
