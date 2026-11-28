import { fit, burst, stream, fly, smooth, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { floorRing, tdot, twinkle, envelope } from "./_lib.js";
import { bodyRing } from "./_auras.js";

const D = 1.05;

// a hunter's red by default; the game passes the school's ramp for the others
const RED = ["#14040a", "#3a0a14", "#6a101c", "#a01824", "#d42a30", "#ff5a50", "#ff9a8a", "#fff0e8"];

export const meta = {
  name: "Mark",
  desc: "A mark put on an enemy that is not a curse: kind 'sigil' drops a glowing chevron over the head, 'flicker' outlines the body in flickering light, 'crack' splits the chest with a flash of cracks and falling shards.",
  tags: ["classic", "debuff", "mark", "hunter's mark", "faerie fire", "sunder", "expose", "character", "one-shot"],
  size: [64, 92],
  origin: [32, 78],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: RED, h: 28, kind: "sigil", seed: 12 },
};

// a chevron pointing down, its tip at (x, y): arms `w` wide and 2 px thick, lit on the top edge
export function chevron(p, x, y, w, C, a, hot) {
  for (let i = 0; i <= w; i++) {
    for (const s of [-1, 1]) {
      const px = x + s * i, py = y - (w - i) * 0.9;
      tdot(p, px, py - 1, hot ? WHITE : C[6], a);
      tdot(p, px, py, hot ? C[7] : C[5], a);
      tdot(p, px, py + 1, C[4], a * 0.9);
    }
  }
  p.glow(x, y - w * 0.5, 7 + w, C[4], 0.5 * a);
}

function sigil(p, t, o, C, h, front) {
  if (!front) return;
  const land = 0.16, hover = Math.sin(t * 9) * 0.8 * smooth(land, land + 0.1, t);
  const drop = 1 - ease.outBack(Math.min(1, t / land), 1.6), y = -h - 5 - drop * 12 + hover;
  const a = smooth(0, 0.06, t) * (1 - smooth(D - 0.3, D - 0.04, t)), flash = Math.exp(-Math.max(0, t - land) * 14) * (t >= land * 0.8 ? 1 : 0);
  if (a <= 0.02) return;
  // the sigil: two chevrons, the upper one fainter, a pip beneath the lower tip
  chevron(p, 0, y, 5, C, a, flash > 0.3);
  chevron(p, 0, y - 5, 5, C, a * 0.55, false);
  tdot(p, 0, y + 3, C[6], a);
  p.glow(0, y, 14, C[4], 0.35 * a * (0.85 + 0.15 * Math.sin(t * 14)));
  // the landing: a flash and a star, a ring on the head's level
  if (t >= land * 0.8) {
    p.glow(0, y, 18, C[5], 0.8 * flash);
    if (flash > 0.3) sparkle(p, 0, y, 7 * flash, C[6], C[5], 0.6);
    const ru = seg(t, land * 0.8, land * 0.8 + 0.4);
    if (ru > 0 && ru < 1) bodyRing(p, 0, y + 2, 4 + ru * 9, 0.3, C[6], 1 - ru, false);
  }
  // sparks shed by the sigil, drifting down
  stream(t, land, D - 0.5, 14, o.seed, (g) => g.range(0.3, 0.5), (age, life, R) => {
    const q = age / life, x = R.range(-6, 6), y0 = y + R.range(-1, 4);
    tdot(p, x, y0 + q * R.range(6, 12), q < 0.3 ? C[7] : C[5], Math.sin(q * Math.PI) * a);
  });
}

