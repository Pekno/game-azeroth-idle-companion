import { fit, burst, cycle, TAU, WHITE, ease, smooth } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { FAERIE, butterfly } from "./_balance.js";

// Faerie Fire landing on a head, read from the classic client's own impact (spells/faeriefire_impact.m2, at the head, played on the
// target and, as its Hold sequence, for as long as the aura lasts: classic/faerie-fire-loop): two golden butterflies (butterfly, tinted
// #f9bb36 and white, 0.55 yd across) circling the head on two bones that turn about three and a half times in 5.5 and 7 s, shedding gold
// glitter (star7b, #e1c241 to white, 20 a second, a pixel big, drifting up at 7 px/s for 0.8 s). The Stand sequence fades them out over
// 2 s when the spell is only an impact. Changes on purpose: they spiral in from wider round the head first, and there are three.

const D = 2.0;

export const meta = {
  name: "Faerie Fire",
  desc: "Faerie Fire landing on a head: golden butterflies spiral in and circle it, shedding gold glitter, then fade away over two seconds.",
  tags: ["classic", "nature", "faerie fire", "druid", "debuff", "impact", "butterfly", "head", "one-shot"],
  size: [64, 64],
  origin: [32, 46],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (the butterflies circle at its head)
  options: { palette: FAERIE, h: 28, size: 1.4, seed: 5 },
};

/** The butterflies' places round a head at (0, hy), at time t, k = 0..2: [x, y, nearSide]. */
function flutter(t, k, hy, spiral) {
  const ph = t * TAU * 0.66 * (k % 2 ? -1 : 1) * (1 + k * 0.08) + k * 2.1;
  const r = (6.5 + 1.5 * k) * (1 + spiral * 1.1), tilt = 0.4 + 0.12 * k;
  return [Math.cos(ph) * r, hy + Math.sin(ph) * r * tilt + Math.sin(t * 7 + k) * 0.8, Math.sin(ph) >= 0];
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), hy = -o.h * 0.8, e = smooth(0, 0.18, t) * (1 - smooth(1.2, D - 0.06, t));
  p.glow(0, hy, 15, C[3], 0.4 * e);
  p.glow(0, hy, 7, C[5], 0.25 * e);
  for (let k = 0; k < 3; k++) {
    const [x, y, near] = flutter(t, k, hy, 1 - ease.outQuad(Math.min(1, t / 0.6)));
    if (!near) butterfly(p, x, y, 0.5 + 0.5 * Math.sin(t * 38 + k * 2), C, 0.7 * e, o.size);
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), hy = -o.h * 0.8, e = smooth(0, 0.18, t) * (1 - smooth(1.2, D - 0.06, t));
  for (let k = 0; k < 3; k++) {
    const [x, y, near] = flutter(t, k, hy, 1 - ease.outQuad(Math.min(1, t / 0.6)));
    if (near) butterfly(p, x, y, 0.5 + 0.5 * Math.sin(t * 38 + k * 2), C, e, o.size);
  }
  // the glitter shed by the butterflies, drifting up, twinkling
  cycle(t, D, 40, o.seed, 0.8, (age, life, R, i) => {
    const q = age / life, k = i % 3, [bx, by] = flutter(Math.max(0, t - age), k, hy, 0);
    if (t < 0.15) return;
    const x = bx + R.range(-1.5, 1.5), y = by - age * 7;
    const al = (1 - q) * e * (Math.sin(age * 30 + i) > -0.2 ? 1 : 0.4);
    tdot(p, x, y, q < 0.3 ? WHITE : C[5], al);
    if (i % 5 === 0 && q < 0.6) twinkle(p, x, y, 1.4, C, al);
    p.light(x, y, C[5], 0.2 * al);
  });
}
