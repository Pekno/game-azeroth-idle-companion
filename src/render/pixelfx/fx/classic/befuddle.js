import { fit, cycle, TAU } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { flare4 } from "./_rogue-control.js";

// Gouge held on a head, read from the classic client's own state model (spells/shadowwordbefuddle_head.m2, the aura of Gouge: a 2 s
// stand and a 2 s hold, over the target's head): three purple flashes (star8b, #b400f7, 4 to 7 px) sit at the ends of three arms
// 120 degrees apart that spin round once every 0.8 s on a ring about a yard across (bones 5, 6 and 7 turn about bone 2, 360 degrees
// in 800 ms), each dragging a long violet ribbon (ribbonblur1bea_purple2) behind it; when the state starts, a hundred violet
// sparkles a second (sparkle, #68b6f2 to #b800f5) are sucked in from a yard and a half out for the first 0.17 s, which is the
// Stand's only; the Hold is the three stars and their trails, without end.
// On purpose: the ring is slanted and foreshortened so it reads above a head seen from the side (the client's turns in the plane
// across the model), the far half of it passes behind the head, and the ribbons are a third of a turn long, fading to nothing. A few
// sparkles are still drawn drifting in so the loop has life between the stars.

const D = 0.8;
/** The client's violet, dark to bright. */
export const BEFUDDLE = ["#140832", "#2e1070", "#4a1aa8", "#6623e1", "#a24df1", "#c88cf8", "#eed8ff", "#ffffff"];

export const meta = {
  name: "Befuddle, lasting",
  desc: "Gouge held on a target: three purple stars wheel round a slanted ring over its head, each trailing a violet ribbon, sparkles drifting in. Loops.",
  tags: ["classic", "rogue", "gouge", "incapacitate", "befuddle", "stars", "ribbon", "debuff", "loop"],
  size: [48, 64],
  origin: [24, 54],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (feet at the origin); palette: violet by default; size: scale of the ring
  options: { palette: BEFUDDLE, h: 28, size: 1, seed: 3 },
};

const ROT = -0.4;
function at(th, o) {
  const z = o.size, lx = Math.cos(th) * 9.5 * z, ly = Math.sin(th) * 3.6 * z, c = Math.cos(ROT), s = Math.sin(ROT);
  return { x: lx * c - ly * s, y: -o.h - 12 * z + lx * s + ly * c, near: Math.sin(th) >= 0 };
}

function stars(p, t, o, near) {
  const C = fit(o.palette, 8), ph = (t / D) * TAU;
  for (let k = 0; k < 3; k++) {
    const th0 = ph + (k * TAU) / 3;
    // the ribbon: a third of a turn behind the star, thick at the star, fading out
    const N = 22;
    for (let i = N; i >= 0; i--) {
      const u = i / N, q = at(th0 - u * 2.2, o);
      if (q.near !== near) continue;
      const a = (1 - u) ** 1.2, c = u < 0.25 ? C[6] : u < 0.55 ? C[5] : C[4];
      tdot(p, q.x, q.y, c, a * (near ? 1 : 0.65));
      if (u < 0.6) { tdot(p, q.x, q.y - 1, C[4], a * 0.7); tdot(p, q.x, q.y + 1, C[3], a * 0.5); }
      if (i % 3 === 0) p.light(q.x, q.y, C[4], 0.25 * a);
    }
    const s = at(th0, o);
    if (s.near !== near) continue;
    const dim = near ? 1 : 0.7;
    flare4(p, s.x, s.y, 3.4 * o.size, C, dim, false);
    p.glow(s.x, s.y, 7 * o.size, C[3], 0.5 * dim);
  }
}

export function drawBack(p, t, o) {
  stars(p, t, o, false);
}

export function draw(p, t, o) {
  stars(p, t, o, true);
  const C = fit(o.palette, 8);
  p.glow(0, -o.h - 12 * o.size, 12 * o.size, C[2], 0.2);
  // sparkles drifting in over the head: violet, then white at the end
  cycle(t, D, 6, o.seed, 0.45, (age, life, R) => {
    const q = age / life, g = R.range(0, TAU), r = (14 - 11 * q) * o.size;
    const x = Math.cos(g) * r, y = -o.h - 12 * o.size + Math.sin(g) * r * 0.6;
    tdot(p, x, y, q < 0.5 ? C[5] : C[6], Math.sin(q * Math.PI));
    p.light(x, y, C[4], 0.25 * Math.sin(q * Math.PI));
  });
}
