import { fit, smooth, rng, hex, mix, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { HEAL_GOLD, HEAL_CYAN, pxOf, scr, axisOf, travel, keyed, births, streak, glint, cone } from "./_priest-heals.js";

// The Priest's direct heals landing on the healed, read from the classic client's own impacts (spells/lesserheal_base.m2, heal_low_base.m2,
// greaterheal_low_base.m2, flashheal_base.m2, all played at the base of the healed, Lesser Heal's and Heal's two seconds, Greater's and Flash's
// three). One effect with a `tier`, because the four are one family of models: gold spark streaks, little stars and dim stars thrown off a
// plane emitter that turns about the forward axis (so the sparks fan up, then into the depth, then down), and what each rank adds:
//   lesser:  a burst of 30 sparks (three streak emitters, 1.1 to 1.6 tail) from the chest in the first half second, the emitter that
//            throws the stars rising from the feet to over the chest while it turns (720 deg in 4.7 s), a column of dim stars (yellow_star_dim,
//            20 px/s, 1.25 s) rising from the knees;
//   heal:    one spark emitter (a thinner burst), two star emitters turning once in 1.33 s (10 a second each, 40 px/s) and the dim stars (16 a
//            second): the same fountain, held steady at the chest and spinning faster;
//   greater: a rune ring over the head that comes down to the floor (aurarune1 and aurarune3, 3.1 to 3.9 yards across, a gold ring with four
//            rune cartouches under a wider pale one), a ball of light (grad6, tinted #fdd600) that rises from the feet to over the head in
//            1.5 s with eight soft rays that flare out at the chest and wither as it climbs, a cyan lens ring (#41d9ff) and a big star glint
//            (yellow_star_dim) on it, the stars turning round it (four emitters) and two sparks that orbit the body once in 1.33 s;
//   flash:   the same ball, rays, ring, glint, stars (two emitters) and orbiting sparks, without the runes.
// The sparks (ribbonblur1bd_gold_side, a tail particle) are #ff9c00 at birth, white-hot near the end; the stars (star5a, yellow_star_dim) are
// #ff9c00 to #feff9c to white; the client's sizes are under two pixels, so the stars are drawn as 2 to 3 px glints.
// On purpose: the rune rings are drawn at 0.85 of the client's width (`reach`), they are three times the body's width and would cover the
// neighbours; the sparks are drawn a little more than the client's rate (`density`); the client's rune ring never fades (it is a three-second loop
// that comes back up), here it fades from 1.5 s to 2.2 s while it lifts; the ball's rays are random directions that swing about the forward axis
// like the client's bones (one to one and a half turns a second), drawn as soft cones with a hot line.

const D = 2.4;

export const meta = {
  name: "Priest heal",
  desc: "A priest's direct heal landing, a tier per rank: gold sparks and rising stars (lesser, heal), or a rune ring over a rising ball of light with soft rays (greater, flash).",
  tags: ["classic", "holy", "heal", "priest", "lesser heal", "heal", "greater heal", "flash heal", "character", "one-shot"],
  size: [76, 100],
  origin: [38, 84],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // tier: lesser, heal, greater or flash; reach: the rune ring's width against the client's; density: the sparks and stars against the client's
  options: { palette: HEAL_GOLD, accent: HEAL_CYAN, tier: "heal", h: 28, reach: 0.85, density: 0.55, seed: 5 },
};

const TIERS = {
  lesser: { th: TAU / 2.333, stars: { keys: [[0, 10], [1, 10]], from: 0, to: 1, rise: 1.67 / 1.867 }, dim: 6 },
  heal: { th: TAU / 1.333, stars: { keys: [[0, 20], [1, 20]], from: 0, to: 1, rise: 0 }, dim: 12 },
  greater: { th: TAU / 1.333, stars: { keys: [[0, 40], [1, 40]], from: 0, to: 1, rise: 0 }, dim: 13, ball: true, runes: true },
  flash: { th: TAU / 1.333, stars: { keys: [[0, 10], [1, 10]], from: 0, to: 1, rise: 0 }, dim: 13, ball: true, runes: false },
};

// ---- the spark streaks: from the chest, along the turning axis, 27 px/s with drag 0.5, a streak behind

/** One burst of sparks: `keys` the rate, `tail` the streak's length in samples, `life`, from the chest at `z` yards. */
function sparks(p, t, o, C, back, cfg) {
  const px = pxOf(o.h), S = o.seed + cfg.salt;
  const list = births(cfg.keys, 0.1, 0.65, cfg.k * o.density);
  list.forEach((tb, i) => {
    const age = t - tb;
    if (age < 0 || age > cfg.life) return;
    const R = rng(S, i, 3), q = age / cfg.life;
    const th = cfg.omega * tb + R.range(-0.25, 0.25), area = keyed([[0, 0.07], [0.1, 0.35], [0.65, 0.07]], tb);
    const rx = R.range(-area, area), ry = R.range(-area, area);
    const ax = axisOf(th), z0 = 1.35;
    const at = (a) => {
      const d = travel(2.222 * R.range(0.5, 1.5), 0.5, a);
      return [rx + ax[0] * d, ry * Math.cos(th) + ax[1] * d, z0 + ry * Math.sin(th) + ax[2] * d];
    };
    const head = scr(px, ...at(age));
    if (head[2] > 0 !== back) return;
    const pts = [];
    for (let j = 0; j < cfg.tail; j++) {
      const [x, y] = scr(px, ...at(Math.max(0, age - j * 0.05)));
      pts.push([x, y]);
    }
    streak(p, pts, C, smooth(0, 0.06, q) * (1 - smooth(0.75, 1, q)) * (back ? 0.7 : 1));
  });
}

// ---- the stars: thrown along the turning axis at 40 px/s for a second, a glint each

/**
 * The star emitters. Lesser and Heal: a plane that turns about the forward axis at the chest (Lesser's rising with its bone, from the feet).
 * Greater and Flash: emitters that go round in the vertical plane, 0.62 yards off the centre of the ball's climb (the client's bones 17 and 18
 * ride a bone that rises 1.1 yards a second), throwing through it. An axis that would point down is turned up (it would go through the floor).
 */
function stars(p, t, o, C, back, cfg, th, ball) {
  const px = pxOf(o.h), S = o.seed + 20, life = 1;
  births(cfg.keys, cfg.from, cfg.to, o.density * (ball ? cfg.k : 1)).forEach((tb, i) => {
    const age = t - tb;
    if (age < 0 || age > life) return;
    const R = rng(S, i, 5), q = age / life, ph = th * tb + R.range(-0.3, 0.3) + (ball ? (i % 2) * Math.PI : 0), c = Math.cos(ph), sn = Math.sin(ph);
    const ax = [0, -sn, Math.abs(c)], d = travel(3.333, 0, age);
    let f, l, u;
    if (ball) {
      // out of the climbing ball in every direction of the screen, the turning emitters' sweep
      const zc = 0.03 + 0.9 * tb ** 1.3 + 0.5, psi = ph * 1.3 + R.range(-0.5, 0.5), r = 0.12 + 0.62 * (1 - Math.exp(-2.6 * age)) * R.range(0.8, 1.3);
      f = Math.cos(psi) * r * 1.2;
      l = 0;
      u = zc + Math.sin(psi) * r;
    } else {
      const area = 0.28, rx = R.range(-0.45, 0.45), ry = R.range(-area, area);
      f = rx + ax[0] * d;
      l = ry * Math.cos(ph) + ax[1] * d;
      u = (cfg.rise ? 0.2 + cfg.rise * tb : 1.1) + Math.abs(ry * Math.sin(ph)) + ax[2] * d;
    }
    const [x, y, dp] = scr(px, f, l, u);
    if (dp > 0 !== back || y > 1) return;
    glint(p, x, y, 1 + 1.6 * Math.sin(q * Math.PI), C, Math.sin(Math.min(1, q) * Math.PI) ** 0.8 * (back ? 0.7 : 1));
  });
}

// ---- the dim stars: a column rising from the knees, 20 px/s, 1.25 s, bigger and softer

function dimStars(p, t, o, C, back, rate) {
  const px = pxOf(o.h), S = o.seed + 30, life = 1.25;
  births([[0, rate], [1, rate]], 0, 1, o.density).forEach((tb, i) => {
    const age = t - tb;
    if (age < 0 || age > life) return;
    const R = rng(S, i, 7), q = age / life;
    const [x, y, dp] = scr(px, R.range(-0.28, 0.28), R.range(-0.28, 0.28), 0.47 + 1.667 * age);
    if (dp > 0 !== back) return;
    glint(p, x, y, 1.2 + 1.8 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI) ** 0.9 * 0.9 * (back ? 0.7 : 1));
  });
}

