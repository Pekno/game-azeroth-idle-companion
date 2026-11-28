import { fit, seg, ease, burst, TAU, WHITE } from "../../core/index.js";
import { FURY } from "./_feral.js";
import { tdot } from "./_lib.js";

// Growl, a taunt, over the head of its target, read from the classic client's own model (spells/taunt_head.m2): a small red cone
// pointing down at the head, two additive copies of one mesh (a solid #dd0000 and a gradient glow #ff1200). It pops from nothing to
// 1.58 times its size in 0.13 s while jumping a third of a yard up, settles by 0.63 s (0.86, then 1.04, then 1) and hangs over the head to
// the end of its 1.6 s: the red arrow that says "look at me". (The existing taunt.js is the generic red flash and rings, a Mocking Blow's
// or a warrior's shout; Growl's own look is this arrow.) A little bigger than the client's 4 px, with a flash of red when it lands.

const D = 1.6;

export const meta = {
  name: "Growl (taunt arrow)",
  desc: "A red arrow-cone over a foe's head, pointing down at it: it pops in big, settles, hangs there bobbing and fades. Over the head.",
  tags: ["classic", "druid", "growl", "taunt", "provoke", "aggro", "threat", "arrow", "head", "one-shot"],
  size: [40, 64],
  origin: [20, 52],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the target's height (feet at the origin), palette: the reds, size: scale of the arrow (9 px tall)
  options: { palette: FURY, h: 28, size: 1, seed: 12 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, S = o.seed;
  // the bones' scale: 0 -> 1.58 (0.13 s) -> 0.86 (0.27) -> 1.04 (0.43) -> 1 (0.63)
  const keys = [[0, 0], [0.13, 1.58], [0.27, 0.86], [0.43, 1.04], [0.63, 1], [D, 1]];
  let sc = 1;
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { sc = keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * ease.outQuad((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])); break; }
  const fade = 1 - ease.inQuad(seg(t, D - 0.4, D - 0.02));
  if (fade <= 0.01 || sc <= 0.02) return;
  const H = 9 * k * sc, W = 3.4 * k * sc, hop = 3 * k * ease.outQuad(seg(t, 0, 0.13)) - 1.5 * k * seg(t, 0.13, 0.5);
  const bob = Math.sin(t * 6) * 0.7 * seg(t, 0.4, 0.7);
  // the apex floats just over the head
  const apex = -o.h - 2 * k - hop - bob, top = apex - H, cx = 0;
  p.glow(cx, top + H * 0.5, H * 1.2 + 3, C[4], 0.35 * fade);
  p.glow(cx, top + H * 0.5, H * 0.6, C[5], 0.25 * fade);
  // the cone: scanlines from the rim down to the apex, lit from the left, dark on the right, a bright seam down the lit side
  const ry = Math.max(0.8, W * 0.32);
  for (let y = Math.floor(top); y <= Math.ceil(apex); y++) {
    const v = (y - top) / Math.max(1, H), hw = W * (1 - v) + 0.4;
    for (let x = Math.round(-hw); x <= Math.round(hw); x++) {
      const e = x / Math.max(0.5, hw);
      const c = e < -0.55 ? C[6] : e < -0.1 ? C[5] : e < 0.45 ? C[4] : C[3];
      tdot(p, cx + x, y, v > 0.85 ? C[5] : c, fade);
    }
  }
  // the rim: the cone's open top, seen from a little above
  for (let x = -Math.round(W); x <= Math.round(W); x++) {
    const e = x / Math.max(1, W), dy = Math.round(Math.sqrt(Math.max(0, 1 - e * e)) * ry);
    tdot(p, cx + x, top - dy, C[6], fade);
    tdot(p, cx + x, top + dy * 0.2, C[2], fade * 0.8);
  }
  tdot(p, cx, top - 0.5, WHITE, fade);
  p.light(cx, top + H * 0.4, C[5], 0.4 * fade);
  // the landing: a flash and a short ring on the head, and a few anger sparks
  if (t < 0.3) {
    const u = t / 0.3, a = 1 - u;
    p.glow(cx, apex, 8 * k * (1 + u), C[6], 0.6 * a * a);
    const r = (2 + 7 * ease.outCubic(u)) * k, n = Math.ceil(r * TAU * 1.3);
    for (let j = 0; j < n; j++) {
      const g = (j / n) * TAU;
      tdot(p, cx + Math.cos(g) * r, apex + 1 + Math.sin(g) * r * 0.35, u < 0.4 ? C[7] : C[5], a);
    }
  }
  burst(6, S, (R) => {
    const t0 = 0.1 + R.range(0, 0.25), life = R.range(0.2, 0.35), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const g = -Math.PI / 2 + R.range(-1.3, 1.3), d = (3 + 9 * ease.outCubic(q)) * k;
    tdot(p, cx + Math.cos(g) * d, apex + Math.sin(g) * d * 0.9, q < 0.5 ? C[7] : C[5], 1 - q);
  });
}
