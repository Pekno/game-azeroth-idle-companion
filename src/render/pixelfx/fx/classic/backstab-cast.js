import { fit, seg, lerp, clamp, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The cast of Backstab and Ambush, read from the classic client's own model (spells/backstab_cast_base.m2, at the caster's feet,
// 0.63 s): no particles, a mesh of two red-orange crescents (gradientcrescent, tinted #fa3500, additive) lying flat on the floor and
// whirling round the caster, each swelling from half size to 1.4 times and back to 1.1 while it spins (the first 198 degrees, the
// second 527, about the vertical), each only alight for about a third of a second at up to half strength: the first from 0 to 0.33 s,
// the second from 0.07 to 0.4 s. Each crescent is bright on its outer rim and fades inward to a dark hollow.
// On purpose: the crescents are drawn at 13 and 20 px from the feet on a floor squashed to 0.38 so they read on a 28 px body, and
// at 0.9 strength instead of 0.52 (additive over a dark floor, the client's reads brighter than a blended pixel).

const D = 0.5;

export const meta = {
  name: "Backstab cast",
  desc: "Two red-orange crescents whirl flat round the caster's feet, swelling and spinning, for a third of a second each.",
  tags: ["classic", "rogue", "melee", "cast", "precast", "backstab", "ambush", "crescent", "floor", "one-shot"],
  size: [80, 40],
  origin: [40, 24],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: dark red to white through red-orange; floor: how squashed the floor is (the ellipse's height over its width)
  options: { palette: ["#2a0600", "#6a1004", "#b02008", "#fa3500", "#ff6a1a", "#ffa04a", "#ffd8a0", "#ffffff"], floor: 0.38 },
};

/**
 * A flat crescent on the floor ellipse (centre 0, 0; radius R, squashed by sy): from angle `a0` over `span` radians, `W` px thick at
 * its fattest, bright on its outer rim and darker inward, translucent at alpha `al`.
 */
function crescent(p, C, R, sy, a0, span, W, al) {
  if (al <= 0.02) return;
  const B = R + 2, Y = Math.ceil(B * sy) + 2;
  for (let y = -Y; y <= Y; y++)
    for (let x = -B; x <= B; x++) {
      const ly = y / sy, r = Math.hypot(x, ly);
      if (r > R + 0.5 || r < R - W - 1) continue;
      let u = (Math.atan2(ly, x) - a0) % TAU;
      if (u < 0) u += TAU;
      if (u > span) continue;
      const v = u / span, w = W * Math.pow(Math.sin(Math.PI * v), 0.7), q = (R - r) / Math.max(0.4, w);
      if (q < 0 || q > 1) continue;
      // bright rim, then the red-orange body, then dark where it hollows out; thinner towards the tips
      const c = q < 0.18 ? C[5] : q < 0.45 ? C[4] : q < 0.75 ? C[3] : C[2];
      tdot(p, x, y, c, al * (1 - q * 0.55) * Math.min(1, w / 1.5));
    }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), sy = o.floor;
  if (t >= D) return;
  // [on at, alight until, radius at its start/peak/end, turns (rad) over its life]
  const arcs = [
    { t0: 0, t1: 0.34, pk: 0.2, spin: 3.46 * 1.4, a0: 0.5, R: 12, G: 22, W: 11, span: 2.7 },
    { t0: 0.07, t1: 0.41, pk: 0.27, spin: 9.2 * 0.62, a0: 3.4, R: 10, G: 19, W: 10, span: 2.4 },
  ];
  for (const a of arcs) {
    const u = t - a.t0;
    if (u < 0 || t > a.t1) continue;
    const q = u / (a.t1 - a.t0), env = t < a.pk ? (t - a.t0) / (a.pk - a.t0) : 1 - (t - a.pk) / (a.t1 - a.pk);
    const R = lerp(a.R, a.G, clamp(q * 1.6)), ang = a.a0 + a.spin * q;
    crescent(p, C, R, sy, ang, a.span, a.W * (0.8 + 0.5 * q), 0.9 * clamp(env));
    // its light on the floor
    p.glow(Math.cos(ang + a.span * 0.5) * R * 0.8, Math.sin(ang + a.span * 0.5) * R * 0.8 * sy, 9, C[3], 0.3 * clamp(env));
  }
  // a flash of heat at the feet as the first one opens
  if (t < 0.25) p.glow(0, 0, 14, C[3], 0.25 * (1 - t / 0.25));
  if (t < 0.1) p.glow(0, 0, 5, WHITE, 0.3 * (1 - t / 0.1));
}
