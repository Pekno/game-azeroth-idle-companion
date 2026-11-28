// Shared by the druid's nature buffs and areas (mark-wild, thorns, entangling-roots, tranquility, natures-swiftness, clearcasting):
// the client's colours for each look, a paw, a thorn, a root. Files starting with _ are helpers, not effects.
// Local coordinates as in _lib.js: feet at (0, 0), body `h` px tall, y up is negative.

import { TAU, WHITE, hex, mix, lerp, fit } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** The paw of Mark of the Wild, dark to bright: the model's two tints, #df3400 (red-orange) and #ffc900 (gold). */
export const PAW = ["#2a0800", "#6a1400", "#a82600", "#df3400", "#f56a10", "#ffc900", "#ffe88a", "#ffffff"];
/** The nature school's yellow-green burst (Nature's Swiftness, Omen of Clarity): the earthshock model's #96ff00, #baff00 and #fff045. */
export const SHOCK = ["#0c2204", "#1a4a08", "#2f7a06", "#5cb800", "#96ff00", "#baff00", "#fff045", "#ffffff"];
/** The bark and the roots (kalidartreetrunk02, mullgorethorn01): a mossy olive brown, lit on top. */
export const BARK = ["#1a1208", "#33240e", "#54401a", "#7a6430", "#a08a48", "#c4b068", "#e6d898", "#fff6cc"];
/** The roots' bark (kalidartreetrunk02): darker and more olive than the thorns' tan, lit on top. */
export const ROOT_BARK = ["#0e0b04", "#201a08", "#363010", "#4e4818", "#6a6226", "#8a8240", "#b0a868", "#d8d09a"];
/** The thorn's green: the model's glow (yellow_glow3a) and the ribbons (#3cff00, #51ff1b). */
export const THORN_GREEN = ["#062208", "#0f4a10", "#1c7a14", "#2fb010", "#3cff00", "#7aff38", "#c4ff8a", "#ffffff"];
/** The calm of Tranquility: the periwinkle stars (#546cb0, #8093cc, #bbcbe6) and the lavender ones (#c1b2e4, #e3dcf3). */
export const CALM = ["#0e1030", "#22285e", "#3c4a96", "#546cb0", "#6e6fd1", "#969fe0", "#c1b2e4", "#ffffff"];
/** The Clearcasting proc's cyan star (cyanstarflash, shockwave10d, star5a): #000096 to #83bef0 to white. */
export const CLEAR = ["#00064a", "#000f96", "#0b3fc8", "#2591f6", "#5cb4f2", "#a3d9ff", "#e0f4ff", "#ffffff"];

