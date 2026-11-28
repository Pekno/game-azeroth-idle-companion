import { fit, cycle, TAU, WHITE } from "../../core/index.js";
import { FURY } from "./_feral.js";
import { tdot } from "./_lib.js";

// Tiger's Fury held on the head, read from the classic client's own state model (spells/beastragestate.m2): two pairs of emitters sit on
// bones that turn once a second round the head (357 and 366 degrees in 1000 ms), each pair letting go of small red blobs (blobs2, red
// at first and a sick yellow, #d5c727, at their end) and of a dark red glow (black_glow2, #ff0000 -> #970000), 1.7 px, which lift off with
// a slow upward pull and fade over a second. So: a coil of red motes rising off the head, turning with it, a dull red heat over the hair.
// The client's motes are a pixel and a half; here they are a pixel with a halo so they read.

const D = 1;

export const meta = {
  name: "Tiger's Fury (held)",
  desc: "Tiger's Fury held on the head: two coils of small red motes turn once a second round it and rise off, going yellow-pale as they die, a dull red heat over the head. Loops.",
  tags: ["classic", "druid", "tiger's fury", "rage", "frenzy", "enrage", "feral", "aura", "head", "loop"],
  size: [48, 64],
  origin: [24, 50],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (feet at the origin), palette: the reds, size: scale of the coil
  options: { palette: FURY, h: 28, size: 1, seed: 11 },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, cy = -o.h * 0.8, ph = (t / D) * TAU;
  // the heat: a dull red pool over the head, breathing; the far half of the coils is behind it
  p.glow(0, cy, 15 * k, C[3], 0.36 + 0.06 * Math.sin(ph * 2));
  p.glow(0, cy, 6 * k, C[4], 0.22);
  motes(p, t, o, true);
}

export function draw(p, t, o) {
  motes(p, t, o, false);
}

// two emitters opposite each other, turning once per loop, each a stream of motes that rise and thin; `back` the half behind the head
function motes(p, t, o, back) {
  const C = fit(o.palette, 8), k = o.size, cy = -o.h * 0.8;
  for (let e = 0; e < 2; e++) {
    cycle(t, D, 26, o.seed + e * 7, 1.0, (age, life, R, i) => {
      const u = age / life, born = ((t - age) / D) * TAU + e * Math.PI * (1 + 0.03 * e), g = born;
      // the emitter's turn when the mote was born; the mote keeps going the way it left, drifting up
      const rad = (7 + R.range(-1.5, 2)) * k, far = Math.sin(g) < 0;
      if (far !== back) return;
      const x0 = Math.cos(g) * rad, y0 = cy + Math.sin(g) * rad * 0.35 + 3;
      const x = x0 + Math.cos(g + 1.2) * u * 2.5 * k, y = y0 - (u * 10 + u * u * 14) * k;
      const a = Math.sin(Math.PI * Math.min(1, u * 1.1)) * (back ? 0.6 : 1);
      const hot = R.next() < 0.28;
      const c = u > 0.7 && hot ? C[7] : u < 0.3 ? C[5] : u < 0.65 ? C[4] : C[3];
      tdot(p, x, y, c, a);
      if (!back && R.next() < 0.5 && u < 0.7) tdot(p, x + 1, y, C[3], a * 0.8);
      if (!back && (hot || i % 3 === 0)) p.light(x, y, C[4], 0.3 * a);
    });
  }
  // the thicker dark-red glow: a ring of faint dots round the head
  if (!back) {
    cycle(t, D, 16, o.seed + 40, 0.8, (age, life, R) => {
      const u = age / life, g = R.range(0, TAU) + (t / D) * TAU, rad = (6 + R.range(0, 3)) * k;
      if (Math.sin(g) < 0) return;
      tdot(p, Math.cos(g) * rad, cy + Math.sin(g) * rad * 0.4 + 1 - u * 6, C[2], Math.sin(Math.PI * u) * 0.8);
    });
  }
}
