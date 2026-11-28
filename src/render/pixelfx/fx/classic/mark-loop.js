import { fit, fly, rng, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { steady } from "./_auras.js";
import { chevron } from "./mark.js";

const D = 2.4, STEPS = 24;

// a hunter's red by default; the game passes the school's ramp for the others
const RED = ["#14040a", "#3a0a14", "#6a101c", "#a01824", "#d42a30", "#ff5a50", "#ff9a8a", "#fff0e8"];

export const meta = {
  name: "Mark, lasting",
  desc: "A mark held on an enemy: kind 'sigil' bobs a glowing chevron over the head, 'flicker' outlines the body in flickering light, 'crack' glows cracks on the chest. Loops.",
  tags: ["classic", "debuff", "mark", "hunter's mark", "faerie fire", "sunder", "expose", "character", "loop"],
  size: [64, 92],
  origin: [32, 78],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: RED, h: 28, kind: "sigil", seed: 12 },
};

// sigil: the two chevrons and the pip held over the head, bobbing gently, the light pulsing
function sigil(p, t, o, C, h) {
  const ph = (t / D) * TAU, y = -h - 5 + Math.sin(ph * 2) * 1.2, pulse = 0.5 + 0.5 * Math.sin(ph * 5);
  chevron(p, 0, y, 5, C, 0.9, false);
  chevron(p, 0, y - 5, 5, C, 0.35 + 0.25 * pulse, false);
  tdot(p, 0, y + 3, C[6], 0.7 + 0.3 * pulse);
  p.glow(0, y, 14, C[4], 0.22 + 0.1 * pulse);
  // a spark shed now and then, drifting down off it
  steady(t, D, 3, o.seed, 0.8, (age, life, R) => {
    const q = age / life, x = R.range(-5, 5), y0 = y + R.range(0, 3);
    tdot(p, x, y0 + q * R.range(7, 12), q < 0.3 ? C[7] : C[5], Math.sin(q * Math.PI) * 0.8);
  });
}

// flicker: the body outlined in unsteady light, stepping ten times a second, bright runs of it moving on every step
function flicker(p, t, o, C, h, front) {
  const f = Math.floor((t / D) * STEPS) % STEPS, cy = -h * 0.5, rx = 9.5, ry = h * 0.56 + 1, n = 64;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    if ((Math.sin(a) >= -0.2) !== front) continue;
    const jit = (((i * 13 + f * 17) % 5) - 2) * 0.3, x = Math.cos(a) * (rx + jit), y = cy + Math.sin(a) * (ry + jit);
    tdot(p, x, y, C[3], 0.35);
    const lit = (Math.floor(i / 5) * 3 + f * 2) % 6 < 2;
    if (lit) {
      tdot(p, x, y, (i + f) % 7 === 0 ? C[7] : C[6], front ? 0.85 : 0.6);
      p.light(x, y, C[5], 0.2);
    }
  }
  const wash = 0.75 + 0.25 * Math.sin((f / STEPS) * TAU * 3);
  if (!front) p.glow(0, cy, 19, C[4], 0.16 * wash);
  else p.glow(0, cy, 12, C[5], 0.14 * wash);
}

// crack: a few dim cracks glowing on the chest, a small shard knocked loose now and then
function crack(p, t, o, C, h, front) {
  if (!front) return;
  const ph = (t / D) * TAU, cy = -h * 0.55;
  p.glow(0, cy, 11, C[4], 0.2 + 0.07 * Math.sin(ph * 2));
  const ends = [];
  for (let i = 0; i < 5; i++) {
    const R = rng(o.seed, i);
    let x = 0, y = cy, a = (i / 5) * TAU + R.range(-0.4, 0.4);
    const L = R.range(6, 11), glow = 0.55 + 0.25 * Math.sin(ph * 2 + i * 1.7);
    for (let s = 0; s < L; s += 1.2) {
      a += R.range(-0.7, 0.7);
      x += Math.cos(a) * 1.2;
      y += Math.sin(a) * 1.2 * 0.9;
      const q = s / L;
      tdot(p, x, y, q < 0.35 ? C[6] : C[5], glow * (1 - q * 0.5));
      if (q < 0.7 && s % 2.4 < 1.2) p.light(x, y, C[5], 0.12 * glow);
    }
    ends.push([x, y]);
  }
  // the shard: it comes off the end of a crack and falls, a hot head and a dim one beneath
  steady(t, D, 2, o.seed + 1, 0.6, (age, life, R, i) => {
    const [ex, ey] = ends[(i * 2 + 1) % ends.length], [x, y] = fly(ex, ey, R.range(-12, 12), -R.range(5, 20), age, 300, 2), q = age / life;
    tdot(p, x, y, q < 0.3 ? WHITE : C[6], 1 - q * q);
    tdot(p, x + 1, y, C[5], (1 - q * q) * 0.8);
    tdot(p, x, y + 1, C[5], (1 - q * q) * 0.7);
    p.light(x, y, C[5], 0.2 * (1 - q));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  if (o.kind === "flicker") flicker(p, t, o, C, h, false);
  else if (o.kind === "crack") crack(p, t, o, C, h, false);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  if (o.kind === "flicker") flicker(p, t, o, C, h, true);
  else if (o.kind === "crack") crack(p, t, o, C, h, true);
  else sigil(p, t, o, C, h);
}
