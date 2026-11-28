import { fit, TAU } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A foe held in a web or a net, as long as it lasts, read from the classic client's own models (spells/web_state.m2, for Web, Encasing
// Webs and the spiders' webs: one flat spiderwebs01 texture, a cream-and-grey orb web of radial spokes and sagging threads, opaque, laid
// over the feet; spells/net_state.m2, for Net: a rope mesh, deadminehangnets). Here: the orb web spread on the ground plane at the feet (six
// spokes, three sagging rings), strands wrapping the shins in a loose spiral, a few threads pulled taut from the ring up to the legs, and a
// slow shimmer running along the strands. The web's cream by default, a net's rope brown by `palette`. At the target's feet. Loops.

const D = 2.0;

/** The web's cream and grey (spiderwebs01), dark shade to lit thread. */
export const WEB = ["#2a2618", "#4a4430", "#7a7458", "#a8a283", "#c8c3a8", "#e2dec8", "#f4f1e0", "#ffffff"];

export const meta = {
  name: "Web root (held)",
  desc: "A foe held in a web: an orb web of spokes and sagging rings on the ground at its feet, strands spiralling up its shins, a slow shimmer along the threads. At the feet. Loops.",
  tags: ["classic", "root", "web", "net", "spider", "physical", "ground", "aura", "loop"],
  size: [64, 40],
  origin: [32, 30],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  // size: scale (a bigger foe's feet), palette: the web's cream (a net's rope brown reads as a ramp too)
  options: { palette: WEB, size: 1, seed: 17 },
};

const SY = 0.42, SPOKES = 6, RINGS = [4.5, 8, 11.5];

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), k = o.size;
  p.glow(0, 0, 13 * k, C[2], 0.2);
  web(p, t, C, k, true);
  legs(p, t, C, k, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size;
  web(p, t, C, k, false);
  legs(p, t, C, k, false);
}

// the orb web on the floor: the spokes, and the rings joining them, each ring sagging between two spokes; `back` the far half
function web(p, t, C, k, back) {
  const sweep = (t / D) * TAU;
  for (let s = 0; s < SPOKES; s++) {
    const g = (s / SPOKES) * TAU + 0.3, far = Math.sin(g) < 0;
    if (far !== back) continue;
    const x1 = Math.cos(g) * RINGS[2] * k * 1.05, y1 = Math.sin(g) * RINGS[2] * k * 1.05 * SY;
    p.line(0, 0, x1, y1, C[3], back ? 0.55 : 0.85);
  }
  for (let r = 0; r < RINGS.length; r++) {
    const R = RINGS[r] * k;
    for (let s = 0; s < SPOKES; s++) {
      // the thread from spoke s to the next, bowed in towards the centre
      const a0 = (s / SPOKES) * TAU + 0.3, a1 = ((s + 1) / SPOKES) * TAU + 0.3, steps = Math.max(4, Math.ceil(R));
      for (let i = 0; i <= steps; i++) {
        const u = i / steps, g = a0 + (a1 - a0) * u, sag = 1 - 0.14 * Math.sin(Math.PI * u), far = Math.sin(g) < 0;
        if (far !== back) continue;
        const shine = 0.5 + 0.5 * Math.sin(sweep - g * 1 + r * 0.9);
        const c = shine > 0.8 ? C[6] : r === 0 ? C[5] : C[4];
        tdot(p, Math.cos(g) * R * sag, Math.sin(g) * R * sag * SY, c, (back ? 0.5 : 0.85) * (0.75 + 0.25 * shine));
      }
    }
  }
}

// strands wrapping the shins: two loose spirals up the legs (the front half over the body, the back half behind), and threads pulled
// from the ring to the legs; `back` the far side
function legs(p, t, C, k, back) {
  const sweep = (t / D) * TAU;
  for (let w = 0; w < 2; w++) {
    const turns = 2.2, H = 10 * k, steps = Math.ceil(H * 3);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, g = w * Math.PI + u * turns * TAU + 0.5, far = Math.sin(g) < 0;
      if (far !== back) continue;
      const rad = (4.6 - 1.4 * u) * k, x = Math.cos(g) * rad, y = Math.sin(g) * rad * SY - u * H - 0.5;
      const shine = 0.5 + 0.5 * Math.sin(sweep - u * 4 + w * 2);
      tdot(p, x, y, shine > 0.78 ? C[7] : C[5], (back ? 0.5 : 0.95));
    }
  }
  // taut threads from the ring up to the shins
  if (!back) {
    for (let s = 0; s < 4; s++) {
      const g = (s / 4) * TAU + 1.0, x0 = Math.cos(g) * 8 * k, y0 = Math.sin(g) * 8 * k * SY, x1 = Math.cos(g) * 3.6 * k, y1 = Math.sin(g) * 3.6 * k * SY - 6 * k;
      if (Math.sin(g) < 0) continue;
      p.line(x0, y0, x1, y1, C[4], 0.8);
    }
  }
}
