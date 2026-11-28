import { fit, mix, hex, rng, ease, TAU, WHITE } from "../../core/index.js";
import { tdot, puff } from "./_lib.js";
import { HOLY_LIGHT } from "./holy-light.js";

// Prayer of Healing landing on each member of the party, read from the classic client's own impact (spells/holylight_impact_head.m2, played
// at the head of the healed, 2.5 s): the lighter sibling of Holy Light's shower (holylight_low_head). Where that one has six columns of
// emitters stepping down from over the head to below the chest, with star flashes among its stars, this one has five, close
// to the head: two columns of little spinning stars (star5a, 0.6 to 0.9 px, orange #ffba4d, cream #fdffc8 at their brightest, yellow
// #f6ff00 as they go; the first 7 px wide just over the head, 8 a second, the second 11 px wide and 6 px lower, 10 a second, both
// falling 7 to 9 px/s for 0.8 to 1.1 s, thinning to none by 1.5 s) and three of soft gold clouds (clouds8x8fade, alpha 0.09 to 0.13,
// 10 a second thinning to none by 1.5 s, falling 7 px/s and swelling from 4 to 13 px over 1.5 s) 4, 8 and 9 px below the head, 9 to 12
// px wide: a haze of light that settles on the head and shoulders. No star flashes, no cone: a compact fall.
// On purpose: as in Holy Light, the stars are drawn as 1 px glints and a few small crosses, twice as many, and the haze lit a little
// more (the client's tenth of alpha is invisible in a lit scene); the head takes a soft gold glow while it lasts. The party gets one on
// each member at once, so it is kept smaller than Holy Light's.

const D = 2.6;

export const meta = {
  name: "Prayer of Healing (hit)",
  desc: "Prayer of Healing on a party member: a compact fall of gold stars and soft gold haze on the head and shoulders, lighter than Holy Light.",
  tags: ["classic", "holy", "priest", "heal", "prayer", "party", "head", "stars", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 82],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: HOLY_LIGHT, h: 28, density: 1, seed: 8 },
};

/** The columns: where (px from the head, down positive), half width, rate (a second at 0 and 0.5 s, 1.17 s: the client's keys), fall speed, life, kind. */
const STARS = [
  { dy: -1.1, w: 3.6, rate: [8.3, 8.3, 0], speed: 9, life: 1.115 },
  { dy: 6.3, w: 6.6, rate: [10, 10, 1], speed: 7, life: 0.83 },
];
const CLOUDS = [
  { dy: -1.8, w: 5.2, rate: [10, 7, 1], speed: 6.7 },
  { dy: 7.7, w: 6.2, rate: [10, 9, 1], speed: 6.7 },
  { dy: 4.2, w: 6.0, rate: [10, 8, 1], speed: 6.7 },
];

/** The birth times (s) of a column's particles: the rate (at 0, 0.5 and 1.17 s, none from 1.5 s) integrated and scaled by k. */
function births(r, k) {
  const out = [];
  let acc = 0;
  for (let t = 0; t < 1.5; t += 0.005) {
    const v = t < 0.5 ? r[0] + ((r[1] - r[0]) * t) / 0.5 : t < 1.17 ? r[1] + ((r[2] - r[1]) * (t - 0.5)) / 0.67 : r[2] * Math.max(0, 1 - (t - 1.17) / 0.33);
    acc += Math.max(0, v) * k * 0.005;
    while (acc >= 1) { out.push(t); acc -= 1; }
  }
  return out;
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, head = -o.h * 0.85, k = o.density;
  const GOLD = hex("#ffba4d"), CREAM = hex("#fdffc8");

  // the light on the head and shoulders while it falls
  const env = ease.outQuad(Math.min(1, t / 0.3)) * (1 - ease.inQuad(Math.max(0, (t - 1.7) / 0.9)));
  p.glow(0, head + 4, 13, C[4], 0.14 * env);
  p.glow(0, head + 1, 6, C[5], 0.1 * env);

  // the haze: a cloud a birth, swelling 4 to 13 px as it falls, 1.5 s
  CLOUDS.forEach((col, ci) => {
    births(col.rate, 0.5 * k).forEach((b, i) => {
      const age = t - b - ci * 0.013, life = 1.5;
      if (age < 0 || age > life) return;
      const R = rng(S + ci * 31, i, 7), q = age / life;
      const x = R.range(-col.w, col.w), y = head + col.dy + col.speed * age;
      const a = (q < 0.5 ? q / 0.5 : 1 - (q - 0.5) / 0.5) * 0.17;
      puff(p, x, y, 2 + 5.5 * q, q < 0.5 ? mix(C[4], C[5], q * 2) : mix(C[5], C[4], (q - 0.5) * 2), 0, a);
    });
  });
  // the stars: born on the columns' schedule, twinkling, falling
  STARS.forEach((col, ci) => {
    births(col.rate, 3.4 * k).forEach((b, i) => {
      const age = t - b - ci * 0.011, life = col.life;
      if (age < 0 || age > life) return;
      const R = rng(S + 100 + ci * 17, i, 3), q = age / life;
      const x = R.range(-col.w, col.w) + Math.sin(age * 3 + R.range(0, TAU)) * 0.6, y = head + col.dy + col.speed * age * R.range(0.9, 1.15);
      const env2 = Math.sin(q * Math.PI);
      if ((Math.floor(age * 18 + R.range(0, 6)) & 1) === 0 && q > 0.1) return; // the client's twinkle: on and off at 18 Hz
      const c = q < 0.25 ? GOLD : q < 0.7 ? CREAM : C[4];
      if (R.chance(0.35) && env2 > 0.4) {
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
