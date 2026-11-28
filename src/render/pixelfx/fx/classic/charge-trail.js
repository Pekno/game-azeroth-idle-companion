import { fit, cycle, seg, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { CHARGE } from "./_warrior-area.js";

// The red streak Charge leaves behind the warrior as he runs, read from the classic client's own model (spells/chargetrail.m2, on his
// chest): a ribbon (grad3a, additive, #cf0000, 0.94 yards wide, an edge every 50th of a second, fading in a second) trailing the chest
// bone as it moves, and flare motes (#c70000, 50 a second, one pixel) left in its wake.
// A missile-style loop: the head (the chest) at the origin running right, the tail drawn behind it; the director moves it with the hero
// (the client's ribbon is as long as the run is fast: here `len` px, set by the director from the hero's speed).
// On purpose: the ribbon tapers to a point (the client's fades in alpha) and has a bright core line, so it reads as a streak of speed at 1x.

const D = 0.4;

export const meta = {
  name: "Charge trail",
  desc: "A red streak of speed behind a running warrior: a ribbon tapering from his chest, a bright core, flare motes torn off its tail. Loops.",
  tags: ["classic", "warrior", "charge", "trail", "ribbon", "red", "speed", "loop"],
  size: [84, 36],
  origin: [68, 18],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // len: how far behind the chest the tail runs (px, at most 60); palette: the client's red by default
  options: { palette: CHARGE, len: 48, seed: 51 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), L = Math.min(60, o.len), ph = (t / D) * TAU;
  // the ribbon: thick at the chest, thinning and cooling to the tail, wavering as it streams
  p.shade(-L - 2, -9, 3, 9, (x, y, out) => {
    const u = Math.max(0, -x / L);
    if (u > 1) return;
    const wob = Math.sin(x * 0.28 + ph) * 0.9 * u, hh = (6 * Math.pow(1 - u, 0.75) + 0.5) * (x > 0 ? Math.max(0.1, 1 - x / 3.2) : 1), d = Math.abs(y - wob) / hh;
    if (d > 1) return;
    const heat = (1 - d) * 0.75 + (1 - u) * 0.35;
    out.c = heat > 0.95 ? C[6] : heat > 0.72 ? C[5] : heat > 0.5 ? C[4] : heat > 0.3 ? C[3] : C[2];
    out.a = Math.min(1, (1 - u) * 1.6) * (d > 0.7 ? 0.7 : 1);
    out.l = C[4];
    out.k = 0.16 * (1 - u) * (1 - d);
  });
  // two thin speed lines streaming from the shoulder
  for (const [yy, len, c] of [[-3, 0.8, C[6]], [3, 0.6, C[5]]]) {
    for (let i = 0; i < L * len; i++) {
      const u = i / (L * len);
      tdot(p, -i, yy * (1 - u * 0.6) + Math.sin(-i * 0.28 + ph) * 0.9 * (i / L), c, (1 - u) * 0.8);
    }
  }
  // the head: a hot spot where the ribbon is born
  p.glow(0, 0, 10, C[4], 0.55);
  p.glow(0, 0, 4, C[6], 0.6);
  p.circle(0, 0, 1.4, WHITE);
  // flare motes torn off the ribbon, drifting back and out
  cycle(t, D, 12, o.seed, 0.4, (age, life, R) => {
    const q = age / life, x = -R.range(2, 10) - age * R.range(60, 110), y = R.range(-5, 5) * (0.5 + q);
    if (-x > L + 6) return;
    tdot(p, x, y, q < 0.3 ? C[6] : q < 0.65 ? C[5] : C[4], 1 - q * q);
    p.light(x, y, C[4], 0.25 * (1 - q));
  });
}