/** A cheap hash in [0, 1), fixed per (x, y, s), so a grain doesn't crawl. */
export const grain = (x, y, s = 0) => {
  let n = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

// The paw's cells in a unit where the whole print is about 9 wide: [cx, cy, rx, ry] (the pad, then the four toes, outer ones lower).
const PAW_CELLS = [
  [0, 2.2, 3.0, 2.4],
  [-3.9, -0.7, 1.05, 1.5],
  [-1.45, -3.1, 1.1, 1.7],
  [1.45, -3.1, 1.1, 1.7],
  [3.9, -0.7, 1.05, 1.5],
];

/**
 * The cat's paw print (the client's agility_128: four toes round a pad, white on black, tinted by the model) centred on (cx, cy),
 * `s` the scale (1 is about 9 px wide), the ramp C (dark to bright), alpha a. Lit from the top left: a gold face, a red rim, a white heart.
 */
export function paw(p, cx, cy, s, C, a = 1) {
  if (a <= 0.02 || s <= 0.15) return;
  const R = 5.6 * s;
  p.each(cx - R, cy - R, cx + R, cy + R, (lx, ly, sx, sy) => {
    const ux = (lx - cx) / s, uy = (ly - cy) / s;
    let best = 9, bi = -1;
    for (let i = 0; i < PAW_CELLS.length; i++) {
      const [x, y, rx, ry] = PAW_CELLS[i], d = Math.hypot((ux - x) / rx, (uy - y) / ry);
      if (d < best) (best = d), (bi = i);
    }
    if (best > 1) return;
    const [x, y, rx, ry] = PAW_CELLS[bi];
    // lit from the top left: the lit face is where the point sits above-left of the cell's heart
    const lit = 1 - best - (((ux - x) / rx) * 0.35 + ((uy - y) / ry) * 0.45);
    const c = best > 0.82 ? C[4] : best > 0.5 ? C[5] : lit > 0.7 ? C[6] : C[5];
    p.blendPx(sx, sy, c, a);
    if (best < 0.4) p.add(sx, sy, C[4], 0.12 * a);
  });
  p.glow(cx, cy + 1 * s, R + 2, C[3], 0.2 * a);
}

/**
 * A thorn on (x, y) leaning `ang` (the direction it points, radians), `L` px long, `w` wide at its foot: a bark body lit from the
 * top left, a pale tip, a green shine along its lit edge. Alpha a.
 */
export function thorn(p, x, y, ang, L, w, B, G, a = 1) {
  if (a <= 0.02) return;
  const ca = Math.cos(ang), sa = Math.sin(ang), n = Math.max(2, Math.ceil(L));
  for (let i = 0; i <= n; i++) {
    const u = i / n, half = Math.max(0.35, (w / 2) * (1 - u) ** 0.9), steps = Math.max(0, Math.round(half));
    const cx = x + ca * L * u, cy = y + sa * L * u;
    for (let k = -steps; k <= steps; k++) {
      // k runs across the thorn: the side towards the light (up and to the left) is lit
      const px = cx - sa * k, py = cy + ca * k, lit = k * (0.6 * sa - 0.8 * ca) > 0;
      const c = u > 0.78 ? B[6] : lit ? B[5] : k === 0 ? B[4] : B[3];
      tdot(p, px, py, c, a);
      if (k === -steps && steps > 0 && u < 0.7) tdot(p, px, py, G[4], a * 0.5);
    }
  }
  tdot(p, x + ca * (L + 1), y + sa * (L + 1), B[7], a * 0.7);
}

/**
 * The ring of thorns of the Thorns state: `n` thorns standing on a ring of radius r (squashed to `sy`), centred on (cx, cy), the ring
 * turned by `turn` (radians), pointing outward and up. Only the far half (back) or the near half: the far half sits behind the body.
 * B the bark ramp, G the green; L the thorn's length; a its alpha.
 */
export function thornRing(p, back, o) {
  const { cx = 0, cy = -12, r = 10, sy = 0.34, n = 7, turn = 0, L = 6, a = 1 } = o, B = fit(o.B ?? BARK, 8), G = fit(o.G ?? THORN_GREEN, 8);
  if (a <= 0.02 || r <= 0.5) return;
  for (let i = 0; i < n; i++) {
    const g = turn + (i / n) * TAU, far = Math.sin(g) < 0;
    if (far !== back) continue;
    const x = cx + Math.cos(g) * r, y = cy + Math.sin(g) * r * sy;
    // seen from the side a thorn on the ring's edge points out and up; one on the near side points at us, foreshortened
    const out = Math.cos(g), ang = Math.atan2(-1.1, out * 0.75), k = 0.65 + 0.35 * Math.abs(out);
    thorn(p, x, y, ang, L * k * (back ? 0.9 : 1), 3.6, B, G, a * (back ? 0.7 : 1));
    p.light(x, y - 1, G[4], 0.18 * a);
  }
}

/** A mix of two colours by t, for a ramp lookup that isn't on the grid. */
export const tint = (a, b, t) => mix(a, b, Math.min(1, Math.max(0, t)));

export { TAU, WHITE, hex, lerp };

/** The roots round the feet, as one list for the one-shot and the held loop: [angle on the floor ring, ring radius, height, lean, phase, delay]. */
export const ROOTS = [
  [-2.55, 12, 17, 0.9, 0.0, 0.04],
  [-1.85, 9, 13, 0.7, 1.9, 0.12],
  [-1.2, 11, 18, 1.0, 3.3, 0.0],
  [-0.45, 12, 14, 0.8, 4.6, 0.1],
  [0.4, 12, 18, 0.9, 0.8, 0.06],
  [1.3, 10, 15, 0.8, 2.7, 0.14],
  [2.2, 12, 17, 1.0, 5.2, 0.02],
  [3.0, 9, 12, 0.7, 3.9, 0.16],
];

/**
 * One root of the Entangling Roots state (entanglingroots_state.m2: a mesh of gnarled trunk, kalidartreetrunk02, moss-green on olive bark)
 * standing from the floor point (x0, y0): `H` px tall once it has grown (`grow` 0..1), curling in towards the body by `lean`, swaying with
 * `ph`. Bark lit from the top left (B) with a dark edge, knots, and moss tufts (G). Alpha a.
 */
export function root(p, x0, y0, H, lean, ph, grow, B, G, a = 1) {
  const h = H * grow;
  if (h < 1 || a <= 0.02) return;
  const N = Math.ceil(h * 1.5), dir = x0 > 0 ? -1 : 1;
  let px = x0;
  for (let i = 0; i <= N; i++) {
    const s = i / N, y = y0 - h * s;
    const x = x0 + dir * lean * 5 * s ** 1.5 * grow + Math.sin(ph + s * 3.4) * 1.7 * s;
    const w = 3.2 * (1 - s * 0.72) + (s < 0.12 ? 1 : 0) + 0.4, half = w / 2;
    const knot = (Math.floor(i / 4) % 2 === 0) * 1;
    for (let d = -Math.ceil(half); d <= Math.ceil(half); d++) {
      const e = d / Math.max(half, 0.6);
      if (Math.abs(e) > 1.05) continue;
      const c = e < -0.55 ? B[5] : e < 0.1 ? B[4] : e < 0.6 ? B[3] : B[2];
      tdot(p, x + d, y, knot && Math.abs(e) < 0.6 ? c : c === B[5] ? B[4] : c, a);
    }
    tdot(p, x - half - 0.5, y, B[1], a * 0.6);
    if (i > 0 && Math.abs(x - px) > 1.2) tdot(p, (x + px) / 2, y + 0.5, B[3], a);
    px = x;
    // moss tufts, a few leaves at two places up the trunk
    if (i === Math.round(N * 0.35) || i === Math.round(N * 0.68)) {
      const sg = i < N * 0.5 ? -1 : 1;
      tdot(p, x + sg * (half + 0.6), y, G[3], a);
      tdot(p, x + sg * (half + 1.6), y - 1, G[4], a);
      tdot(p, x + sg * (half + 0.6), y - 1, G[5], a * 0.8);
    }
  }
  tdot(p, px, y0 - h - 1, B[6], a * 0.8);
}
