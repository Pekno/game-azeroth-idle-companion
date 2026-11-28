import { fit, hex, cycle, mix, TAU, WHITE, rand } from "../../core/index.js";
import { SCHOOL } from "./_lib.js";

const D = 0.4;

export const meta = {
  name: "Arrow",
  desc: "An arrow in flight at game scale: steel head, wooden shaft about 8 px, fluttering fletching; trail 1 (an ability shot) adds a streak of the palette's light and motes behind.",
  tags: ["classic", "projectile", "arrow", "bow", "hunter", "shot", "directional", "loop"],
  size: [60, 18],
  origin: [52, 9],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // origin = the arrowhead, flying right. trail 0: the plain Auto Shot; trail 1: an ability shot, streaked in `palette`
  options: {
    palette: SCHOOL.arcane,
    trail: 0,
    wood: ["#2a1a0e", "#5c3a1c", "#9a6a34", "#d2a460"],
    steel: ["#2a3040", "#5a6678", "#a6b2c6", "#f0f5ff"],
    feather: "#d8d2c4",
    seed: 3,
  },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  const S = o.seed, ab = o.trail > 0;

  if (ab) {
    // the streak: a clean tapering band behind the fletching, white at the root, then the school's steps, its tail breaking up
    const L = 20;
    for (let d = 0; d <= L; d += 1) {
      const u = d / L, w = 1.6 * Math.pow(1 - u, 1.1), x = -11 - d;
      if (u > 0.62 && rand(d, Math.floor(t * 30), S) < (u - 0.62) * 1.8) continue;
      p.px(x, 0, u < 0.1 ? WHITE : u < 0.35 ? C[6] : u < 0.6 ? C[5] : C[4]);
      if (w > 0.8) (p.px(x, -1, u < 0.4 ? C[5] : C[4]), p.px(x, 1, u < 0.4 ? C[4] : C[3]));
      if (w > 1.3) (p.px(x, -2, C[3]), p.px(x, 2, C[2]));
    }
    p.glowLine(-8, 0, -28, 0, 5, C[4], 0.38);
    p.glow(-4, 0, 7, C[6], 0.3);
    // motes shed off the streak, drifting back and fading
    cycle(t, D, 7, S + 2, (g) => g.range(0.12, 0.22), (age, life, R) => {
      const q = age / life, x = -R.range(10, 24) - age * 50, y = R.range(-2.5, 2.5) + (R.chance(0.5) ? -1 : 1) * age * 8;
      p.dot(x, y, q < 0.35 ? C[7] : C[5], 1 - q * q);
      p.light(x, y, C[5], 0.3 * (1 - q));
    });
  } else {
    // a faint streak of air or two peeling off behind
    cycle(t, D, 3, S, (g) => g.range(0.1, 0.16), (age, life, R) => {
      const q = age / life, x0 = -R.range(2, 8) - age * 110, y = (R.chance(0.5) ? -1 : 1) * R.range(1.5, 2.5), len = R.range(5, 9);
      p.line(x0, y, x0 - len, y, mix(hex("#b8c8e8"), hex("#2a2540"), 0.3), (1 - q) * 0.4);
    });
  }

  arrowBody(p, t, o);
}

/**
 * The arrow itself (shaft, fletching, head), head at the origin flying right, with no streak: the Auto Shot's arrow, and the ammo the
 * hunter's ability missiles (classic/arcane-shot, multishot, blinding-shot) ride on, the client attaching them to the projectile.
 */
export function arrowBody(p, t, o) {
  const W = fit(o.wood, 4), ST = fit(o.steel, 4), F = hex(o.feather), F2 = mix(F, hex("#6a6458"), 0.5);
  const f = Math.floor(t * 30 + 1e-6);
  // the shaft: a wood line with a lit pixel here and there, a darker line under it
  p.line(-8, 0, -3, 0, W[2]);
  p.px(-6, 0, W[3]);
  p.px(-4, 0, W[3]);
  p.dot(-7, 1, W[0], 0.6);
  p.dot(-5, 1, W[0], 0.6);
  p.px(-3, 0, W[1]);
  // the fletching flutters between two poses: swept-back vanes in front of and behind the shaft
  const wide = f % 2 === 0;
  for (const s of [-1, 1]) {
    p.px(-8, s, F);
    p.px(-9, s, F);
    p.px(-10, s * (wide ? 2 : 1), F);
    p.px(-11, s * (wide ? 2 : 1), F2);
    p.px(-9, s * 2, F2);
    if (wide) p.px(-10, s, F2);
  }
  p.px(-10, 0, W[1]);
  p.px(-11, 0, W[0]);
  // the head: a small diamond with a bright point, a lit top edge and a dark underside
  p.px(0, 0, ST[3]);
  p.px(-1, 0, ST[3]);
  p.px(-2, 0, ST[2]);
  p.px(-1, -1, ST[2]);
  p.px(-2, -1, ST[1]);
  p.px(-1, 1, ST[1]);
  p.px(-2, 1, ST[0]);
  // a glint runs down the blade now and then
  if ((t / D) % 0.5 < 0.1) p.px(-1, -1, WHITE);
}
