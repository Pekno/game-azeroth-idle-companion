import { fit, cycle, rng, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A caster wrapped in a water cyclone while they channel (Evocation), read from the classic client's cyclonewater_state.m2: a
// funnel mesh, narrow at the feet and twice as wide at the top (about 1.2 â†’ 2.6 yd round, 6 yd tall), its cloud texture
// (t_vfx_scrolling_door, tinted #1b50ca) scrolling round as its bones spin (a turn every 1.5 to 1.9 s); round it, soft smoke
// puffs (toonsmoke, white â†’ blue â†’ white) breathe out from the base, a few blue embers ride the spin, and both hands crackle
// with small white zaps (lightning_precast_low_hand). Here the funnel is a handful of cloud bands wound round the body, the far
// half behind it and a thinner near half in front so the caster shows through; it is cut to 1.6 bodies tall (the client's
// would fill the scene) and turns a little faster than the client so it reads at game size.

const D = 1.2;
/** Turns of the funnel per loop (whole, for a seamless loop), and how far a band winds along the height. */
const TURNS = 2, TWIST = 0.55;

export const meta = {
  name: "Cyclone (held channel)",
  desc: "A channeling caster wrapped in a spinning blue water cyclone: cloud gusts in a funnel flaring over the head, smoke at its base, embers riding it, zaps in both hands. Loops.",
  tags: ["classic", "channel", "cyclone", "tornado", "vortex", "evocation", "water", "arcane", "character", "loop"],
  size: [72, 88],
  origin: [36, 72],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (px); the funnel is about 1.6 of it
  options: { palette: [], h: 28, seed: 4 },
};

/** The client's cyclone, dark to bright: deep water, the mesh's #1b50ca, its cyan, the smoke's white. */
export const CYCLONE_WATER = ["#050c2c", "#0a1d62", "#11329a", "#1b50ca", "#2a78ec", "#58aaff", "#b4e2ff", "#ffffff"];
meta.options.palette = CYCLONE_WATER;

/** The funnel's radius at height fraction q (0 the feet, 1 the top), for a body h tall: tight at the feet, flaring over the head. */
const radius = (q, h) => h * (0.2 + 0.62 * q ** 1.6);
/** The funnel's top, over the feet. */
const top = (h) => h * 1.6;
/** The axis's sway: the funnel's upper part wanders a little round its foot, once a loop. */
const sway = (q, t, h) => Math.sin((t / D) * TAU + q * 2.2) * q * q * h * 0.1;

/**
 * A point on the funnel at time t: height fraction q, angle g round it (0 faces us), at f of its radius. Returns [x, y, near],
 * near 0 (the far side) .. 1 (the near side). The ellipse flattens as a cylinder seen from a little above.
 */
function at(q, g, f, h, t) {
  const r = radius(q, h) * f;
  return [Math.sin(g) * r + sway(q, t, h), -q * top(h) + Math.cos(g) * r * 0.2, 0.5 + 0.5 * Math.cos(g)];
}

/** The streaks: short gusts of cloud wound round the funnel, each at its own height, width, length and pace. */
const STREAKS = Array.from({ length: 26 }, (_, i) => {
  const R = rng(77, i);
  // spread evenly up the height, jittered, so no two stack into a coil
  const q = Math.min(0.99, (i + R.range(0.1, 0.9)) / 26);
  return { q, ph: R.range(0, 1), w: R.range(0.75, 1.12), len: R.range(0.28, 0.6), rise: R.range(0.03, 0.08), pace: R.pick([1, 1, 1, 2]) };
});

function bands(p, t, o, back) {
  const C = fit(o.palette, 8), h = o.h;
  for (const S of STREAKS) {
    // whole turns a loop each (the low ones turn faster, as a funnel does), plus the slow twist up the height
    const spin = (t / D) * (TURNS + S.pace - 1) * TAU;
    for (let s = 0; s <= 1; s += 0.02) {
      const q = S.q + (s - 0.5) * S.rise;
      if (q < 0 || q > 1) continue;
      const g = S.ph * TAU + spin + s * TAU * S.len + q * TWIST * TAU;
      const [x, y, near] = at(q, g, S.w, h, t);
      if (near >= 0.5 === back) continue;
      // a gust is thick at its head, thinning to its tail
      const thick = Math.sin(s * Math.PI) ** 0.6 * (0.4 + 0.6 * s), fadeTop = Math.min(1, (1 - q) * 5 + 0.3);
      const a = thick * fadeTop * (back ? 0.55 + 0.45 * near * 2 : 0.24 + 0.36 * (near - 0.5) * 2);
      const r = 0.8 + (1.4 + 1.6 * q) * thick;
      const c = back ? (near < 0.2 ? C[3] : C[4]) : near > 0.85 ? C[6] : C[5];
      p.disc(x, y, r, c, 0.18 * a);
      p.disc(x, y - r * 0.35, r * 0.55, back ? C[5] : C[6], 0.2 * a);
      // the gust's head, the texture's bright edge, on the near side
      if (!back && s > 0.7 && near > 0.7) tdot(p, x, y - r * 0.5, near > 0.9 ? WHITE : C[6], a * 0.9);
      if (!back && thick > 0.7) p.light(x, y, C[5], 0.06 * a);
    }
  }
}

/** The smoke: puffs breathing out of the funnel's base and drifting up it, white turning blue (the client's toonsmoke). */
function smoke(p, t, o, back) {
  const C = fit(o.palette, 8), h = o.h;
  cycle(t, D, 9, o.seed, (g) => g.range(0.8, 1.15), (age, life, R) => {
    const q = age / life, g = R.range(0, TAU) + (age / D) * TURNS * TAU * 0.6;
    const [x, y, near] = at(Math.min(1, q * 0.55 + 0.02), g, R.range(0.9, 1.25) + q * 0.3, h, t);
    if (near >= 0.5 === back) return;
    const r = (q < 0.3 ? 2 + q * 14 : 6.2 - (q - 0.3) * 5) * R.range(0.8, 1.1);
    const a = Math.min(1, q * 6) * (1 - q) ** 1.2 * (back ? 0.8 : 0.55);
    p.disc(x, y, r, q < 0.25 ? C[7] : q < 0.6 ? C[5] : C[4], 0.14 * a);
    p.disc(x - r * 0.2, y - r * 0.25, r * 0.5, q < 0.5 ? C[7] : C[6], 0.16 * a);
  });
}

/** The embers: blue sparks riding the spin up the funnel, a pixel each, quick to wink out. */
function embers(p, t, o, back) {
  const C = fit(o.palette, 8), h = o.h;
  cycle(t, D, 14, o.seed + 1, (g) => g.range(0.35, 0.7), (age, life, R) => {
    const q = age / life, g = R.range(0, TAU) + (age / D) * TURNS * TAU * 1.3;
    const [x, y, near] = at(R.range(0.05, 0.75) + q * 0.25, g, R.range(0.55, 1.05), h, t);
    if (near >= 0.5 === back) return;
    const a = Math.sin(q * Math.PI) * (back ? 0.5 : 1);
    tdot(p, x, y, q < 0.4 ? WHITE : q < 0.7 ? C[6] : C[5], a);
    if (!back) p.light(x, y, C[5], 0.35 * a);
  });
}

/** A zap at a hand: a short jagged bolt flicking out from the palm, a new one every few frames (the client's precast crackle). */
function zaps(p, t, o, hx, hy, seed) {
  const C = fit(o.palette, 8), f = Math.floor((t / D) * 18);
  p.glow(hx, hy, 6, C[5], 0.4 + 0.15 * Math.sin((t / D) * TAU * 6 + seed));
  tdot(p, hx, hy, WHITE, 0.9);
  // two arcs alive at a time, each held two frames
  for (let k = 0; k < 2; k++) {
    const n = f + k * 7 + seed * 13;
    if ((n * 7 + seed) % 5 === 0) continue;
    let g = ((n * 2654435761) % 1000) / 1000 * TAU, x = hx, y = hy;
    const len = 3 + ((n * 97) % 4);
    for (let i = 0; i < len; i++) {
      g += (((n * 31 + i * 17) % 7) - 3) * 0.35;
      x += Math.cos(g) * 1.3;
      y += Math.sin(g) * 1.3;
      tdot(p, x, y, i < 2 ? WHITE : C[6], 1 - i / (len + 1));
      p.light(x, y, C[5], 0.25);
    }
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ph = (t / D) * TAU;
  // a pool of the water's light at the feet, and a faint column of it inside the funnel
  p.glow(0, 0, h * 0.9, C[3], 0.3 + 0.05 * Math.sin(ph * 2));
  p.glow(0, -h * 0.8, h * 0.9, C[3], 0.12);
  smoke(p, t, o, true);
  bands(p, t, o, true);
  embers(p, t, o, true);
}

export function draw(p, t, o) {
  const h = o.h;
  bands(p, t, o, false);
  smoke(p, t, o, false);
  embers(p, t, o, false);
  // the hands, held out: the near one forward, the far one back
  zaps(p, t, o, 9, -Math.round(h * 0.43), 1);
  zaps(p, t, o, -6, -Math.round(h * 0.46), 2);
}