// ---- Greater and Flash: the sparks that orbit the body, the ball of light, its rays, its ring and glint

/** The sparks of Greater and Flash Heal: two emitters (z 0.63 and 1.35) that go round the body once in 1.33 s, spraying straight up at 27 px/s. */
function orbiters(p, t, o, C, back) {
  const px = pxOf(o.h), S = o.seed + 50;
  [[0.63, 0.29, 0], [1.35, -0.26, 1]].forEach(([z0, r0, e]) => {
    births([[0.1, 16], [0.65, 2]], 0.1, 0.65, o.density).forEach((tb, i) => {
      const age = t - tb, life = 0.9;
      if (age < 0 || age > life) return;
      const R = rng(S + e, i, 9), q = age / life, ph = (TAU / 1.333) * tb;
      const at = (a) => {
        const d = travel(2.222 * R.range(0.6, 1.4), 0.5, a);
        return [-r0 * Math.sin(ph), r0 * Math.cos(ph), z0 + d];
      };
      const head = scr(px, ...at(age));
      if (head[2] > 0 !== back) return;
      const pts = [];
      for (let j = 0; j < 5; j++) pts.push(scr(px, ...at(Math.max(0, age - j * 0.05))).slice(0, 2));
      streak(p, pts, C, smooth(0, 0.08, q) * (1 - smooth(0.65, 1, q)) * (back ? 0.7 : 1));
    });
  });
}

