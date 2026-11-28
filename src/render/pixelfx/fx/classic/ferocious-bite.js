import { fit, burst, fly, flyV, smooth, seg, ease, clamp, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The cat's killing bite (Ferocious Bite), read from the classic client's feint_impact_chest.m2 (on the target's chest, the rogue's
// Feint impact the bite borrows): at 70 ms a flash of fire-red sparks (fireplume64) thrown out at 8 yd/s, a swelling puff of hot
// dust (dust1_a, 0.3 yd growing to 1 yd, yellow-orange through orange to red, spinning), one or two crescent shock rings
// (shockringcrescent256) that spin 6 rad/s as they swell from nothing to 2.2 yd across in 0.37 s, and from 170 ms a fall of dark red
// lumps (lavalump2) thrown at 5 yd/s that arc down for a second. Here the same four things at the game's scale (the ring 26 px across,
// the puff 12), the crescents as bright spinning arcs, the sparks as short streaks, the lumps as embers that tumble down. `heavy`
// is a bigger, longer one for a finishing blow. Origin: the target's chest.

const D = 1.35, G = 150;

/** The client's fire-red, dark to bright: black-red, blood, orange, the dust's yellow and a white-hot core. */
export const BITE = ["#1a0000", "#4a0000", "#770000", "#bf0000", "#fd0000", "#fd6400", "#ffd223", "#fff6c8"];

export const meta = {
  name: "Ferocious bite",
  desc: "A fierce red-orange burst on the chest: a flash of sparks, a swelling hot puff, two spinning crescent shock rings and dark red embers raining down. `heavy` is bigger.",
  tags: ["classic", "druid", "feral", "ferocious bite", "bite", "finisher", "impact", "red", "physical", "feint", "one-shot"],
  size: [100, 92],
  origin: [42, 32],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // heavy: a bigger burst; palette: the client's fire-red by default
  options: { palette: BITE, heavy: false, seed: 9 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, k = o.heavy ? 1.35 : 1.1;

  // the flash: a hot core and a short cross of white-gold at the landing, gone in 0.15 s
  if (t < 0.15) {
    const q = t / 0.15;
    p.glow(0, 0, 22 * k, C[5], 0.7 * (1 - q) * (1 - q));
    p.glow(0, 0, 9 * k, C[7], 0.8 * (1 - q) * (1 - q));
    const L = (9 + 7 * ease.outCubic(q)) * k;
    for (const a of [0.15, Math.PI / 2 + 0.1, Math.PI + 0.15, -Math.PI / 2 + 0.1]) {
      for (let d = 1; d <= L * (a === 0.15 ? 1.2 : 0.8); d += 0.5) {
        const u = d / L;
        tdot(p, Math.cos(a) * d, Math.sin(a) * d, u < 0.35 ? WHITE : u < 0.7 ? C[6] : C[5], (1 - q) * (1 - u * 0.5));
      }
    }
    p.circle(0, 0, (1 - q) * 3 * k + 1, q < 0.5 ? WHITE : C[7]);
  }

  // the puff: hot dust swelling at the chest, yellow-orange early and red as it thins (the client's puffs are additive: lit, soft)
  burst(6, S + 50, (R, i) => {
    const t0 = 0.04 + R.range(0, 0.13), life = R.range(0.38, 0.55), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const g = R.range(0, TAU), d = R.range(0, 4) * u * k, r = (1.8 + 5 * ease.outCubic(u)) * k;
    const a = 0.8 * Math.sin(Math.PI * Math.pow(u, 0.6));
    const col = u < 0.3 ? C[6] : u < 0.6 ? C[5] : C[3];
    p.disc(Math.cos(g) * d, Math.sin(g) * d - u * 3, r, col, a * 0.7);
    p.disc(Math.cos(g) * d - 0.8, Math.sin(g) * d - u * 3 - 1, r * 0.55, u < 0.45 ? C[7] : C[6], a * 0.55);
    p.light(Math.cos(g) * d, Math.sin(g) * d, C[5], 0.25 * a);
  });

  // the crescent shock rings: two arcs of a ring that swell to 16 px in 0.37 s while turning (6 rad/s), thick at the head, thinning
  // to a hair at the tail, white-gold at the head cooling to red
  for (let r = 0; r < 2; r++) {
    const t0 = 0.06 + r * 0.17, u = (t - t0) / 0.4;
    if (u < 0 || u > 1) continue;
    const R = (16 * ease.outCubic(u) + 1) * k * (r ? 0.78 : 1), dir = r ? -1 : 1, spin = (t - t0) * 6 * dir + r * 2.1, a = Math.pow(1 - u, 1.1), span = 2.7;
    const W = (r ? 2.6 : 3.4) * (1 - u * 0.55);
    for (let g = 0; g < span; g += 0.5 / Math.max(R, 4)) {
      const f = g / span, th = W * Math.pow(Math.sin(Math.PI * Math.pow(dir > 0 ? 1 - f : f, 0.55)), 0.7);
      if (th < 0.4) continue;
      const ang = spin + g * dir, cx = Math.cos(ang), cy = Math.sin(ang);
      for (let d = 0; d < th; d += 0.5) {
        const lv = d / th, ci = lv < 0.25 ? (u < 0.3 ? 7 : 6) : lv < 0.6 ? (u < 0.5 ? 6 : 5) : (u < 0.7 ? 5 : 4);
        tdot(p, cx * (R - d), cy * (R - d) * 0.9, C[Math.max(3, ci - (f > 0.7 ? 1 : 0))], a * (f > 0.8 ? 0.6 : 1));
      }
    }
    p.glow(Math.cos(spin) * R, Math.sin(spin) * R * 0.9, 9, C[5], 0.4 * a);
  }

  // the sparks: fireplume specks thrown out in a ring, short bright streaks cooling from yellow to red
  burst(14, S, (R) => {
    const t0 = 0.04 + R.range(0, 0.12), life = R.range(0.22, 0.4), u = t - t0;
    if (u < 0 || u > life) return;
    const a = R.range(0, TAU), sp = R.range(50, 115) * k, vx = Math.cos(a) * sp, vy = Math.sin(a) * sp;
    const [x, y] = fly(0, 0, vx, vy, u, G, 1.5), [wx, wy] = flyV(vx, vy, u, G, 1.5), q = u / life, v = Math.hypot(wx, wy) || 1;
    const L = Math.min(3.5, v / 28), fade = 1 - q * q;
    p.line(x, y, x - (wx / v) * L, y - (wy / v) * L, (w) => (w < 0.4 && q < 0.5 ? WHITE : q < 0.5 ? C[6] : q < 0.8 ? C[5] : C[4]), fade);
    if (q < 0.5) p.light(x, y, C[5], 0.25 * (1 - q * 2));
  });

  // the lumps: dark red embers thrown out from 0.17 s that arc down and fade, 2 px and shrinking to 1
  burst(14, S + 70, (R, i) => {
    const t0 = 0.17 + R.range(0, 0.3), life = R.range(0.6, 1.0), u = t - t0;
    if (u < 0 || u > life) return;
    const a = R.range(0, TAU), sp = R.range(25, 70) * k, vx = Math.cos(a) * sp, vy = Math.sin(a) * sp - 18;
    const [x, y] = fly(R.range(-3, 3), R.range(-3, 3), vx, vy, u, G * 0.9, 1.6), q = u / life;
    const col = q < 0.3 ? C[4] : q < 0.7 ? C[3] : C[2], a2 = 1 - q * q * q;
    tdot(p, x, y, col, a2);
    if (q < 0.55) { tdot(p, x + 1, y, C[2], a2); tdot(p, x, y - 1, C[5], a2 * 0.8); }
    if (q < 0.3) p.light(x, y, C[4], 0.2 * (1 - q * 3));
  });
}
