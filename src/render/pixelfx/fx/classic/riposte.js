import { fit, burst, fly, flyV, lerp, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { mote } from "./_rogue-strikes.js";

// Riposte's impact (the disarm model), read from the classic client's own model (spells/disarm_impact_chest.m2, on the chest of the one
// struck and of the one who strikes, 0.67 s; Riposte also lists bloodlust_state_hand.m2 on its aura, which is the Bleeds' own
// bloodlust-hand.js): no mesh, two flare emitters in red. The first is the one that reads: from 0.07 s on, up to 50 a second falling to
// none at 0.67 s, red flares (flare, #a30000 through #b70000 to #e60202, spinning) are born on a sphere 20 px round the chest and
// fly INWARD at 33 px/s (here 50), so they gather onto the chest, each alight for 0.5 s; then from 0.5 s (here 0.36) a few bright red flares (#ff1d1d) pop
// outward from the chest at 33 px/s (here 60 to 110, slowing).
// On purpose: the flares are drawn as a pixel with a trail and a light, bigger than the client's sub-pixel quads so they read on a
// 28 px body; a red flash on the chest marks the pop (the client's has none); the run is squeezed to 0.75 s (the client's is 1.17 s: births up to 0.67 s, each alight 0.5 s) so the counterblow lands while the fight goes on.

const D = 0.75;

export const meta = {
  name: "Riposte",
  desc: "A parry's counterblow: red sparks gather inward onto the chest from a ring round it, then pop outward in a burst of bright red.",
  tags: ["classic", "rogue", "melee", "impact", "riposte", "parry", "disarm", "gather", "red", "one-shot"],
  size: [96, 80],
  origin: [48, 52],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: dark red to white through red; chest: the chest's height (px, up negative); reach: the radius the flares start on (px)
  options: { palette: ["#1a0204", "#4a0408", "#8a0808", "#c80c0c", "#ff1d1d", "#ff6a50", "#ffb8a0", "#ffffff"], chest: -13, reach: 20, seed: 8 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = o.chest, S = o.seed, reach = o.reach;
  if (t >= D) return;

  // the gathering flares: born on a sphere round the chest, 50/s falling to none, flying inward at 33 px/s for 0.5 s
  burst(34, S, (R, i) => {
    // births thin out over the run (the rate falls from 50 to 0): square the draw to crowd the early ones
    const t0 = 0.01 + 0.34 * Math.pow(R.range(0, 1), 1.4), life = 0.36, u = (t - t0) / life;
    if (u < 0 || u >= 1) return;
    const g = R.range(0, TAU), el = R.range(-1, 1), rr = reach * Math.sqrt(1 - el * el), sp = R.range(30, 70);
    const x0 = Math.cos(g) * rr, y0 = Math.sin(g) * rr * 0.85 + el * reach * 0.15;
    const l = Math.hypot(x0, y0) || 1, ix = -x0 / l, iy = -y0 / l;
    const [x, y] = fly(x0, cy + y0, ix * sp, iy * sp, t - t0, 0, 0);
    const a = u < 0.25 ? u / 0.25 : 1 - ((u - 0.25) / 0.75) ** 1.4;
    const c = u < 0.35 ? C[3] : u < 0.7 ? C[4] : C[5];
    // a streak pointing back where it came from, a pixel at its head
    tdot(p, x, y, c, a);
    tdot(p, x - ix, y - iy, C[3], a * 0.7);
    tdot(p, x - ix * 2, y - iy * 2, C[2], a * 0.45);
    tdot(p, x - ix * 3, y - iy * 3, C[2], a * 0.25);
    tdot(p, x - ix * 4, y - iy * 4, C[1], a * 0.2);
    p.light(x, y, C[3], 0.4 * a);
  });
  // the glow gathering on the chest as they arrive
  {
    const g = t < 0.4 ? lerp(0, 0.5, t / 0.4) : Math.max(0, 0.5 - (t - 0.4) * 2.5);
    p.glow(0, cy, 9, C[3], g * 0.6);
  }
  // the pop: from 0.5 s, a short burst of bright red outward, with a flash
  if (t > 0.36) {
    const f = Math.exp(-(t - 0.36) * 11);
    p.glow(0, cy, 13, C[4], 0.65 * f);
    p.glow(0, cy, 5, WHITE, 0.6 * f * (t < 0.43 ? 1 : 0.4));
    burst(12, S + 11, (R, i) => {
      const t0 = 0.36 + R.range(0, 0.07), life = R.range(0.2, 0.3), u = (t - t0) / life;
      if (u < 0 || u >= 1) return;
      const g = (i / 12) * TAU + R.range(-0.4, 0.4), sp = R.range(60, 110);
      const [x, y] = fly(0, cy, Math.cos(g) * sp, Math.sin(g) * sp * 0.85, t - t0, 0, 1.6);
      mote(p, x, y, Math.cos(g), Math.sin(g) * 0.85, u < 0.3 ? C[6] : C[4], 1 - u * u, C[4], 0.45);
      if (u < 0.6) { tdot(p, x + 1, y, C[4], (1 - u * 1.6) * 0.9); tdot(p, x, y + 1, C[4], (1 - u * 1.6) * 0.9); }
    });
  }
}