/** The ball of light's height (yards) at t: from the feet, 2.1 yards a second, over the head at 1.5 s. */
const ballY = (t) => 0.1 + 2.1 * Math.min(t, 1.5);
/** The ball's own alpha: up in 34 ms, then down to nothing at 1.57 s (the client's falls straight; here it holds to 0.85 s so the ball is seen reaching the head). */
const ballA = (t) => (t < 0.034 ? t / 0.034 : 1 - smooth(0.85, 1.6, t));
const STAR_SIZE = [[0, 0], [0.1, 0.55], [0.2, 1.0], [0.4, 1.05], [0.6, 1.5], [0.8, 2.1], [1.0, 1.25], [1.2, 0.77], [1.5, 0.17], [1.6, 0]];
const LENS_SIZE = [[0, 0], [0.1, 0.33], [0.2, 0.65], [0.4, 0.49], [0.6, 0.69], [0.8, 0.74], [1.0, 0.52], [1.2, 0.32], [1.5, 0.08], [1.6, 0]];

/** The eight soft rays that flare out of the ball at the chest: random directions that swing about the forward axis, growing to 1.5 yards by half a second and withering as it climbs. */
function rays(p, t, o, C, back) {
  const px = pxOf(o.h), apexY = ballY(t), A = ballA(t);
  for (let i = 0; i < 8; i++) {
    const R = rng(o.seed + 70, i, 11), u0 = R.range(-1, 1), az = R.range(0, TAU), rr = Math.sqrt(1 - u0 * u0);
    const f0 = rr * Math.cos(az), l0 = rr * Math.sin(az), len0 = R.range(1.1, 1.9), dl = R.range(0, 0.12);
    const w = TAU * R.range(0.9, 1.7) * (R.chance(0.5) ? 1 : -1), ang = w * t;
    const e = smooth(0.12 + dl, 0.5 + dl, t) * (1 - smooth(0.62 + dl, 1.35, t));
    const l = l0 * Math.cos(ang) - u0 * Math.sin(ang), u = l0 * Math.sin(ang) + u0 * Math.cos(ang);
    if (l > 0 !== back) continue;
    const [vx, vy] = scr(px, f0 * len0 * e * 1.25, l * len0 * e * 1.25, u * len0 * e * 1.25), L = Math.hypot(vx, vy);
    if (L < 2.5) continue;
    cone(p, 0, -apexY * px, vx / L, vy / L, L, 0.5, C, 1.1 * Math.min(1, A * 1.4) * (back ? 0.65 : 1));
  }
}

