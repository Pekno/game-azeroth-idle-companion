import { fit, burst, mix, TAU, WHITE } from "../../core/index.js";
import { streak } from "./_priest-shadow.js";

// Vampiric Embrace landing, read from the classic client's own impact (spells/soothingkiss_impact_head.m2, one model on the head's
// attach and the chest's: Stand, two seconds): a single emitter, eighty a second, of light streaks (tail_dust3, additive) thrown out
// from the point in every direction of one plane and travelling 20 px/s for half a second, each born big (10 px), shrinking to 1.7 px
// as it goes and flickering; its colour goes blue (#0000c4) to violet (#6516c6) to magenta (#d405c3) over its life. The result is a
// shimmering sunburst of short violet-magenta streaks round the chest, drawn in and out over the two seconds.
// On purpose: the streaks travel to 13 px (the client's 10) and the sunburst is squashed to 0.85 high so it reads on a body; a soft
// violet pool of light sits on the chest and a very short flare opens it (the client has neither: its additive streaks overlap
// into one at the middle); both are small.

const D = 2.5;
const ON = 1.9; // the emitter runs to here, the last streaks die by D

export const meta = {
  name: "Vampiric Embrace (landing)",
  desc: "A sunburst of short violet-magenta light streaks flickering out from the chest, blue at birth, magenta at their end, shimmering for two seconds.",
  tags: ["classic", "shadow", "priest", "vampiric embrace", "buff", "impact", "chest", "streaks", "one-shot"],
  size: [48, 48],
  origin: [24, 24],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: dark to bright (the client's blue, violet, magenta); reach: how far the streaks travel (px)
  options: { palette: ["#0a0640", "#0000c4", "#3a0cc8", "#6516c6", "#a010c8", "#d405c3", "#ff7ae8", "#ffe8ff"], reach: 13, count: 170, seed: 5 },
};

/** The emitter's strength over time: lit at once, steady, switched off at ON. */
const env = (t) => (t < 0.12 ? t / 0.12 : t < ON - 0.3 ? 1 : Math.max(0, (ON - t) / 0.3));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, N = o.count, reach = o.reach;
  const e = env(t);

  // the pool of light on the chest, and a very short flare as it opens
  p.glow(0, 0, 11, C[3], 0.22 * e);
  p.glow(0, 0, 5, C[5], 0.2 * e);
  if (t < 0.16) {
    const u = Math.sin((t / 0.16) * Math.PI);
    p.glow(0, 0, 14, C[6], 0.5 * u);
    p.circle(0, 0, 0.5 + 2 * u, mix(C[6], WHITE, 0.4), u);
  }

  // the streaks: thrown out in every direction, born long and shrinking, blue then violet then magenta
  burst(N, S, (R) => {
    const t0 = R.range(0, ON), life = R.range(0.45, 0.55);
    if (R.next() > env(t0)) return;
    const u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = reach / 0.5 * R.range(0.8, 1.2);
    const d = 2.5 + sp * u, len = 6 * (1 - q) + 1.4;
    const cx = Math.cos(a), cy = Math.sin(a) * 0.85;
    // each streak flickers (the client's twinkle is total)
    const fl = 0.55 + 0.45 * Math.sin(u * 40 + R.range(0, TAU));
    const c = q < 0.5 ? mix(C[2], C[4], q * 2) : mix(C[4], C[5], (q - 0.5) * 2);
    const tip = q < 0.5 ? mix(C[3], C[5], q * 2) : mix(C[5], C[6], (q - 0.5) * 2);
    const a0 = Math.sin(Math.min(1, q * 1.3) * Math.PI) ** 0.7 * fl;
    const tail = Math.max(2, d - len);
    streak(p, cx * tail, cy * tail, cx * d, cy * d, c, tip, a0, 0.2);
    // the big young streaks are two pixels wide
    if (q < 0.45) streak(p, cx * tail - cy, cy * tail + cx * 0.85, cx * d - cy, cy * d + cx * 0.85, c, c, a0 * 0.7, 0);
  });
}
