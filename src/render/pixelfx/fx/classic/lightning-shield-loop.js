import { fit, rng, TAU, WHITE } from "../../core/index.js";
import { ZAP, zigPath, inkZap } from "./_zap.js";

// The shaman's Lightning Shield held on the body while it lasts, read from the classic client's own model (spells/lightningshield_state_base.m2,
// attached at the base): a ball of lightning (a blue glow, a ring-shaped lens flare, zap1 sprites flicking round it at new angles every
// 100 ms) riding a bone that turns once a second about the body's vertical axis, 0.8 yd out (10 px) at chest height (1.1 yd up).
// The model has one orb in its pose; Classic shows one orb per charge, three of them for a fresh shield, so three ride the same circle, a third
// of a turn apart. The far half of the circle is behind the body (drawBack), the near half in front.

const D = 1.0;

export const meta = {
  name: "Lightning Shield (held)",
  desc: "The shaman's Lightning Shield held on a body: three balls of lightning circling it at chest height, each in a blue glow with forked zaps flicking round it. Loops.",
  tags: ["classic", "lightning", "storm", "shaman", "lightning shield", "shield", "buff", "aura", "orbit", "loop"],
  size: [64, 64],
  origin: [32, 44],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // h: the body's height (the orbit is at 0.4 of it), orbs: how many circle (the shield's charges)
  options: { palette: ZAP, h: 28, orbs: 3, seed: 3 },
};

const SQUASH = 0.38;

/** One orb of the shield at time t: `back` draws it only while it is behind the body, else only in front. */
function orb(p, t, o, C, i, back) {
  const h = o.h, cy = -h * 0.42, r = 11 * (h / 28), tick = Math.floor(t * 12) % 12;
  const th = (TAU * t) / D + (i * TAU) / o.orbs, c = Math.cos(th), s = Math.sin(th);
  // the camera looks a little down on the circle: its far half is s < 0
  const far = s < 0;
  if (far !== back) return;
  const x = c * r, y = cy + s * r * SQUASH, a = far ? 0.7 : 1;
  const R = rng(o.seed + i, tick);
  // the glow and the ring of the flare
  p.glow(x, y, 10, C[3], 0.5 * a);
  p.glow(x, y, 4, C[5], 0.5 * a);
  // the trail: the arc it has just crossed, thinning
  for (let j = 1; j <= 9; j++) {
    const tt = th - j * 0.1, px = Math.cos(tt) * r, py = cy + Math.sin(tt) * r * SQUASH, q = j / 9;
    p.dot(Math.round(px), Math.round(py), q < 0.4 ? C[6] : C[4], 0.9 * (1 - q) * a);
  }
  // the zaps flicking round it
  for (let j = 0; j < 2; j++) {
    const Rj = rng(o.seed + i * 3 + j, tick), ang = Rj.range(0, TAU), L = Rj.range(2.2, 4.2);
    inkZap(p, zigPath(Rj, x, y, x + Math.cos(ang) * L, y + Math.sin(ang) * L * 0.9, 0.7, 1.6), C, { k: a * Rj.range(0.7, 1), w: 0.6, glow: 0.12, core: false });
  }
  // the heart
  p.circle(x, y, 1.7, C[5], a);
  p.circle(x, y, 1.0, C[6], a);
  p.px(Math.round(x), Math.round(y), WHITE);
  void R;
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  for (let i = 0; i < o.orbs; i++) orb(p, t, o, C, i, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  for (let i = 0; i < o.orbs; i++) orb(p, t, o, C, i, false);
}
