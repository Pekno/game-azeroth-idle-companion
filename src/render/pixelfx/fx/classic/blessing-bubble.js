import { fit, hex, seg, smooth, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { steady } from "./_auras.js";

// Blessing of Protection while it lasts (and any bubble that holds a body), read from the classic client's own aura (spells/
// blessingofprotection_base.m2, on the base: Stand 0.7 s, Hold 0.63 s looped, Decay 1.1 s at its end). Two flat discs the size of the
// body, facing the camera, pulse 12 % bigger and back every 0.63 s: a crescent rim (shockringcrescent, #dce5f5, 0.12 alpha when
// held, flashing to 1 at the pop at 0.3 s) over a soft blue glow (genericglow64, #5165ff, 0.15). What is seen of it is three particle
// systems: ripples (shockwave1white, 6 a second, one every sixth of a second; here 3 a second) swelling from 2 to 13 px out of the chest over 1.5 s,
// at most 0.37 alpha; and two kinds of 4-pointed glints (star4: warm white, and teal going green, #4dc2cd to #86e673), 30 a second
// each, born on a shell 15 px round the body and drawn in to its middle at 20 px/s over 1 s, spinning.
// Here: a soap-bubble round the body (a pale rim with its highlight arcs top left and bottom right, a faint blue fill, pulsing
// as the client's discs do), the ripples out of the chest, the glints closing in. A loop of three holds (1.9 s), seamless.
// On purpose: the rim is stronger than the client's 0.12 so it reads at 1x, the ripples fainter (3 a second, 0.32) because 9 at once cover the body at 12 px a yard; the stop (the client's decay,
// the bubble swelling to 1.8 times and vanishing in 0.2 s) is the instance's own fade; the pop at 0.3 s is the blessing's own
// impact (blessing-rune, look protection).

const D = 1.9;
const HOLD = 0.6333;

export const meta = {
  name: "Blessing of Protection (held)",
  desc: "Blessing of Protection held on a body: a pale soap-bubble pulses round it, ripples swell out of the chest and glints of light close in. Loops.",
  tags: ["classic", "holy", "protection", "blessing", "bubble", "shield", "absorb", "invulnerable", "paladin", "aura", "character", "loop"],
  size: [64, 80],
  origin: [32, 66],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the bubble (rim, fill, ripples); sparkA, sparkB: the two glints' colours (from the client); h: the body's height (px)
  options: {
    palette: ["#0a1038", "#1a2a8a", "#3a4ee8", "#5165ff", "#8aa4ff", "#c4d4ff", "#dce5f5", "#ffffff"],
    sparkA: ["#dce4ea", "#ffffff", "#fff3e8"],
    sparkB: ["#4dc2cd", "#c4ebee", "#86e673"],
    h: 28,
    seed: 11,
  },
};

/** The disc's size over a hold: 1.12 to 1 and back (the client's bones). */
const swell = (t) => 1 + 0.12 * (0.5 + 0.5 * Math.cos((t / HOLD) * TAU));

/** The bubble's outline at t: half width, half height, centre. */
function shape(t, h) {
  const k = swell(t);
  return { rx: h * 0.52 * k, ry: h * 0.57 * k, cy: -h * 0.5 };
}

/** The rim's arc (angles in radians from the right, y down): a dotted translucent ellipse of which `from..to` is drawn. */
function arc(p, cx, cy, rx, ry, from, to, c, a, step = 0.07) {
  for (let g = from; g < to; g += step) tdot(p, cx + Math.cos(g) * rx, cy + Math.sin(g) * ry, c, a);
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  const { rx, ry, cy } = shape(t, h);
  // the fill: a faint blue, a little bluer at the rim (the client's genericglow64)
  p.each(-rx - 1, cy - ry - 1, rx + 1, cy + ry + 1, (x, y, sx, sy) => {
    const dx = x / rx, dy = (y - cy) / ry, d = dx * dx + dy * dy;
    if (d >= 1) return;
    p.blendPx(sx, sy, d > 0.6 ? C[3] : C[2], 0.04 + 0.14 * d * d);
  });
  p.glow(0, cy, h * 0.7, C[3], 0.14);
  // the far half of the rim
  arc(p, 0, cy, rx, ry, Math.PI, TAU, C[5], 0.35);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), A = fit(o.sparkA, 3), B = fit(o.sparkB, 3), h = o.h, S = o.seed;
  const { rx, ry, cy } = shape(t, h);
  // the near half of the rim, its two highlight arcs (the crescents of the client's texture: top left, bottom right) lit
  arc(p, 0, cy, rx, ry, 0, Math.PI, C[5], 0.5);
  arc(p, 0, cy, rx, ry, Math.PI * 1.0, Math.PI * 1.45, C[7], 0.85, 0.05);
  arc(p, 0, cy, rx, ry, 0.0, Math.PI * 0.4, C[6], 0.75, 0.05);
  const pulse = 0.5 + 0.5 * Math.cos((t / HOLD) * TAU);
  p.glow(-rx * 0.62, cy - ry * 0.62, 4, C[6], 0.35 + 0.2 * pulse);
  // the ripples: one every sixth of a second, 2 to 13 px over 1.5 s, out of the chest
  steady(t, D, 6, S, 1.5, (age, life) => {
    const q = age / life, r = (1.7 + 11.6 * q) * (h / 28), y = -h * 0.38;
    const a = Math.sin(Math.PI * Math.min(1, q * 1.15)) * 0.32;
    const n = Math.max(12, Math.ceil(r * TAU));
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * r, y + Math.sin(g) * r * 0.92, C[6], a);
    }
    p.glowRing(0, y, r, 2.5, C[4], 0.1 * a);
  });
  // the glints, two kinds, 30 a second each in the client: on a shell round the body, drawn in to its middle over a second
  const glints = (cols, seed, n, spin) =>
    steady(t, D, n, seed, 1.0, (age, life, R) => {
      const q = age / life, g = R.range(0, TAU), z = R.range(-0.9, 0.9);
      const sx = Math.cos(g) * Math.sqrt(1 - z * z), sy = z;
      const k = 1 - q * 0.9;
      const x = sx * rx * k, y = cy + sy * ry * k;
      const c = q < 0.5 ? cols[0] : cols[1];
      const a = Math.sin(Math.PI * Math.min(1, q * 1.2)) * 0.95;
      tdot(p, x, y, q > 0.5 ? cols[2] : c, a);
      if (q > 0.35 && q < 0.8 && Math.sin(age * spin + g * 5) > 0.55) {
        tdot(p, x - 1, y, c, a * 0.6);
        tdot(p, x + 1, y, c, a * 0.6);
        tdot(p, x, y - 1, c, a * 0.6);
        tdot(p, x, y + 1, c, a * 0.6);
      }
      p.light(x, y, c, 0.25 * a);
    });
  glints([A[1], A[2], WHITE], S + 5, 30, 24);
  glints([B[0], B[1], B[2]], S + 9, 30, 12);
}
