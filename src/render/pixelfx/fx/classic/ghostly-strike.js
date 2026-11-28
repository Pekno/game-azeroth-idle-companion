import { fit, burst, fly, flyV, lerp, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { mote } from "./_rogue-strikes.js";

// Ghostly Strike's impact, read from the classic client's own model (spells/ghostlystrike_impact_chest.m2, on the chest of the one
// struck and of the one who strikes, 0.67 s): no mesh, two particle emitters in ghost blue. A few ghost wisps (ghost2, a smudge of
// pale blue and white, #3b78c4 to #d8d8d8) leave the chest at once in every direction, fast (67 px/s) and shrinking after a puff to
// 2.7 px, for 0.3 s; and from 0.07 s on a spray of flare motes (flare, a soft round point, #1178b9 through #5ab7ff to #b2dfff,
// spinning) drifts out slowly (33 px/s, 0.5 s each) and thins away.
// On purpose: the wisps are drawn as a puff with a wavering tail (5 px) and the motes as a pixel with a light, both bigger than the
// client's sub-pixel quads so they read on a 28 px body; a soft pale-blue flash on the chest opens the blow (the client's has none).

const D = 0.75;

export const meta = {
  name: "Ghostly Strike",
  desc: "A ghostly blow on a chest: a pale-blue flash, a few ghost wisps whip out with wavering tails and a spray of blue motes drifts away.",
  tags: ["classic", "rogue", "melee", "impact", "hit", "strike", "ghostly strike", "ghost", "wisp", "blue", "one-shot"],
  size: [96, 80],
  origin: [48, 52],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: dark blue to white through ghost blue; chest: the chest's height (px, up negative)
  options: { palette: ["#08162e", "#10325e", "#1178b9", "#3b8ad0", "#5ab7ff", "#9ad0ff", "#d8ecff", "#ffffff"], chest: -13, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = o.chest, S = o.seed;
  if (t >= D) return;

  // the flash
  {
    const f = Math.exp(-t * 9);
    p.glow(0, cy, 14, C[3], 0.5 * f);
    p.glow(0, cy, 7, C[6], 0.55 * f);
    if (t < 0.07) p.glow(0, cy, 4, WHITE, 0.7 * (1 - t / 0.07));
  }
  // the wisps: out at once, fast, slowing as they puff and thin, a tail that wavers behind
  burst(6, S, (R, i) => {
    const t0 = R.range(0, 0.07), life = R.range(0.28, 0.4), u = (t - t0) / life;
    if (u < 0 || u >= 1) return;
    const g = (i / 6) * TAU + R.range(-0.5, 0.5), sp = R.range(52, 100), ph = R.range(0, TAU);
    const vx = Math.cos(g) * sp, vy = Math.sin(g) * sp * 0.85;
    const [x, y] = fly(0, cy, vx, vy, t - t0, 0, 2.2), [wx, wy] = flyV(vx, vy, t - t0, 0, 2.2);
    const v = Math.hypot(wx, wy) || 1, nx = -wy / v, ny = wx / v, r = lerp(0.8, 1.9, Math.min(1, u * 3)) * (1 - Math.max(0, u - 0.5) * 1.2);
    const a = u < 0.2 ? 1 : 1 - (u - 0.2) / 0.8;
    // the tail: a wavering ribbon of translucent pixels behind the head, thinning to nothing
    for (let k = 11; k >= 1; k--) {
      const d = k * 0.9 * (0.6 + u), sw = Math.sin(ph + u * 9 + k * 0.7) * k * 0.28, w = 1 - k / 12;
      const tx = x - (wx / v) * d + nx * sw, ty = y - (wy / v) * d + ny * sw;
      tdot(p, tx, ty, k > 6 ? C[3] : k > 3 ? C[4] : C[5], a * w * 0.85);
      if (k < 5) tdot(p, tx + nx * 0.9, ty + ny * 0.9, C[3], a * w * 0.4);
    }
    p.disc(x, y, r + 0.6, C[4], a * 0.6);
    p.disc(x, y, r, u < 0.4 ? C[6] : C[5], a * 0.95);
    tdot(p, x, y, WHITE, a);
    p.light(x, y, C[4], 0.45 * a);
  });
  // the motes: from 70 ms on, drifting out slowly and thinning
  burst(18, S + 7, (R, i) => {
    const t0 = 0.06 + R.range(0, 0.36), life = R.range(0.35, 0.5), u = (t - t0) / life;
    if (u < 0 || u >= 1) return;
    const g = R.range(0, TAU), sp = R.range(16, 52);
    const [x, y] = fly(0, cy, Math.cos(g) * sp, Math.sin(g) * sp * 0.85, t - t0, 0, 0.3);
    const a = u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8;
    mote(p, x, y, Math.cos(g), Math.sin(g) * 0.85, u < 0.3 ? C[6] : u < 0.65 ? C[5] : C[4], a, C[3], 0.4);
    if (i % 4 === 0 && u > 0.1 && u < 0.7) twinkle(p, x, y, 1, C, a * 0.7);
    else tdot(p, x + 1, y, C[3], a * 0.5);
  });
}
