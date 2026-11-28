import { fit, cycle, rng, bolt, hex, mix, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Hammer of Wrath in flight, read from the classic client's own missile (spells/holy_hammer_missile.m2, a mesh and no particle
// emitter): a plain steel one-handed hammer (the thrown_1h_hammer texture, silver head, brown handle) tumbling end over end, a full
// turn every 0.27 s (its root bone turns 360 degrees in 267 ms in the InFlight sequence), wrapped in blue-white lightning (the
// zap1 and lightningball sprites: a deep blue glow ball, crackling white bolts round the head) and trailing three thin white zap
// ribbons from the bone. Not gold: the client's hammer is electric blue and white.
// On purpose: the hammer is drawn 1.5 times the client's size (11 px long there, 16 here) so it reads at 1x, with two ghost
// images behind it as the blur of the tumble, and the lightning is redrawn every frame (the client's zap sprite flickers).
// The hammer's centre is the origin; the director moves it, flying right, and cuts the trail at the hand.

const D = 0.267;

/** The client's electric blue and white, dark to bright. */
export const ZAP = ["#0a0f3a", "#1a2a8a", "#2f55d8", "#4f8cff", "#8cc4ff", "#c4e4ff", "#e8f6ff", "#ffffff"];

export const meta = {
  name: "Hammer of Wrath",
  desc: "Hammer of Wrath in flight: a steel hammer tumbling end over end in a blue glow, wrapped in crackling white-blue lightning, three thin zap streaks and sparks trailing. Loops.",
  tags: ["classic", "holy", "paladin", "hammer", "hammer of wrath", "projectile", "missile", "lightning", "spin", "directional", "loop"],
  size: [76, 36],
  origin: [56, 18],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // speed: how fast the sparks fall behind (px/s); size: the hammer's scale; palette: the lightning's ramp (blue-white by default)
  options: { palette: ZAP, speed: 90, size: 1, seed: 5 },
};

const STEEL = ["#1a2030", "#38425a", "#667690", "#98a8c4", "#cfdaec", "#f6faff"].map(hex);
const WOOD = ["#2c1a0c", "#5a3a1e", "#8c5e34"].map(hex);

// the hammer in its own frame: u along the handle (the head at the positive end), v across it
function hammerAt(u, v) {
  // the handle: a shaft with a pale wrapped grip end
  if (u >= -9 && u < 1.8 && Math.abs(v) < 1.2) return u < -7.2 ? STEEL[2] : v < -0.3 ? WOOD[2] : WOOD[1];
  // the head: a block across the end, steel, lit from one side, dark rim
  if (u >= 1.8 && u <= 7.6 && Math.abs(v) <= 5) {
    const edge = u < 2.6 || u > 6.8 || Math.abs(v) > 4.1;
    if (edge) return v < 0 ? STEEL[3] : STEEL[0];
    return v < -2 ? STEEL[5] : v < -0.4 ? STEEL[4] : v < 1.6 ? STEEL[3] : STEEL[1];
  }
  return 0;
}

function hammer(p, a, alpha, z) {
  const ca = Math.cos(a), sa = Math.sin(a), R = Math.ceil(10 * z);
  p.shade(-R, -R, R, R, (x, y, out) => {
    const u = (x * ca + y * sa) / z, v = (-x * sa + y * ca) / z;
    const c = hammerAt(u, v);
    if (!c) return;
    out.c = c;
    out.a = alpha;
  });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, V = o.speed, z = o.size;
  const f = Math.floor(t * 30 + 1e-6), a = (t / D) * TAU;
  const R = rng(S, f, 77);

  // the trail: three thin white zap ribbons, jagged and flickering, thinning back over about 28 px
  for (let k = 0; k < 3; k++) {
    const y0 = (k - 1) * 2.6, L = 18 + k * 5, g = rng(S + k, f, 31);
    const path = bolt(g, -3, y0, -3 - L, y0 + (k - 1) * 2.4, { jag: 0.09, depth: 4 });
    p.polyline(path, (u) => (u < 0.25 ? WHITE : C[5]), (u) => 0.9 * (1 - u) ** 1.3);
    p.glowLine(path[0][0], path[0][1], path[path.length - 1][0], path[path.length - 1][1], 2.2, C[4], 0.18);
  }
  // sparks shed behind, drifting back and winking out
  cycle(t, D, 5, S + 3, 0.2, (age, life, G) => {
    const q = age / life, x = -6 - age * V * G.range(0.6, 1), y = G.range(-6, 6) + age * G.range(-14, 14);
    tdot(p, x, y, q < 0.4 ? WHITE : C[5], 1 - q);
    p.light(x, y, C[4], 0.35 * (1 - q));
  });

  // the glow ball: deep blue, a paler heart
  p.glow(0, 0, 15 * z, C[2], 0.4);
  p.glow(0, 0, 7 * z, C[4], 0.25);

  // the hammer: two ghosts of the tumble, then the hammer
  hammer(p, a - 0.7, 0.3, z);
  hammer(p, a, 1, z);

  // the lightning wrapped round it: bolts from the head to the air, three or four a frame, forked now and then
  const n = 2 + (f % 2);
  for (let i = 0; i < n; i++) {
    const g = R.range(0, TAU), r0 = R.range(2, 5), r1 = R.range(7, 10) * z;
    const x0 = Math.cos(a + g * 0.3) * r0, y0 = Math.sin(a + g * 0.3) * r0;
    const path = bolt(rng(S + 9, f, i), x0, y0, Math.cos(g) * r1, Math.sin(g) * r1, { jag: 0.28, depth: 3 });
    p.polyline(path, (u) => (u < 0.5 ? WHITE : C[5]), (u) => 0.95 - 0.5 * u);
    p.light(path[path.length - 1][0], path[path.length - 1][1], C[4], 0.5);
  }
  // the bright flash where it crackles, a pixel here and there on the head
  p.light(Math.cos(a) * 5, Math.sin(a) * 5, C[6], 0.4);
  p.px(Math.round(Math.cos(a + 1.6) * 6), Math.round(Math.sin(a + 1.6) * 6), WHITE);
}
