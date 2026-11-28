import { fit, TAU } from "../../core/index.js";
import { SCHOOL } from "./_lib.js";
import { star } from "./stun.js";

const D = 2.4, N = 3, TURNS = 3;

export const meta = {
  name: "Stun, lasting",
  desc: "A stun held on a target: three small stars circle over its head on a tilted ring without end, ducking behind the head, trailing glitter. Loops.",
  tags: ["classic", "stun", "daze", "stars", "debuff", "charge", "hammer of justice", "cheap shot", "loop"],
  size: [40, 52],
  origin: [20, 42],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (feet at the origin); palette: the stars' school (holy gold by default)
  options: { palette: SCHOOL.holy, h: 28, seed: 3 },
};

// the stars: one per slot on a ring over the head, going round TURNS times per loop, the ring bobbing a little
function ring(t, h) {
  const ph = (t / D) * TAU, cy = -h - 3 + Math.sin(ph * 2) * 0.6, rx = 9, ry = 3;
  return Array.from({ length: N }, (_, i) => {
    const th = TAU * ((TURNS * t) / D + i / N) - 0.6;
    return { i, th, x: Math.cos(th) * rx, y: cy + Math.sin(th) * ry, near: Math.sin(th) >= 0, env: 1, cy, rx, ry };
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  // 8 whole turns of the pulse per loop
  for (const s of ring(t, o.h)) star(p, (t / D) * TAU * 8, C, s, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  for (const s of ring(t, o.h)) star(p, (t / D) * TAU * 8, C, s, false);
}
