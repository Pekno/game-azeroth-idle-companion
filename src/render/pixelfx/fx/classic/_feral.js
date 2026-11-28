// Shared by the druid's feral and shapeshift effects (a helper, not an effect): the client's own colours for the models they are read
// from, and the few shapes more than one of them draws. Sized for a 320 x 200 fight scene where a body is about 28 px tall.

import { clamp, TAU, WHITE } from "../../core/index.js";
import { tdot, puff } from "./_lib.js";

/** The shapeshift's colours (druidmorph_impact_base): the swelling ring's violet, the rays' and glints' blue, white at the hottest. */
export const MORPH = ["#0a0628", "#1f0c70", "#4500d2", "#5b66ee", "#6ab4f3", "#9ad8ff", "#d4f0ff", "#f4fcff"];
/** The cartoon smoke of the shapeshift (the client's toonsmoke16 is a grey-beige puff tinted white), dark shade to lit top. */
export const MORPH_SMOKE = ["#3a3848", "#5c5a6c", "#86849a", "#b0aebe", "#cfcdda", "#e6e4ee", "#f6f4fa", "#ffffff"];
/** Rage's reds (beastragecaster / beastragestate, bloodlust_state_hand): the black-red of the blot, red, flame orange, a yellow heart. */
export const FURY = ["#0c0000", "#2c0004", "#5a0000", "#970000", "#d00000", "#ff1a0a", "#ff6a2a", "#ffd23a"];
/** Enrage's flame (bloodlust_state_hand): from the ring's yellow through red. */
export const BLOODLUST = ["#1c0204", "#4a0606", "#8c0804", "#d40500", "#fa0500", "#ff4a10", "#ffa010", "#ffd800"];
/** The dust a charge kicks up (dustcloud_land): the client's tan, #9b8b6f to #cab898, dark shade to lit top. */
export const DUST = ["#2c261c", "#4e4434", "#74674f", "#9b8b6f", "#b4a384", "#cab898", "#e2d6b8", "#f6eed8"];
/** The Demoralizing Roar's waves (demoralizingshout_cast_base: a white crescent tinted by nothing), a warm ash-white, dark to bright. */
export const SHOUT = ["#1c1a16", "#3c382e", "#665f4e", "#9a917a", "#c4baa0", "#e0d8c0", "#f4eed8", "#ffffff"];
/** The mark a roar leaves (demoralizingshout_impact_head, mesh colour #1356d2). */
export const DEMORAL = ["#060c2a", "#0a1e66", "#1356d2", "#2c7cf2", "#5aa8ff", "#9acdff", "#d4eaff", "#ffffff"];
/** The root a charge lays on its target (slow_impact_base, yellow -> violet #bd3bf9 / #ae59fd). */
export const ROOT = ["#120828", "#2c0f5c", "#561a9a", "#8a38dc", "#ae59fd", "#c98cff", "#e8c8ff", "#ffde00"];

/**
 * A cartoon puff of smoke (the client's toon smoke is a soft lump with a bite out of it): three overlapping discs, lit on
 * top. Radius r, alpha a, `C` a smoke ramp (dark to bright). Truly translucent, never a dither.
 */
export function toonPuff(p, x, y, r, a, C) {
  if (a <= 0.01 || r <= 0.4) return;
  const n = C.length;
  puff(p, x + r * 0.25, y + r * 0.15, r * 0.8, C[n - 5], C[n - 3], a * 0.9);
  puff(p, x - r * 0.3, y + r * 0.1, r * 0.72, C[n - 4], C[n - 3], a * 0.9);
  puff(p, x, y - r * 0.12, r * 0.85, C[n - 4], C[n - 2], a);
}

/** A 3 px cross glint (the client's stardust is a four-point star): arm L, colors `c` and `tip`, alpha a. */
export function glint(p, x, y, L, c, tip, a = 1) {
  if (a <= 0.02) return;
  const l = Math.max(1, Math.round(L));
  for (let k = 1; k <= l; k++) {
    const col = k === l ? tip : c;
    p.dot(x - k, y, col, a);
    p.dot(x + k, y, col, a);
    p.dot(x, y - k, col, a);
    p.dot(x, y + k, col, a);
  }
  p.dot(x, y, WHITE, a);
}

/**
 * A light shaft thrown out along angle ang from (x, y): a bright narrow head and a tail that widens and fades behind it
 * (the client's gradient64flipa wedge, moving). Length L, width w at the tail.
 */
export function shaft(p, x, y, ang, L, w, C, a = 1) {
  if (a <= 0.02 || L < 1) return;
  const c = Math.cos(ang), s = Math.sin(ang), n = C.length;
  for (let d = 0; d <= L; d += 0.5) {
    const u = d / L, hw = w * u * 0.5;
    const col = u < 0.25 ? C[n - 1] : u < 0.55 ? C[n - 2] : u < 0.8 ? C[n - 3] : C[n - 4];
    const al = a * (1 - u * 0.75);
    for (let o = -hw; o <= hw + 0.01; o += 0.5) tdot(p, x - c * d - s * o, y - s * d + c * o, col, al * (1 - Math.abs(o) / (hw + 1) * 0.5));
  }
}

/** The part of a ring on the floor: the point at angle g, radius r, squashed by sy, round (x, y). */
export const onFloor = (x, y, r, sy, g) => [x + Math.cos(g) * r, y + Math.sin(g) * r * sy];

export { clamp, TAU };
