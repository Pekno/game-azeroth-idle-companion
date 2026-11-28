import { fit, burst, seg, lerp, clamp, ease, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";

// Hammer of Justice leaving the caster's hands, read from the classic client's own cast model (spells/fistofjustice_cast_base.m2,
// 0.67 s, meshes only, played at the caster's base): three crescents of yellow light (the gradientcrescent texture) lying on the
// floor round the feet, each swelling from 0.61 to 2.16 times its size by 0.47 s (11 px to 38 px wide) and falling back, staggered,
// with three big soft gold glows (genericglow2b) swept off to one side along the floor over the same time, growing seven-fold.
// On purpose: the glows are 16 px at most (the client's would fill the scene); the crescents turn slowly so the three read as one
// swirl; a few motes of light rise off them. Lighter on purpose since the owner asked for less light (2026-11-25): dimmer glows, half the motes. The swirl faces right (the director flips it with the caster).

const D = 0.7;

export const meta = {
  name: "Hammer of Justice cast",
  desc: "Hammer of Justice cast: three crescents of yellow light swell round the caster's feet on the floor, turning, soft gold glows swept off behind along the ground, a few motes rising.",
  tags: ["classic", "holy", "paladin", "hammer of justice", "stun", "cast", "crescent", "ground", "one-shot"],
  size: [96, 48],
  origin: [48, 30],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  options: { palette: SCHOOL.holy, size: 1, seed: 12 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size, S = o.seed, SQ = 0.32;
  if (t >= D) return;

  // the three crescents: staggered by 0.05 s, each a thick arc (tapering at its two tips) that swells 5 -> 19 px in radius by 0.47 s,
  // brightest as it opens, gone by 0.67 s
  for (let k = 0; k < 3; k++) {
    const u = t - k * 0.05;
    if (u <= 0 || u >= 0.62) continue;
    const e = ease.outQuad(clamp(u / 0.47, 0, 1)), r = lerp(5.5, 19, e) * z;
    const a = u < 0.1 ? u / 0.1 : 1 - seg(u, 0.25, 0.62) ** 1.2;
    const arc = 1.75, a0 = (k * TAU) / 3 + t * 4 + 0.6, n = Math.ceil(r * arc * 1.6);
    for (let i = 0; i <= n; i++) {
      const w = i / n, g = a0 + w * arc, bell = Math.sin(w * Math.PI) ** 0.8, th = (0.8 + 4.4 * bell) * z;
      // across the arc's width: the outer rim is bright, the inner side fades into the floor
      const steps = Math.max(1, Math.round(th));
      for (let j = 0; j < steps; j++) {
        const v = steps === 1 ? 0.5 : j / (steps - 1), rr = r - th * 0.5 + th * v;
        const x = Math.cos(g) * rr, y = Math.sin(g) * rr * SQ;
        const c = v > 0.8 ? C[6] : v > 0.4 ? C[5] : C[4];
        tdot(p, x, y, c, 0.6 * a * (0.35 + 0.65 * v) * (0.5 + 0.5 * bell));
      }
      if (i % 5 === 0) p.light(Math.cos(g) * r, Math.sin(g) * r * SQ, C[4], 0.12 * a * bell);
    }
  }

  // the soft gold glows swept off behind along the floor (the client's three, at different times)
  for (const [b, e] of [[0.0, 0.5], [0.1, 0.6], [0.17, 0.67]]) {
    const u = seg(t, b, e);
    if (u <= 0 || u >= 1) continue;
    const x = -34 * z * ease.outQuad(u), rad = (5 + 11 * u) * z, a = Math.sin(u * Math.PI) ** 0.8;
    p.glow(x, -1, rad * 0.7, C[4], 0.14 * a);
    p.glow(x, -1, rad * 0.35, C[6], 0.08 * a);
  }
  // the pool of light under the swirl
  const pool = seg(t, 0, 0.6);
  p.glow(0, 0, 16 * z, C[3], 0.12 * Math.sin(Math.min(1, pool * 1.1) * Math.PI) ** 0.7);

  // a few motes of light rising off the crescents
  burst(5, S, (R) => {
    const b = R.range(0.08, 0.4), life = R.range(0.3, 0.45), age = t - b;
    if (age < 0 || age >= life) return;
    const q = age / life, g = R.range(0, TAU), r = R.range(6, 16) * z;
    const x = Math.cos(g) * r, y = Math.sin(g) * r * SQ - age * R.range(14, 26);
    tdot(p, x, y, q < 0.4 ? WHITE : C[5], 1 - q);
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
}
