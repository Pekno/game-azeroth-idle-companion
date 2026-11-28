import { fit, stream, burst, fly, ease, smooth, seg, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, puff, floorRing, tdot } from "./_lib.js";

const D = 1.5, IN = 0.4;

export const meta = {
  name: "Curse",
  desc: "A curse taking hold: three dark ribbons of shadow spiral down from over the head and wind into the chest, a violet pulse and a ring on the floor, then shadow seeps up off the body in thin smoke and drifting motes.",
  tags: ["classic", "shadow", "curse", "debuff", "dot", "warlock", "one-shot"],
  size: [72, 92],
  origin: [36, 78],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.shadow, h: 28, seed: 6 },
};

// a ribbon's point at time tt: from over the head down to the chest, winding round the body as it narrows
function ribbonAt(tt, j, h) {
  const q = Math.min(1, tt / IN), th = (j * TAU) / 3 + q * TAU * 1.3, r = 12 * (1 - 0.8 * ease.inQuad(q));
  return [Math.cos(th) * r, -h - 12 + (h * 0.53 + 12) * ease.inOutSine(q) + Math.sin(th) * r * 0.3, Math.sin(th) < 0];
}

function ribbons(p, t, C, h, back) {
  if (t > IN + 0.06) return;
  // a dark cloud gathers over the head, where the ribbons come from
  const cloud = smooth(0, 0.12, t) * (1 - smooth(IN - 0.15, IN, t));
  if (cloud > 0 && back) {
    puff(p, -3, -h - 12, 4, C[2], C[3], 0.55 * cloud);
    puff(p, 3, -h - 13, 3.5, C[2], C[4], 0.5 * cloud);
    puff(p, 0, -h - 10, 3, C[1], 0, 0.5 * cloud);
  }
  for (let j = 0; j < 3; j++)
    for (let k = 17; k >= 0; k--) {
      const tt = Math.min(t, IN) - k * 0.016 - j * 0.025;
      if (tt < 0) continue;
      const [x, y, far] = ribbonAt(tt, j, h);
      if (far !== back) continue;
      const u = k / 17, end = t > IN ? 1 - (t - IN) / 0.06 : 1, dim = back ? 0.7 : 1;
      if (k === 0) {
        tdot(p, x, y, WHITE, end);
        tdot(p, x + 1, y, C[7], end * dim);
        tdot(p, x, y + 1, C[6], end * dim);
        p.light(x, y, C[5], 0.8 * end);
      } else if (k < 9) {
        tdot(p, x, y, k < 3 ? C[6] : k < 6 ? C[5] : C[4], end * dim);
        tdot(p, x, y + 1, k < 4 ? C[5] : C[3], end * dim * 0.8);
      }
      if (k > 3) puff(p, x, y, 0.8 + u * 1.8, k < 9 ? C[3] : C[2], 0, (1 - u) * 0.6 * end * dim);
    }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  ribbons(p, t, C, h, true);
  // the ring the curse sends out over the floor as it takes hold, far half
  const ru = seg(t, IN, IN + 0.4);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 4 + ru * 13, 0.3, ru < 0.4 ? C[6] : C[5], 1 - ru, true);
  // shadow seeping up off the body: thin smoke rising, swelling and thinning
  stream(t, IN, D - 0.7, 22, o.seed, (g) => g.range(0.45, 0.65), (age, life, R) => {
    const q = age / life, x0 = R.range(-5, 5), y0 = -R.range(h * 0.2, h * 0.85);
    const x = x0 + Math.sin(q * 5 + R.range(0, TAU)) * 1.5, y = y0 - q * R.range(8, 13);
    puff(p, x, y, 0.9 + q * 2, q < 0.35 ? C[3] : C[2], q < 0.3 ? C[4] : 0, Math.sin(q * Math.PI) * 0.55);
  });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, cy = -h * 0.53;
  ribbons(p, t, C, h, false);
  // the hold: a violet pulse at the chest, a dark knot in a lit rim that closes
  if (t >= IN) {
    const u = t - IN;
    p.glow(0, cy, 22, C[4], 0.7 * Math.exp(-u * 4));
    if (u < 0.06) {
      p.circle(0, cy, 4, C[6]);
      p.circle(0, cy, 2.5, WHITE);
    } else if (u < 0.3) {
      const k = 1 - (u - 0.06) / 0.24;
      p.circle(0, cy, 1 + 3 * k, C[5]);
      p.circle(0, cy, 2.2 * k, C[1]);
    }
    // a lingering glow on the body, pulsing as the curse settles
    const env = smooth(IN, IN + 0.1, t) * (1 - smooth(D - 0.6, D - 0.1, t));
    p.glow(0, cy, 13, C[4], 0.22 * env * (0.8 + 0.2 * Math.sin(u * 14)));
  }
  const ru = seg(t, IN, IN + 0.4);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 4 + ru * 13, 0.3, ru < 0.4 ? C[7] : C[5], 1 - ru, false);
  // motes thrown off the chest as it takes hold, braking, then drifting up
  if (t >= IN)
    burst(12, o.seed + 3, (R) => {
      const u = t - IN, life = R.range(0.5, 0.9);
      if (u > life) return;
      const a = R.range(0, TAU), sp = R.range(30, 60);
      const [x, y] = fly(0, cy, Math.cos(a) * sp, Math.sin(a) * sp * 0.7, u, -30, 5);
      const q = u / life;
      p.dot(x, y, q < 0.3 ? C[7] : R.chance(0.5) ? C[6] : C[5], 1 - q * q);
      p.light(x, y, C[5], 0.3 * (1 - q));
    });
  // lilac motes drifting up off the cursed body
  stream(t, IN + 0.1, D - 0.85, 9, o.seed + 9, (g) => g.range(0.5, 0.8), (age, life, R) => {
    const q = age / life, x = R.range(-6, 6) + Math.sin(q * 6 + R.range(0, TAU)), y = -R.range(h * 0.3, h * 0.9) - q * 10;
    p.dot(x, y, R.chance(0.5) ? C[6] : C[5], Math.sin(q * Math.PI));
  });
}
