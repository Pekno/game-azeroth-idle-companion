import { fit, cycle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The Soul Fire missile, read from the classic client's own model (spells/pyroblast_missile.m2): a ball of molten rock (its mesh
// tinted #ff5a00, the moltenrock texture: glowing orange cracks on dark rock) turning on its axis once every 1.17 s under a wide
// ember glow; a flame wake 8 px broad, translucent, tapering behind it; flame clouds (yellow to orange to red) shed backward and
// shrinking over half a second; large soft sparks of yellow-red light drifting round it. A fatter, rockier ball than the
// Fireball, with a broad wake rather than a comet's tongues.

const D = 1.0;

export const meta = {
  name: "Soul Fire (missile)",
  desc: "A molten rock ball flying right, head at the origin: orange cracks sliding over it as it turns, a broad translucent flame wake tapering behind, flame clouds shed and shrinking.",
  tags: ["classic", "fire", "soul fire", "pyroblast", "warlock", "projectile", "bolt", "missile", "directional", "loop"],
  size: [112, 44],
  origin: [90, 22],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // size: the ball's radius scale; speed: how fast the wake falls behind (px/s)
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"], size: 1, speed: 70, seed: 3 },
};

/** The wake's colours over its length: the client's ribbon is white-yellow at the ball and reddens as it thins. */
const WAKE = ["#ffc548", "#ff8a1e", "#d83210", "#6a1008"].map(hex);
const wake = (u) => (u < 0.2 ? mix(WAKE[0], WAKE[1], u / 0.2) : u < 0.6 ? mix(WAKE[1], WAKE[2], (u - 0.2) / 0.4) : mix(WAKE[2], WAKE[3], (u - 0.6) / 0.4));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, V = o.speed, z = o.size, R0 = 5 * z;
  const spin = (t / D) * TAU;

  // the wake: a broad translucent flame stripe, widest just behind the ball, thinning to nothing, reddening as it goes
  const L = 34;
  for (let i = 0; i < L; i++) {
    const u = i / L, w = (3.6 * Math.sin(Math.min(1, (i + 2) / 6) * Math.PI * 0.5)) * (1 - u * 0.85) * z, x = -3 - i, wob = Math.sin(t * 14 + i * 0.5) * 0.5 * u;
    for (let y = -Math.round(w); y <= Math.round(w); y++) {
      const edge = Math.abs(y) / Math.max(1, w);
      tdot(p, x, y + wob, edge > 0.7 ? mix(wake(u), C[2], 0.5) : wake(u), (1 - u) * (1 - u * 0.4) * 0.6 * (edge > 0.7 ? 0.6 : 1));
    }
    if (i % 3 === 0) p.light(x, 0, C[4], 0.14 * (1 - u));
  }
  // the clouds of flame shed backward, shrinking, yellow to orange to red
  cycle(t, D, 26, S, (g) => g.range(0.3, 0.5), (age, life, R) => {
    const q = age / life, x = -3 - age * V * R.range(0.7, 1.05), y = R.range(-2.6, 2.6) * (1 - q * 0.5) + Math.sin(age * 9 + R.range(0, TAU)) * q;
    const r = (3.2 * z) * (1 - q * 0.75), c = q < 0.3 ? C[6] : q < 0.6 ? C[5] : q < 0.8 ? C[4] : C[3];
    p.disc(x, y, r, c, 0.55 * (1 - q * q));
    if (q < 0.5) p.disc(x, y, r * 0.55, q < 0.2 ? C[7] : C[6], 0.6 * (1 - q * 2));
  });
  // soft sparks of light drifting round the ball
  cycle(t, D, 12, S + 1, (g) => g.range(0.35, 0.6), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d = (R0 + 1) + age * R.range(5, 12);
    const x = Math.cos(a) * d - age * V * 0.7, y = Math.sin(a) * d;
    tdot(p, x, y, q < 0.4 ? C[6] : C[4], (1 - q) * (Math.sin(age * 20 + a) > -0.2 ? 1 : 0.5));
  });

  // the glow: a wide ember pool, a tight hot heart
  p.glow(0, 0, 17 * z, C[3], 0.45);
  p.glow(-1, 0, 8 * z, C[5], 0.4);

  // the ball of molten rock: dark rock with orange cracks, turning on its axis (the cracks slide across it), lit from the
  // top left, a hot red rim of the glow round it
  p.shade(-R0 - 2, -R0 - 2, R0 + 2, R0 + 2, (x, y, out) => {
    const d = Math.hypot(x, y);
    if (d > R0 + 1) return;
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
