import { fit, cycle, seg, ease, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { floorGlow, dotEllipse } from "./_areas.js";

// The high holy precast at the caster's feet, read from the classic client's own model (spells/holy_precast_high_base.m2, 1.07 s,
// looping while the cast bar fills; Holy Nova and Power Infusion carry it, with holy_precast_high_hand in the hands, which is holy-hand.js
// at tier "high"): a bowl-shaped ring on the ground (shockwave10c, a ring of orange-to-gold radial streaks, 1.2 yd across at the lip, a
// third of a yard high) that starts 1.75 times wide and closes in to its own size in 0.83 s, a soft glow ring (yellow_glowd) and a
// band of gold streaks (ribbonblur1bd_gold) inside it; and the light gathering into it: gold-to-white specks (grad2db, #ffc000 to
// #fff260 to white, 400 a second for 0.83 s, up to 1.7 px) pulled in from a 10 px sphere at 20 px/s, spinning stars (star5a,
// yellow-white to cyan, 11 rad/s, 27 px/s inward, a second each) and a fine gold spray lifting off the ground.
// On purpose: the ring is drawn at 26 px closing to 15 px (the client's 12 px a yard), its streaks as dotted rays so they read, the
// specks a few dozen a second; the loop is 1.0 s so it keeps time with holy-hand.js.

const D = 1.0;
/** The floor's squash. */
const SY = 0.36;

export const meta = {
  name: "Holy cast (feet)",
  desc: "A high holy spell gathering at the caster's feet: a ring of gold streaks closes in on the ground while specks and spinning stars are pulled into it and a spray lifts off. Loops.",
  tags: ["classic", "holy", "priest", "cast", "precast", "feet", "base", "ring", "gather", "holy nova", "power infusion", "loop"],
  size: [80, 56],
  origin: [40, 36],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  // palette: the holy gold; reach: the ring's starting radius (px), the client's 1.75 times its lip
  options: { palette: ["#2a1c08", "#5a3e10", "#9a6c18", "#d8a428", "#ffc000", "#fff260", "#fffbe6", "#ffffff"], reach: 26, seed: 8 },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), q = t / D, k = seg(q, 0, 0.83), u = ease.inOutQuad(k), r = o.reach * (1 - 0.42 * u);
  const a = Math.min(1, q * 8) * (q > 0.83 ? 1 - seg(q, 0.83, 1) : 1) * (0.6 + 0.4 * k);
  // the far half of the ring and its glow
  dotEllipse(p, 0, 0, r, r * SY, C[4], a * 0.7, true);
  dotEllipse(p, 0, 0, r * 0.9, r * 0.9 * SY, C[3], a * 0.5, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, q = t / D, k = seg(q, 0, 0.83), u = ease.inOutQuad(k), r = o.reach * (1 - 0.42 * u);
  const a = Math.min(1, q * 8) * (q > 0.83 ? 1 - seg(q, 0.83, 1) : 1) * (0.6 + 0.4 * k);

  // the pool of gold light on the ground, brighter as the ring closes
  floorGlow(p, 0, 0, r * 1.15, r * SY * 1.35, C[4], 0.45 * a * (0.6 + 0.6 * u));
  p.glow(0, -3, 7 + 4 * u, C[5], 0.18 * a);

  // the ring: radial streaks (a dotted lip, each streak a few pixels long and fading inward, uneven like the client's texture), near half
  const n = Math.ceil(r * TAU * 0.75);
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU + Math.sin(i * 12.9) * 0.05, sn = Math.sin(g), cs = Math.cos(g);
    if (sn < 0) continue;
    const bright = 0.3 + 0.7 * ((Math.sin(i * 7.31 + 1.7) + 1) / 2) ** 1.3, len = 1 + Math.round(bright * 3);
    for (let d = 0; d < len; d++) {
      const rr = r - d * 0.95, c = d === 0 ? (bright > 0.7 ? C[6] : C[5]) : d === 1 ? C[5] : C[4];
      tdot(p, cs * rr, sn * rr * SY - (d === 0 ? 1 : 0), c, a * bright * (1 - d / (len + 0.5)) * 1.1);
    }
  }
  // the glow ring inside (yellow_glowd, a soft ring of light) and the gold streak band
  dotEllipse(p, 0, 0, r * 0.74, r * 0.74 * SY, C[6], a * 0.4, false);
  p.glow(0, 0, r * 0.7, C[4], 0.12 * a);

  // specks pulled into the middle: 400 a second in the client, here a few dozen, gold to white, 0.4 s each, from 10 px out
  cycle(t, D, 34, S, 0.42, (age, life, R) => {
    const qq = age / life, born = (t - age) / D;
    if (((born % 1) + 1) % 1 > 0.83) return;
    const a0 = R.range(0, TAU), rr = 10 * (1 - qq) ** 1.1 + 0.4, x = Math.cos(a0) * rr, y = -3 + Math.sin(a0) * rr * 0.7;
    tdot(p, x, y, qq < 0.35 ? C[4] : qq < 0.7 ? C[5] : WHITE, Math.sin(Math.min(1, qq * 1.3) * Math.PI * 0.8) + 0.15);
    if (qq > 0.5) tdot(p, x - Math.cos(a0), y - Math.sin(a0) * 0.7, C[4], 0.5);
    p.light(x, y, C[4], 0.2);
  });

  // spinning stars pulled in (star5a, 27 px/s inward, a second each): a small cross that turns between plus and cross, white to cyan
  cycle(t, D, 5, S + 4, 0.95, (age, life, R) => {
    const qq = age / life, a0 = R.range(0, TAU), rr = 9 * (1 - qq) + 1, x = Math.cos(a0 + age * 2) * rr, y = -2 + Math.sin(a0 + age * 2) * rr * 0.7 - qq * 4;
    const al = Math.sin(qq * Math.PI), c = qq < 0.6 ? WHITE : mix(WHITE, hex("#9ff6f0"), 0.7);
    tdot(p, x, y, c, al);
    if (Math.floor(age * 11 + R.range(0, 4)) % 2) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) tdot(p, x + dx, y + dy, C[5], al * 0.55);
    else for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) tdot(p, x + dx, y + dy, C[5], al * 0.45);
    p.light(x, y, C[5], 0.3 * al);
  });

  // the spray lifting off the ground inside the ring (grad2db, 20 px/s, 0.6 s)
  cycle(t, D, 10, S + 8, 0.6, (age, life, R) => {
    const qq = age / life, a0 = R.range(0, TAU), rr = R.range(0, r * 0.7), x = Math.cos(a0) * rr, y = Math.sin(a0) * rr * SY - age * R.range(14, 26);
    tdot(p, x, y, qq < 0.5 ? C[6] : C[5], Math.sin(qq * Math.PI) * a);
    if (qq < 0.5) p.light(x, y, C[4], 0.2 * a);
  });
}
