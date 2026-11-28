import { fit, burst, smooth, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";

const D = 0.7, N = 9;

export const meta = {
  name: "Leech return",
  desc: "Life drawn back from a struck target to the caster: a puff of the school's light at the target (the origin), motes peel off it and curve away to the hand dx, dy away, quickening as they go, and wink out in a small flare there.",
  tags: ["classic", "leech", "drain", "return", "life steal", "directional", "one-shot"],
  size: [128, 96],
  origin: [64, 48],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: SCHOOL.shadow, dx: -46, dy: 4, seed: 6 },
};

// mote i: its own start, delay, bow and speed
function mote(R, o) {
  const delay = R.range(0, 0.14), L = Math.hypot(o.dx, o.dy) || 1, bow = R.range(-0.4, 0.4) * L * 0.5;
  return { delay, dur: R.range(0.26, 0.34), bow, ox: R.range(-3, 3), oy: R.range(-5, 5), nx: -o.dy / L, ny: o.dx / L };
}
function pos(m, u, o) {
  const k = Math.sin(u * Math.PI) * m.bow;
  return [m.ox * (1 - u) + o.dx * u + m.nx * k, m.oy * (1 - u) + o.dy * u + m.ny * k];
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  // at the target: the light is torn out of it
  if (t < 0.22) {
    const k = 1 - t / 0.22;
    p.glow(0, 0, 18, C[4], 0.6 * k);
    p.glow(0, 0, 8, C[6], 0.7 * k * k);
  }
  burst(N, o.seed, (R) => {
    const m = mote(R, o), age = t - m.delay;
    if (age < 0) return;
    const u = ease.inQuad(Math.min(1, age / m.dur)) * 0.5 + Math.min(1, age / m.dur) * 0.5;
    if (age > m.dur + 0.02) return;
    // its tail: the same path a few steps behind, fading
    for (let k = 9; k >= 1; k--) {
      const uk = Math.max(0, u - k * 0.03), [x, y] = pos(m, uk, o), a = (1 - k / 10) * 0.9;
      tdot(p, x, y, k < 3 ? C[7] : k < 6 ? C[6] : C[5], a);
      if (k < 5) tdot(p, x, y + 1, C[5], a * 0.6);
    }
    const [x, y] = pos(m, u, o), end = age > m.dur ? 0 : 1;
    if (end) {
      tdot(p, x, y, WHITE, 1);
      tdot(p, x + 1, y, C[7], 1);
      tdot(p, x, y + 1, C[6], 0.9);
      tdot(p, x - 1, y, C[6], 0.7);
      p.light(x, y, C[5], 0.5);
    }
  });
  // at the hand: a flare that grows with every mote that lands
  burst(N, o.seed, (R) => {
    const m = mote(R, o), landed = t - (m.delay + m.dur);
    if (landed < 0 || landed > 0.16) return;
    const q = landed / 0.16;
    sparkle(p, o.dx, o.dy, 2 * (1 - q) + 1, C[6], C[5], 0.25 * (1 - q));
    p.glow(o.dx, o.dy, 8, C[5], 0.22 * (1 - q));
  });
  void smooth; void seg; void TAU;
}
