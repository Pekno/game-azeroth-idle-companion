import { fit, rng, TAU, WHITE, ease } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { MAIM, streak } from "./_warrior-strikes.js";

// Read from the client's maim_impact_chest.m2 (Hamstring's top rank; the model is Maim's, the druid's): two blue ribbons ride two
// bones on opposite sides of the chest, 10 px out, that turn one full turn in 667 ms while their scale falls to nothing in the first
// 200 ms: two blue streaks spiralling in to the chest, each leaving a ribbon that lasts half a second. They shed blue-violet motes
// (flare, (0,32,193) to (127,107,227)) that hang about for 0.8 s; then at 567 ms a small burst of violet sparks flies out, with a soft
// blue-violet glow. Changes on purpose: the spiral takes 0.3 s and turns faster (1.4 turns) so it reads as a swirl and not a flick; the
// ring is tilted as a belt seen from a little above (the model's is horizontal).

const D = 1.1, GO = 0.3, TURNS = 1.5, POP = 0.46;

export const meta = {
  name: "Maim hit",
  desc: "Two blue streaks spiral in to the chest and close on it, leaving ribbons and blue-violet motes hanging, then a small burst of violet sparks. Hamstring's top rank.",
  tags: ["classic", "warrior", "melee", "impact", "hamstring", "maim", "slow", "spiral", "blue", "violet", "one-shot"],
  size: [56, 48],
  origin: [28, 24],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = the point struck (the chest). palette: the client's blue-violet by default; size: scale of the whole effect
  options: { palette: MAIM, size: 1, seed: 4 },
};

// where ribbon head j is at time s: a belt round the chest turning and closing
function head(j, s, k) {
  const u = Math.min(1, Math.max(0, s / GO)), r = 12 * k * (1 - ease.inOutQuad(u)), g = j * Math.PI + (s / GO) * TURNS * TAU * 0.5 * (1 + u * 0.5);
  return [Math.cos(g) * r, Math.sin(g) * r * 0.62, g];
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, S = o.seed;

  // the ribbons: for each head, its path over the last half second, brightest at the head, thinning behind
  for (let j = 0; j < 2; j++) {
    const LIFE = 0.5, steps = 60;
    let px = null, py = 0;
    for (let i = steps; i >= 0; i--) {
      const age = (i / steps) * LIFE, s = t - age;
      if (s < 0 || s > GO + 0.02) { px = null; continue; }
      const [x, y] = head(j, s, k), q = age / LIFE, al = (1 - q) ** 1.2;
      const c = q < 0.08 ? C[6] : q < 0.3 ? C[4] : q < 0.6 ? C[3] : C[2];
      if (px !== null) {
        p.line(px, py, x, y, c, al);
        if (q < 0.75) p.line(px, py + 1, x, y + 1, C[2], al * 0.8);
      } else tdot(p, x, y, c, al);
      px = x;
      py = y;
      if (i % 5 === 0 && q < 0.6) p.light(x, y, C[3], 0.3 * al);
    }
  }
  // the head's own glint while it flies
  if (t < GO) for (let j = 0; j < 2; j++) {
    const [x, y] = head(j, t, k);
    p.circle(x, y, 1.1, C[7], 1);
    p.glow(x, y, 6, C[4], 0.8);
  }
  // the closing flash where they meet
  const m = t - GO;
  if (m > 0) {
    p.glow(0, 0, 10 * k, C[5], 0.7 * Math.exp(-m / 0.08));
    if (m < 0.04) p.circle(0, 0, 1.8 * k, WHITE, 1);
  }

  // the motes shed along the way: blue turning violet, hanging about and fading
  for (let i = 0; i < 12; i++) {
    const R = rng(S, i), t0 = R.range(0, GO), life = R.range(0.5, 0.8), age = t - t0;
    if (age < 0 || age > life) continue;
    const j = i % 2, [hx, hy, g] = head(j, t0, k), q = age / life;
    const x = hx + Math.cos(g) * 7 * age * k + R.range(-1.5, 1.5), y = hy + Math.sin(g) * 4 * age * k - age * 4;
    const c = q < 0.3 ? C[5] : q < 0.65 ? C[4] : C[3], al = (1 - q * q) * 0.9;
    tdot(p, x, y, c, al);
    if (i % 3 === 0) tdot(p, x + 1, y, C[3], al * 0.6);
    p.light(x, y, C[3], 0.22 * al);
  }

  // the burst of violet sparks at the end
  const b = t - POP;
  if (b >= 0) {
    p.glow(0, 0, 9 * k, C[4], 0.5 * Math.exp(-b / 0.1));
    for (let i = 0; i < 10; i++) {
      const R = rng(S, 90, i), life = R.range(0.25, 0.5), q = b / life;
      if (q > 1) continue;
      const a = R.range(0, TAU), sp = R.range(40, 85) * k, drag = 2.6, f = (1 - Math.exp(-drag * b)) / drag, e = Math.exp(-drag * b);
      const x = Math.cos(a) * sp * f, y = Math.sin(a) * sp * f * 0.9;
      streak(p, x, y, Math.cos(a) * sp * e, Math.sin(a) * sp * e, q < 0.3 ? C[7] : C[6], C[4], 1 - q * q, 3);
      p.light(x, y, C[5], 0.3 * (1 - q));
    }
  }
}
