import { fit, burst, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A school's ward landing on its caster (Fire Ward, Frost Ward), read from the classic client's own impact (spells/fireward_impact_chest.m2
// and frostward_impact_chest.m2, the same model in two colours, on the chest, 3 s): three ribbons (ribbonne1_red2, a yellow heart in
// an orange and red glow; ribbonne1_blue for the frost one) trail off bones that whirl round the chest, each turning a full circle
// in about a second while its orbit tips over (190° in 1.3 to 1.5 s) and the whole spins on the vertical (503° in 4 s); a soft
// glow on the chest for 2 s (genericglow2c, 10 to 15 px, white to orange to red, or white to blue to cyan); soft rings swelling off
// it (shockwavewater1, to 12 px in a second, 0.3 alpha); a burst of puffs flung out and stopped by drag in the first 0.6 s
// (clouds8x8, 33 px/s) and, from 0.4 s to 2.1 s, a shell of small puffs on the body (clouds8x8, 3 to 5 px); the frost one adds a
// fine flurry of flakes along a line (snowflake2). In the client's colours: yellow #ffec19 to #ed401e to #e32f2f for the fire,
// #5e88f2 to #3cadee to white, with a little violet (#511bdb), for the frost. The hands' cast (fire_cast_hand, ice_precast_med_hand)
// is the director's cast-hand. Nothing stays while the absorb holds: the client plays this once, on the cast.
// On purpose: the ribbons are a little shorter-lived than the client's (they are gone by 2.9 s, so the effect ends empty).

const D = 3;

export const WARD_FIRE = ["#260606", "#6a0e0c", "#b3180f", "#e32f2f", "#ed401e", "#f88d19", "#ffec19", "#fffcd0"];
export const WARD_FROST = ["#080e34", "#16227a", "#2f34d4", "#3986e5", "#3cadee", "#78c4f2", "#c8ecff", "#ffffff"];

export const meta = {
  name: "School ward (landing)",
  desc: "A school ward landing on its caster: three ribbons whirl round the chest in the school's colours, a soft glow and a burst of puffs; the frost one adds flakes. One-shot.",
  tags: ["classic", "ward", "absorb", "shield", "fire", "frost", "mage", "buff", "character", "one-shot"],
  size: [72, 80],
  origin: [36, 62],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (px); snow: 1 adds the flurry of flakes (the frost ward's)
  options: { palette: WARD_FIRE, h: 28, snow: 0, seed: 7 },
};

/** Where a ribbon's head is at time t: ribbon i orbits the chest on a tilting, spinning circle. [x, y, depth], depth > 0 faces us. */
function head(t, i, h) {
  const r = h * (0.36 + 0.03 * i), turn = TAU / (0.87 + 0.07 * i), tip = ((190 * Math.PI) / 180 / (1.3 + 0.1 * i)) * t, spin = ((503 * Math.PI) / 180 / 4) * t;
  const th = turn * t + (i * TAU) / 3;
  const X = r * Math.cos(th), Z = r * Math.sin(th);
  // tip the orbit over about the horizontal axis, then spin it about the vertical one
  const Y = -Math.sin(tip + i * 1.1) * Z * 0.9, Z1 = Math.cos(tip + i * 1.1) * Z;
  const x = X * Math.cos(spin) + Z1 * Math.sin(spin), z = -X * Math.sin(spin) + Z1 * Math.cos(spin);
  return [x, -h * 0.47 + Y, z];
}

function ribbons(p, t, o, C, back) {
  const h = o.h, life = 0.34, n = 16;
  // each ribbon fades in over 0.2 to 0.3 s and goes by 2.9 s
  const env = smooth(0, 0.25, t) * (1 - smooth(2.3, 2.9, t));
  if (env <= 0.01) return;
  for (let i = 0; i < 3; i++) {
    let prev = null;
    for (let s = 0; s <= n; s++) {
      const ts = t - (s / n) * life;
      if (ts < 0) break;
      const [x, y, z] = head(ts, i, h);
      if (prev && z > 0 !== back) {
        const u = s / n, k = (1 - u) ** 1.2 * env, w = 0.8 + 2 * (1 - u);
        const c = u < 0.12 ? C[7] : u < 0.3 ? C[6] : u < 0.55 ? C[5] : u < 0.8 ? C[4] : C[3];
        p.glowLine(prev[0], prev[1], x, y, w + 1, C[4], 0.35 * k * (back ? 0.6 : 1));
        // a ribbon is a few pixels wide at its head, a hot heart inside a coloured edge
        const m = Math.max(1, Math.ceil(Math.hypot(x - prev[0], y - prev[1])));
        for (let j = 0; j < m; j++) {
          const f = j / m, px = prev[0] + (x - prev[0]) * f, py = prev[1] + (y - prev[1]) * f;
          if (w > 1.8) {
            tdot(p, px, py - 1, C[4], 0.5 * k);
            tdot(p, px, py + 1, C[4], 0.5 * k);
          }
          tdot(p, px, py, c, 0.9 * k * (back ? 0.7 : 1));
        }
      }
      prev = [x, y];
    }
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, chest = -h * 0.47;
  const env = smooth(0, 0.3, t) * (1 - smooth(1.6, 2.1, t));
  p.glow(0, chest, h * 0.55, C[3], 0.22 * env);
  ribbons(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, chest = -h * 0.47, S = o.seed;
  // the glow on the chest: swells in 0.3 s, holds, fades out by 2.1 s (genericglow2c: white to orange to red)
  const env = smooth(0, 0.3, t) * (1 - smooth(1.5, 2.1, t));
  p.glow(0, chest, h * 0.5, C[4], 0.3 * env);
  p.glow(0, chest, h * 0.28, C[6], 0.18 * env);
  // the soft rings swelling off the chest, one every tenth of a second to 1.9 s, each to 12 px in a second
  for (let k = 0; k < 18; k++) {
    const t0 = k * 0.1, u = (t - t0) / 1;
    if (u <= 0 || u >= 1) continue;
    const r = 3.9 + 8.5 * ease.outQuad(u), a = 0.3 * (1 - u) ** 1.3 * (1 - smooth(1.4, 1.9, t0));
    p.glowRing(0, chest, r, 2.5, C[5], a * 0.9);
  }
  // the burst flung out of the chest and stopped by drag in the first 0.6 s
  burst(26, S, (R, i) => {
    const t0 = (i / 26) * 0.6, lf = R.range(0.55, 0.8), u = (t - t0) / lf;
    if (u <= 0 || u >= 1) return;
    const a = R.range(0, TAU), d = 3 + 11 * (1 - (1 - ease.outCubic(Math.min(1, u * 2.2))) ** 2) * R.range(0.75, 1.05);
    const x = Math.cos(a) * d, y = chest + Math.sin(a) * d * 0.9, al = (1 - u) ** 1.4;
    const c = u < 0.25 ? C[7] : u < 0.55 ? C[6] : u < 0.8 ? C[5] : C[3];
    p.glow(x, y, 1.6 + 1.6 * u, C[4], 0.4 * al);
    tdot(p, x, y, c, Math.min(1, al * 1.6));
  });
  // the shell of small puffs on the body, from 0.4 s to 2.1 s: yellow to red, each lasting a third of a second
  burst(46, S + 1, (R, i) => {
    const t0 = 0.4 + (i / 46) * 1.7, lf = R.range(0.3, 0.45), u = (t - t0) / lf;
    if (u <= 0 || u >= 1) return;
    const a = R.range(0, TAU), rr = Math.sqrt(R.next()), x = Math.cos(a) * h * 0.27 * rr * 1.1, y = chest + Math.sin(a) * h * 0.37 * rr, r = 1.2 + 1.6 * Math.sin(u * Math.PI);
    const al = Math.sin(u * Math.PI) ** 0.9;
    p.glow(x, y, r + 1.2, u < 0.5 ? C[5] : C[4], 0.45 * al);
    tdot(p, x, y, u < 0.35 ? C[6] : u < 0.7 ? C[5] : C[3], Math.min(1, al * 1.3));
  });
  ribbons(p, t, o, C, false);
  // the frost ward's flurry: fine flakes winking along the ribbons' orbits (snowflake2, 61 a second for 1.8 s)
  if (o.snow) {
    burst(30, S + 2, (R, i) => {
      const t0 = 0.33 + (i / 30) * 1.75, lf = R.range(0.5, 0.8), u = (t - t0) / lf;
      if (u <= 0 || u >= 1) return;
      const [hx, hy] = head(t0, i % 3, h), a = Math.sin(u * Math.PI);
      const x = hx + R.range(-3, 3), y = hy + R.range(-3, 3) - u * 3;
      tdot(p, x, y, u < 0.5 ? C[7] : C[6], a * 0.9);
      if (R.chance(0.35)) {
        tdot(p, x - 1, y, C[6], a * 0.6);
        tdot(p, x + 1, y, C[6], a * 0.6);
        tdot(p, x, y - 1, C[6], a * 0.6);
        tdot(p, x, y + 1, C[6], a * 0.6);
      }
    });
  }
  // the flash as it lands
  if (t < 0.2) p.glow(0, chest, h * 0.6, WHITE, 0.3 * (1 - seg(t, 0, 0.2)));
}
