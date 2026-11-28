import { fit, mix, hex, TAU, ease } from "../../core/index.js";
import { tdot, puff } from "./_lib.js";
import { FORM, tongue } from "./_priest-shadow.js";
import { steady } from "./_auras.js";

// Shadowform held on the priest, read from the classic client's own model (spells/shadow_precast_med_base.m2, on the caster's base, the
// feet: Stand, one second, looping): a ring of blue-violet flame licks round the feet (flamelicksmallblue, a flipbook, additive, 50 a
// second, born across a disc 8 px in radius, climbing at 7 px/s with an upward pull, 1 s each, shrinking from 17 px to 3, faint, 0.39
// alpha at most): dark green at their root (#006807) turning indigo (#180056, then #220077); fifty sparks a second (flare, 3 px, climbing
// 13 px/s: green then indigo); and, a few at a time, big whorls of blue and violet smoke (smoke02a and its flip, #2f8bd2 then #2d1fb3 then
// purple #400696, additive, 5 to 10 px, three seconds each) drifting along the ground. The spell also puts a dark violet tint
// (#270042) and a 0.65 opacity on the caster's body: those are the body's, not this loop's (the game draws them with the body).
// On purpose: the client's flames are dark and faint (indigo at 0.39 alpha, nearly invisible on a dark ground), so the ramp is
// brightened into blue-violet, the flames are solid teardrops, the dark green birth is kept as a tint at the root; the smoke
// whorls spread over the ground to 15 px (the client's go 60 px) and fade, and a pool of black-violet lies under the feet so the
// ring has something to rise from. Some of the flames and wisps are behind the body (it is a see-through body).

const D = 3;

export const meta = {
  name: "Shadowform, lasting",
  desc: "Shadowform held: blue-violet flame licks and sparks rising round the feet from a pool of shadow, whorls of blue-violet smoke spreading over the ground. Loops.",
  tags: ["classic", "shadow", "priest", "shadowform", "form", "aura", "feet", "flames", "character", "loop"],
  size: [64, 72],
  origin: [32, 56],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the flames' and the smoke's blue-violets, dark to bright; birth: the green the flames are born in (#006807 brightened); h: the body's height; reach: the flames' climb (px)
  options: { palette: FORM, birth: "#0a9a3a", h: 28, reach: 17, seed: 14 },
};

/** Where the loop's one-offs draw: the flames and the wisps, half of them behind the body, half before. */
function layer(p, t, o, back) {
  const C = fit(o.palette, 8), S = o.seed, H = o.reach, BIRTH = hex(o.birth);

  // the flame licks: born on a disc of 8 px round the feet (squashed to the ground), climbing and shrinking, root green, then blue, then violet
  steady(t, D, 28, S, (g) => g.range(0.9, 1.1), (age, life, R, i) => {
    if ((i % 2 === 0) !== back) return;
    const q = age / life, ang = R.range(0, TAU), rad = Math.sqrt(R.range(0.05, 1)) * 8;
    const x = Math.cos(ang) * rad + Math.sin(q * 6 + i) * 0.7, y0 = Math.sin(ang) * rad * 0.32;
    const rise = H * (0.45 * q + 0.55 * q * q) * R.range(0.8, 1.15);
    // the flipbook flame swells then dies to a point
    const w = (0.7 + 1.7 * Math.sin(Math.min(1, q * 1.2) * Math.PI) ** 0.8) * (1 - q * 0.3);
    const ht = 3 + 8 * Math.sin(Math.min(1, q * 1.15) * Math.PI) ** 0.6;
    const a = Math.min(1, (1 - q) * 2.4) * Math.min(1, q * 7 + 0.3) * (back ? 0.75 : 0.9);
    const rootQ = q < 0.2 ? 1 - q / 0.2 : 0;
    tongue(p, x, y0 - rise, w, ht, Math.sin(i * 2.3) * 1.2 * q, q * 0.5, a, rootQ > 0 ? [C[0], C[1], mix(C[2], BIRTH, rootQ * 0.45), mix(C[3], BIRTH, rootQ * 0.35), mix(C[4], BIRTH, rootQ * 0.25), C[5], C[6], C[7]] : C);
    if (q < 0.6 && !back) p.light(x, y0 - rise - ht * 0.3, C[4], 0.12 * a);
  });

  // the sparks: small bright blue-violet points climbing off the ring, 13 px/s
  steady(t, D, 22, S + 5, (g) => g.range(0.9, 1.2), (age, life, R, i) => {
    if ((i % 3 === 0) !== back) return;
    const q = age / life, ang = R.range(0, TAU), rad = R.range(0, 6);
    const x = Math.cos(ang) * rad + Math.sin(q * 5 + i) * 0.8, y = Math.sin(ang) * rad * 0.32 - 2 - q * R.range(11, 17);
    const s = Math.sin(q * Math.PI);
    tdot(p, x, y, q < 0.35 ? C[6] : C[5], s);
    tdot(p, x, y + 1, C[5], s * 0.8);
    if (q < 0.7) tdot(p, x, y + 2, C[4], s * 0.5);
    p.light(x, y, C[5], 0.22 * s);
  });
}

/** A translucent ellipse lying on the ground (never a dither): alpha a at the heart, thinning to nothing at the rim. */
function pool(p, rx, ry, c, a) {
  for (let y = Math.floor(-ry); y <= Math.ceil(ry); y++)
    for (let x = Math.floor(-rx); x <= Math.ceil(rx); x++) {
      const d = Math.hypot((x + 0.5) / rx, (y + 0.5) / ry);
      if (d < 1) p.blend(x, y, c, a * Math.min(1, (1 - d) * 3));
    }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  // the pool of shadow on the ground, deep violet with a darker heart, breathing
  const b = 0.5 + 0.5 * Math.sin((t / D) * TAU * 2);
  pool(p, 12.5 + b * 0.8, 4, C[1], 0.55);
  pool(p, 8.5, 2.7, C[0], 0.7);
  p.glow(0, -1, 12, C[3], 0.1 + 0.05 * b);
  layer(p, t, o, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  layer(p, t, o, false);

  // the smoke whorls: blue-violet, born at the feet, spreading over the ground and fading, with a dark rim and a pale top (the client's smoke02a is a whorl)
  steady(t, D, 3, S + 40, 3, (age, life, R, i) => {
    const q = age / life, dir = R.chance(0.5) ? -1 : 1;
    const x = dir * ease.outQuad(q) * R.range(9, 15), y = -1 - q * R.range(3, 6) + Math.sin(q * 5 + i) * 0.5;
    const r = 2.6 + 3.2 * q, a = Math.sin(Math.min(1, q * 1.15) * Math.PI) * 0.42;
    const c = q < 0.4 ? mix(hex("#2f8bd2"), hex("#2d1fb3"), q / 0.4) : mix(hex("#2d1fb3"), hex("#550587"), (q - 0.4) / 0.6);
    puff(p, x, y, r, c, mix(c, C[6], 0.35), a);
    p.light(x, y, C[4], 0.1 * a);
  });
}
