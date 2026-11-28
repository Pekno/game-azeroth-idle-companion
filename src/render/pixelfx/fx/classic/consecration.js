import { fit, stream, burst, smooth, seg, ease, hash, TAU, WHITE, mix, hex, clamp } from "../../core/index.js";
import { SCHOOL, tdot, twinkle, floorRing } from "./_lib.js";
import { floorGlow, hazeEllipse } from "./_areas.js";

// Consecration's ground, read from the classic client's own area model (spells/consecration_impact_base.m2, 12 s, at the area's
// base; the spell lasts 8 s): a big disc lying on the ground in lavagroundholy, a black disc with a web of glowing gold cracks and
// a feathered rim (additive, so the black is nothing and the cracks and the rim are all that shows), its texture's weight pulsing
// 1 -> 0.4 -> 1 every 2 s for the eight seconds, in at 0.5 s and out at 7.5 to 8.5 s; a deep red glow quad under it (red_glow3)
// that swells x2.7 in the first second; and one emitter of golden dust (dust1_a, #ffff82 -> #ffb72c -> #c97a00, 200 a second,
// 10 px wide) thrown out flat over the ground from the middle at 100 px/s, slowing, so a gold mist rolls out across the whole area
// all the time it lasts. The cast's gold gathering at the feet is consecration-cast, the holy hits of the damage ticks are the
// holy impact.
// Here the cracks are a Voronoi web seen on the floor, pulsing as the client's texture does, the mist is a few dozen soft puffs
// rolling out of the middle over a haze, and (on purpose, none in the client) the ground bursts open in a ring in its first
// third of a second and a few gold glints twinkle over it.

const D = 8.5;
/** The floor's squash. */
const SY = 0.36;

export const meta = {
  name: "Consecration (holy ground)",
  desc: "Consecration's ground, 8 s: a web of golden cracks pulses on the dark floor while a gold mist rolls out from the middle and glints twinkle; it bursts open, then fades.",
  tags: ["classic", "holy", "paladin", "consecration", "area", "ground", "dot", "aura", "mist", "one-shot"],
  size: [176, 88],
  origin: [88, 44],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // w: the area's width in px (what the spell reaches); palette: the holy gold
  options: { palette: SCHOOL.holy, w: 72, seed: 31 },
};

/** The client's texture weight: in at 0.5 s, 1 -> 0.4 -> 1 every 2 s, out from 7.5 to 8.5 s. */
const PULSE = [[0, 0], [0.5, 1], [1.5, 0.4], [2.5, 1], [3.5, 0.4], [4.5, 1], [5.5, 0.4], [6.5, 1], [7.5, 0.4], [8.5, 0]];
function at(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++)
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1], [t1, b] = keys[i];
      return a + ((b - a) * (t - t0)) / (t1 - t0);
    }
  return keys[keys.length - 1][1];
}

/** The web of cracks: the gap between the nearest and the second nearest cell centre, in cells (0 on a crack). */
function crack(x, y, seed) {
  const cx = Math.floor(x), cy = Math.floor(y);
  let f1 = 1e9, f2 = 1e9;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const h = hash(cx + i, cy + j, seed);
      const px = cx + i + 0.12 + 0.76 * ((h & 1023) / 1023), py = cy + j + 0.12 + 0.76 * (((h >>> 10) & 1023) / 1023);
      const d = Math.hypot(x - px, y - py);
      if (d < f1) [f1, f2] = [d, f1];
      else if (d < f2) f2 = d;
    }
  return f2 - f1;
}

