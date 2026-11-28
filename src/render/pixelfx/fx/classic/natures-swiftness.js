import { fit, burst, stream, smooth, seg, ease, TAU, WHITE, fly } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { leaflet } from "./_auras.js";
import { SHOCK } from "./_wild.js";

// Nature's Swiftness landing on its caster (and Omen of Clarity's cast, the same model), read from the classic client's own impact
// (spells/earthshock_impact_chest.m2, on the chest, 3.7 s): a mesh of leaf-and-spark bits tinted yellow-green (#96ff00, #baff00, #fff045) that its
// bones throw out in 0.07 to 0.17 s and that is gone by 1.3 s, with three emitters: yellow-green zaps (zap1, #e5ff54, 60 a second until 0.47 s, 33 px/s
// in every direction, 0.3 s, small, twinkling), leaves (leafbrown, 5 a second from 0.33 s, and leafgreen, 8 a second from 0.37 s, 33 px/s up and out,
// falling at 83 px/s^2, spinning, 1 s long, 2 to 3 px) and a soft green glow (green_glow3).
// On purpose: the mesh is a starburst of eight short jagged bolts that snap out of the chest in two frames and fade by 0.55 s; the leaves are
// real leaflets (a midrib, a lit side) that tumble out and fall; and the zaps are drawn as short streaks. One burst for both spells: the
// colour is the ramp's, so Omen of Clarity can play it in the same green and then clearcasting.js on top.

const D = 1.7;

export const meta = {
  name: "Nature's Swiftness",
  desc: "Nature's Swiftness (and Omen of Clarity's cast): a yellow-green starburst of jagged bolts snaps out of the chest in a flash, zaps fly, and green leaves tumble out and fall.",
  tags: ["classic", "nature", "druid", "buff", "swiftness", "omen of clarity", "earth shock", "burst", "leaves", "character", "one-shot"],
  size: [72, 88],
  origin: [36, 66],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the burst's ramp (dark to bright); h: the body's height
  options: { palette: SHOCK, h: 28, seed: 18 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, seed = o.seed, cy = -h * 0.47;
  // the flash that opens it
  const fl = Math.exp(-t * 9) * smooth(0, 0.04, t);
  if (fl > 0.02) {
    p.glow(0, cy, 18, C[4], 0.7 * fl);
    p.glow(0, cy, 8, WHITE, 0.8 * fl);
    p.circle(0, cy, 2.4 * fl + 0.5, WHITE, Math.min(1, fl * 2));
  }
  // the starburst of jagged bolts: eight of them, out to 17 px in 0.12 s, then fading by 0.55 s
  const grow = ease.outExpo(seg(t, 0, 0.14)), fade = 1 - smooth(0.2, 0.65, t);
  if (fade > 0.02) {
    burst(8, seed, (R, i) => {
      const ang = (i / 8) * TAU + R.range(-0.25, 0.25), len = R.range(14, 24) * grow, n = Math.max(2, Math.ceil(len / 2.2));
      let x = 0, y = cy;
      for (let k = 1; k <= n; k++) {
        const u = k / n, jit = R.range(-1, 1) * 1.6;
        const nx = Math.cos(ang) * len * u - Math.sin(ang) * jit, ny = cy + Math.sin(ang) * len * u * 0.9 + Math.cos(ang) * jit;
        p.line(x, y, nx, ny, u < 0.3 ? WHITE : u < 0.6 ? C[6] : C[5], fade * (1 - u * 0.4));
        p.line(x, y + 1, nx, ny + 1, C[3], fade * 0.5 * (1 - u));
        p.glow(nx, ny, 4, C[4], 0.3 * fade);
        x = nx;
        y = ny;
      }
    });
  }
  // the zaps: 60 a second to 0.47 s, 33 px/s every way, short streaks, twinkling
  stream(t, 0.04, 0.47, 70, seed + 2, 0.3, (age, life, R) => {
    const q = age / life, ang = R.range(0, TAU), v = R.range(22, 42);
    const x = Math.cos(ang) * v * age, y = cy + Math.sin(ang) * v * age * 0.85;
    const al = (1 - q) * (R.chance(0.6) ? 1 : 0.55 + 0.45 * Math.sin(t * 90));
    tdot(p, x, y, C[7], al);
    tdot(p, x - Math.cos(ang) * 1.3, y - Math.sin(ang) * 1.1, C[6], al * 0.8);
    tdot(p, x - Math.cos(ang) * 2.6, y - Math.sin(ang) * 2.2, C[5], al * 0.5);
  });
  // the leaves: 5 + 8 a second from 0.3 s, thrown up and out at 33 px/s, falling, tumbling, 1 s
  stream(t, 0.2, 0.7, 16, seed + 5, 0.9, (age, life, R, i) => {
    const q = age / life, ang = -Math.PI / 2 + R.range(-1.5, 1.5), v = R.range(30, 55);
    const [x, y] = fly(R.range(-3, 3), cy, Math.cos(ang) * v, Math.sin(ang) * v, age, 83, 0.9);
    const al = 1 - smooth(0.5, 1, q);
    leaflet(p, x, y, -0.7 + Math.sin(age * 6 + i) * 0.9, i % 3 ? 4 : 5, C, al, age * 7 + i * 1.3);
  });
  // a last twinkle on the chest
  burst(2, seed + 8, (R) => {
    const t0 = 0.3 + R.range(0, 0.4), q = (t - t0) / 0.3;
    if (q < 0 || q > 1) return;
    twinkle(p, R.range(-6, 6), cy + R.range(-6, 5), 1.2 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
  });
  p.glow(0, cy, 12, C[3], 0.14 * (1 - smooth(0, 0.9, t)));
}
