import { fit, cycle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A hunter's sting in flight, read from the classic client's own two missiles: spells/poisonshot_missile.m2 (Serpent Sting) and
// spells/scorpidshot_missile.m2 (Scorpid Sting, and Wyvern Sting's too). Both are one soft glow with sparks: a ball of light
// (genericglow5 / shockwavewater1extreme, 1.7 to 3.8 px swelling and thinning twice a second), flares drifting off it and falling
// (0.7 px, lime #6db737 to #e6ff5c, or green to white), a spray of 100 a second thrown back from it at 13 px/s for half a second, and
// one thin ribbon (gradient128, white 25 %, 1.3 px wide; grad2db, pale green #a0f78b, 2 px wide) laid behind the head as it flies.
// The poison is lime (#77c902 to #d1ea5c); the scorpid's glow goes from deep blue (#0e35b7) through olive to green (#76c94d).
// On purpose: the glow is 5 px across so that it reads, the trail is a tapering ribbon of about 24 px with the sparks left along it
// (the model's are under a pixel), and the scorpid's carries a faint ring round the ball (its glow texture is a ring).

const D = 0.6;

/** The poison's tones, dark to bright: the model's #77c902 at the heart of it, #d1ea5c and #e6ff5c for its lights. */
export const POISON = ["#0a1a02", "#1f4306", "#3a7506", "#5ba900", "#77c902", "#a1ed34", "#d1ea5c", "#f4ffb8"];
/** The scorpid's tones: deep blue (#0e35b7), a sea green, the green of #76c94d, then pale (#bdf3b9). */
export const SCORPID = ["#06103a", "#0e2a8a", "#1a55a8", "#2c8f84", "#4fba58", "#76e04d", "#bdf3b9", "#f0fff0"];

export const meta = {
  name: "Sting (missile)",
  desc: "A hunter's sting flying right: a pulsing ball of poison light, a thin ribbon and falling sparks behind; kind 'scorpid' goes blue to green with a ring.",
  tags: ["classic", "hunter", "sting", "serpent sting", "scorpid sting", "wyvern sting", "poison", "projectile", "missile", "directional", "loop"],
  size: [64, 30],
  origin: [52, 15],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // kind: 'poison' (Serpent Sting) or 'scorpid' (Scorpid and Wyvern Sting); speed: how fast the sparks fall behind (px/s)
  options: { palette: POISON, kind: "poison", speed: 90, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, V = o.speed, sc = o.kind === "scorpid";
  const ph = (t / D) * TAU, pulse = 0.5 + 0.5 * Math.sin(ph * 2);

  // the ribbon: a tapering band behind the head, white at its root, the sting's light along it, thinning out
  const L = sc ? 26 : 22;
  for (let d = 1; d <= L; d++) {
    const u = d / L, x = -d, wob = Math.sin(t * 22 + d * 0.5) * 0.45 * u, a = Math.pow(1 - u, 1.15);
    const c = u < 0.12 ? C[7] : u < 0.4 ? C[6] : u < 0.7 ? C[5] : C[4];
    tdot(p, x, wob, c, a);
    if (u < 0.6) tdot(p, x, wob - 1, C[5], a * 0.85);
    if (u < 0.6) tdot(p, x, wob + 1, C[4], a * 0.8);
    if (sc && u < 0.3) { tdot(p, x, wob - 2, C[3], a * 0.5); tdot(p, x, wob + 2, C[2], a * 0.5); }
    if (d % 4 === 0) p.light(x, wob, C[4], 0.16 * (1 - u));
  }

  // the spray: lime specks thrown back from the head, each living half a second, left in the air as the sting goes on
  cycle(t, D, 22, S, (g) => g.range(0.22, 0.4), (age, life, R) => {
    const q = age / life, x = -2 - age * V * R.range(0.55, 1.05), y = R.range(-2.2, 2.2) * (0.4 + q) + age * R.range(-6, 14);
    tdot(p, x, y, q < 0.2 ? C[7] : q < 0.6 ? C[6] : C[5], (1 - q) * (1 - q * 0.3));
    if (R.chance(0.45)) tdot(p, x - 1, y, C[4], (1 - q) * 0.6);
    p.light(x, y, C[4], 0.2 * (1 - q));
  });
  // the flares: a few brighter motes drifting off the ball and sinking, twinkling
  cycle(t, D, 7, S + 1, (g) => g.range(0.3, 0.5), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), x = -age * V * 0.4 + Math.cos(a) * 3.5, y = Math.sin(a) * 3.5 + age * 18;
    const tw = Math.sin(age * 26 + R.range(0, TAU)) > -0.2 ? 1 : 0.4;
    tdot(p, x, y, C[7], (1 - q) * tw);
    tdot(p, x - 1, y, C[5], (1 - q) * tw * 0.7);
  });

  // the ball: a wide pool of its colour, a hot heart, a dark rim so it reads on the grass
  p.glow(0, 0, 13, C[3], 0.4);
  p.glow(0, 0, 8, C[5], 0.5 + 0.1 * pulse);
  if (sc) {
    // the scorpid's glow is a ring: a thin one pulsing round the ball
    const r = 4.5 + pulse * 1.5, n = Math.ceil(r * TAU * 1.5);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * r, Math.sin(g) * r * 0.9, i % 2 ? C[3] : C[4], 0.55 - pulse * 0.2);
    }
  }
  p.disc(0, 0, 3.6, C[2], 0.6);
  p.disc(0, 0, 2.7 + pulse * 0.4, C[5], 1);
  p.disc(0.4, 0, 1.6, C[6], 1);
  p.px(0, 0, WHITE);
  p.px(1, 0, WHITE);
  p.light(0, 0, C[6], 0.5);
}
