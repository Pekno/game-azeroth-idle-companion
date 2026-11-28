import { fit, burst, stream, seg, ease, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { ribbon } from "./_orbits.js";

// Combustion, read from the classic client's own cast (spells/fireward_impact_chest.m2, on the caster's chest, the one-shot
// sequence of 3 s; the dump's triggered spell has no visual of its own, so nothing is kept on the body while it lasts; the
// hands are fire_precast_hand and fire_cast_hand, the fire school's own hand effect): three ribbons of flame (ribbonne1_red2, 3
// px wide, a new edge every 15 ms) wound round the chest on bones that turn 190° about one axis in 1.3 s and 359° about another
// in 0.9 to 1 s, so each head rides a tumbling circle and trails a spiral; a ring of pale flame (shockwavewater1) swelling flat
// out of the chest in a second; a puff of flame (clouds8x8, #f8f251 → #ef1b1b, 45 a second for 0.6 s) thrown out of it; a big
// soft glow on the chest (genericglow2c, white → orange → red, 10 to 15 px); and from 0.4 s a shell of flame puffs (clouds, #fcde11
// → #eb3200, 3.5 to 5 px) boiling round the body until 2.1 s.
// On purpose: the ribbons are 11 to 14 px round the chest (the client's would be wider than a body and its neighbour), and
// they turn a little quicker than the client's so a spiral reads in half a second; the whole effect ends at 2.3 s.

const D = 2.3;

export const meta = {
  name: "Combustion",
  desc: "Combustion on the caster: three ribbons of flame wind round the chest on tumbling circles, a puff of fire is thrown out, a glow swells and a shell of flames boils round the body.",
  tags: ["classic", "fire", "buff", "combustion", "ribbon", "flames", "orbit", "cooldown", "character", "one-shot"],
  size: [80, 80],
  origin: [40, 60],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  options: { palette: ["#1c0608", "#5a0e0a", "#a81c0e", "#e8421a", "#ff7a22", "#ffb83a", "#ffea7a", "#ffffff"], h: 28, seed: 5 },
};

/** How long the ribbons last: wound in at once, out through the last part. */
const alphaAt = (t) => ease.outQuad(seg(t, 0, 0.12)) * (1 - ease.inQuad(seg(t, 1.5, D - 0.03)));
/** The shell of flames: from 0.4 s to 2.1 s (the client's), eased at both ends. */
const shellAt = (t) => ease.outQuad(seg(t, 0.35, 0.7)) * (1 - ease.inQuad(seg(t, 1.6, 2.1)));

function ribbons(p, t, o, back) {
  const C = fit(o.palette, 8), h = o.h, a = alphaAt(t);
  if (a <= 0.02) return;
  for (let i = 0; i < 3; i++) ribbon(p, i, t, { r: h * (0.42 + 0.04 * i), cy: -h * 0.47, C, back, alpha: a, seed: o.seed, len: 0.62, width: 2.6 });
}

export function drawBack(p, t, o) {
  ribbons(p, t, o, true);
}

export function draw(p, t, o) {
  ribbons(p, t, o, false);
  const C = fit(o.palette, 8), h = o.h, S = o.seed, cy = -h * 0.47, a = alphaAt(t), sh = shellAt(t);
  // the glow on the chest, swelling at the start
  const gl = ease.outQuad(seg(t, 0, 0.25)) * (1 - ease.inQuad(seg(t, 1.2, D - 0.03)));
  p.glow(0, cy, h * 0.6, C[3], 0.35 * gl);
  p.glow(0, cy, h * 0.34, C[5], 0.3 * gl);
  p.glow(0, cy, h * 0.15, C[7], 0.3 * gl * (1 - seg(t, 0, 0.5) * 0.5));
  // the ring of flame swelling flat out of the chest
  const rg = seg(t, 0, 0.9);
  if (rg > 0 && rg < 1) {
    const r = 5 + h * 0.5 * ease.outCubic(rg);
    for (let i = 0, n = Math.ceil(r * 5); i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * r, cy + Math.sin(g) * r * 0.28, rg < 0.4 ? C[6] : C[4], (1 - rg) * 0.8);
    }
  }
  // the puff thrown out of the chest in the first 0.6 s, slowing
  stream(t, 0, 0.6, 28, S, 0.5, (age, life, R) => {
    const q = age / life, g = R.range(0, TAU), d = R.range(5, 12) * ease.outCubic(q), sz = 1.3 + 4 * ease.outQuad(q);
    const x = Math.cos(g) * d, y = cy + Math.sin(g) * d * 0.8;
    p.disc(x, y, sz * 0.8, q < 0.3 ? C[6] : q < 0.65 ? C[4] : C[2], (1 - q) * 0.55);
    p.light(x, y, C[4], 0.22 * (1 - q));
  });
  // the shell of flames boiling round the body
  if (sh > 0.02) {
    stream(t, 0.35, 2.1, 38, S + 3, 0.38, (age, life, R) => {
      const q = age / life, g = R.range(0, TAU), rr = R.range(0.55, 1);
      const x = Math.cos(g) * rr * h * 0.34, y = cy + Math.sin(g) * rr * h * 0.42 - q * 4;
      p.disc(x, y, 1.8 + 1.4 * q, q < 0.25 ? C[6] : q < 0.6 ? C[5] : C[3], Math.sin(q * Math.PI) * 0.5 * sh);
      p.light(x, y, C[4], 0.2 * sh * (1 - q));
    });
  }
  // a few embers rising off it as it ends
  burst(10, S + 9, (R) => {
    const t0 = R.range(0.6, 1.8), life = R.range(0.35, 0.6), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    tdot(p, R.range(-9, 9), cy + R.range(-6, 6) - q * 10, q < 0.5 ? C[6] : C[4], (1 - q) * a);
  });
}
