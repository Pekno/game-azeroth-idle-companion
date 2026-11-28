import { fit, cycle, hex, mix, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A frostbolt in flight, read from the classic client's own missile (spells/frostbolt.m2): a faceted ice shard that spins on
// its axis (a turn every 0.67 s there) inside a deep blue glow; behind it a trail of frost mist (puffs going violet → blue →
// pale and thinning in 0.6 s), a tight cyan mist at its back, two faint blue streaks left from its tip, and snowflakes shed
// all round it, drifting off and glittering for a second.

const D = 1.2;

export const meta = {
  name: "Frostbolt",
  desc: "A frostbolt flying right, head at the origin: a spinning ice shard in a blue glow, a trail of frost mist, two faint streaks and snowflakes shed behind.",
  tags: ["classic", "frost", "frostbolt", "ice", "projectile", "bolt", "missile", "directional", "loop"],
  size: [104, 40],
  origin: [84, 20],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // speed: how fast the trail falls behind (px/s, the flight's own speed shows as its length); size: the shard's scale
  options: { palette: ["#0c0a30", "#1e1a78", "#2d27b0", "#2f6fe0", "#3b9ce0", "#97d2ff", "#d5f5ff", "#ffffff"], speed: 60, size: 1, seed: 5 },
};

/** The mist's colours over its life, from the client: violet, then blue, then pale. */
const MIST = ["#621bf4", "#1b6fed", "#b5defb"].map(hex);
/** The tight mist at the shard's back: cyan. */
const CYAN = ["#7ed2df", "#00d2da", "#b9cff8"].map(hex);
const lerp3 = (ramp, q) => (q < 0.5 ? mix(ramp[0], ramp[1], q * 2) : mix(ramp[1], ramp[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, V = o.speed, z = o.size;
  const spin = (t / 0.3) * TAU;

  // the streaks: two faint blue lines left from the tip, a little apart, fading back over the trail
  for (const side of [-1, 1]) {
    const L = 34 + 6 * side;
    for (let i = 0; i < L; i++) {
      const u = i / L, wob = Math.sin(t * 9 + i * 0.25 + side) * 0.6 * u;
      tdot(p, 2 - i, side * (1.6 + u * 1.8) + wob, side < 0 ? C[4] : C[5], 0.5 * (1 - u) * (1 - u));
      if (i % 3 === 0) p.light(2 - i, side * (1.6 + u * 1.8), C[4], 0.12 * (1 - u));
    }
  }

  // the mist: puffs born at the shard, falling behind at the flight's pace, swelling a little and thinning, violet → blue → pale
  cycle(t, D, 34, S, 0.6, (age, life, R) => {
    const q = age / life, x = -2 - age * V * R.range(0.8, 1.1), y = R.range(-1.6, 1.6) + Math.sin(age * 7 + R.range(0, TAU)) * q * 2;
    const r = (1.6 + q * 2.4) * z, a = 0.42 * (1 - q) * (q < 0.1 ? q * 10 : 1);
    p.disc(x, y, r, lerp3(MIST, q), a);
    p.glow(x, y, r + 3, q < 0.4 ? C[4] : C[3], 0.22 * (1 - q));
  });
  // the cyan mist: tight, short-lived, right at its back
  cycle(t, D, 18, S + 1, 0.3, (age, life, R) => {
    const q = age / life, x = -3 - age * V * 0.7, y = R.range(-1, 1);
    p.disc(x, y, (1.3 + q) * z, lerp3(CYAN, q), 0.5 * (1 - q));
  });
  // the snow: flakes shed all round, drifting off slowly and glittering, for a second
  cycle(t, D, 60, S + 2, (g) => g.range(0.5, 0.8), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), sp = R.range(3, 8);
    const x = -age * V * R.range(0.85, 1) + Math.cos(a) * sp * age, y = Math.sin(a) * sp * age + age * 4;
    const tw = Math.sin(age * 20 + R.range(0, TAU)) > 0.2 ? 1 : 0.5;
    tdot(p, x, y, q < 0.15 ? C[5] : q < 0.6 ? C[7] : C[6], (1 - q) * tw);
  });

  // the glow round the shard: a wide deep blue pool, a tight pale heart
  p.glow(0, 0, 16 * z, C[3], 0.45);
  p.glow(-2, 0, 7 * z, C[4], 0.35);

  // the shard: a faceted lozenge pointing ahead, spinning on its axis (its facets' light rolls round), pale ice, white ridge
  const len = 9 * z, h = 3.6 * z, ridge = Math.sin(spin), roll = Math.cos(spin);
  // a dark rim first, so the crystal's outline reads against its own glow
  p.poly([[len * 0.7 + 1, 0], [0, -h - 1], [-len * 0.5 - 1, 0], [0, h + 1]], C[2]);
  p.poly([[len * 0.7, 0], [0, -h], [-len * 0.5, 0], [0, h]], C[5]);
  p.poly([[len * 0.7, 0], [0, -h * (0.4 + 0.5 * Math.max(0, -roll))], [-len * 0.45, 0]], C[6]);
  p.poly([[len * 0.7, 0], [-len * 0.45, 0], [0, h * (0.4 + 0.5 * Math.max(0, roll))]], roll > 0 ? C[6] : C[4]);
  p.line(-len * 0.4, ridge * h * 0.5, len * 0.65, 0, WHITE, 0.9);
  p.px(Math.round(len * 0.6), 0, WHITE);
  p.light(len * 0.3, 0, C[6], 0.35);
}
