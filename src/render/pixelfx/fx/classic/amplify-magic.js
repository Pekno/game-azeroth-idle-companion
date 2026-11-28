import { fit, burst, seg, ease, TAU, WHITE, hex, mix, rng } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { dotEllipse, floorGlow } from "./_areas.js";

// Amplify Magic landing on its receiver, read from the classic client's own impact (spells/amplifymagic_impact_base.m2, at the
// feet, 2.5 s): a mesh of rune rings and a few red sparks. Eleven flat rings of runes (aurarune_a: a thin circle with three
// sigils on it) are stacked one above the other, 0.22 yd apart and 2.5 to 3.5 yd across, all tinted red (#ff0000; one #ff6969);
// they arrive large (×2.5) and close in to their size in 0.2 s, turn round the vertical axis (a turn in 1.7 s, the ring beside
// it the other way in 5.5 s), and the stack is carried up the body, 5 yd in 2.3 s, while the lowest rings sink into the floor;
// a second ring of glyphs (aurarune_b, 1.5 yd) turns small and tight at the feet and again at the top. Beside them red
// ribbon sparks (#ff0000 → #ff9c9c → #ffc89c) fly flat out of the body (speed 2 to 3 yd/s, 1 s). The runes are tinted red: it
// is the warning colour of a buff that makes the magic hit harder (the dampening one is violet, dampen-magic.js).
// On purpose: the stack is 6 rings, 2.7 px apart, 13 px across, and rises only a body and an eighth: the client's 5 yd would leave
// the scene and its 3.5 yd rings are wider than the party's spacing.

const D = 1.9;
const RINGS = 6;

export const meta = {
  name: "Amplify Magic",
  desc: "Amplify Magic on its receiver: a stack of red rune rings slams down round the body, turns, and is carried up past the head as it fades, red sparks flying out.",
  tags: ["classic", "arcane", "buff", "amplify magic", "runes", "rings", "aura", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: ["#2a0006", "#6a0010", "#b40a14", "#ff2020", "#ff6464", "#ff9c9c", "#ffc89c", "#ffffff"], h: 28, seed: 4 },
};

/** The ring's alpha over the effect: in at once, out in the last part. */
const alphaAt = (t) => ease.outQuad(seg(t, 0, 0.1)) * (1 - ease.inQuad(seg(t, 1.2, D - 0.04)));
/** How far the stack has been carried up (px): it lies at the feet through the arrival, then rises. */
const riseAt = (t, h) => h * 1.15 * ease.inOutQuad(seg(t, 0.2, D - 0.1));
/** The ring's radius (px): large at the arrival, closing in to its own in 0.2 s. */
const radiusAt = (t, h, i) => (h * 0.46 + (i % 3) * 0.5) * (1 + 1.5 * (1 - ease.outCubic(seg(t, 0, 0.2))));

/** One ring of runes at height y: a thin dotted ellipse with three sigils (bright ticks) turning round it. */
function rune(p, t, C, r, y, spin, a, back) {
  const sy = 0.3;
  dotEllipse(p, 0, y, r, r * sy, C[3], a * 0.8, back);
  dotEllipse(p, 0, y, Math.max(0.6, r - 1), Math.max(0.3, (r - 1) * sy), C[2], a * 0.4, back);
  // the sigils: three short bright arcs 120° apart, turning
  for (let s = 0; s < 3; s++) {
    for (let k = -2; k <= 2; k++) {
      const g = spin + (s / 3) * TAU + k * 0.09, far = Math.sin(g) < 0;
      if (far !== back) continue;
      const rr = r + (Math.abs(k) === 2 ? 0 : 0.8);
      tdot(p, Math.cos(g) * rr, y + Math.sin(g) * rr * sy, Math.abs(k) < 2 ? C[6] : C[5], a);
    }
  }
}

function rings(p, t, o, back) {
  const C = fit(o.palette, 8), h = o.h, a = alphaAt(t);
  if (a <= 0.02) return;
  const rise = riseAt(t, h);
  for (let i = 0; i < RINGS; i++) {
    // the lowest rings sink into the floor as the stack leaves it, the others ride it up
    const y = -2 - i * 2.7 - rise * (0.55 + 0.09 * i);
    const hide = y > -1 ? 0 : 1;
    if (!hide) continue;
    const spin = t * (i % 2 ? -3.7 : 3.7) + i * 1.1;
    const edge = Math.min(1, (RINGS - i) / 2.5);
    rune(p, t, C, radiusAt(t, h, i), y, spin, a * (0.45 + 0.55 * edge), back);
  }
}

export function drawBack(p, t, o) {
  rings(p, t, o, true);
}

export function draw(p, t, o) {
  rings(p, t, o, false);
  const C = fit(o.palette, 8), h = o.h, S = o.seed, a = alphaAt(t);
  if (a <= 0.02) return;
  const rise = riseAt(t, h);
  // the slam: a red flash at the feet as the rings close in, a pool of red light while they turn
  const sl = seg(t, 0, 0.3);
  if (sl < 1) p.glow(0, -3, 16 * (1 - sl * 0.4), C[4], 0.55 * (1 - sl));
  floorGlow(p, 0, -1, h * 0.7, h * 0.2, C[3], 0.35 * a);
  // the leading ring's light travels up the body with the stack
  const top = -2 - rise * 0.55;
  p.glowLine(-8, top, 8, top, 3, C[4], 0.3 * a);
  p.glow(0, top, 9, C[3], 0.3 * a);
  // red sparks flying flat out of the body, then drifting up
  burst(16, S, (R) => {
    const t0 = R.range(0.1, 0.9), life = R.range(0.5, 0.9), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const g = R.range(0, TAU), d = R.range(5, 17) * ease.outCubic(q);
    const x = Math.cos(g) * d, y = -R.range(3, h * 0.7) - Math.sin(g) * d * 0.25 - q * 5;
    tdot(p, x, y, q < 0.4 ? C[6] : q < 0.75 ? C[5] : C[3], (1 - q) * a);
    p.light(x, y, C[3], 0.2 * (1 - q));
  });
}
