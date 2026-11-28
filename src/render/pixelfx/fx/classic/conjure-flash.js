import { fit, burst, TAU, WHITE, ease, seg, flare } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The end of Conjure Food's and Conjure Water's cast, at the hand. The client plays conjureitemcast.m2 once more at the cast's
// end on both hands (Conjure Food: its "cast" cue; Conjure Water has none), the same pale teal sparkles in a knot; so what was
// sucked into the hand through the cast comes out as one more breath of it. Here that breath is a quick swell of the knot's
// light with a short ring of teal sparkles flung out of it, and a white flicker at its heart as the item is made (the skill's
// own icon pops over it, as it does for every spell).
// On purpose: the client has no flash of its own; this one is only as big as the hand's knot, so the cast reads as finished.

const D = 0.55;

export const meta = {
  name: "Conjure (flash)",
  desc: "The end of a conjuring: the hand's teal knot swells into a quick flash and sparkles fly out of it.",
  tags: ["classic", "arcane", "conjure", "food", "water", "mage", "cast", "hand", "flash", "one-shot"],
  size: [48, 44],
  origin: [24, 24],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#012a2c", "#005a5b", "#1c7a7b", "#418485", "#6fa0a1", "#95d0c4", "#c4e8e4", "#ffffff"], seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  const sw = ease.outCubic(seg(t, 0, 0.22)), fade = 1 - ease.inQuad(seg(t, 0.04, D - 0.04));
  if (fade > 0.01) {
    p.glow(0, 0, 4 + 11 * sw, C[2], 0.8 * fade);
    p.glow(0, 0, 3 + 7 * sw, C[5], 0.7 * fade);
    p.glow(0, 0, 3 + 3 * sw, WHITE, 0.6 * fade * (1 - sw));
    flare(p, 0, 0, (2 + 6 * sw) * Math.min(1, fade * 1.5), 0.4 * fade, C);
    if (fade > 0.3) p.px(0, 0, WHITE);
  }
  // sparkles flung off, slowing
  burst(14, S, (R, i) => {
    const t0 = R.range(0, 0.06), life = R.range(0.26, 0.4), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const g = (i / 14) * TAU + R.range(-0.2, 0.2), d = R.range(6, 12) * ease.outCubic(q);
    const x = Math.cos(g) * d, y = Math.sin(g) * d * 0.9;
    tdot(p, x, y, q < 0.35 ? C[7] : q < 0.7 ? C[6] : C[4], 1 - q);
    if (q < 0.6) tdot(p, x - Math.cos(g) * 1.4, y - Math.sin(g) * 1.2, C[4], 0.7 * (1 - q));
    p.light(x, y, C[4], 0.25 * (1 - q));
  });
}