/** The ball: a glow, the big star glint of yellow_star_dim, the cyan lens ring. */
function ball(p, t, o, C, CY) {
  const px = pxOf(o.h), y = -ballY(t) * px, A = ballA(t);
  const s = keyed(STAR_SIZE, t) * px * 0.5 * 0.85, lens = keyed(LENS_SIZE, t) * px * 0.5;
  p.glow(0, y, s * 1.1 + 5, C[3], 0.5 * A);
  p.glow(0, y, s * 0.5 + 2, C[5], 0.55 * A);
  // the glint: a long cross with shorter diagonals, tapering
  for (let k = 1; k <= Math.round(s); k++) {
    const q = k / s, c = q < 0.3 ? C[6] : q < 0.65 ? C[5] : C[4], f = A * (1 - q * 0.6);
    p.dot(-k, y, c, f);
    p.dot(k, y, c, f);
    p.dot(0, y - k, c, f);
    p.dot(0, y + k, c, f);
    if (k <= s * 0.6) for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) p.dot(sx * k * 0.75, y + sy * k * 0.75, q < 0.4 ? C[5] : C[3], f * 0.8);
  }
  p.dot(0, y, WHITE, A);
  p.disc(0, y, Math.max(1.5, s * 0.3), WHITE, A * 0.8);
  p.disc(0, y, Math.max(2.5, s * 0.5), C[5], (d) => A * 0.35 * (1 - d));
  // the cyan ring of the lens flare
  if (lens > 1.2) {
    const n = Math.ceil(lens * TAU * 1.3);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      p.blend(Math.cos(g) * lens, y + Math.sin(g) * lens, CY, 0.65 * A);
    }
    p.disc(0, y, lens, CY, (d) => 0.12 * A * (1 - d));
  }
}

// ---- Greater Heal's rune ring: a gold ring with four cartouches under a wider pale one, over the head, down to the floor

const RING_Y = [[0, 1.67], [0.1, 1.32], [0.2, 0.97], [0.4, 0.28], [1.8, 0.28], [2.0, 0.44], [2.2, 0.68], [2.8, 1.42]];
const RING_R = [[0, 1.57], [0.1, 1.94], [0.2, 1.93], [0.4, 1.31], [0.6, 1.62], [1.0, 1.55], [1.4, 1.45], [1.6, 1.18], [1.8, 1.18], [2.0, 1.22], [2.2, 1.29]];

