import { fit, burst, seg, sparkle, hex, mix, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { COIL } from "./deathcoil.js";

// A Death Coil (and Shadow Bolt: the client gives both the same impact) bursting on a body, read from the classic client's
// spells/deathcoil_impact_chest.m2 (two thirds of a second, on the chest): a yellow-lime star flash, short streaks of lime light
// snapping out all round, a puff of green cloud drifting off, and two ribbons, one black and one violet, winding out in a spiral
// that turns once while it opens and fades (the coil). The palette is the green's; `look: "bolt"` passes it violet for Shadow Bolt.
// `wrap` (Shadow Bolt: the director passes 1): the two ribbons do not burst beside the body but wind round it, a helix as tall as
// the body (`h`) that climbs from the feet to the head, the far half of each turn dimmer and drawn behind, the streaks shorter.

const D = 0.9;

export const meta = {
  name: "Death Coil (hit)",
  desc: "A death coil bursting on a body: a lime star flash, lime streaks snapping out, green cloud drifting off, a black and a violet ribbon winding out in a spiral.",
  tags: ["classic", "shadow", "death coil", "shadow bolt", "warlock", "impact", "hit", "one-shot"],
  size: [64, 60],
  origin: [30, 32],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // accent: the violet ribbon and the flash's edge; heat: the streaks' first colour (the client's yellow)
  options: { palette: COIL, accent: "#9600f5", heat: "#e6ff2a", size: 1, wrap: 0, h: 28, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size, ACC = hex(o.accent), HEAT = hex(o.heat);

  // the flash: a big star that shrinks fast, a white heart, a pool of light
  p.glow(0, 0, 18 * s, C[4], 0.55 * Math.exp(-t * 10));
  p.glow(0, 0, 8 * s, C[6], 0.7 * Math.exp(-t * 14));
  if (t < 0.2) sparkle(p, 0, 0, (10 * (1 - t / 0.2) + 2) * s, HEAT, C[5], 0.8);
  if (t < 0.07) {
    p.circle(0, 0, (4.5 * (1 - t / 0.07) + 1.5) * s, C[5]);
    p.circle(0, 0, (2.2 * (1 - t / 0.07) + 0.5) * s, WHITE);
  }

  // the streaks: lime lines snapping out in two waves, yellow at their start, ageing to green
  burst(22, S, (R, i) => {
    const t0 = (i % 2 ? 0.05 : 0.0) + R.range(0, 0.06), life = R.range(0.2, 0.32);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), d0 = R.range(2, 4) * s, d1 = d0 + R.range(7, 13) * s * Math.min(1, q * 2.5);
    const tip = d1 * (0.35 + 0.65 * q), c = q < 0.35 ? mix(HEAT, C[5], q / 0.35) : mix(C[5], C[3], (q - 0.35) / 0.65), al = 1 - q * q;
    p.line(Math.cos(a) * tip * 0.5, Math.sin(a) * tip * 0.5, Math.cos(a) * d1, Math.sin(a) * d1, c, al);
    p.light(Math.cos(a) * d1, Math.sin(a) * d1, C[4], 0.3 * al);
  });

  // the coil: two ribbons winding out of the heart in a spiral that opens and turns once, black with a green edge and violet,
  // each fading at its tail
  const open = seg(t, 0.02, o.wrap ? 0.75 : 0.6);
  if (o.wrap && open > 0 && open < 1) {
    // the wrap: each ribbon is a helix round the body, rising from the feet as it winds, the far side first and dimmer
    const rx = 7.5 * s, ry = o.h / 2;
    for (const back of [true, false]) {
      for (const k of [0, 1]) {
        const n = 34;
        for (let j = 0; j < n; j++) {
          const u = j / n, w = open - u * 0.55;
          if (w < 0) continue;
          const a = w * TAU * 1.6 + k * Math.PI, depth = Math.sin(a);
          if ((depth < 0) !== back) continue;
          const x = Math.cos(a) * rx * (1 - 0.15 * w), y = ry - w * 2 * ry * 0.9 + depth * 2.2;
          const al = Math.min(1, (1 - u) * 1.4) * (1 - open * open * open) * (back ? 0.55 : 1);
          if (k) { tdot(p, x, y, u < 0.4 ? mix(ACC, C[6], 0.35) : ACC, al); tdot(p, x, y + 1, mix(ACC, C[1], 0.5), al * 0.8); if (u < 0.5 && !back) p.light(x, y, ACC, 0.2 * al); }
          else { tdot(p, x, y, C[0], al); tdot(p, x, y + 1, C[0], al); if (u < 0.7) tdot(p, x, y - 1, C[4], al * 0.8); }
        }
      }
    }
  } else if (!o.wrap && open > 0 && open < 1) {
    for (const k of [0, 1]) {
      const turn = open * TAU + k * Math.PI, n = 30, head = 4 + Math.sqrt(open) * 11 * s;
      for (let j = 0; j < n; j++) {
        const u = j / n, a = turn - u * 3.6 * (k ? 1 : 1), r = head * (1 - u * 0.75), x = Math.cos(a) * r, y = Math.sin(a) * r * 0.8;
        const al = Math.min(1, (1 - u) * 1.3) * (1 - open * open * open);
        if (k) { tdot(p, x, y, u < 0.4 ? mix(ACC, C[6], 0.35) : ACC, al); tdot(p, x, y + 1, mix(ACC, C[1], 0.5), al * 0.8); if (u < 0.5) p.light(x, y, ACC, 0.18 * al); }
        else {
          tdot(p, x, y, C[0], al);
          tdot(p, x, y + 1, C[0], al);
          if (u < 0.7) tdot(p, x, y - 1, C[4], al * 0.8);
        }
      }
    }
  }

  // the cloud: green puffs drifting off the heart slowly, swelling and thinning
  burst(9, S + 1, (R) => {
    const t0 = R.range(0.04, 0.2), life = R.range(0.4, 0.62);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), d = (2 + (t - t0) * R.range(10, 22)) * s;
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.8 - (t - t0) * 6, r = (2 + 2.4 * q) * s;
    p.disc(x, y, r, q < 0.5 ? mix(C[5], C[4], q * 2) : mix(C[4], C[2], (q - 0.5) * 2), 0.6 * (1 - q) * (q < 0.1 ? q * 10 : 1));
    p.glow(x, y, r + 2, C[4], 0.18 * (1 - q));
  });
  // a few lime motes left drifting
  burst(8, S + 2, (R) => {
    const t0 = R.range(0.1, 0.3), life = R.range(0.3, 0.45);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), d = R.range(4, 10) * s + (t - t0) * R.range(6, 14);
    tdot(p, Math.cos(a) * d, Math.sin(a) * d * 0.85 - (t - t0) * 8, q < 0.5 ? C[6] : C[5], Math.sin(q * Math.PI));
  });
}