/** A soft flat puff on the floor: an ellipse (rx, ry) of a color at alpha a, thinning to its rim. */
function flat(p, x, y, rx, ry, c, a) {
  if (a <= 0.01) return;
  p.each(x - rx, y - ry, x + rx, y + ry, (lx, ly) => {
    const d = Math.hypot((lx - x) / rx, (ly - y) / ry);
    if (d < 1) p.blend(lx, ly, c, a * (1 - d * d));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), R = o.w / 2, S = R / 36;
  const wg = at(PULSE, t);
  const grow = 0.55 + 0.45 * ease.outCubic(seg(t, 0, 0.3));
  const rx = R * grow, ry = rx * SY;
  const out = 1 - smooth(7.5, 8.5, t);

  // the red-gold glow under the ground: it swells over the first second and settles back (the client's bone scales it x2.7 then x0.84)
  const gs = t < 1.1 ? 1 + 1.73 * ease.outQuad(t / 1.1) : 2.73 - (1.89 * seg(t, 1.1, 6)), gk = clamp(gs / 2.73, 0, 1);
  floorGlow(p, 0, 0, R * (0.55 + 0.55 * gk), R * (0.55 + 0.55 * gk) * SY * 1.3, mix(C[3], hex("#c8501a"), 0.5), 0.4 * Math.min(1, t / 0.3) * out);

  if (wg > 0.01) {
    // the dark floor the cracks lie in, feathered at its rim
    p.each(-rx * 1.1, -ry * 1.1, rx * 1.1, ry * 1.1, (lx, ly) => {
      const d = Math.hypot(lx / rx, ly / ry);
      if (d >= 1.08) return;
      p.blend(lx, ly, hex("#140a02"), 0.45 * wg * (1 - smooth(0.7, 1.08, d)));
    });
    // the web of gold cracks, pulsing with the weight, hotter toward the middle
    const cs = Math.max(6, R / 3.4);
    p.each(-rx, -ry, rx, ry, (lx, ly) => {
      const d = Math.hypot(lx / rx, ly / ry);
      if (d >= 1) return;
      const g = crack(lx / cs + 40, ly / (cs * 0.55) + 40, o.seed + 1);
      const line = 1 - smooth(0.03, 0.2, g);
      if (line <= 0.02) return;
      const edge = 1 - smooth(0.62, 1, d), heat = wg * (0.55 + 0.45 * edge) * (0.85 + 0.15 * Math.sin(t * 5 + lx * 0.3 + ly));
      const c = heat > 0.85 ? C[6] : heat > 0.62 ? C[5] : heat > 0.4 ? C[4] : C[3];
      p.blend(lx, ly, c, Math.min(1, line * (0.45 + heat * 0.7)) * out);
      if (line > 0.5) p.light(lx, ly, C[4], 0.12 * heat * out);
    });
    // the feathered rim of the texture, a faint gold ring
    const n = Math.ceil(rx * TAU * 1.2);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      if (Math.sin(g * 9 + o.seed) > -0.2) tdot(p, Math.cos(g) * rx, Math.sin(g) * ry, C[3], 0.22 * wg * out);
    }
  }
  // a pool of gold light on the floor, breathing with the pulse
  floorGlow(p, 0, 0, rx * 1.05, ry * 1.3, C[4], 0.3 * wg * out);

  // the gold mist: a haze over the whole ground, and the dust puffs thrown out flat from the middle (100 px/s of the client's,
  // slowing, drag 0.8), each yellow then orange then brown as it thins
  hazeEllipse(p, 0, -ry * 0.1, rx * 1.05, ry * 1.5, mix(C[3], C[4], 0.5), 0.22 * Math.min(1, wg * 1.3) * out);
  stream(t, 0.07, 8.2, 60, o.seed + 2, 1.2, (age, life, Rn) => {
    const q = age / life, th = Rn.range(0, TAU), v = 125 * (R / 96) * Rn.range(0.7, 1.3), k = 0.8;
    const d = Rn.range(0, 3) * S + (v / k) * (1 - Math.exp(-k * age));
    const x = Math.cos(th) * d, y = Math.sin(th) * d * SY, rr = (2.6 + 2 * Math.sin(q * Math.PI)) * Math.max(0.8, S);
    const c = q < 0.5 ? mix(hex("#ffff82"), hex("#ffb72c"), q * 2) : mix(hex("#ffb72c"), hex("#c97a00"), (q - 0.5) * 2);
    const a = 0.4 * (1 - q * q) * Math.min(1, age / 0.1) * out;
    flat(p, x, y, rr, rr * SY * 1.4, c, a);
    p.light(x, y, C[4], 0.07 * (1 - q) * out);
  });

  // the burst: the ground cracks open in a ring flung out to the rim
  const rg = seg(t, 0, 0.32);
  if (rg > 0 && rg < 1) {
    floorRing(p, 0, 0, rx * ease.outCubic(rg), SY, (g) => (Math.sin(g * 4) > 0 ? WHITE : C[6]), (1 - rg) * 0.95, true);
    floorRing(p, 0, 0, rx * ease.outCubic(rg), SY, (g) => (Math.sin(g * 4) > 0 ? WHITE : C[6]), (1 - rg) * 0.95, false);
    p.glow(0, 0, rx * 0.8, C[5], 0.5 * (1 - rg));
  }

  // glints twinkling over the cracks
  stream(t, 0.3, 7.8, 5, o.seed + 3, 0.55, (age, life, Rn) => {
    const q = age / life, u = Math.sqrt(Rn.next()) * 0.92, th = Rn.range(0, TAU);
    twinkle(p, Math.cos(th) * u * rx, Math.sin(th) * u * ry - 1, 1 + Math.round(Math.sin(q * Math.PI)), C, Math.sin(q * Math.PI) * 0.9 * out);
  });
}

// everything lies on the ground, behind the bodies
export function draw() {}
