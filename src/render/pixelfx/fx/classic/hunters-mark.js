import { fit, seg, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Hunter's Mark's landing on the chest, read from the classic client's spells/huntersmark_impact_chest.m2: three flat sights
// (reticle_128, white, additive: a thin ring with four ticks crossing it and a dot in the middle) 3 yards across, closing on the chest
// one after the other (all three are there at the start, 3 yards across), each shrinking to a third of its size (the first from 0.17 s to 0.5 s, the second from 0 to 0.33 s, the third
// from 0.33 s to 0.67 s), and gone at 1.2 s. The mark's arrow over the head is hunters-mark-loop.js.
// On purpose: the sights start 30 px across (not 36) and end 10 px across, drawn thin and white with a faint red light, a white
// flash as the last one closes (the model has none).

const D = 1.2;

/** The mark's reds, dark to bright (the arrow's #e50000 is its fifth step). */
export const MARK_RED = ["#1a0204", "#4a0408", "#8a0508", "#c40a0a", "#e50000", "#ff4a3a", "#ff9a86", "#fff0e8"];

export const meta = {
  name: "Hunter's Mark (landing)",
  desc: "A mark landing on the chest: three white sights, thin rings with crossing ticks, close on it one after the other and settle, a flash as the last closes. Hunter's Mark.",
  tags: ["classic", "hunter", "hunter's mark", "mark", "reticle", "debuff", "impact", "character", "one-shot"],
  size: [56, 56],
  origin: [28, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = the chest
  options: { palette: MARK_RED, seed: 12 },
};

/** A sight of radius r on (x, y): the ring, four ticks that cross it and stop short of the middle, the dot. */
export function sight(p, x, y, r, c, a) {
  const n = Math.max(16, Math.ceil(r * TAU * 1.5));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU;
    tdot(p, x + Math.cos(g) * r, y + Math.sin(g) * r, c, a);
  }
  const t0 = Math.max(1.5, r * 0.3), t1 = r + Math.max(1, r * 0.22);
  for (let s = t0; s <= t1; s += 1) {
    tdot(p, x + s, y, c, a);
    tdot(p, x - s, y, c, a);
    tdot(p, x, y + s, c, a);
    tdot(p, x, y - s, c, a);
  }
  tdot(p, x, y, c, a);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), R0 = 15, R1 = 5;
  const sights = [[0.167, 0.5], [0, 0.333], [0.333, 0.667]];
  for (let k = 0; k < 3; k++) {
    const [a, b] = sights[k];
    const q = seg(t, a, b), r = R0 + (R1 - R0) * ease.outQuad(q);
    const fade = 1 - seg(t, 1.0, D);
    // a trail of the ring a step behind while it closes, dimmer
    if (q > 0 && q < 1) sight(p, 0, 0, Math.min(R0, r + 2), C[4], 0.45 * fade);
    sight(p, 0, 0, r, k === 2 && q < 1 ? WHITE : C[7], fade);
    p.glow(0, 0, r + 3, C[4], 0.14 * fade);
  }
  // the last sight closes with a small flash
  const f = seg(t, 0.6, 0.78);
  if (f > 0 && f < 1) {
    p.glow(0, 0, 11, C[6], 0.5 * (1 - f));
    p.px(0, 0, WHITE);
  }
}
