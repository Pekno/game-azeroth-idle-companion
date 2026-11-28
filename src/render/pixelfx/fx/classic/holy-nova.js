import { fit, stream, burst, seg, ease, fly, TAU, WHITE, hex, mix } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";
import { floorGlow, dotEllipse } from "./_areas.js";

// Holy Nova going off round the caster, read from the classic client's own model (spells/holynova_impact_base.m2, at the caster's feet,
// 0.77 s): a yellow (#ffd800) additive dome, a half sphere 6.2 yd across (75 px) standing on the ground, that grows from nothing to its
// full size in 0.77 s (a bone scales it from 0 to 1) and is gone as the sequence ends; and a spray of gold glow-stars (glowstar, a
// four-pointed star with a hot heart, 7 px thinning to 0.3 over a second, spinning 4 rad/s) thrown out flat over the ground at 20 px/s
// (up to 65 % slower or faster), pale yellow turning gold.
// The blow's chest hit on each body is holy_impactdd_high_chest, which is holy-shield.js with its bed of sparkles off (`bed: 0`).
// On purpose: the dome is 34 px across at its rim (the screen squeezes the distances between bodies; the director's nova reach), drawn
// as a thin translucent shell: a bright lip on the ground, a rim of light round its silhouette and two rings of latitude, with the
// near half in front of the bodies and the far half behind; it fades as it reaches full size instead of being cut.
// Changed on purpose (the owner, 2026-11-25): the dome is a true half sphere as tall as it is wide (`h` 1, like classic/arcane-explosion's
// shell: a round arch, not a flattened one), and the spray of glow-stars and specks is a quarter of what it was (fewer sparkles).

const D = 1.5;
const SY = 0.36;

export const meta = {
  name: "Holy Nova (a gold dome and stars)",
  desc: "Holy Nova round the caster: a gold half-dome of light swells out of the ground to the pack and fades, and gold glow-stars spray out flat over the ground. One-shot.",
  tags: ["classic", "holy", "priest", "holy nova", "nova", "area", "dome", "ring", "stars", "one-shot"],
  size: [136, 80],
  origin: [68, 56],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // reach: the dome's radius at its full size (px); h: its height over the ground, as a share of the reach
  options: { palette: SCHOOL.holy, reach: 34, h: 1, seed: 15 },
};

/** The dome's radius at t: out fast, easing to its full size at 0.77 s (the client's scale 0 to 1). */
const growAt = (t) => ease.outCubic(seg(t, 0, 0.77));
/** The dome's light: in at once, full to a third, gone by the end of the sequence. */
const lightAt = (t) => ease.outQuad(seg(t, 0, 0.08)) * (1 - ease.inQuad(seg(t, 0.3, 0.95)));