// flicker: the body outlined in unsteady light, at a 12 fps stutter
function flicker(p, t, o, C, h, front) {
  const f = Math.floor(t * 14), env = envelope(t, 0, D, 0.12), cy = -h * 0.5, rx = 9.5, ry = h * 0.56 + 1;
  const n = 64;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, front_ = Math.sin(a) >= -0.2;
    if (front_ !== front) continue;
    const jit = (((i * 13 + f * 17) % 5) - 2) * 0.3, x = Math.cos(a) * (rx + jit), y = cy + Math.sin(a) * (ry + jit);
    // a thin steady outline, and bright runs of it that flare and move on every frame
    tdot(p, x, y, C[4], env * 0.4);
    const run = Math.floor(i / 5) * 3 + f * 2, lit = run % 5 < 2;
    if (lit) {
      tdot(p, x, y, (i + f) % 5 === 0 ? WHITE : C[6], env * (front ? 0.95 : 0.7));
      p.light(x, y, C[5], 0.25 * env);
    }
  }
  if (!front) {
    p.glow(0, cy, 19, C[4], 0.22 * env * (0.8 + 0.2 * Math.sin(f * 2.1)));
    return;
  }
  // a fluttering wash on the body itself and a few motes lifting off it
  p.glow(0, cy, 12, C[5], 0.2 * env * (0.7 + 0.3 * Math.sin(f * 3.3)));
  stream(t, 0.1, D - 0.5, 12, o.seed, (g) => g.range(0.3, 0.45), (age, life, R) => {
    const q = age / life, x = R.range(-8, 8), y = -R.range(0.1, 0.9) * h - q * 8;
    tdot(p, x, y, q < 0.4 ? C[7] : C[6], Math.sin(q * Math.PI) * 0.9);
    p.light(x, y, C[5], 0.3 * Math.sin(q * Math.PI));
  });
}

// crack: a flash on the chest, jagged cracks run out of it and darken, shards fall
function crack(p, t, o, C, h, front) {
  if (!front) {
    const ru = seg(t, 0.02, 0.45);
    if (ru > 0 && ru < 1) floorRing(p, 0, 0, 4 + ease.outCubic(ru) * 11, 0.3, C[5], (1 - ru) * 0.8, true);
    return;
  }
  const cy = -h * 0.55, hit = 0.05;
  if (t >= hit) {
    const u = t - hit;
    p.glow(0, cy, 20, C[5], 0.9 * Math.exp(-u * 8));
    p.glow(0, cy, 9, WHITE, 0.8 * Math.exp(-u * 22));
    if (u < 0.12) sparkle(p, 0, cy, 9 * (1 - u / 0.12) + 1, C[6], C[5], 0.7);
    // the cracks: grow quickly, hold hot, then cool and fade
    const grow = Math.min(1, u / 0.1), hot = Math.exp(-u * 5), fade = 1 - smooth(0.55, D - 0.1, t);
    burst(6, o.seed, (R) => {
      const ang = (i0) => i0, base = R.range(0, TAU) + 0.0, L = R.range(7, 13) * grow;
      void ang;
      let x = 0, y = cy, a = base;
      for (let s = 0; s < L; s += 1.2) {
        a += R.range(-0.7, 0.7);
        x += Math.cos(a) * 1.2;
        y += Math.sin(a) * 1.2 * 0.9;
        const q = s / 13;
        tdot(p, x, y, hot > 0.5 && q < 0.5 ? WHITE : hot > 0.2 ? C[6] : C[5], fade * (1 - q * 0.5));
        if (hot > 0.35) p.light(x, y, C[5], 0.25 * hot);
      }
    });
  }
  // shards knocked loose, falling
  burst(9, o.seed + 1, (R) => {
    const u = t - hit, life = R.range(0.35, 0.6);
    if (u < 0 || u > life) return;
    const a = R.range(-Math.PI * 0.9, -Math.PI * 0.1), sp = R.range(25, 70);
    const [x, y] = fly(R.range(-3, 3), cy + R.range(-3, 3), Math.cos(a) * sp, Math.sin(a) * sp, u, 300, 2), q = u / life;
    tdot(p, x, y, q < 0.3 ? WHITE : C[6], 1 - q * q);
    tdot(p, x, y + 1, C[5], (1 - q * q) * 0.7);
  });
  void twinkle;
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
  else sigil(p, t, o, C, h, true);
}