function runes(p, t, o, C, CY, back) {
  const px = pxOf(o.h), A = smooth(0, 0.12, t) * (1 - smooth(1.5, 2.2, t));
  if (A <= 0.01) return;
  const cy = -keyed(RING_Y, t) * px, R = keyed(RING_R, t) * px * o.reach, sy = 0.3, turn = t * 0.9;
  const ring = (r, c, a, step = 1) => {
    const n = Math.max(24, Math.ceil(r * TAU * 1.4));
    for (let i = 0; i < n; i += step) {
      const g = (i / n) * TAU, far = Math.sin(g) < 0;
      if (far !== back) continue;
      tdot(p, Math.cos(g) * r, cy + Math.sin(g) * r * sy, typeof c === "function" ? c(g) : c, a * (back ? 0.65 : 1));
    }
  };
  // the pale outer band (aurarune3): a soft wide ring, a little bigger while it falls
  const RING = hex("#ffb94a"), big = R * (1 + 0.1 * (1 - smooth(0.2, 0.5, t)));
  for (let k = 0; k < 3; k++) ring(big + 1.2 + k * 0.9, RING, A * (k === 1 ? 0.3 : 0.14));
  // the gold ring with its four cartouches (aurarune1), turning slowly
  const cart = (g) => {
    const m = ((g - turn) % (TAU / 4) + TAU / 4) % (TAU / 4), d = Math.abs(m - TAU / 8);
    return d < 0.34;
  };
  ring(R, (g) => (cart(g) ? WHITE : mix(RING, C[5], 0.4)), A);
  ring(R - 1, (g) => (cart(g) ? C[6] : RING), A * (0.55));
  ring(R + 1, (g) => (cart(g) ? C[5] : RING), A * 0.4);
  // the cyan ticks at the four quarters
  for (let q = 0; q < 4; q++) {
    const g = turn + q * (TAU / 4);
    if (Math.sin(g) < 0 !== back) continue;
    for (const k of [-1, 0, 1]) tdot(p, Math.cos(g + k * 0.05) * (R + 2.2), cy + Math.sin(g + k * 0.05) * (R + 2.2) * sy, CY, A * 0.9);
  }
  // light on the floor
  if (!back) for (let i = 0; i < 12; i++) {
    const g = (i / 12) * TAU + turn;
    p.light(Math.cos(g) * R, cy + Math.sin(g) * R * sy, C[3], 0.22 * A);
  }
}

// ---- the effect

function layer(p, t, o, back) {
  const C = fit(o.palette, 8), CY = hex(o.accent), T = TIERS[o.tier] || TIERS.heal, px = pxOf(o.h), chest = -1.35 * px;
  const env = smooth(0, 0.1, t) * (1 - smooth(1.4, 2.3, t));
  if (!back) {
    // the light on the body: warm, a second long
    p.glow(0, chest, 16, C[3], 0.28 * env * (T.ball ? 0.6 : 1));
    p.glow(0, chest, 8, C[5], 0.2 * smooth(0, 0.15, t) * (1 - smooth(0.3, 1.2, t)));
  }
  if (T.runes) runes(p, t, o, C, CY, back);
  // Lesser Heal: the glow climbs the body with the bone that throws its stars
  if (!back && o.tier === "lesser") p.glow(0, -(0.1 + 1.67 * Math.min(1, t / 1.867)) * px, 10, C[4], 0.3 * smooth(0, 0.1, t) * (1 - smooth(1.0, 1.9, t)));
  // the sparks
  if (o.tier === "lesser") {
    sparks(p, t, o, C, back, { salt: 0, keys: [[0, 20], [0.1, 40], [0.633, 0]], k: 0.45, life: 1.1, tail: 8, omega: T.th });
    sparks(p, t, o, C, back, { salt: 10, keys: [[0, 20], [0.1, 40], [0.633, 0]], k: 0.4, life: 0.9, tail: 6, omega: T.th });
    sparks(p, t, o, C, back, { salt: 20, keys: [[0, 20], [0.1, 40], [0.633, 0]], k: 0.4, life: 1.3, tail: 10, omega: T.th });
  } else if (o.tier === "heal") {
    sparks(p, t, o, C, back, { salt: 0, keys: [[0, 15], [0.1, 20], [0.633, 5]], k: 1.1, life: 0.9, tail: 8, omega: T.th });
  } else orbiters(p, t, o, C, back);
  if (T.ball) rays(p, t, o, C, back);
  stars(p, t, o, C, back, T.stars, T.th, !!T.ball);
  dimStars(p, t, o, C, back, T.dim);
  if (!back && T.ball) ball(p, t, o, C, CY);
}

export function drawBack(p, t, o) {
  layer(p, t, o, true);
}

export function draw(p, t, o) {
  layer(p, t, o, false);
}
