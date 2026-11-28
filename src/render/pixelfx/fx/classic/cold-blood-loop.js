import { fit, cycle, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { COLD, streakRing, snowflake, redSpark } from "./_rogue-buffs.js";

// Cold Blood while it waits for the next ability, read from the classic client's own aura model (spells/ice_precast_med_hand.m2, held on
// the right hand for as long as the buff lasts; the mage's medium ice precast): the same two billboards as the cast (cold-blood.js), a ring
// of fine radial streaks (shockwave10) and a soft dark-blue ball (blue_glow2), 9 px across and tinted #1b6bff and #285bff, but they only
// breathe, x1 down to x0.84 and back in half a second; round them the crimson sparks (lightning_side, 35 a second, half a second each,
// #5b0024 through salmon to white) drawn in, a haze (ribbonblur1bc) and two kinds of snowflake (snowflake and snowflake3, five a second
// each, 1.1 s, drifting out at 4 px/s, violet #723cfa turning blue #0097ed and then white, turning slowly opposite ways). There are no
// star flashes: it is the calm state, a cold knot at the hand with flakes coming off it.
// On purpose: the knot is a little bigger than the client's 9 px (the ring's rays read at 12), the flakes are drawn as small crosses
// 2 to 3 px across and lightened (violet #9a78ff turning blue #40b8ff) so they read, and the loop is two breaths long so it repeats with no seam.

const D = 1.06;

export const meta = {
  name: "Cold Blood (held)",
  desc: "Cold Blood waiting at the rogue's hand: a ring of blue rays and a deep-blue glow breathing, crimson sparks drawn in, snowflakes drifting off. Loops.",
  tags: ["classic", "rogue", "frost", "buff", "cold blood", "aura", "hand", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  options: { palette: COLD, reach: 6, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, R1 = o.reach;
  // the breath: x1 at 0 and 0.53 s, x0.84 half way (the client's bone)
  const beat = 0.92 + 0.08 * Math.cos((t / 0.53) * TAU);
  p.glow(0, 0, 10 * beat, C[3], 0.24);
  p.disc(0, 0, 4 * beat, C[1], 0.7);
  p.glow(0, 0, 3.6 * beat, C[4], 0.28);
  streakRing(p, 0, 0, R1 * 0.5 * beat, R1 * beat * 1.1, 0.95, C[3], C[5], 0.85, 26, S, 0);
  p.circle(0, 0, 0.7 * beat, C[5]);
  p.px(0, 0, WHITE);
  // crimson sparks drawn in
  cycle(t, D, 18, S + 2, 0.5, (age, life, R, i) => {
    const q = age / life;
    redSpark(p, i * 2.39996 + R.range(-0.5, 0.5), R.range(5, 9), ease.inQuad(q), Math.min(1, q * 5) * (1 - 0.4 * q));
  });
  // snowflakes drifting out, violet then blue then white, fading
  const VIO = hex("#9a78ff"), BLU = hex("#40b8ff");
  cycle(t, D, 10, S + 3, 1.0, (age, life, R, i) => {
    const q = age / life, a = i * 2.39996 + R.range(-0.5, 0.5), d = 3 + q * R.range(3, 7);
    const c = q < 0.4 ? mix(VIO, BLU, q / 0.4) : mix(BLU, WHITE, (q - 0.4) / 0.6);
    const al = Math.sin(Math.min(1, q * 1.4) * Math.PI * 0.5) * (1 - ease.inQuad(q)) * 0.95;
    snowflake(p, Math.cos(a) * d, Math.sin(a) * d * 0.85 - q * 1.5, i % 2 === 0 ? 3 : 2, c, Math.min(1, al * 1.5));
    p.light(Math.cos(a) * d, Math.sin(a) * d * 0.85, c, 0.12 * al);
  });
  // a haze of cold light
  cycle(t, D, 8, S + 5, 0.3, (age, life, R, i) => {
    const q = age / life, a = i * 2.39996 + R.range(-0.5, 0.5), d = R.range(0.5, 3.5);
    p.disc(Math.cos(a) * d, Math.sin(a) * d * 0.85, 1.4, C[3], 0.16 * Math.sin(q * Math.PI));
  });
}
