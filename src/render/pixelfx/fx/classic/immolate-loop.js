import { fit, TAU } from "../../core/index.js";
import { SCHOOL } from "./_lib.js";
import { steady } from "./_auras.js";
import { floorGlow, tongue } from "./_areas.js";
import { hotFirst, firePuff, ember } from "../fire/_lib.js";

// Immolate's lasting mark (and Rain of Fire's burn on the bodies it falls on, which the client gives the same model), read from
// the classic client's spells/immolate_state_base.m2, its Hold sequence, at the target's base: flame licks (flamelicksmall,
// 3 to 7 px, deep red → orange → gold) are born in a ring round the feet and rise on an upward pull for 1.3 s, shrinking as they
// go (a body-high column of flame), with flashes of orange glow (yellow_glow3a) flung out and drawn back; and the body is tinted
// red-orange (procedural type 1, #e75641).
// Here the flames climb to the chest and some burn behind the body, the tint is a warm glow on it. Loops.

const D = 2.4;

export const meta = {
  name: "Immolate (burning body, lasting)",
  desc: "A body on fire: flame licks born round the feet climb its length and burn off into embers, a red-orange glow on it, the floor lit under it. Loops.",
  tags: ["classic", "warlock", "immolate", "fire", "dot", "burn", "character", "loop"],
  size: [56, 84],
  origin: [28, 68],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height
  options: { palette: SCHOOL.fire, h: 28, seed: 32 },
};

const swell = (q) => Math.sin(q * Math.PI);

/** The flame standing on the feet: tongues of three layers whose heights breathe in whole turns of the loop; far ones behind. */
function column(p, t, o, C, back) {
  const h = o.h, ph = (t / D) * TAU;
  const T = [[-5.5, 0.26, 1.7, 1], [-1, 0.4, 2.1, 1], [4, 0.3, 1.8, 1], [-3.5, 0.46, 2.1, 0], [1.5, 0.56, 2.4, 0], [6, 0.34, 1.8, 0]];
  T.forEach(([dx, hs, w, near], i) => {
    if (!!near === back) return;
    const flick = 0.82 + 0.18 * Math.sin(ph * (3 + (i % 3)) + i * 1.7) * Math.sin(ph * 2 + i);
    const base = (near ? 0.5 : -0.5) + (i % 2) * 0.3;
    tongue(p, dx, base, Math.round(h * hs * 1.3 * flick), w, Math.sin(ph * 2 + i * 2.1) * 2.2, ph * 4 + i * 1.3, C, back ? 0.75 : 0.95);
  });
}

/** The licks: n flames rising from the feet, those on the far side (back) behind the body. */
function licks(p, t, o, H, back) {
  const h = o.h, climb = h * 0.82;
  steady(t, D, 18, o.seed, (g) => g.range(1.0, 1.4), (age, life, R, i) => {
    const q = age / life, far = R.chance(0.45);
    if (far !== back) return;
    // born in a ring round the feet (squashed: the floor), rising on an upward pull
    const g = R.range(0, TAU), rx = R.range(1, 6.5), x = Math.cos(g) * rx + Math.sin(q * 5 + R.range(0, TAU)) * 1.2 * q;
    const y = Math.sin(g) * rx * 0.3 - 1 - climb * R.range(0.65, 1) * q * q * (1.6 - 0.6 * q);
    // the size swells then shrinks as the client's does: 3 → 7 → 3 px
    firePuff(p, x, y, 1 - q * 0.72, (1.7 + 2.2 * swell(Math.min(1, q * 1.15))) * (0.8 + 0.4 * R.next()), R.next(), H, 0.12, 0, -1);
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), H = hotFirst(fit(o.palette, 9)), ph = (t / D) * TAU;
  // the floor lit under the burning body, flickering
  floorGlow(p, 0, 1, 15, 5, C[3], 0.5 + 0.1 * Math.sin(ph * 5));
  column(p, t, o, C, true);
  licks(p, t, o, H, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), H = hotFirst(fit(o.palette, 9)), h = o.h, ph = (t / D) * TAU;
  // the body's red-orange tint: a warm glow on it, hotter low where the flames are
  const flick = 0.5 + 0.25 * Math.sin(ph * 5) * Math.sin(ph * 3 + 1);
  p.glow(0, -h * 0.4, 15, C[3], 0.42 * flick);
  p.glow(0, -h * 0.12, 11, C[4], 0.4 * flick);
  column(p, t, o, C, false);
  licks(p, t, o, H, false);
  // flashes of orange light flung out at the feet and drawn back
  steady(t, D, 5, o.seed + 2, (g) => g.range(0.35, 0.5), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), r = 3 + 8 * (q < 0.5 ? q * 2 : 1 - (q - 0.5) * 0.7);
    p.glow(Math.cos(a) * r, -2 + Math.sin(a) * r * 0.35, 3 + 4 * swell(q), C[4], 0.55 * swell(q));
  });
  // embers lifting off the body
  steady(t, D, 7, o.seed + 3, (g) => g.range(0.8, 1.3), (age, life, R) => {
    const q = age / life, x = R.range(-6, 6) + Math.sin(q * 6 + R.range(0, TAU)) * 1.6, y = -R.range(0.3, 0.8) * h - q * R.range(10, 20);
    ember(p, x, y, 1 - q, R.chance(0.25) ? 2 : 1, [C[7], C[6], C[5], C[3]], R.range(0, 40) + q * 30);
  });
 
}
