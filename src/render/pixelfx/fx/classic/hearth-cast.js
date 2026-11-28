import { fit, cycle, smooth, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, twinkle, tdot } from "./_lib.js";

const D = 2;

export const meta = {
  name: "Hearthstone (cast)",
  desc: "Casting the hearthstone: a cold blue light pools under the feet with a slow ring turning in it, motes of blue-white light rise round the body in a lazy spiral and wink out over the head.",
  tags: ["classic", "hearthstone", "recall", "teleport", "cast", "character", "loop"],
  size: [56, 80],
  origin: [28, 68],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.hearth, h: 28, seed: 4 },
};

function motes(p, t, C, h, S, back) {
  cycle(t, D, 30, S, (g) => g.range(1, 1.5), (age, life, R) => {
    const q = age / life, th0 = R.range(0, TAU), spin = R.range(2.6, 3.6), r = 10 - q * 5;
    for (let k = 0; k < 3; k++) {
      const qq = Math.max(0, q - k * 0.025), th = th0 + qq * life * spin;
      const x = Math.cos(th) * (10 - qq * 5), y = -1 - qq * (h + 10);
      if (Math.sin(th) < 0 !== back) continue;
      const a = Math.min(1, q * 6) * (1 - smooth(0.75, 1, q)) * (back ? 0.6 : 1);
      tdot(p, x, y, k === 0 ? (back ? C[6] : WHITE) : k === 1 ? C[6] : C[5], a);
      if (k === 0) {
        tdot(p, x, y + 1, C[6], a * 0.7);
        p.light(x, y, C[5], 0.45 * a);
      }
    }
    void r;
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ph = (t / D) * TAU;
  p.glow(0, 0, 20, C[4], 0.4 + 0.08 * Math.sin(ph * 2));
  p.glow(0, -h * 0.5, 16, C[4], 0.14);
  floorRing(p, 0, 0, 10, 0.3, (g) => (Math.sin(g * 4 + ph) > 0.3 ? C[6] : C[4]), 0.55, true);
  motes(p, t, C, h, o.seed, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ph = (t / D) * TAU;
  floorRing(p, 0, 0, 10, 0.3, (g) => (Math.sin(g * 4 + ph) > 0.3 ? WHITE : C[5]), 0.7, false);
  motes(p, t, C, h, o.seed, false);
  // a few winks of light over the head
  cycle(t, D, 3, o.seed + 1, 0.4, (age, life, R) => {
    const q = age / life;
    twinkle(p, R.range(-6, 6), -h - R.range(4, 10), 1.4 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
  });
}
