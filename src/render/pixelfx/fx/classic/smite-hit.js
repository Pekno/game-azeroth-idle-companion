import { fit, burst, stream, seg, ease, fly, TAU, WHITE, hex, mix } from "../../core/index.js";
import { SCHOOL, tdot, twinkle, puff } from "./_lib.js";
import { starFlash } from "./_strikes.js";

// Smite landing, read from the classic client's own impact model (spells/holysmite_low_chest.m2, on the target's chest, 1.13 s):
// a yellow glow-star (glowstar_yellow, a four-pointed star with a hot heart) swells from 10 to 33 px and shrinks away in 0.4 s,
// a smaller one (3 to 7 px, spinning) born with it; a star flash of long rays (starflashyellowa, 2 to 17 px, 0.5 s, pulled a little
// inward); two bones turning 424 degrees in the sequence throw tiny white-gold sparkles (starflashyellow, 1.3 px, falling at 83 px/s^2);
// a few dust puffs of dim gold (dust1_a, #969100 to #d4833a, 2 to 5 px at 20 to 29 % alpha) drift off; a spray of orange specks
// (grad2db) at 20 px/s; and a trickle of small white stars (star5a, starflashyellow) is pulled into the chest, 50 a second, in the
// first third of a second and again at the end of the sequence.
// It is the paladin's Holy Shield flash (holy-shield.js) one size down: one big star, no lens-flare disc, no bed of sparkles.
// On purpose: the glow-star is 34 px across at its peak, not 66 (a body is 28 px tall), the sparkles are a few dozen and a pixel bigger.
// Changed on purpose (the owner, 2026-11-25: « lower the sparkle effects, and the effect on the target should be an X drawn on the target
// with light »): the big star flare is an X of holy light, two diagonal strokes drawn on the chest from their ends to the middle and
// holding, then fading, over a soft pool of gold; the sparkles, specks, dust and pulled-in stars are a fifth of what they were.

const D = 1.45;

