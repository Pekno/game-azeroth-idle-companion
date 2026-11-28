// Shared by the warrior's shouts, rages and wishes (a helper, not an effect): the client's crescent shock waves on the floor, the
// "!" marks over a head, and the red hands. Read from the client's own models (spells/battleshout_cast_base.m2,
// demoralizingshout_cast_base.m2, demoralizingshout_impact_head.m2, piercinghowl_impact_head.m2, bloodlust_state_hand.m2,
// deathwish_state_hand.m2, beastragecaster.m2), sized for a 320 x 200 fight scene where a body is about 28 px tall.

import { clamp, smooth, seg, ease, cycle, stream, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** Battle Shout's red: the client tints its crescents (255, 0, 0), a flat additive red; dark to bright. */
export const SHOUT_RED = ["#1c0000", "#4a0000", "#8a0000", "#c80808", "#ff2a14", "#ff6a48", "#ffb09a", "#fff0e8"];
/** Demoralizing Shout's blue: the client's crescents are (0, 60, 255) breathing to cyan (0, 255, 255); dark to bright. */
export const SHOUT_BLUE = ["#000a28", "#001a5c", "#0836a8", "#1062e8", "#1aa0ff", "#52d4ff", "#aaf2ff", "#f2ffff"];

/**
 * The client's gradientcrescent texture at (tu, tv) (both 0..1, tv 0 at the outer edge): a thick arch, its horns toward the caster,
 * cut by a round hollow underneath; brightest along the hollow's edge, falling off to nothing at the outer rim. Returns the
 * brightness 0..1 and `e`, the distance from the hollow's edge (0..1), or null outside the shape.
 */
export function crescentAt(tu, tv) {
  if (tv > 0.88) return null;
  const ax = tu - 0.5, ay = tv - 0.6, rA = Math.hypot(ax, ay) / 0.42;
  if (rA >= 1) return null;
  const rB = Math.hypot(ax, tv - 0.78);
  if (rB < 0.3) return null;
  const e = clamp((rB - 0.3) / 0.3);
  const body = e < 0.28 ? 1 : (1 - (e - 0.28) / 0.72) ** 1.3;
  return [body * (1 - smooth(0.72, 1, rA)), e];
}

// the client's three waves, the way each bone moves them: [start s, grows over s, travel curve, its alpha: [up from, up to, hold to, gone at] s, its weight]
const WAVES = [
  { t0: 0, life: 0.667, curve: 2.2, a: [0.03, 0.17, 0.37, 0.67], w: 0.26 },
  { t0: 0.167, life: 0.633, curve: 1.9, a: [0.13, 0.3, 0.47, 0.8], w: 0.3 },
  { t0: 0.267, life: 0.633, curve: 1.0, a: [0.2, 0.36, 0.55, 0.9], w: 0.4 },
];
/** The three waves of Demoralizing Shout (the client's six meshes are two sets of these, one to each side). */
const WAVES_DEMO = [
  { t0: 0, life: 0.667, curve: 2.2, a: [0.13, 0.3, 0.47, 0.8], w: 0.3 },
  { t0: 0.133, life: 0.667, curve: 1.9, a: [0.23, 0.4, 0.57, 0.88], w: 0.2 },
  { t0: 0.233, life: 0.667, curve: 1.0, a: [0.17, 0.33, 0.67, 0.9], w: 0.4 },
];

/**
 * The crescents' waves on the floor, one set to each side of the caster (the client's go left and right of him: on the screen,
 * toward the pack and behind him). `back` draws the half of each crescent that lies behind the feet (y < 0), the rest the other half.
 * C the 8-step ramp; o: { reach (px the outer edge gets to at the end), sy (the floor's squash), demo, k (alpha) }.
 */
export function shoutWaves(p, time, C, o, back) {
  const t = time * (o.speed ?? 1.25);
  const px = o.reach / 3.6, waves = o.demo ? WAVES_DEMO : WAVES, YD = 1.835;
  for (const W of waves) {
    const u = (t - W.t0) / W.life;
    if (u <= 0 || u >= 1.4) continue;
    const q = clamp(u), s = 1 + 2 * q, tr = YD * (1 - (1 - q) ** W.curve);
    const [u0, u1, u2, u3] = W.a;
    const env = t < u0 ? 0 : t < u1 ? ease.outQuad((t - u0) / (u1 - u0)) : t < u2 ? 1 : t < u3 ? 1 - ease.inQuad((t - u2) / (u3 - u2)) : 0;
    if (env <= 0.01) continue;
    // the quad's extent along its travel, in px from the caster (the client's pivot sits 0.282 yd out)
    const aIn = (0.282 - 0.492 * s + tr) * px, aOut = (0.282 + 0.498 * s + tr) * px, halfW = 0.49 * s * px;
    const k = clamp(env * (0.45 + W.w * 1.6) * o.k);
    for (const dir of [1, -1]) {
      const xa = Math.min(dir * aIn, dir * aOut), xb = Math.max(dir * aIn, dir * aOut), hh = halfW * o.sy;
      p.each(xa - 1, -hh - 1, xb + 1, hh + 1, (x, y) => {
        if (back ? y >= 0 : y < 0) return;
        const tv = (aOut - dir * x) / (aOut - aIn), tu = 0.5 + y / o.sy / (2 * halfW);
        const m = crescentAt(tu, tv);
        if (!m) return;
        const [b, e] = m, a = b * k;
        if (a < 0.02) return;
        const i = e < 0.1 ? 6 : e < 0.22 ? 5 : e < 0.45 ? 4 : e < 0.7 ? 3 : 2;
        p.blend(x, y, C[i], Math.min(1, a * 1.15));
        if (e < 0.35) p.light(x, y, C[4], 0.22 * a);
      });
    }
  }
}

// the client's squiggle texture, read row by row (v 0 at the top, 1 at the dot): its centre line and half width, in the texture's own x units
const SQ = [[0.0, 0.55, 0.06], [0.05, 0.55, 0.12], [0.1, 0.46, 0.22], [0.2, 0.46, 0.27], [0.3, 0.52, 0.27], [0.4, 0.65, 0.22], [0.5, 0.63, 0.2], [0.6, 0.46, 0.22], [0.7, 0.3, 0.17], [0.8, 0.38, 0.13], [0.9, 0.45, 0.07], [0.93, 0.45, 0.02]];

function sqAt(v) {
  for (let i = 1; i < SQ.length; i++) if (v <= SQ[i][0]) {
    const [v0, c0, w0] = SQ[i - 1], [v1, c1, w1] = SQ[i], k = (v - v0) / (v1 - v0);
    return [c0 + (c1 - c0) * k, w0 + (w1 - w0) * k];
  }
  return null;
}

/**
 * The client's squiggle (a fat lightning zigzag falling to a point, a dot under it: an exclamation mark): H px tall standing on (x, y)
 * (its dot on y), the ramp C, alpha a, lean tilts it, wide stretches it sideways (1 = the texture's own proportions). Translucent
 * with a lit core along its middle and a darker blue rim.
 */
export function squiggle(p, x, y, H, C, a, lean = 0, wide = 1.4) {
  if (a <= 0.02 || H < 3) return;
  const top = y - H, unit = 0.5 * H * wide;
  p.each(x - H * 0.6, top - 1, x + H * 0.6, y + 1, (px, py) => {
    const v = (py - top) / (H * 0.95);
    if (v < 0 || v > 0.95) return;
    const m = sqAt(v);
    if (!m) return;
    const cx = x + (m[0] - 0.5) * unit + lean * (1 - v) * H * 0.15, hw = m[1] * unit, d = Math.abs(px - cx) / hw;
    if (d > 1) return;
    const i = d < 0.3 ? 7 : d < 0.55 ? 6 : d < 0.8 ? 5 : 4;
    p.blend(px, py, C[i], a * (1 - d * d * 0.35));
    if (d < 0.6) p.light(px, py, C[3], 0.2 * a);
  });
  // the dot, under the point and a little to its side
  const dx = x + (0.58 - 0.5) * unit, r = Math.max(0.9, H * 0.07);
  p.circle(dx, y - r * 0.6, r, C[6], a);
  p.px(dx, y - r * 0.6, WHITE);
  p.glow(x, top + H * 0.45, H * 0.8, C[3], 0.2 * a);
}

/** Red heat colors by the client's particle ramp: gold at birth, red later. */
export const HAND_RED = ["#1a0000", "#4a0000", "#8c0000", "#d01000", "#ff3a00", "#ff8a1a", "#ffd24a", "#fffbe0"];

export { TAU, seg };

/** The "!" marks' pop (the client's bone: 0.24 scale, 1.5 at a third of a second, 1 at half a second), and their fade (weight: in over 0.5 s, held to 1.5 s, out by 2 s). */
export function markPop(t) {
  const s = t < 0.334 ? 0.241 + (1.5 - 0.241) * ease.outQuad(t / 0.334) : t < 0.5 ? 1.5 - 0.5 * ((t - 0.334) / 0.166) : 1;
  const a = t < 0.5 ? t / 0.5 : t < 1.5 ? 1 : Math.max(0, 1 - (t - 1.5) / 0.5);
  return [s, a];
}

/**
 * The client's red hands (spells/bloodlust_state_hand.m2: Bloodrage's, Berserker Rage's, the cast of Execute and Disarm; and
 * spells/deathwish_state_hand.m2: Death Wish's, the same with fewer puffs and a pulsing star), drawn at the origin = one hand.
 * Particles of the model, at `grow` times its size (it is 3 to 5 px: a speck here): red smoke puffs (the clouds flipbook, 40 a second
 * living 0.7 s, thrown out of the hand at 7 px/s, shrinking), faint rings gold at birth and red later (shockwave, 10 a second living
 * 1.2 s, drifting a few px a second) and, for Death Wish, a star (stargradient: red to orange to gold, 2.5 a second living 1.5 s, swelling
 * to 5 px and back) twinkling a few px from the hand. `mode` "loop" draws the state (it repeats every second), "shot" a burst of it that
 * ends empty: puffs and rings for the first `window` seconds, the glow a flare over them. o: { puffs, rings, stars, grow, k }.
 */
export function handHeat(p, t, C, o, mode, window = 0.35) {
  const grow = o.grow ?? 1.5, k = o.k ?? 1, g1 = grow / 1.5;
  const emit = (rate, life, seed, fn) => (mode === "loop" ? cycle(t, 1, Math.round(rate), seed, life, fn) : stream(t, 0, window, rate, seed, life, fn));
  // the glow the particles make together: a warm red pool with a gold heart (a flare that dies away in a shot, steady in the state)
  const env = mode === "loop" ? 1 : smooth(0, 0.04, t) * (1 - smooth(window + 0.15, window + 0.45, t));
  const beat = mode === "loop" ? 0.85 + 0.15 * Math.sin(t * TAU * 2) : 1;
  p.glow(0, 0, 9 * g1, C[3], 0.42 * env * beat * k);
  p.glow(0, 0, 4.5 * g1, C[5], 0.4 * env * beat * k);
  p.glow(0, 0, 2.2, C[7], 0.3 * env * k);
  // the rings, gold when born and red a moment later, nearly still
  if (o.rings > 0)
    emit(o.rings, mode === "loop" ? 1.2 : 0.65, 11, (age, life, R) => {
      const q = age / life, a0 = R.range(0, TAU), d = R.range(0, 2.5) * g1, r = (1.3 + 1.2 * q) * grow;
      const cx = Math.cos(a0) * d + Math.cos(a0 + 1) * age * 2, cy = Math.sin(a0) * d * 0.9 + Math.sin(a0 + 1) * age * 2;
      const al = (q < 0.65 ? 1 : 1 - ((q - 0.65) / 0.35) * 0.87) * 0.55 * k;
      const c = q < 0.2 ? C[6] : q < 0.65 ? C[5] : C[4];
      // a ring of the shockwave texture: a translucent annulus, thicker where the texture is, its inside nearly clear
      p.disc(cx, cy, r, c, (d) => (d > 0.5 ? al * 0.7 * Math.sin(((d - 0.5) / 0.5) * Math.PI * 0.8 + 0.3) : 0));
    });
  // the red smoke puffs, thrown out and shrinking
  if (o.puffs > 0)
    emit(o.puffs, 0.7, 3, (age, life, R) => {
      const q = age / life, a0 = R.range(0, TAU), sp = R.range(0.84, 1.16) * 7 * grow, d = sp * age * 0.9 + 1;
      const r = Math.max(0.6, (q < 0.5 ? 1.65 - 1.4 * q : 0.95 - 0.8 * ((q - 0.5) / 0.5)) * grow * 0.7 + 0.3);
      const al = (q < 0.5 ? 1 : 1 - (q - 0.5) / 0.5) * 0.7 * k;
      const x = Math.cos(a0) * d, y = Math.sin(a0) * d * 0.9 - age * 3;
      p.disc(x, y, r, q < 0.5 ? C[4] : C[3], al);
      if (r > 1.1) p.disc(x - r * 0.2, y - r * 0.3, r * 0.5, C[5], al * 0.6);
      p.light(x, y, C[3], 0.3 * al);
    });
  // Death Wish's star: eight rays swelling from a point to 5 px (7 here) and back, red to orange to gold
  if (o.stars > 0)
    emit(o.stars, 1.5, 7, (age, life, R) => {
      const q = age / life, sw = Math.sin(q * Math.PI), x = R.range(-3, 3) * g1, y = R.range(-5, 5) * g1, L = 0.4 + 6.5 * sw * g1;
      if (sw < 0.08) return;
      const c = q < 0.35 ? C[4] : q < 0.7 ? C[5] : C[6];
      for (let g = 0; g < 8; g++) {
        const major = g % 2 === 0, ll = L * (major ? 1 : 0.55), ca = Math.cos((g * Math.PI) / 4 + 0.2), sa = Math.sin((g * Math.PI) / 4 + 0.2);
        for (let d = 1; d <= ll; d++) tdot(p, x + ca * d, y + sa * d, d < ll * 0.4 ? C[7] : c, sw * (1 - d / (ll + 1)) * k);
      }
      p.glow(x, y, 2 + L * 0.8, C[4], 0.4 * sw * k);
      p.px(x, y, WHITE);
    });
}
