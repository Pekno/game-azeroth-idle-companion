import { fit, cycle, ease, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot, puff } from "./_lib.js";

// The warlock's shadow precast at the hand, read from the classic client's own model (spells/shadow_precast_low_hand.m2, which every
// shadow spell of the class plays on both hands for the whole cast and again on release, a second long, looping): a few puffs of
// smoke (fire1a2, alpha) born bright green (#20ff02) that darken to black as they drift up at 4 px/s and fade over 1.2 s, ten a
// second; and two kinds of shockwave ring (shockwave10, additive) flickering on and off on the spot, five a second each, half a
// second apart: a green one (#12ff00 to #0a9400) swelling from 2.7 to 4.3 px and back, and a violet one (#7200ff to #37007c)
// a little larger. Here the smoke and the rings are a little bigger than the client's so they read at a hand's size, and the
// gathering motes of cast-hand come in to a small dark knot with a green rim, so that it is still a charge.

const D = 1.0;

/** The client's green, dark to bright: the smoke at its death, its middle, its birth (#20ff02), the ring's #0a9400 and #12ff00. */
export const HAND_GREEN = ["#020a03", "#06200a", "#0a4a10", "#0a9400", "#12ff00", "#20ff02", "#8cff70", "#e4ffd8"];

/** The priest's dark magic at the same hand (Mind Blast, Shadow Word: Pain: not the warlock's fel): the smoke and rings in a deep blue, the violet ring bluer (the owner, 2026-11-25). */
export const HAND_BLUE = ["#020412", "#060c2a", "#0a1a5a", "#1a3ac0", "#3a5cff", "#5a7cff", "#a0b4ff", "#e4eaff"];

export const meta = {
  name: "Shadow cast (hand)",
  desc: "A shadow spell gathering at the hand: green smoke rising and darkening, green and violet rings flickering on the spot, motes drawn in to a dark knot. Loops.",
  tags: ["classic", "cast", "precast", "hand", "charge", "shadow", "warlock", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // palette: the green, dark to bright; accent: the violet ring (the client's #7200ff, with its #37007c shade)
  options: { palette: HAND_GREEN, accent: "#7200ff", shade: "#37007c", seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, ph = t / D, VIO = hex(o.accent), SHD = hex(o.shade);
  const pulse = 0.5 + 0.5 * Math.sin(ph * TAU * 2);

  // the pool of light round the hand: green, with a violet heart
  p.glow(0, 0, 11, C[3], 0.16 + 0.06 * pulse);
  p.glow(0, 0, 5, VIO, 0.12 + 0.08 * pulse);

  // the smoke: born bright green, darkening to black as it drifts up and thins out
  cycle(t, D, 8, S, (g) => g.range(0.85, 1.0), (age, life, R) => {
    const q = age / life, sw = R.range(0, TAU);
    const x = R.range(-1.2, 1.2) + Math.sin(q * 5 + sw) * 3.2 * q, y = -2 - q * R.range(8, 13);
    const a = Math.sin(Math.min(1, q * 1.2) * Math.PI) ** 0.8 * 0.85;
    const c = q < 0.3 ? C[5] : q < 0.55 ? C[3] : q < 0.8 ? C[2] : C[1];
    puff(p, x, y, 1.0 + q * 1.8, c, q < 0.4 ? C[6] : C[3], a * 0.8);
    if (q < 0.5) p.light(x, y, C[4], 0.3 * (1 - q * 2));
  });

  // the rings: two kinds flickering on and off on the spot, each half a second, five a second
  cycle(t, D, 5, S + 7, (g) => g.range(0.4, 0.5), (age, life, R) => {
    const q = age / life, r = 1.8 + 1.9 * Math.sin(q * Math.PI), a = Math.sin(q * Math.PI) ** 0.6;
    const ox = R.range(-1.4, 1.4), oy = R.range(-1.4, 1.4);
    p.glow(ox, oy, r + 2, C[4], 0.15 * a);
    ring2(p, ox, oy, r, q < 0.5 ? C[5] : C[3], a);
  });
  cycle(t, D, 5, S + 13, (g) => g.range(0.4, 0.5), (age, life, R) => {
    const q = age / life, r = 2.4 + 2.6 * Math.sin(q * Math.PI), a = Math.sin(q * Math.PI) ** 0.6;
    const ox = R.range(-1.4, 1.4), oy = R.range(-1.4, 1.4);
    p.glow(ox, oy, r + 2, VIO, 0.2 * a);
    ring2(p, ox, oy, r, q < 0.5 ? mix(VIO, WHITE, 0.35) : VIO, a);
    ring2(p, ox, oy, r + 1, SHD, a * 0.6);
  });

  // motes spiralling in to the hand, brightening as they near it: green, some violet
  cycle(t, D, 12, S + 1, (g) => g.range(0.35, 0.55), (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), d0 = R.range(7, 12), spin = R.range(2, 3.4) * (R.chance(0.5) ? 1 : -1);
    const a = a0 + spin * q, d = d0 * (1 - ease.inQuad(q)) + 1;
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.8;
    const c = R.chance(0.3) ? VIO : q > 0.75 ? C[7] : q > 0.4 ? C[6] : C[5];
    p.dot(x, y, c, Math.min(1, q * 4));
    p.light(x, y, C[5], 0.3);
  });

  // the knot: a dark orb with a green rim lit from the top left, its heart black
  const r = 0.8 + 0.5 * pulse;
  p.circle(0, 0, r + 0.9, C[4]);
  p.circle(0.3, 0.3, r + 0.1, C[2]);
  p.px(0, 0, C[0]);
  p.px(-1, -1, C[7]);
  p.glow(0, 0, 5, C[5], 0.2 + 0.1 * pulse);
}

/** A ring at (cx, cy) of radius r. */
function ring2(p, cx, cy, r, c, a) {
  const n = Math.max(10, Math.ceil(r * TAU * 1.5));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU;
    tdot(p, cx + Math.cos(g) * r, cy + Math.sin(g) * r, c, a);
  }
}
