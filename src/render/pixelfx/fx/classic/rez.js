import { fit, cycle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, tdot, twinkle } from "./_lib.js";

const D = 2;

export const meta = {
  name: "Resurrection",
  desc: "Light pouring onto a fallen body lying on the ground (the origin is its feet-line): a soft column of golden light comes down from above, streaks run down it, motes rise off the body and a pool of light breathes round it. Loops.",
  tags: ["classic", "holy", "resurrection", "revive", "rez", "column", "character", "loop"],
  size: [72, 104],
  origin: [36, 92],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  options: { palette: SCHOOL.holy, h: 28, seed: 14 },
};

const TOP = -78, HALF = 9;

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), ph = (t / D) * TAU;
  const breathe = 0.85 + 0.15 * Math.sin(ph);
  // the column: a translucent shaft, bright at the heart and thinning with height, streaks sliding down it
  p.each(-HALF - 1, TOP, HALF + 1, 2, (x, y, sx, sy) => {
    const e = Math.abs(x) / HALF;
    if (e >= 1) return;
    const up = (y - TOP) / -TOP, fade = Math.min(1, (y - TOP) / 24) * (0.35 + 0.65 * up);
    const streak = 0.55 + 0.45 * Math.sin(x * 1.7 + (y * 0.16 - 2 * ph));
    const a = 0.22 * breathe * (1 - e * e) * fade * streak;
    if (a > 0.004) p.blendPx(sx, sy, e < 0.3 ? C[6] : C[5], a);
  });
  p.glowLine(0, TOP + 20, 0, -3, 9, C[4], 0.22 * breathe);
  // the pool on the ground
  p.glow(0, 0, 28, C[4], 0.35 * breathe);
  p.glow(0, -2, 15, C[5], 0.3 * breathe);
  floorRing(p, 0, 0, 17, 0.28, (g) => (Math.sin(g * 5 + ph) > 0.2 ? C[6] : C[4]), 0.55, true);
  floorRing(p, 0, 0, 10, 0.28, C[5], 0.45, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), ph = (t / D) * TAU;
  const breathe = 0.85 + 0.15 * Math.sin(ph);
  floorRing(p, 0, 0, 17, 0.28, (g) => (Math.sin(g * 5 + ph) > 0.2 ? WHITE : C[5]), 0.75, false);
  floorRing(p, 0, 0, 10, 0.28, C[6], 0.55, false);
  // light falling down the shaft: bright specks that slide onto the body
  cycle(t, D, 12, o.seed, (g) => g.range(0.8, 1.2), (age, life, R) => {
    const q = age / life, x = R.range(-6, 6), y = TOP + 8 + (-TOP - 12) * q * q;
    const a = Math.sin(Math.min(1, q * 3) * Math.PI * 0.5) * (1 - q * q);
    tdot(p, x, y, q < 0.5 ? C[7] : C[6], a);
    tdot(p, x, y - 1, C[5], a * 0.6);
    tdot(p, x, y - 2, C[4], a * 0.3);
    p.light(x, y, C[5], 0.3 * a);
  });
  // the glow settling on the body, white-hot at the heart
  p.glow(0, -3, 12, C[6], 0.4 * breathe);
  p.glow(0, -3, 6, WHITE, 0.3 * breathe);
  // motes rising off the body, swaying
  cycle(t, D, 10, o.seed + 1, (g) => g.range(0.9, 1.3), (age, life, R) => {
    const q = age / life, x = R.range(-12, 12) + Math.sin(q * 5 + R.range(0, TAU)) * 2, y = -3 - q * R.range(26, 46);
    const a = Math.min(1, q * 6) * (1 - q * q);
    tdot(p, x, y, WHITE, a);
    tdot(p, x, y + 1, C[6], a * 0.8);
    tdot(p, x, y + 2, C[5], a * 0.5);
    p.light(x, y, C[5], 0.35 * a);
  });
  cycle(t, D, 3, o.seed + 2, 0.55, (age, life, R) => {
    const q = age / life;
    twinkle(p, R.range(-10, 10), -R.range(3, 20), 1.3 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI) * 0.9);
  });
}
