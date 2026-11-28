import { fit, burst, rng, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { zigPath, inkZap } from "./_zap.js";

// Shadowburn's hit (and Mind Blast's: the client gives both the same model), read from the classic client's own impact
// (spells/mindblast_head.m2, on the target's head, two seconds): the head is set alight in violet fire, tongues of blue-violet flame
// (#4f37ff, #7e37ff, going pink #d200ff at their tips), a scatter of small violet motes that twinkle and rise (#9600ff to blue) and a
// thin violet-grey smoke (#3c00ff over #3a2354 fading to #b4a2c0) swelling and rising for two seconds.
// Changed on purpose (the owner, 2026-11-25, twice: « more like a bluish/violet zapping effect on the target », then « a single electric arc on
// top of the target, just once, like a zap »): the flames, the smoke and the crackle of many arcs are gone; ONE jagged blue-violet arc
// strikes down onto the head and over the body, once (its shape is rolled once, never re-rolled: it only flickers in brightness), with one
// flash, one glow and a few sparks, all dead in under a second. The origin is the middle of the head; the arc comes from above it and runs
// down to `reach`.

const D = 0.5;

export const meta = {
  name: "Shadowburn (hit)",
  desc: "A target zapped once: a single jagged blue-violet arc strikes down onto the head and over the body, a violet flash and glow, a few sparks.",
  tags: ["classic", "shadow", "shadowburn", "mind blast", "warlock", "priest", "impact", "hit", "zap", "lightning", "arc", "head", "one-shot"],
  size: [48, 80],
  origin: [24, 52],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: dark to bright, the violet's; reach: how far down the body the arcs run (px)
  options: { palette: ["#06030c", "#140a24", "#2a1a8a", "#4f37ff", "#8a6cff", "#b9a4ff", "#e4daff", "#ffffff"], size: 1, reach: 22, seed: 9 },
};


export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size, H = o.reach;
  // the strike: in at once, lit for a quarter second (flickering), gone by 0.4 s
  const zap = t < 0.4 ? 1 - Math.max(0, (t - 0.22) / 0.18) : 0;

  // the flash as it lands, and a violet pool of light while it lasts
  if (t < 0.22) {
    p.glow(0, 0, 15 * s, C[4], 0.75 * (1 - t / 0.22));
    p.circle(0, -1, (4 * (1 - t / 0.22) + 1) * s, C[5]);
    if (t < 0.06) p.circle(0, -1, 2.2 * s, WHITE);
  }
  p.glow(0, 4, 13 * s, C[3], 0.3 * zap);

  // the arc: one path, rolled once, from above the head down through it and over the body
  if (zap > 0.02) {
    const R = rng(S, 1), flick = 0.75 + 0.25 * Math.sin(t * 110);
    const path = zigPath(R, R.range(-2, 2), -22 * s, R.range(-3, 3) * s, H * s, 3 * s, 2.6);
    inkZap(p, path, C, { k: zap * flick, w: 1.3 * s, glow: 0.4 });
    // the spot where it meets the head, brightest
    p.glow(path[Math.min(path.length - 1, Math.round(path.length * 0.36))][0], -1, 5 * s, C[6], 0.5 * zap);
  }

  // a few sparks thrown off where it struck
  burst(7, S + 1, (R) => {
    const t0 = R.range(0.03, 0.12), life = R.range(0.2, 0.4);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(-Math.PI, 0) + R.range(-0.3, 0.3), d = u * R.range(26, 52);
    tdot(p, Math.cos(a) * d, -1 + Math.sin(a) * d * 0.8 + u * u * 40, q < 0.4 ? C[7] : q < 0.7 ? C[5] : C[3], 1 - q);
  });
}
