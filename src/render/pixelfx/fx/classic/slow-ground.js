import { fit, cycle, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { floorGlow, dotEllipse } from "./_areas.js";
import { SLOW } from "./_warrior-area.js";

// A slow held on a body's feet, read from the classic client's own state model (spells/slow_impact_base.m2, on the base of every
// victim of Thunder Clap and Piercing Howl): tail_dust3 specks (65 a second, 0.7 s, 4 px, additive, yellow #ffde00 at birth and then
// #bd3bf9 purple, drifting down at 11 px/s) shower at the feet, and shockwave1bgrey rings (14 a second for the first third of a second,
// 3 to 18 px across, the same yellow to purple) pulse out of the ground.
// On purpose: two slow rings a loop (one every 1.2 s) instead of a burst of fourteen, flat on the floor (far half behind the body, near half in front); the specks are
// two dozen soft purple motes falling onto the floor round the feet with a yellow spark at birth.

// The owner, 2026-11-25: it pulsed too fast to say "slow": a ring now leaves the floor every 1.2 s and swells and fades in as long, the shower falls at half the pace.
const D = 2.4, RINGS = 2;

export const meta = {
  name: "Slow, on the feet",
  desc: "A slow held on the feet: purple rings pulse slowly out of the floor, a shower of soft violet specks falls round the feet, each born a spark of yellow. Loops.",
  tags: ["classic", "warrior", "slow", "thunder clap", "piercing howl", "debuff", "ground", "purple", "loop"],
  size: [56, 40],
  origin: [28, 30],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  // palette: the client's violet by default; size: scale of the rings and the shower
  options: { palette: SLOW, size: 1, seed: 41 },
};

function rings(p, t, C, z, back) {
  for (let k = 0; k < RINGS; k++) {
    const u = (((t / D) * RINGS + k / RINGS) % 1 + 1) % 1, r = (2 + 17 * u) * z, a = Math.sin(Math.min(1, u * 1.15) * Math.PI) * 0.9;
    if (a <= 0.02) continue;
    dotEllipse(p, 0, 0, r, r * 0.3, u < 0.25 ? C[6] : C[5], a, back);
    dotEllipse(p, 0, 0, r - 1, (r - 1) * 0.3, C[4], a * 0.6, back);
    if (!back) floorGlow(p, 0, 0, r + 2, (r + 2) * 0.3, C[4], 0.18 * a);
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), z = o.size;
  // the ground breathes with the rings: a slow swell, never a flicker
  floorGlow(p, 0, 0, 12 * z, 4 * z, C[3], 0.3 + 0.12 * Math.sin((t / D) * TAU * 2));
  rings(p, t, C, z, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size;
  rings(p, t, C, z, false);
  // the shower: specks born a little above the floor, falling onto it, yellow for a beat then violet
  cycle(t, D, 22, o.seed, 1.4, (age, life, R) => {
    const q = age / life, ang = R.range(0, TAU), rr = R.range(2, 9) * z, x = Math.cos(ang) * rr, fy = Math.sin(ang) * rr * 0.3;
    const y = fy - (1 - q) * R.range(6, 13) * z, a = Math.sin(Math.min(1, q * 1.3) * Math.PI) ** 0.7;
    if ((fy < 0) && false) return;
    tdot(p, x, y, q < 0.12 ? C[7] : q < 0.5 ? C[5] : C[4], a);
    if (q < 0.5) tdot(p, x, y - 1, C[4], a * 0.55);
    p.light(x, y, C[4], 0.3 * a);
  });
}
