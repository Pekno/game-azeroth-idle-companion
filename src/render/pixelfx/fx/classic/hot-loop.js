import { fit, smooth, TAU } from "../../core/index.js";
import { SCHOOL, twinkle } from "./_lib.js";
import { leaflet, riseMote, steady } from "./_auras.js";

const D = 2.4;

export const meta = {
  name: "Heal over time, lasting",
  desc: "A heal over time held on an ally: motes (or leaflets, kind 'leaf') drift up round the body in a lazy wave, a glow breathes on the chest, a glint winks over the head. Loops.",
  tags: ["classic", "heal", "hot", "renew", "rejuvenation", "regrowth", "character", "loop"],
  size: [56, 80],
  origin: [28, 66],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  // amount: the share of the motes drawn (a totem's Healing Stream asks fewer)
  options: { palette: SCHOOL.holy, h: 28, kind: "mote", amount: 1, seed: 3 },
};

// the drifting things: each born low on the body, rising in a slow wave to over the head, more slowly than the one-shot's
function drift(p, t, o, C, back) {
  const h = o.h, leaf = o.kind === "leaf";
  steady(t, D, Math.max(1, Math.round((leaf ? 5 : 8) * o.amount)), o.seed, (g) => g.range(1.6, 2.1), (age, life, R, i) => {
    const q = age / life, ph = R.range(0, TAU), x0 = (((i * 0.618 + R.range(0, 0.2)) % 1) - 0.5) * 16, x = x0 + Math.sin(q * 3.2 + ph) * 2.6;
    const y = -2 - (1 - (1 - q) ** 1.5) * R.range(0.75, 1.05) * (h + 2);
    if (R.chance(0.4) !== back) return;
    const a = smooth(0, 0.14, q) * (1 - smooth(0.62, 1, q)) * (back ? 0.6 : 1);
    if (leaf) leaflet(p, x, y, -0.9 + Math.sin(q * 4 + ph) * 0.8, R.chance(0.35) ? 7 : 6, C, a, q * 4 + ph);
    else riseMote(p, x, y, C, a, R.chance(0.2));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), ph = (t / D) * TAU;
  p.glow(0, -1, 14, C[4], 0.18 + 0.04 * Math.sin(ph * 2));
  drift(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ph = (t / D) * TAU;
  // the glow on the chest, breathing slowly
  p.glow(0, -h * 0.5, 15, C[5], 0.2 + 0.07 * Math.sin(ph * 2));
  p.glow(0, -h * 0.5, 9, C[6], 0.06 + 0.04 * Math.sin(ph * 2 + 0.6));
  drift(p, t, o, C, false);
  // a glint winking over the head now and then
  steady(t, D, 2, o.seed + 4, 0.55, (age, life, R, i) => {
    const q = age / life, s = Math.sin(q * Math.PI);
    twinkle(p, (i ? 1 : -1) * R.range(1, 4), -h - R.range(3, 6), 1.6 * s, C, s * 0.8);
  });
}
