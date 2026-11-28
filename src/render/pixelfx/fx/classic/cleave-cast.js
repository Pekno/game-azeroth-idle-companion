import { fit, burst, fly, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { CLEAVE, ringBlade } from "./_warrior-area.js";

// Cleave's swing round the warrior, read from the classic client's own cast (spells/cleave_cast_base.m2, on his base): three
// gradientcrescent meshes (a thick moon of light, white on its outer edge fading inward) spin once round him in 1.23 s at waist
// height, about a yard and a half across, with star flashes (starflash_grey, star5a: yellow-green #b0df22, #89d700, #96dc00, 0.3 s) thrown
// off the crescents' tips at 53 px/s and falling.
// On purpose: the turn takes 0.5 s, not 1.23 s (the swing is one blow in the game); two crescents stand for the three meshes; the crescents
// are drawn as smears on a flat ring (far half behind the body, near half in front) the way the Whirlwind's blade is.

const D = 0.9, TURN = 0.5;

export const meta = {
  name: "Cleave swing",
  desc: "A swing round the warrior: two crescents of yellow-green light spin once round him at waist height on a flat ring, star flashes thrown off their tips and falling.",
  tags: ["classic", "warrior", "cleave", "swing", "crescent", "aoe", "green", "one-shot"],
  size: [64, 56],
  origin: [32, 44],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // h: his height; palette: the client's yellow-green by default
  options: { palette: CLEAVE, h: 28, seed: 61 },
};

function state(t) {
  const q = seg(t, 0, TURN), a = -2.2 + TAU * 1.05 * ease.inOutQuad(q);
  const env = smooth(0, 0.05, t) * (1 - smooth(TURN - 0.02, D - 0.04, t));
  return { a, env, span: 2.7 + 0.8 * (1 - q) };
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, { a, env, span } = state(t);
  ringBlade(p, C, -h * 0.47, 19, 6.5, a, span, 7, true, env);
  ringBlade(p, C, -h * 0.6, 17, 5.8, a + 0.55, span * 0.75, 4, true, env);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, { a, env, span } = state(t);
  ringBlade(p, C, -h * 0.47, 19, 6.5, a, span, 7, false, env);
  ringBlade(p, C, -h * 0.6, 17, 5.8, a + 0.55, span * 0.75, 4, false, env);
  // the head of the main crescent catches the light when it passes in front
  if (env > 0.05 && Math.sin(a) > 0) {
    const x = Math.cos(a) * 19, y = -h * 0.47 + Math.sin(a) * 6.5;
    p.px(x, y, WHITE);
    p.glow(x, y, 9, C[5], 0.5 * env);
  }
  p.glow(0, -h * 0.5, 22, C[4], 0.1 * env);
  // star flashes thrown off the tips: born along the turn, flung along the tangent, falling
  burst(16, o.seed, (R) => {
    const tb = R.range(0.02, TURN - 0.05), life = R.range(0.22, 0.38), u = t - tb;
    if (u < 0 || u > life) return;
    const ab = state(tb).a - R.range(0, 0.5), x0 = Math.cos(ab) * 19, y0 = -h * 0.47 + Math.sin(ab) * 6.5;
    const sp = R.range(35, 80), vx = -Math.sin(ab) * sp * 0.9 + Math.cos(ab) * 14, vy = Math.cos(ab) * sp * 0.35 - R.range(10, 30);
    const [x, y] = fly(x0, y0, vx, vy, u, 140, 2), q = u / life;
    const c = q < 0.3 ? C[7] : q < 0.65 ? C[6] : C[5];
    tdot(p, x, y, c, 1 - q * q);
    if (q < 0.5) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) tdot(p, x + dx, y + dy, C[5], 0.7 * (1 - q));
    }
    p.light(x, y, C[5], 0.3 * (1 - q));
  });
}
