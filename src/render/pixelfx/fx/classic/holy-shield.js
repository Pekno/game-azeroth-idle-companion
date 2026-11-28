import { fit, burst, stream, smooth, seg, ease, fly, flyV, sparkle, flare, TAU, WHITE, mix, hex } from "../../core/index.js";
import { SCHOOL, tdot, twinkle, puff } from "./_lib.js";

// Holy Shield going up, read from the classic client's own models: holy_impactdd_high_chest.m2 on the left hand (0.93 s) and
// holy_impactdd_high_base.m2 at the feet (1.67 s). On the hand, the shield's: a pale lens-flare disc (32 px, tinted #fff1c8, in at
// 0.13 s, out by 0.8 s); a huge yellow glow-star (glowstar_yellow, 10 -> 40 px -> 0, 0.4 s) with a smaller spinning one (3 -> 15 px),
// and a star flash of long rays (starflashyellowa, 2 -> 27 px, 0.5 s, pulled in a little) at the same instant; two spirals of tiny
// white-gold sparkles (starflashyellow, 1.3 px, up to 250 a second) thrown off at 20 to 53 px/s from two turning bones (423 degrees
// in 0.93 s) and falling; a spray of gold-to-orange specks (grad2db, 20 px/s, slowing); two short gold streaks (ribbonblur1bea_gold)
// and four puffs of dusty gold (clouds8x8, #969100 -> #8b5810 -> #d4833a, 3 to 9 px, 20 to 29 % alpha). At the feet, from 0.6 s, a
// bed of the same tiny sparkles falling over 6 x 9 px of ground.
// On purpose: the sparkles are a few dozen, the flash's long rays are a few pixels longer so they read at 28 px a body.

const D = 1.75;

