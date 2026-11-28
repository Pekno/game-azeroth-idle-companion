import { fit, burst, stream, seg, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { ribbon } from "./_orbits.js";

// Cold Snap, read from the classic client's own cast (spells/frostward_impact_chest.m2, on the caster's chest, the one-shot
// sequence of 3 s, with ice_precast_uber_head over the head and ice_precast_uber_hand at both hands: the frost school's own hand
// effect): the twin of Combustion's fire. Three ribbons (ribbonne1_blue, 3 px wide) wound round the chest on bones that turn 190°
// about one axis in 1.3 s and 359° about another in 0.9 to 1 s, so each head rides a tumbling circle and trails a spiral; a pale
// blue ring (shockwavewater1, #5e88f2 → white) swelling flat out of the chest in a second; a puff (clouds8x8, white → violet →
// #1d94ef, 45 a second for 0.6 s) thrown out of it and stopped short by drag; a big cyan glow on the chest (genericglow2c, white
// → #1996ed → #19dff1, 10 to 15 px); and from 0.33 s to 2.1 s snowflakes (snowflake2, #3986e5 → #6fbfed, 0.7 to 1.4 px) laid at
// 61 a second along a yard-long line through the body, hanging and twinkling. Over the head a few large snowflakes fall slowly
// (ice_precast_uber_head). Nothing is kept on the body while it lasts: the spell only resets the frost spells' cooldowns.
// On purpose: the ribbons are 11 to 14 px round the chest, a touch quicker than the client's, and the flakes are drawn as crosses
// of a pixel or two so they read: the client's are under a pixel.

const D = 2.3;

export const meta = {
  name: "Cold Snap",
  desc: "Cold Snap on the caster: three ribbons of ice wind round the chest on tumbling circles, a pale ring and a puff of frost spread out and snowflakes hang round the body.",
  tags: ["classic", "frost", "buff", "cold snap", "ribbon", "snowflakes", "orbit", "cooldown", "character", "one-shot"],
  size: [80, 80],
  origin: [40, 60],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  options: { palette: ["#0a1030", "#142a78", "#1f50c8", "#3986e5", "#6fbfed", "#a8e4ff", "#e0f6ff", "#ffffff"], h: 28, seed: 6 },
};

const alphaAt = (t) => ease.outQuad(seg(t, 0, 0.12)) * (1 - ease.inQuad(seg(t, 1.5, D - 0.03)));
const flakesAt = (t) => ease.outQuad(seg(t, 0.3, 0.6)) * (1 - ease.inQuad(seg(t, 1.6, 2.1)));

function ribbons(p, t, o, back) {
  const C = fit(o.palette, 8), h = o.h, a = alphaAt(t);
  if (a <= 0.02) return;
  for (let i = 0; i < 3; i++) ribbon(p, i, t, { r: h * (0.42 + 0.04 * i), cy: -h * 0.47, C, back, alpha: a, seed: o.seed, len: 0.62, width: 2.6 });
}

/** A snowflake: a cross with a white heart, arm 1 or 2, `a` alpha. */
function flake(p, x, y, arm, C, a) {
  if (a <= 0.03) return;
  tdot(p, x, y, WHITE, a);
  for (let k = 1; k <= arm; k++) {
    const c = k === arm ? C[5] : C[6];
    tdot(p, x - k, y, c, a * 0.9);
    tdot(p, x + k, y, c, a * 0.9);
    tdot(p, x, y - k, c, a * 0.9);
    tdot(p, x, y + k, c, a * 0.9);
  }
  p.light(x, y, C[4], 0.25 * a);
}

export function drawBack(p, t, o) {
  ribbons(p, t, o, true);
}

export function draw(p, t, o) {
  ribbons(p, t, o, false);
  const C = fit(o.palette, 8), h = o.h, S = o.seed, cy = -h * 0.47, fl = flakesAt(t);
  // the cyan glow on the chest
  const gl = ease.outQuad(seg(t, 0, 0.25)) * (1 - ease.inQuad(seg(t, 1.2, D - 0.03)));
  p.glow(0, cy, h * 0.6, C[3], 0.4 * gl);
  p.glow(0, cy, h * 0.34, C[5], 0.4 * gl);
  p.glow(0, cy, h * 0.15, C[7], 0.35 * gl * (1 - seg(t, 0, 0.5) * 0.5));
  // the pale ring swelling flat out of the chest
  const rg = seg(t, 0, 0.9);
  if (rg > 0 && rg < 1) {
    const r = 5 + h * 0.5 * ease.outCubic(rg);
    for (let i = 0, n = Math.ceil(r * 5); i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * r, cy + Math.sin(g) * r * 0.28, rg < 0.4 ? C[6] : C[4], (1 - rg) * 0.8);
    }
  }
  // the puff of frost thrown out, stopped short
  stream(t, 0, 0.6, 28, S, 0.5, (age, life, R) => {
    const q = age / life, g = R.range(0, TAU), d = R.range(5, 12) * ease.outCubic(q), sz = 1.2 + 3 * ease.outQuad(q);
    const x = Math.cos(g) * d, y = cy + Math.sin(g) * d * 0.8;
    p.disc(x, y, sz, q < 0.3 ? C[7] : q < 0.65 ? C[5] : C[3], (1 - q) * 0.5);
    p.light(x, y, C[4], 0.2 * (1 - q));
  });
  // the snowflakes laid along the body, hanging and twinkling, drifting down a little
  if (fl > 0.02) {
    stream(t, 0.3, 2.1, 40, S + 2, 0.8, (age, life, R) => {
      const q = age / life, x = R.range(-h * 0.36, h * 0.36), y = cy + R.range(-h * 0.5, h * 0.5) + q * 5;
      const tw = 0.55 + 0.45 * Math.sin(t * 14 + age * 20 + R.range(0, 6));
      flake(p, x, y, R.chance(0.3) ? 2 : 1, C, Math.sin(q * Math.PI) * tw * fl);
    });
  }
  // the large flakes falling from over the head
  burst(5, S + 5, (R) => {
    const t0 = R.range(0, 0.7), life = R.range(1.1, 1.5), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    flake(p, R.range(-8, 8) + Math.sin(q * 5 + t0 * 3) * 2, -h - 3 + q * (h * 0.5), 2, C, Math.sin(q * Math.PI) * 0.9);
  });
}
