import { fit, seg, smooth, ease, cycle, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { COLD, streakRing, redSpark } from "./_rogue-buffs.js";

// Cold Blood at the rogue's hand when it is cast, read from the classic client's own model (spells/ice_precast_high_hand.m2, on the right
// hand, 1 s, once; the mage's high ice precast, the rogue casts it as an instant): two billboards on the hand, a ring of radial
// streaks (shockwave10, a dark heart and fine rays) and a soft dark-blue ball (blue_glow2), 9 px across, tinted #1b6bff and #285bff and
// beating together between x1.14 and x0.96 in half a second; round them a fizz of tiny things born in a sphere 2 px wide: cyan star
// flashes (cyanstarflash, 75 a second, a quarter of a second each, deep violet #4d007e through blue #174b8a to a pink white), a mint-blue
// glow dust (greyglowball64, 250 a second), a haze (ribbonblur1bc) and crimson sparks (lightning_side, 30 a second, #5b0024 through
// salmon #ef7575 to white) that are drawn in toward the hand, the one red in a blue knot. The sparks and flashes are a fraction of a pixel
// in the client; the buff's lasting state at the hand is cold-blood-loop.js (the medium precast).
// On purpose: the knot is a little bigger than the client's 9 px so the ring's rays read (12 px), the flashes are small twinkles a
// few at a time, the sparks are 2 to 3 px streaks that start 8 px out, and the whole fades out over its last third so it ends empty.

const D = 1.0;

export const meta = {
  name: "Cold Blood (cast)",
  desc: "Cold Blood cast: a pulsing ring of blue rays and a deep-blue glow at the rogue's hand, cyan star flashes round it and crimson sparks drawn in. One-shot.",
  tags: ["classic", "rogue", "frost", "buff", "cold blood", "cast", "hand", "one-shot"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the blues, dark to bright; reach: the ring's radius in px (the client's is 4.5)
  options: { palette: COLD, reach: 6, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, R1 = o.reach;
  // the whole knot: in at once, out over the last third
  const env = smooth(0, 0.05, t) * (1 - smooth(0.62, D - 0.02, t));
  if (env <= 0.01) return;
  // the beat: x1.14 at 0 and 0.53 s, x0.96 at 0.3 s (the client's bone)
  const beat = 1.05 + 0.09 * Math.cos((t / 0.53) * TAU);
  // the soft ball and the light it throws
  p.glow(0, 0, 11 * beat, C[3], 0.28 * env);
  p.disc(0, 0, 4.4 * beat, C[1], 0.7 * env);
  p.glow(0, 0, 4 * beat, C[4], 0.3 * env);
  // the ring of rays, dark at its heart
  streakRing(p, 0, 0, R1 * 0.5 * beat, R1 * beat * 1.1, 0.95, C[4], C[6], 1 * env, 26, S, t * 0.4);
  // the white heart
  p.circle(0, 0, 0.8 * beat, C[5], env);
  p.px(0, 0, WHITE);
  // cyan star flashes round it, born in a 2 px sphere and living a quarter second
  cycle(t, D, 10, S + 1, 0.25, (age, life, R, i) => {
    const q = age / life, a = i * 2.39996 + R.range(-0.5, 0.5), d = R.range(1.5, 6) * (0.6 + 0.6 * q);
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.85;
    twinkle(p, x, y, Math.sin(q * Math.PI) * 1.5, C, Math.sin(q * Math.PI) * env);
  });
  // crimson sparks drawn in toward the hand
  cycle(t, D, 12, S + 2, 0.32, (age, life, R, i) => {
    const q = age / life;
    redSpark(p, i * 2.39996 + R.range(-0.5, 0.5), R.range(5, 9), ease.inQuad(q), env * Math.min(1, q * 5) * (1 - 0.4 * q));
  });
  // a fizz of glow dust
  cycle(t, D, 14, S + 3, 0.5, (age, life, R, i) => {
    const q = age / life, a = i * 2.39996 + R.range(-0.5, 0.5), d = R.range(0.5, 4) + q * 2;
    tdot(p, Math.cos(a) * d, Math.sin(a) * d * 0.85, q < 0.4 ? C[6] : C[5], (1 - q) * 0.8 * env);
  });
}