export const meta = {
  name: "Holy Shield (a flash on the shield, sparkles at the feet)",
  desc: "Holy Shield: a golden-white star flashes on the shield hand in a soft disc, sparkles and gold specks fly off it and fall, dusty gold drifts, and sparkles fall round the feet.",
  tags: ["classic", "holy", "paladin", "holy shield", "buff", "shield", "flash", "sparkle", "one-shot"],
  size: [96, 96],
  origin: [48, 40],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the holy gold; drop: how far the feet are under the shield hand (px); bed: 1 for the bed of sparkles falling round the feet, 0 for
  // the flash on the hand alone (the chest hit on a body, holy_impactdd_high_chest: Holy Nova's)
  options: { palette: SCHOOL.holy, drop: 30, bed: 1, seed: 35 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;

  // the lens-flare disc: a pale disc with a ring in it, in at 0.13 s, held to 0.27 s, out at 0.8 s
  const wd = t < 0.134 ? t / 0.134 : t < 0.267 ? 1 : Math.max(0, 1 - (t - 0.267) / 0.533);
  if (wd > 0.01) {
    const r = 15 + 1.5 * Math.sin(t * 6);
    p.disc(0, 0, r, hex("#fff1c8"), 0.08 * wd);
    const n = Math.ceil(r * TAU * 1.2);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * r * 0.82, Math.sin(g) * r * 0.82, C[6], 0.35 * wd);
    }
    p.glow(0, 0, r * 1.2, C[4], 0.1 * wd);
  }

  // the star flash: rays pulled in a little and thinning (starflashyellowa 2 -> 27 px over 0.5 s from 0.07 s)
  const fl = seg(t, 0.07, 0.57);
  if (fl > 0 && fl < 1) {
    const L = 2 + 13 * Math.sin(Math.min(1, fl * 1.5) * Math.PI * 0.5) * (1 - ease.inQuad(Math.max(0, (fl - 0.3) / 0.7)));
    const a = 1 - ease.inQuad(fl);
    flare(p, 0, 0, L * 1.6, a, o.palette);
    p.glow(0, 0, 5 + L * 0.3, C[5], 0.18 * a);
  }

  // the big yellow glow-star (10 -> 40 px -> 0 over 0.4 s from 0.07 s), a four-pointed star with a hot heart, and its small spinning twin
  const g1 = seg(t, 0.07, 0.47);
  if (g1 > 0 && g1 < 1) {
    const sz = 5 + 15 * Math.sin(Math.min(1, g1 * 1.6) * Math.PI * 0.5) * (1 - ease.inCubic(g1)), a = 1 - ease.inQuad(g1);
    p.glow(0, 0, sz * 1.1, C[4], 0.22 * a);
    p.glow(0, 0, sz * 0.5, C[6], 0.25 * a);
    sparkle(p, 0, 0, Math.max(2, sz * 0.9), C[6], WHITE, a);
    p.circle(0, 0, Math.max(0.8, sz * 0.18), WHITE, a);
  }
  const g2 = seg(t, 0.07, 0.42);
  if (g2 > 0 && g2 < 1) {
    const sz = 2 + 7 * Math.sin(g2 * Math.PI), a = 1 - g2 * g2;
    p.glow(0, 0, sz, C[5], 0.5 * a);
    sparkle(p, 0, 0, sz * 0.8, C[5], C[6], a);
  }

  // two spirals of sparkles thrown off the turning bones and falling (20 to 53 px/s, a gravity of 83 px/s^2, 0.75 s of life)
  for (let k = 0; k < 2; k++) {
    stream(t, 0.04, 0.9, 38, S + k, 0.75, (age, life, R, i) => {
      const born = t - age;
      // the rate peaks round 0.25 s and thins away: keep some births more likely by their time
      const peak = 1 - Math.min(1, Math.abs(born - 0.25) / 0.65);
      if (R.next() > 0.25 + 0.75 * peak) return;
      const ang = k * Math.PI + born * TAU * 2.2 + R.range(-0.3, 0.3), sp = R.range(20, 55) * (0.6 + 0.6 * (1 - Math.abs(born - 0.3) / 0.6));
      const [x, y] = fly(0, 0, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.9 - 6, age, 83, 0.4), q = age / life;
      const a = 1 - q * q;
      tdot(p, x, y, q < 0.35 ? WHITE : C[6], a);
      if (q < 0.5) tdot(p, x - Math.cos(ang) * 1, y - Math.sin(ang) * 1, C[5], a * 0.6);
      p.light(x, y, C[5], 0.3 * a);
    });
  }

  // gold specks flying out and slowing (white -> #ffba00 -> #ff7200, 20 px/s, drag 0.5)
  burst(16, S + 2, (R) => {
    const t0 = R.range(0.1, 0.34), life = R.range(0.7, 1.0), age = t - t0;
    if (age < 0 || age > life) return;
    const ang = R.range(0, TAU), sp = R.range(14, 26), [x, y] = fly(0, 0, Math.cos(ang) * sp, Math.sin(ang) * sp, age, 0, 0.5), q = age / life;
    const c = q < 0.25 ? WHITE : q < 0.6 ? hex("#ffba00") : hex("#ff7200");
    tdot(p, x, y, c, 1 - q * q);
    if (q < 0.5) p.light(x, y, C[4], 0.25 * (1 - q));
  });

  // two short gold streaks flung out (ribbonblur1bea_gold, 40 px/s)
  burst(3, S + 3, (R, i) => {
    const t0 = 0.03 + i * 0.05, life = 0.3, age = t - t0;
    if (age < 0 || age > life) return;
    const ang = R.range(-Math.PI * 0.9, -Math.PI * 0.1), d = 40 * age, q = age / life;
    const x = Math.cos(ang) * d, y = Math.sin(ang) * d;
    p.line(x - Math.cos(ang) * 6 * (1 - q), y - Math.sin(ang) * 6 * (1 - q), x, y, (u) => (u > 0.7 ? C[6] : C[4]), (1 - q) * (0.3 + 0.7));
  });

  // four puffs of dusty gold drifting off the hand (3 to 9 px, 20 to 29 % alpha, 3 to 15 px/s)
  burst(4, S + 4, (R, i) => {
    const t0 = 0.2 + i * 0.03, life = 1 + i * 0.04, age = t - t0;
    if (age < 0 || age > life) return;
    const ang = R.range(0, TAU), sp = [4, 10, 15, 19][i], q = age / life, [x, y] = fly(0, 0, Math.cos(ang) * sp, Math.sin(ang) * sp - 2, age, 0, 1);
    const c = q < 0.5 ? mix(hex("#e8d048"), hex("#c08a28"), q * 2) : mix(hex("#a8701c"), hex("#d4833a"), (q - 0.5) * 2);
    puff(p, x, y, 2 + 2.5 * Math.sin(Math.min(1, q * 1.2) * Math.PI * 0.6), c, mix(c, C[5], 0.4), 0.13 * Math.sin(q * Math.PI));
  });

  // the bed of sparkles falling round the feet (from 0.6 s, 6 x 9 px of ground, 0.3 s of life, 83 px/s^2)
  const fy = o.drop;
  if (o.bed) stream(t, 0.6, 1.45, 34, S + 5, 0.32, (age, life, R) => {
    const born = t - age, rate = born < 0.8 ? (born - 0.6) / 0.2 : born < 1.1 ? 1 : Math.max(0, 1 - (born - 1.1) / 0.35);
    if (R.next() > rate) return;
    const q = age / life, x = R.range(-7, 7), y = fy - 3 - R.range(0, 5) + 0.5 * 40 * age * age - age * R.range(10, 22);
    tdot(p, x, y, q < 0.5 ? WHITE : C[6], 1 - q * q);
    if (R.next() > 0.6) twinkle(p, x, y - 1, 1, C, 0.7 * (1 - q));
    p.light(x, y, C[5], 0.2 * (1 - q));
  });
}