/** The dome's shell: its silhouette, two latitude rings and the lip, the far half (back) or the near one. */
function dome(p, t, o, back) {
  const C = fit(o.palette, 8), g = growAt(t), k = lightAt(t);
  if (k <= 0.01 || g <= 0.02) return;
  const R = o.reach * g, H = R * o.h;
  // the silhouette: the arch over the ground (it is always the near-and-far seen from the side: draw it with the back layer's share)
  const n = Math.ceil(R * 3);
  for (let i = 0; i <= n; i++) {
    const th = (i / n) * Math.PI, x = Math.cos(th) * R, y = -Math.sin(th) * H;
    if (back) continue;
    const edge = 1 - Math.abs(i / n - 0.5) * 0.4;
    tdot(p, x, y, mix(C[5], WHITE, 0.3), k * 0.75 * edge);
    tdot(p, x, y + 1, C[4], k * 0.3);
    if (i % 4 === 0) p.light(x, y, C[4], 0.2 * k);
  }
  // the shell seen from the side: a translucent film of light, faint over the middle of the dome and strong towards its edge
  if (!back)
    p.shade(-R - 2, -H - 2, R + 2, 2, (x, y, out) => {
      if (y > 0.5) return;
      const d = Math.hypot(x / R, y / H);
      if (d >= 1.02) return;
      const edge = d < 0.55 ? 0 : (d - 0.55) / 0.45;
      out.l = d > 0.93 ? C[5] : C[4];
      out.k = k * (0.05 + 0.4 * edge * edge);
      // a thin lit sheen over the left-top, as if lit from above
      if (d > 0.85 && x < 0 && y < -H * 0.35) out.k *= 1.4;
    });
  // the lip on the ground: a thick bright band (two pixels)
  dotEllipse(p, 0, 0, R, R * SY, mix(C[6], WHITE, 0.4), k, back);
  dotEllipse(p, 0, 0, R - 1, (R - 1) * SY, C[5], k * 0.8, back);
  dotEllipse(p, 0, 0, R - 2, (R - 2) * SY, C[4], k * 0.5, back);
  // the dome's body: a soft pool of light inside it, brightest at the lip
  if (!back) {
    p.glow(0, -H * 0.35, R * 0.8, C[4], 0.2 * k * (1 - g * 0.4));
    floorGlow(p, 0, 0, R * 1.05, R * SY * 1.2, C[4], 0.5 * k);
  }
}

export function drawBack(p, t, o) {
  dome(p, t, o, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  dome(p, t, o, false);

  // the flash at the caster's feet as it goes off
  if (t < 0.25) {
    const k = 1 - t / 0.25;
    p.glow(0, -4, 20 - 8 * k, C[6], 0.6 * k);
    p.glow(0, -3, 8, WHITE, 0.5 * k);
  }

  // the glow-stars thrown out flat over the ground: born in the first 0.4 s, 20 px/s (x 0.35 to 1.65), 7 px thinning to 0.3 over a second
  stream(t, 0.02, 0.42, 28, S, 1.0, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), sp = 20 * R.range(0.35, 1.65) * (o.reach / 34) * 1.5, rr = R.range(0, 3);
    const [dx] = fly(0, 0, sp, 0, age, 0, 0.7), x = Math.cos(a0) * (dx + rr), y = Math.sin(a0) * (dx + rr) * SY * 1.1 - 2 - 7 * q * q;
    const size = Math.max(0.6, 3.1 * (1 - q) ** 0.8), al = (q < 0.15 ? 0.4 + 4 * q : 1 - (q - 0.15) / 0.85) * (a0 > Math.PI && a0 < TAU ? 0.75 : 1);
    const c = q < 0.2 ? C[6] : q < 0.55 ? C[5] : C[4], spin = age * 4 + R.range(0, TAU);
    // a small four-pointed star, turning
    const L = Math.max(1, Math.round(size));
    for (let k = 0; k < 4; k++) {
      const an = spin + (k * Math.PI) / 2;
      for (let d = 1; d <= L; d++) tdot(p, x + Math.cos(an) * d, y + Math.sin(an) * d * 0.8, d === L ? C[4] : c, al * (1 - d / (L + 1.5)));
    }
    tdot(p, x, y, WHITE, al);
    if (q < 0.6) p.light(x, y, C[4], 0.3 * al);
  });

  // a few gold specks riding up off the dome as it opens
  burst(5, S + 3, (R) => {
    const t0 = R.range(0.05, 0.6), life = R.range(0.5, 0.9), age = t - t0;
    if (age < 0 || age > life) return;
    const q = age / life, a0 = R.range(0, Math.PI) + Math.PI, rr = o.reach * growAt(t0) * R.range(0.4, 1);
    const x = Math.cos(a0) * rr, y = Math.sin(a0) * rr * o.h * 0.6 - age * R.range(6, 14);
    tdot(p, x, y, q < 0.4 ? WHITE : C[5], 1 - q * q);
    p.light(x, y, C[4], 0.2 * (1 - q));
  });
}
