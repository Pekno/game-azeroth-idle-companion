import { fit, burst, seg, smooth, ease, TAU, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { floorGlow, dotEllipse, hazeEllipse } from "./_areas.js";
import { WHIRL } from "./_warrior-area.js";

// The cloud that stands round the warrior in a Whirlwind, read from the classic client's own state model (spells/whirlwind_state_base.m2,
// on his base, held for the spin): clouds (an additive grey cloud texture) in two layers, red (#ff0000, 15 a second, 7 to 27 px across,
// rising at 17 px/s for 1.5 s) and a slower orange one (#df0000 going to #f56600 and #ffef00 yellow, 10 to 17 px, 2 s), both drifting up off
// the feet while the weapon spins.
// A one-shot under and round Whirlwind's blade (whirlwind.js, the steel smear, stays as the weapon's trail: the client has no mesh for it):
// the puffs are carried round the body as it spins and climb it, red low and orange to yellow higher, far half behind him and near half in front.
// On purpose: 0.9 s, not the client's held state (the game's whirlwind is one blow); the puffs orbit, which the client's bone does not.

const D = 0.9;

export const meta = {
  name: "Whirlwind cloud",
  desc: "A red-orange cloud spinning up round the warrior's body: soft puffs carried round him, red at the feet going orange to yellow as they climb, a red glow on the floor.",
  tags: ["classic", "warrior", "whirlwind", "spin", "cloud", "aoe", "red", "orange", "one-shot"],
  size: [64, 64],
  origin: [32, 50],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // h: his height; palette: the client's red to yellow by default
  options: { palette: WHIRL, h: 28, seed: 71 },
};

const envOf = (t) => smooth(0, 0.08, t) * (1 - smooth(D - 0.28, D - 0.02, t));

function clouds(p, t, o, C, back) {
  const h = o.h, env = envOf(t);
  burst(34, o.seed, (R, i) => {
    const slow = i % 3 === 0, tb = R.range(0.02, D - 0.45), life = slow ? R.range(0.45, 0.6) : R.range(0.32, 0.46), v = t - tb;
    if (v < 0 || v > life) return;
    const q = v / life, spin = (slow ? 1 : 1.45) * TAU * 2.3, ang = R.range(0, TAU) + spin * v * (0.6 + 0.4 * ease.outQuad(seg(t, 0, 0.4)));
    if ((Math.sin(ang) < 0) !== back) return;
    const rr = (slow ? 10 : 8) + q * (slow ? 5 : 6), x = Math.cos(ang) * rr, y = -2 - q * h * (slow ? 0.8 : 0.55) + Math.sin(ang) * rr * 0.3;
    const sz = (slow ? 3.5 : 2.6) + q * (slow ? 3.6 : 4.2);
    const col = slow ? (q < 0.4 ? C[4] : C[5]) : q < 0.5 ? C[3] : C[4], a = Math.sin(Math.min(1, q * 1.2) * Math.PI) * 0.62 * env * (back ? 0.7 : 1);
    hazeEllipse(p, x, y, sz * 1.5, sz * 1.1, col, a * 0.85);
    if (q < 0.6) hazeEllipse(p, x - sz * 0.2, y - sz * 0.3, sz * 0.8, sz * 0.55, mix(col, C[6], 0.5), a * 0.5);
    p.light(x, y, C[4], 0.12 * a);
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), env = envOf(t);
  floorGlow(p, 0, 0, 19, 6, C[3], 0.5 * env);
  dotEllipse(p, 0, 0, 13, 4, C[3], 0.35 * env, true);
  clouds(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), env = envOf(t);
  dotEllipse(p, 0, 0, 13, 4, C[4], 0.4 * env, false);
  clouds(p, t, o, C, false);
  // an ember or two flung off the spin
  burst(8, o.seed + 3, (R) => {
    const tb = R.range(0.05, 0.55), life = R.range(0.25, 0.4), v = t - tb;
    if (v < 0 || v > life) return;
    const g = R.range(0, TAU) + v * 12, q = v / life, rr = 9 + q * 12;
    if (Math.sin(g) < 0) return;
    tdot(p, Math.cos(g) * rr, -8 - R.range(0, 14) - q * 8 + Math.sin(g) * rr * 0.3, q < 0.4 ? C[7] : C[5], 1 - q * q);
  });
}
