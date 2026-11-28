// Shared by the warrior's area and impact effects (charge-trail, dust-land, thunderclap, thunderclap-spark, slow-ground, cleave-cast, cleave-hit,
// whirlwind-spin, shield-bash-hit, slam-hit): the client's colours as 8-step ramps (dark to bright), a smear on a flat ring, and the chest
// implosion that Slam and Shield Bash share. Files starting with _ are helpers, not effects.
// Sized for a 320 x 200 fight scene where a body is about 28 px tall (feet at 0, chest at -13, hand at (9, -12)).

import { clamp, fly, flyV, burst, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Each ramp is read off the particle colours of the client's own model, its hottest tone last.
/** Charge's trail (chargetrail.m2): flare and ribbon in #c70000 / #cf0000. */
export const CHARGE = ["#1c0204", "#4a0608", "#8a0a0a", "#c70000", "#e82a18", "#ff6a4a", "#ffb8a0", "#ffffff"];
/** Thunder Clap's shock (thunderclap_cast_base.m2): white to #68b4e9. */
export const CLAP = ["#08122c", "#14306a", "#2a5fb0", "#4d90d8", "#68b4e9", "#a8d8f8", "#e0f4ff", "#ffffff"];
/** The slowed target's feet (slow_impact_base.m2): #ffde00 at birth, then #bd3bf9 and #ae59fd. */
export const SLOW = ["#12052a", "#2c0e5c", "#5a1ca0", "#8d3be8", "#ae59fd", "#c98cff", "#eec8ff", "#ffde00"];
/** Cleave (cleave_cast_base.m2, cleave_impact_chest.m2): the yellow-greens #89d700, #b0df22, #c2f300. */
export const CLEAVE = ["#0c1a02", "#1e3a06", "#3c6c0a", "#6a9e10", "#89d700", "#b0df22", "#d8f26a", "#f8ffd0"];
/** Whirlwind's cloud (whirlwind_state_base.m2): red, then #f56600 and #ffef00. */
export const WHIRL = ["#1f0404", "#5a0808", "#921010", "#df0000", "#f56600", "#ffa020", "#ffef00", "#fff6c0"];
/** Shield Bash and Shield Slam (shieldbash_impact_chest.m2): #d2cb00, #ae8400, #ae0000. */
export const BASH = ["#1a0404", "#4a0808", "#8a1008", "#ae0000", "#ae8400", "#d2cb00", "#f0e860", "#fffbd0"];
/** Slam and Concussion Blow (slam_impact_chest.m2): #91d0ee, #0092e6, #0047fa, #1800c8. */
export const SLAM = ["#06002a", "#190075", "#1800c8", "#0047fa", "#0092e6", "#58b8f0", "#91d0ee", "#f0faff"];

/**
 * A smear on a flat ring at height y0 (radii rx, ry), its head at angle a, its tail `span` radians behind, W px thick at the head,
 * tapering to a hair; back: only the far half (drawBack), else the near half. Shaded per pixel in the ring's own space so the band
 * stays whole where the ring turns steep at its sides (the Whirlwind's blade, in any ramp C).
 */
export function ringBlade(p, C, y0, rx, ry, a, span, W, back, alpha, hot = 7) {
  if (alpha <= 0.02) return;
  p.shade(-rx - 4, y0 - ry - 4, rx + 4, y0 + ry + 4, (x, y, out) => {
    const ux = x / rx, uy = (y - y0) / ry, rho = Math.hypot(ux, uy);
    if (Math.abs(rho - 1) > 0.7 || (uy < 0) !== back) return;
    let u = (a - Math.atan2(uy, ux)) % TAU;
    if (u < 0) u += TAU;
    u /= span;
    if (u > 1) return;
    const th = W * Math.pow(1 - u, 0.6), w = (th * 0.5) / (ry * 1.7), d = rho - 1;
    if (th < 0.6 || Math.abs(d) > w) return;
    const rim = back ? d > w * 0.3 : d < -w * 0.3;
    let i = rim && u < 0.55 ? hot : u < 0.15 ? hot - 1 : u < 0.4 ? hot - 2 : u < 0.7 ? hot - 3 : hot - 4;
    if (back) i -= 1;
    out.c = C[Math.max(0, i)];
    out.a = Math.min(1, (1 - u) * 1.7) * alpha * (back ? 0.8 : 1);
  });
}

/**
 * The chest implosion of the client's Slam and Shield Bash (slam_impact_chest.m2, shieldbash_impact_chest.m2): sparks drawn in
 * from a sphere about two yards across onto the chest in a quarter of a second, then a pop of star flares thrown out. `C` the
 * ramp, `sy` the squash of the sphere (1 a ball, 0.45 a disc standing round the chest), `r` its radius in px.
 * Draws at the origin (the chest).
 */
export function implode(p, t, C, seed, { r = 22, sy = 1, n = 34, pop = 0.2, flares = 9, reach = 17 } = {}) {
  // the sparks: each starts on the sphere, speeds in along its own ray, its streak pointing back where it came from
  const IN = 0.21;
  burst(n, seed, (R) => {
    const t0 = R.range(0, IN * 0.55), life = R.range(0.1, IN - t0 + 0.02), u = t - t0;
    if (u < 0 || u > life) return;
    const g = R.range(0, TAU), z = R.range(-1, 1), rr = r * R.range(0.7, 1), cz = Math.sqrt(1 - z * z);
    const q = ease.inQuad(u / life), s = 1 - q;
    const x = Math.cos(g) * cz * rr * s, y = (Math.sin(g) * cz * rr * sy + z * rr * 0.35) * s;
    // tail: where it was a few ms earlier
    const q2 = ease.inQuad(Math.max(0, u - 0.03) / life), s2 = 1 - q2;
    const tx = Math.cos(g) * cz * rr * s2, ty = (Math.sin(g) * cz * rr * sy + z * rr * 0.35) * s2;
    const c = q < 0.35 ? C[5] : q < 0.75 ? C[4] : C[3];
    p.line(x, y, tx, ty, (w) => (w < 0.3 ? (q > 0.6 ? WHITE : C[6]) : c), 0.4 + 0.6 * q);
    if (q > 0.4) p.light(x, y, C[5], 0.3 * q);
  });
  // the knot of light the sparks feed
  const feed = smooth(0, IN, t) * (1 - smooth(IN, IN + 0.12, t));
  p.glow(0, 0, 4 + 7 * feed, C[5], 0.7 * feed);
  const u = t - pop;
  if (u < 0) return;
  // the pop: a white-hot heart, then the star flares thrown out all round, slowing, thinning and cooling to the ramp's dark end
  if (u < 0.08) {
    p.circle(0, 0, 4 * (1 - u / 0.08) + 1, C[6]);
    p.circle(0, 0, 2.4 * (1 - u / 0.08) + 0.5, WHITE);
  }
  p.glow(0, 0, 18, C[4], 0.65 * Math.exp(-u * 10));
  p.glow(0, 0, 8, C[6], 0.5 * Math.exp(-u * 16));
  burst(flares, seed + 1, (R) => {
    const life = R.range(0.3, 0.46);
    if (u > life) return;
    const g = R.range(0, TAU), z = R.range(-1, 1), sp = R.range(0.55, 1.15) * reach * 5.4, cz = Math.sqrt(1 - z * z);
    const vx = Math.cos(g) * cz * sp, vy = (Math.sin(g) * cz * sy + z * 0.2) * sp;
    const [x, y] = fly(0, 0, vx, vy, u, 0, 3.2), [wx, wy] = flyV(vx, vy, u, 0, 3.2), v = Math.hypot(wx, wy) || 1;
    const q = u / life, a = 1 - q * q, L = Math.min(3, v / 22);
    const c = q < 0.2 ? C[7] : q < 0.45 ? C[5] : q < 0.75 ? C[4] : C[3];
    // a round star flare: a bright dot with a short streak pointing back, a cross while it is young and big
    p.line(x, y, x - (wx / v) * L, y - (wy / v) * L, (w) => (w < 0.3 ? c : C[3]), a * 0.8);
    tdot(p, x, y, c, a);
    if (q < 0.5 && R.chance(0.6)) { for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) tdot(p, x + dx, y + dy, C[4], a * 0.7); }
    p.light(x, y, C[5], 0.3 * (1 - q));
  });
}

export { clamp, seg, smooth, ease, fly, flyV, burst };
