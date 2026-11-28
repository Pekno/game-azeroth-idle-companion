import { fit, burst, fly, seg, ease, TAU, WHITE } from "../../core/index.js";
import { EVISC } from "./_rogue-bleeds.js";
import { tdot } from "./_lib.js";

// The rogue's Eviscerate landing, read from the classic client's own impact (feint_impact_chest.m2, on the chest of the target and of
// the caster): a hot flash of orange and red dust swelling for an instant, a crescent ring spinning out from the chest and
// cooling white to orange to red in a third of a second, a handful of fast fire streaks (the plume sprite), and red lava lumps
// thrown out that slow under drag, arc down and fade over a second. The client's lumps are 1 to 2 px: they are drawn heavier so the
// spray reads. It plays on the chest.

const D = 1.05;

export const meta = {
  name: "Eviscerate hit",
  desc: "The finisher landing on a body: a hot orange flash, a spinning crescent ring cooling white to red, fast fire streaks and red lumps thrown out to fall away.",
  tags: ["classic", "rogue", "eviscerate", "finisher", "impact", "hit", "blood", "physical", "one-shot"],
  size: [88, 80],
  origin: [44, 32],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: EVISC, size: 1, seed: 6 },
};

// the crescent ring (shockringcrescent256: a ring thick at the top and bottom, thin at the sides, turning 6 rad/s): radius `r`, turned by `rot`
function ring(p, C, r, rot, a, hot) {
  const n = Math.ceil(r * TAU * 1.5);
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, w = Math.abs(Math.sin(g + rot)), al = a * (0.25 + 0.75 * w);
    const x = Math.cos(g) * r, y = Math.sin(g) * r * 0.82, c = hot ? (w > 0.6 ? C[7] : C[6]) : w > 0.6 ? C[5] : C[4];
    tdot(p, x, y, c, al);
    if (w > 0.4) tdot(p, x * 0.9, y * 0.9, w > 0.75 ? C[5] : C[4], al * 0.85);
    if (w > 0.7) tdot(p, x * 0.8, y * 0.8, C[3], al * 0.7);
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, k = o.size;

  // the flash: a white heart for two frames, the dust swelling 3 -> 12 px orange then red over 0.2 s
  const f = Math.exp(-t / 0.1);
  p.glow(0, 0, 18 * k, C[4], 0.6 * f);
  p.glow(0, 0, 8 * k, C[6], 0.7 * f);
  if (t < 0.07) {
    p.circle(0, 0, (t < 0.035 ? 2.5 : 1.5) * k, WHITE);
    for (let i = 1; i <= 4; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) tdot(p, dx * i * 1.4, dy * i * 1.4, i < 3 ? C[7] : C[5], 1 - i * 0.2);
  }
  const d = seg(t, 0, 0.26);
  if (d > 0 && d < 1) p.disc(0, 0, (3 + 9 * ease.outCubic(d)) * k, d < 0.4 ? C[5] : C[3], 0.32 * (1 - d) * (1 - d) + 0.03);

  // the ring, and a second thinner one behind it
  const u = seg(t, 0, 0.37);
  if (u > 0 && u < 1) ring(p, C, (1 + 12 * ease.outCubic(u)) * k, t * 6, Math.sin(u * Math.PI) ** 0.7, u < 0.3);
  const u2 = seg(t, 0.05, 0.4);
  if (u2 > 0 && u2 < 1) ring(p, C, (1 + 9 * ease.outCubic(u2)) * k, -t * 5 + 1, 0.6 * Math.sin(u2 * Math.PI), false);

  // fire streaks: the plume sprite, fast, white -> orange -> red
  burst(9, S, (R) => {
    const born = R.range(0.02, 0.1), life = R.range(0.22, 0.37), age = t - born;
    if (age < 0 || age >= life) return;
    const a = R.range(0, TAU), sp = R.range(80, 125) * k, q = age / life;
    const x = Math.cos(a) * sp * age * (1 - 0.4 * q), y = Math.sin(a) * sp * age * (1 - 0.4 * q) * 0.9;
    const L = 6 * (1 - q) + 1.5;
    p.line(x, y, x - Math.cos(a) * L, y - Math.sin(a) * L * 0.9, (v) => (q < 0.25 && v < 0.5 ? WHITE : q < 0.6 ? C[5] : C[4]), 1 - q * q);
    if (q < 0.5) p.light(x, y, C[5], 0.3 * (1 - q * 2));
  });

  // lava lumps: red, born through the first third of a second, thrown at about 64 px/s, slowed by drag and bent down by gravity
  burst(46, S + 11, (R, i) => {
    const born = Math.sqrt(R.next()) * 0.36, life = R.range(0.5, 0.68), age = t - born;
    if (age < 0 || age >= life) return;
    const a = R.range(0, TAU), sp = R.range(48, 78) * k, q = age / life;
    const vx = Math.cos(a) * sp, vy = Math.sin(a) * sp * 0.85 - 10;
    const [x, y] = fly(0, 0, vx, vy, age, 95, 1.7), al = q < 0.55 ? 1 : 1 - (q - 0.55) / 0.45;
    const c = q < 0.5 ? C[4] : q < 0.8 ? C[3] : C[2];
    tdot(p, x, y, c, al);
    if (i % 2 === 0) {
      tdot(p, x + 1, y, C[3], al);
      tdot(p, x, y + 1, C[2], al);
      tdot(p, x + 1, y + 1, C[2], al * 0.8);
      if (q < 0.4) p.px(x, y, C[5]);
    }
    if (q < 0.3) p.light(x, y, C[4], 0.14 * (1 - q * 3));
  });
}