export const meta = {
  name: "Smite (a gold star on the chest)",
  desc: "Smite landing: an X of holy light is drawn across the chest and holds, a soft gold glow behind it, a few white-gold sparkles fly off and fall.",
  tags: ["classic", "holy", "priest", "smite", "impact", "hit", "star", "flash", "sparkle", "one-shot"],
  size: [96, 96],
  origin: [48, 48],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the holy gold; size: scale of the stars; fall: the sparkles' gravity (px/s^2)
  options: { palette: SCHOOL.holy, size: 1, fall: 83, seed: 11 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, z = o.size;

  // ---- the X: two diagonal strokes of light drawn on the chest from their ends to the middle (0.12 s), held bright, fading by 0.9 s
  const draw1 = seg(t, 0, 0.12), hold = 1 - ease.inQuad(seg(t, 0.35, 0.95));
  if (hold > 0.02) {
    const arm = 8.5 * z, grow = ease.outCubic(draw1);
    p.glow(0, 0, arm * 1.7, C[4], 0.3 * hold * Math.min(1, draw1 * 2));
    p.glow(0, 0, arm * 0.8, C[5], 0.32 * hold);
    for (const sgn of [-1, 1]) {
      // each stroke is two halves, drawn from the ends in toward the crossing
      for (const e of [-1, 1]) {
        const ax = e * arm, ay = sgn * e * arm * 0.9, bx = ax * (1 - grow), by = ay * (1 - grow);
        p.glowLine(ax, ay, bx, by, 2.2 * z, C[4], 0.5 * hold);
        p.line(ax, ay, bx, by, C[6], hold);
        p.line(ax, ay + 1, bx, by + 1, C[5], hold * 0.7);
      }
    }
    // the heart where the strokes cross, and the tips' glints
    p.circle(0, 0, 1.6 * z, WHITE, hold * Math.min(1, draw1 * 3));
    if (draw1 > 0.9) for (const [gx, gy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tdot(p, gx * arm, gy * arm * 0.9, WHITE, hold);
    p.light(0, 0, C[5], 0.35 * hold);
  }
  // a soft flare as it is struck
  const g1 = seg(t, -0.001, 0.3);
  if (g1 > 0 && g1 < 1) p.glow(0, 0, (6 + 8 * Math.sin(g1 * Math.PI * 0.5)) * z, C[5], 0.4 * (1 - g1));

  // ---- the sparkles thrown off the two turning bones, falling (1.3 px, 83 px/s^2, 0.75 s of life), two spirals half a turn apart
  for (let k = 0; k < 2; k++) {
    stream(t, 0.02, 0.55, 12, S + k, 0.75, (age, life, R) => {
      const born = t - age, ang = k * Math.PI + born * TAU * 2.4 + R.range(-0.3, 0.3), sp = R.range(18, 56) * z;
      const [x, y] = fly(0, 0, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.9 - 8, age, o.fall, 0.5), q = age / life, a = 1 - q * q;
      tdot(p, x, y, q < 0.2 ? WHITE : q < 0.6 ? C[6] : C[5], a);
      if (q < 0.5) tdot(p, x - Math.cos(ang) * 1, y - Math.sin(ang) * 1, C[5], a * 0.55);
      if (R.next() > 0.7) twinkle(p, x, y - 1, 1, C, 0.55 * a);
      p.light(x, y, C[5], 0.28 * a);
    });
  }

  // ---- orange specks flung out and slowing (grad2db: white -> #ffba00 -> #ff7200, 20 px/s, 1 s)
  burst(4, S + 3, (R) => {
    const t0 = R.range(0.02, 0.2), life = R.range(0.7, 1.0), age = t - t0;
    if (age < 0 || age > life) return;
    const ang = R.range(0, TAU), sp = R.range(14, 28) * z, [x, y] = fly(0, 0, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.9, age, 0, 1), q = age / life;
    tdot(p, x, y, q < 0.25 ? WHITE : q < 0.6 ? hex("#ffba00") : hex("#ff7200"), 1 - q * q);
    if (q < 0.5) p.light(x, y, C[4], 0.22 * (1 - q));
  });

  // ---- three puffs of dim gold dust (dust1_a, 20 to 29 % alpha, 3 to 10 px/s, 1 s)
  burst(2, S + 4, (R, i) => {
    const t0 = 0.05 + i * 0.04, life = 1 + i * 0.03, age = t - t0;
    if (age < 0 || age > life) return;
    const ang = R.range(0, TAU), sp = [4, 3, 10, 9][i] * z, q = age / life, [x, y] = fly(0, 0, Math.cos(ang) * sp, Math.sin(ang) * sp * 0.8 - 2, age, 0, 1);
    const c = q < 0.5 ? mix(hex("#e8d048"), hex("#d09a30"), q * 2) : mix(hex("#c08a28"), hex("#d4833a"), (q - 0.5) * 2);
    puff(p, x, y, 1.8 + 2.4 * Math.sin(Math.min(1, q * 1.3) * Math.PI * 0.6), c, mix(c, C[5], 0.5), 0.14 * Math.sin(q * Math.PI));
  });

  // ---- small stars pulled into the chest (50 a second in 0 to 0.33 s and again from 0.8 s; -7 px/s)
  for (const [t0, t1] of [[0, 0.33], [0.7, 0.95]]) {
    stream(t, t0, t1, 8, S + 6 + t0, 0.45, (age, life, R) => {
      const q = age / life, a0 = R.range(0, TAU), r0 = R.range(5, 11) * z, r = r0 * (1 - 0.55 * q);
      const x = Math.cos(a0) * r, y = Math.sin(a0) * r * 0.9, al = Math.sin(q * Math.PI);
      tdot(p, x, y, q < 0.5 ? WHITE : C[6], al);
      if (R.next() > 0.6) twinkle(p, x, y, 1, C, 0.6 * al);
    });
  }

  // a last glint on the chest while the sequence ends
  const e = seg(t, 0.55, 1.3);
  if (e > 0 && e < 1) p.glow(0, 0, 6, C[4], 0.12 * Math.sin(e * Math.PI));
}
