import { fit, cycle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A fireball in flight, read from the classic client's own missile (spells/fireball_missile_low.m2): a small ball of molten rock
// (its mesh tinted #ff5a00, the moltenrock texture: glowing orange cracks on dark rock) turning on its axis once every 1.17 s;
// round it a halo of flame clouds that shrinks from orange to red, a short wake of flame clouds shed behind (red, orange, then
// yellow as they thin), two broad flame streaks (the client's ribbons, white-yellow at the ball and reddening) fading behind it,
// and lava embers left drifting. A rolling lump of fire with a short wake, not a comet.

const D = 1.0;

export const meta = {
  name: "Fireball (client)",
  desc: "A fireball flying right, head at the origin: a molten rock ball turning in a halo of flame, two flame streaks and a wake of flame clouds behind, embers left drifting.",
  tags: ["classic", "fire", "fireball", "firebolt", "projectile", "bolt", "missile", "directional", "loop"],
  size: [104, 40],
  origin: [84, 20],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // speed: how fast the wake falls behind (px/s, the flight's own speed shows as its length); size: the ball's scale
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"], speed: 60, size: 1, seed: 5 },
};

/** The streaks' colours along their length, from the client: white-yellow at the ball, orange, then deep red. */
const STREAK = ["#fff2b0", "#ffb030", "#f05a14", "#a01c0c"].map(hex);
const streak = (u) => (u < 0.25 ? mix(STREAK[0], STREAK[1], u / 0.25) : u < 0.65 ? mix(STREAK[1], STREAK[2], (u - 0.25) / 0.4) : mix(STREAK[2], STREAK[3], (u - 0.65) / 0.35));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, V = o.speed, z = o.size, R0 = 4.8 * z;
  const spin = (t / D) * TAU;

  // the streaks: two broad flame ribbons off the ball, widest a little behind it and thinning, wavering, reddening
  for (const side of [-1, 1]) {
    const L = 30 + 5 * side;
    for (let i = 0; i < L; i++) {
      const u = i / L, w = (2.6 * Math.sin(Math.min(1, (i + 2) / 5) * Math.PI * 0.5)) * (1 - u * 0.8) * z;
      const x = -2 - i, cy = side * (0.9 + u * 1.2) + Math.sin(t * 11 + i * 0.35 + side * 2) * 0.7 * u;
      for (let y = -Math.round(w); y <= Math.round(w); y++) {
        const edge = Math.abs(y) / Math.max(1, w);
        tdot(p, x, cy + y, edge > 0.65 ? mix(streak(u), C[2], 0.5) : streak(u), (1 - u * 0.6) * 0.8 * (edge > 0.65 ? 0.6 : 1));
      }
      if (i % 2 === 0) p.light(x, cy, C[4], 0.22 * (1 - u));
    }
  }

  // the wake: flame clouds shed behind, red at the ball, orange, yellow as they thin and shrink
  cycle(t, D, 22, S, (g) => g.range(0.3, 0.5), (age, life, R) => {
    const q = age / life, x = -3 - age * V * R.range(0.75, 1.05), y = R.range(-2.2, 2.2) + Math.sin(age * 8 + R.range(0, TAU)) * q * 1.4;
    const r = (2.7 - 1.7 * q) * z, c = q < 0.3 ? C[3] : q < 0.65 ? C[4] : C[5];
    p.disc(x, y, r, c, 0.75 * (1 - q * q));
    if (q < 0.5) p.disc(x, y, r * 0.55, C[6], 0.7 * (1 - q * 2));
    p.light(x, y, C[4], 0.2 * (1 - q));
  });
  // the embers: lava lumps left drifting, red, orange, then pale as they die
  cycle(t, D, 26, S + 1, (g) => g.range(0.4, 0.8), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d = R.range(1, 4) * z + age * R.range(2, 7);
    const x = Math.cos(a) * d - age * V * R.range(0.8, 1), y = Math.sin(a) * d;
    tdot(p, x, y, q < 0.3 ? C[3] : q < 0.7 ? C[5] : C[6], (1 - q) * (Math.sin(age * 22 + a) > -0.2 ? 1 : 0.5));
  });

  // the halo: flame clouds sitting on the ball, orange shrinking to red, flickering; under them the glow
  p.glow(0, 0, 13 * z, C[3], 0.42);
  p.glow(-1, 0, 6.5 * z, C[5], 0.38);
  cycle(t, D, 30, S + 2, 0.18, (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d = R.range(0, 1.8) * z;
    const r = (3.4 - 2.6 * q) * z;
    p.disc(Math.cos(a) * d - 1.2, Math.sin(a) * d, r, q < 0.5 ? C[5] : C[3], 0.6 * (1 - q * 0.7));
  });

  // the ball of molten rock: dark rock with orange cracks, turning on its axis, lit from the top left, a red rim
  p.shade(-R0 - 2, -R0 - 2, R0 + 2, R0 + 2, (x, y, out) => {
    const d = Math.hypot(x, y);
    if (d > R0 + 0.8) return;
    if (d > R0) {
      out.c = C[2];
      return;
    }
    const nx = x / R0, ny = y / R0, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), lon = Math.atan2(nx, nz) + spin;
    const crack = Math.abs(Math.sin(lon * 1.5 + Math.sin(ny * 2.4 + lon) * 1.1)), lit = 0.5 + 0.5 * (-nx * 0.5 - ny * 0.6 + nz * 0.6);
    if (crack < 0.2) out.c = C[6];
    else if (crack < 0.36) out.c = C[5];
    else if (crack < 0.5) out.c = C[4];
    else out.c = lit > 0.62 ? C[3] : lit > 0.4 ? C[2] : C[1];
  });
  p.light(0, 0, C[5], 0.3);
  p.px(Math.round(-R0 * 0.35), Math.round(-R0 * 0.4), WHITE);
}
