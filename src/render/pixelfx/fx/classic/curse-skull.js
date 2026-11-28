import { KINDS, SKULL_DEFAULT, SKULL_UNIT, skullColors, skullCenter, drawSkull, pop, jaw, stars, smokePuff, motes, smooth, seg, TAU } from "./_curses.js";

// The Warlock's skull curses, read from the classic client's own models (curseofagony_head.m2, curseofmannoroth_head.m2,
// curseoffrailty_head.m2): a skull pops in over the target's head (wide and flat, then tall, then settled: the model's own
// squash and stretch), its jaw snaps open, chatters, and hangs agape, in a burst of little stars; a soft glow breathes behind it
// and white sparks are drawn into it. kind "agony": a red skull with horns, red stars; "weakness": a purple skull on crossed
// purple bones, lime stars and a puff of smoke; "exhaustion": the same in green with violet stars. It lingers for the client's
// three seconds shortened to two, then dims and rises away. Passing `palette` recolours the skull whatever the kind.
// Smaller (size 0.7) and see-through (`opacity` 0.6, fewer stars): a mark over the head, not a banner (the owner, 2026-11-25).
// kind "pain" is Shadow Word: Pain's: the plain skull in dark violet energy.

const D = 2.3;

export const meta = {
  name: "Curse skull",
  desc: "A curse landing on a head: a skull (agony red with horns, weakness purple on bones, exhaustion green) pops in, jaw agape, in a burst of stars, then fades.",
  tags: ["classic", "shadow", "curse", "debuff", "skull", "warlock", "one-shot"],
  size: [72, 92],
  origin: [36, 78],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  options: { palette: SKULL_DEFAULT, kind: "agony", h: 28, size: 0.7, opacity: 0.6, seed: 6 },
};

export function draw(p, t, o) {
  const col = skullColors(o), K = col.K, h = o.h, u = SKULL_UNIT * o.size;
  const out = seg(t, D - 0.55, D), fade = (1 - out * out) * o.opacity;
  const cx = 0, cy = skullCenter(h) - out * 4 + Math.sin(t * 3.4) * 0.5;
  const [sx, sy] = pop(t);
  const env = smooth(0.02, 0.2, t) * fade;

  // the glow behind the skull, breathing
  p.glow(cx, cy, 12 * o.size, col.glow, 0.5 * env * (0.85 + 0.15 * Math.sin(t * 8)));
  p.glow(cx, cy, 6 * o.size, col.head[5], 0.3 * env);
  if (K.smoke) smokePuff(p, t, col, cx, cy, o.seed + 5, o.kind === "exhaustion" ? 8 : 0);

  drawSkull(p, col, cx, cy, u, sx, sy, jaw(t), fade);

  // the stars bursting off it as it appears
  const big = Math.round((K.bones ? 24 : 40) * o.opacity);
  stars(p, t, col, cx, cy, big, K.bones ? 0.08 : 0, K.bones ? 0.14 : 0.23, o.seed, K.bones ? 26 : 22, o.kind === "exhaustion" ? 8 : 0);
  // sparks drawn into it
  if (!K.bones) motes(p, t, col, cx, cy, 16, 0.3, D - 0.5, o.seed + 3, col.star[1]);
  else motes(p, t, col, cx, cy, 8, 0.4, D - 0.6, o.seed + 3, col.star[1]);
}
