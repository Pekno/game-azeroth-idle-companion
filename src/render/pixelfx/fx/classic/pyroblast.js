import { fit, cycle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A pyroblast in flight, read from the classic client's own missile (spells/pyroblast_missile.m2): the Fireball's ball of molten
// rock (the moltenrock texture, glowing orange cracks on dark rock, turning once every 1.17 s) at twice the size, in a big halo of
// flame clouds that shrink from yellow to red, wide rings of yellow-red light swirling out of it and thinning as they fade, and
// a broad flame ribbon (the client's, 8 px wide, white-yellow at the ball and reddening) behind. The Fireball's little rolling
// lump grown into a blazing sun. (The Soul Fire missile is this same model, drawn smaller and without the rings: classic/soulfire.)

const D = 1.0;

export const meta = {
  name: "Pyroblast (missile)",
  desc: "A pyroblast flying right, head at the origin: a big molten rock ball turning in a halo of flame, yellow-red rings swirling out of it, a broad flame ribbon and flame clouds behind.",
  tags: ["classic", "fire", "pyroblast", "projectile", "bolt", "missile", "directional", "loop"],
  size: [124, 56],
  origin: [98, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // speed: how fast the wake falls behind (px/s); size: the ball's scale
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"], speed: 60, size: 1, seed: 6 },
};

/** The ribbon's colours along its length, from the client: white-yellow at the ball, orange, then deep red. */
const RIBBON = ["#fff2b0", "#ffb030", "#f05a14", "#a01c0c"].map(hex);
const ribbon = (u) => (u < 0.25 ? mix(RIBBON[0], RIBBON[1], u / 0.25) : u < 0.65 ? mix(RIBBON[1], RIBBON[2], (u - 0.25) / 0.4) : mix(RIBBON[2], RIBBON[3], (u - 0.65) / 0.35));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, V = o.speed, z = o.size, R0 = 6.6 * z;
  const spin = (t / D) * TAU;

  // the ribbon: one broad flame stripe, widest just behind the ball and thinning, wavering, reddening
  const L = 44;
  for (let i = 0; i < L; i++) {
    const u = i / L, w = (5 * Math.sin(Math.min(1, (i + 3) / 7) * Math.PI * 0.5)) * (1 - u * 0.85) * z, x = -5 - i, wob = Math.sin(t * 12 + i * 0.4) * 0.9 * u;
    for (let y = -Math.round(w); y <= Math.round(w); y++) {
      const edge = Math.abs(y) / Math.max(1, w);
      tdot(p, x, y + wob, edge > 0.65 ? mix(ribbon(u), C[2], 0.5) : ribbon(u), (1 - u * 0.6) * 0.75 * (edge > 0.65 ? 0.6 : 1));
    }
    if (i % 2 === 0) p.light(x, wob, C[4], 0.22 * (1 - u));
  }

  // the flame clouds shed behind: yellow, orange, red as they shrink
  cycle(t, D, 26, S, (g) => g.range(0.35, 0.55), (age, life, R) => {
    const q = age / life, x = -6 - age * V * R.range(0.7, 1.05), y = R.range(-4, 4) * (1 - q * 0.4) + Math.sin(age * 8 + R.range(0, TAU)) * q * 1.6;
    const r = (5 - 3.4 * q) * z, c = q < 0.3 ? C[6] : q < 0.6 ? C[5] : C[3];
    p.disc(x, y, r, c, 0.7 * (1 - q * q));
    if (q < 0.5) p.disc(x, y, r * 0.55, C[7], 0.5 * (1 - q * 2));
    p.light(x, y, C[4], 0.18 * (1 - q));
  });

  // the rings: small rings of yellow-red light (the client's shockwave texture) drifting off the ball in every direction, swelling
  // a little and reddening as they thin; the whole of them makes the ball's blazing envelope
  cycle(t, D, 16, S + 1, 0.9, (age, life, R) => {
    const q = age / life, ang = R.range(0, TAU), d = R0 * R.range(0.2, 0.9) + age * R.range(4, 14) * z, r = (2.6 + 2.2 * q) * z, a = Math.sin(Math.min(1, q * 1.5) * Math.PI) * 0.85;
    const cx = Math.cos(ang) * d - age * V * 0.4, cy = Math.sin(ang) * d, c = q < 0.3 ? C[6] : q < 0.65 ? C[5] : C[3];
    const n = Math.ceil(r * TAU * 1.1);
    for (let k = 0; k < n; k++) {
      const g = (k / n) * TAU;
      tdot(p, cx + Math.cos(g) * r, cy + Math.sin(g) * r, c, a * (0.55 + 0.45 * Math.cos(g - spin)));
    }
  });

  // the halo: a wide pool of ember light, flame clouds on the ball flickering from orange to red
  p.glow(0, 0, 22 * z, C[3], 0.45);
  p.glow(-1, 0, 11 * z, C[5], 0.4);
  cycle(t, D, 30, S + 2, 0.2, (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d = R.range(0, 3) * z, r = (6.4 - 4.6 * q) * z;
    p.disc(Math.cos(a) * d - 1.5, Math.sin(a) * d, r, q < 0.5 ? C[5] : C[3], 0.5 * (1 - q * 0.6));
  });
  // sparks of light left drifting round it
  cycle(t, D, 14, S + 3, (g) => g.range(0.4, 0.7), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d = R0 + 1 + age * R.range(5, 12);
    tdot(p, Math.cos(a) * d - age * V * 0.7, Math.sin(a) * d, q < 0.4 ? C[6] : C[4], (1 - q) * (Math.sin(age * 20 + a) > -0.2 ? 1 : 0.5));
  });

  // the ball of molten rock: dark rock with orange cracks, turning on its axis, lit from the top left, a hot red rim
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
