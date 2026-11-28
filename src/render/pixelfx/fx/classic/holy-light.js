import { fit, burst, ease, mix, hex, sparkle, rng, TAU, WHITE } from "../../core/index.js";
import { tdot, puff } from "./_lib.js";

// Holy Light landing, read from the classic client's own impact (spells/holylight_low_head.m2, played at the head of the healed, 2.5 s):
// a shower of light falling through the body in an inverted cone: six columns of emitters, the first a point 12 px over the head, the others
// stepping down 3 to 13 px below it and widening from 3 to 15 px across, each throwing, ten a second for the first half second then
// thinning to none by 1.5 s, little spinning stars (star5a, 0.7 to 1 px) and star flashes (starflashyellow, a golden glint with rays) that
// flicker on and off at once, born orange (#ffba4d), cream (#fdffc8) at their brightest and yellow as they go, falling 7 to 10 px/s for 1.5 s;
// and, with them, soft clouds (clouds8x8fade, a flipbook of gold puffs, alpha 0.1) that swell from 3 to 13 px as they fall, the haze the
// light leaves on the body.
// On purpose: the stars are so small in the client that at this scale they are specks, so they are drawn as 1 px glints and
// a few small crosses, twice as many; the haze is lit a little more (the client's 0.1 alpha is invisible against a lit scene) and the body takes
// a soft gold glow while it lasts; the cone stands straight over the head (the client's leans forward with the head's axes).

const D = 2.8;

/** The client's gold: orange at birth (#ffba4d), cream (#fdffc8), yellow (#f6ff00) at death. */
export const HOLY_LIGHT = ["#2a1c08", "#7a4a10", "#cc8a24", "#ffba4d", "#ffe27a", "#fdffc8", "#fffbe6", "#ffffff"];

export const meta = {
  name: "Holy Light",
  desc: "A shower of gold light falling on the head and through the body: little twinkling stars and glints in a cone from above the head, soft gold haze swelling as it falls.",
  tags: ["classic", "holy", "heal", "paladin", "head", "stars", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 82],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: HOLY_LIGHT, h: 28, density: 0.4, seed: 5 },
};

/** The six columns (px from the head: up is negative, half the cone's width there), the client's z and area in yards at 12.5 px a yard. */
const COLS = [
  [-12, 0], [-9, 2.2], [-4.5, 4], [0.6, 5.6], [6.6, 7.4], [13.6, 9],
];
/** The emission rate over time (s, per second), the client's keys: ten a second to 0.5 s, one at 1.17 s, none from 1.5 s. */
const RATE = [[0, 10], [0.5, 10], [1.17, 1], [1.5, 0]];

/** The birth times (s) of a column's particles: the rate's integral reaching each whole number. */
function births(rate, k) {
  const out = [];
  let acc = 0;
  for (let t = 0; t < 1.5; t += 0.005) {
    let r = 0;
    for (let i = 1; i < RATE.length; i++) if (t <= RATE[i][0]) { const [t0, a] = RATE[i - 1], [t1, b] = RATE[i]; r = a + ((b - a) * (t - t0)) / (t1 - t0); break; }
    acc += r * k * 0.005;
    while (acc >= 1) { out.push(t); acc -= 1; }
  }
  return out;
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, head = -o.h * 0.85, k = o.density;
  const GOLD = hex("#ffba4d"), CREAM = hex("#fdffc8");

  // the light on the body while it falls: a soft gold pool over the whole of it
  const env = ease.outQuad(Math.min(1, t / 0.3)) * (1 - ease.inQuad(Math.max(0, (t - 1.7) / 1.3)));
  p.glow(0, head + 9, 18, C[3], 0.09 * env);
  p.glow(0, head + 3, 8, C[5], 0.06 * env);

  COLS.forEach(([dy, w], ci) => {
    const y0 = head + dy;
    // the haze: a cloud a birth, swelling 3 to 13 px as it falls
    births(RATE, 0.45 * k).forEach((b, i) => {
      const age = t - b - ci * 0.013, life = 1.5;
      if (age < 0 || age > life) return;
      const R = rng(S + ci * 31, i, 7), q = age / life;
      const x = R.range(-w, w), y = y0 + 8 * q * (ci === 1 ? 1.5 : 1);
      const a = (q < 0.5 ? q / 0.5 : 1 - (q - 0.5) / 0.5) * 0.1;
      puff(p, x, y, 1.8 + 5.5 * q, q < 0.5 ? mix(C[3], C[4], q * 2) : mix(C[4], CREAM, 0), 0, a);
    });
  });
  COLS.forEach(([dy, w], ci) => {
    const y0 = head + dy;
    // the stars and flashes: born on the rate's schedule, twinkling, falling
    births(RATE, 3.2 * k).forEach((b, i) => {
      const age = t - b - ci * 0.011, life = 1.5;
      if (age < 0 || age > life) return;
      const R = rng(S + 100 + ci * 17, i, 3), q = age / life;
      const x = R.range(-w, w) + Math.sin(age * 3 + R.range(0, TAU)) * 0.6, y = y0 + R.range(8, 12) * age * (ci === 3 ? 1.1 : 1);
      const env2 = Math.sin(q * Math.PI);
      if ((Math.floor(age * 18 + R.range(0, 6)) & 1) === 0 && q > 0.1) return; // the client's twinkle: on and off at 18 Hz
      const c = q < 0.25 ? GOLD : q < 0.7 ? CREAM : C[4];
      const big = R.chance(0.14);
      if (big && env2 > 0.5) sparkle(p, x, y, 1 + env2 * 1.6, C[6], C[4], 0.25 * env2);
      else if (R.chance(0.35) && env2 > 0.4) {
        tdot(p, x - 1, y, c, env2 * 0.8);
        tdot(p, x + 1, y, c, env2 * 0.8);
        tdot(p, x, y - 1, c, env2 * 0.8);
        tdot(p, x, y + 1, c, env2 * 0.8);
        p.dot(x, y, C[6], env2);
      } else p.dot(x, y, q < 0.4 ? C[6] : c, env2);
      p.light(x, y, C[3], 0.2 * env2);
    });
  });
}
