import { fit, burst, fly, seg, ease, TAU } from "../../core/index.js";
import { BLOOD, bloodDrop } from "./_rogue-bleeds.js";

// The rogue's bleeds bursting on a body, read from the classic client's own bloodyexplosion.m2 (Rupture, Garrote, Hemorrhage): twelve
// little jets of blood-red spurts on bones that each turn half a circle in two thirds of a second, so the spray swings round
// as it goes (spirals, not a starburst), spitting for about 0.4 s and falling under gravity, with a blood-red flash on the body
// (the spell's own tint, 0xEC3200). It plays where the blow lands, on the chest. The client's spurts are barely a pixel at this
// scale, so they are drawn as 1 to 2 px drops, a touch faster and heavier than the model's, with a thin red mist behind them.

const D = 1;

export const meta = {
  name: "Bloody explosion",
  desc: "A bleed bursting on a body: a red flash and a spray of blood drops thrown out all round in swinging spirals, falling and fading, with a faint red mist.",
  tags: ["classic", "rogue", "bleed", "blood", "rupture", "garrote", "hemorrhage", "impact", "physical", "one-shot"],
  size: [72, 72],
  origin: [36, 26],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // amount: the share of the jets that spit (1 the client's twelve; the warrior's Rend and Execute 0.55, Bloodthirst 0.3)
  options: { palette: BLOOD, size: 1, amount: 1, seed: 7 },
};

const JETS = 14, DROPS = 7;

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, k = o.size, amount = o.amount ?? 1;

  // the flash on the body: a hot red glow that settles at once, then a faint mist of blood swelling and thinning
  const hot = Math.exp(-t / 0.12);
  p.glow(0, 0, 20 * k, C[4], 0.7 * hot * amount);
  p.glow(0, 0, 9 * k, C[6], 0.7 * hot * amount);
  if (t < 0.07) {
    p.px(0, 0, C[7]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) p.px(dx, dy, C[6]);
    if (t < 0.035) for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) p.px(dx, dy, C[5]);
  }
  const mist = seg(t, 0, 0.5);
  if (mist > 0 && mist < 1) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.6, r = (2 + 9 * ease.outCubic(mist)) * k;
      p.disc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.45, (3 + 3 * mist) * k, C[2], 0.4 * (1 - mist) * (1 - mist));
    }
  }

  // the jets: each leaves the chest along its own bone, which turns while it spits, so each drop flies on the line it was born on
  burst(JETS, S, (R, j) => {
    // the jets that stay dry are spread round the circle (the golden ratio), the rest keep their own draws
    const dry = amount < 1 && (j * 0.618) % 1 >= amount;
    const az0 = (j / JETS) * TAU + R.range(-0.15, 0.15);
    const turn = (j % 2 ? 1 : -1) * R.range(3.2, 5), polar = R.range(0.6, 1);
    const speed = (j < 2 ? 92 : R.range(46, 72)) * k * polar;
    for (let d = 0; d < DROPS; d++) {
      // rate 150/s for the first third of a second, thinning out by 0.42 s
      const born = Math.sqrt(R.next()) * 0.36 + R.range(0, 0.04), life = R.range(0.4, 0.58), age = t - born;
      if (dry || age < 0 || age >= life) continue;
      const a = az0 + turn * born, sp = speed * R.range(0.8, 1.1);
      const vx = Math.cos(a) * sp, vy = Math.sin(a) * sp * 0.85 - 8, q = age / life;
      const [x, y] = fly(0, 0, vx, vy, age, 120, 0.5), [x0, y0] = fly(0, 0, vx, vy, Math.max(0, age - 0.05), 120, 0.5);
      // a thin trail of where it has just been, then the drop itself
      p.line(x0, y0, x, y, (u) => (u > 0.6 ? C[5] : C[3]), (q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4) * 0.85);
      bloodDrop(p, C, x, y, 0, 0, q, d % 3 === 0);
    }
  });
}
