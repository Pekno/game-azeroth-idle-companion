import { fit, burst, seg, smooth, ease, WHITE } from "../../core/index.js";
import { twinkle } from "./_lib.js";
import { riseMote } from "./_auras.js";
import { paw } from "./_wild.js";

// Mark of the Wild landing on its receiver (and Nature's Grasp's cast, the same model), read from the classic client's own impact
// (spells/markofwild_impact_head.m2, played at the head, 0.67 s): a mesh and nothing else, two flat quads on top of each other,
// each the client's cat paw print (agility_128: four toes round a pad, white on black) added over the scene, one tinted red-orange
// (#df3400), the other gold (#ffc900). Its bones scale them: the print starts about 0.7 yd (8 px) wide, a yard over the head,
// and swells to twice that in the first third of a second, the red one bigger so it rims the gold.
// On purpose: it is held a little longer than the client's 0.67 s (1.3 s) so the print is read and not just felt: it pops with a
// white flash, swells, floats up a little and fades out as it goes, shedding gold glints onto the head; the red rim is a ring of its
// own light behind the gold print rather than a second print, which at 9 px would just smear it.

// The owner, 2026-11-25: quicker, and green (the client's red-orange and gold are now a green ramp): the print is played 1.85 times as fast as the first version.
const D = 1.3, DUR = 0.7, SPEED = D / DUR;

export const meta = {
  name: "Mark of the Wild",
  desc: "Mark of the Wild: a glowing green paw print pops up over the head, swells, drifts up and fades quickly, shedding light-green glints.",
  tags: ["classic", "nature", "druid", "buff", "paw", "mark of the wild", "nature's grasp", "aura", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 86],
  duration: DUR,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the print's ramp, dark to bright (green: the model's red-orange and gold, recoloured); h: the body's height; size: the print's scale
  options: { palette: ["#03200a", "#0a4a14", "#168a24", "#2ec83c", "#58e44a", "#a8f870", "#d8ffb0", "#ffffff"], h: 28, size: 1, seed: 11 },
};

/** The print's scale over time (1 is the client's 8 px wide): pops in 0.15 s, swells to 1.9 by 0.5 s, settles. */
function scaleAt(t) {
  if (t < 0.12) return 0.55 + 0.6 * ease.outCubic(seg(t, 0, 0.12));
  if (t < 0.5) return 1.15 + 0.75 * ease.outQuad(seg(t, 0.12, 0.5));
  return 1.9 + 0.25 * seg(t, 0.5, D);
}

export function draw(p, time, o) {
  const t = time * SPEED;
  const C = fit(o.palette, 8), h = o.h, S = o.size ?? 1, seed = o.seed;
  const lift = ease.outQuad(seg(t, 0, D)) * 4;
  const cx = 0, cy = -h - 10 - lift;
  const s = scaleAt(t) * 0.95 * S;
  const a = smooth(0, 0.07, t) * (1 - smooth(0.78, D, t));
  // the red-orange print behind (the model's second quad, bigger), a ring of its own light round the gold one
  if (a > 0.02) {
    p.glow(cx, cy, 11 * s, C[3], 0.3 * a);
    paw(p, cx, cy, s * 1.3, [C[0], C[1], C[1], C[2], C[3], C[3], C[3], C[4]], a * 0.4);
    paw(p, cx, cy, s * 0.96, C, a);
  }
  // the white flash that lands it
  if (t < 0.22) {
    const k = Math.exp(-t * 15);
    p.glow(cx, cy, 11, WHITE, 0.55 * k);
    twinkle(p, cx, cy, 3 * (1 - t / 0.22) + 1, C, k);
  }
  // gold glints shed from the print, falling slowly onto the head and fading
  burst(9, seed, (R, i) => {
    const t0 = 0.12 + i * 0.06 + R.range(0, 0.05), life = R.range(0.45, 0.6), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const x = cx + R.range(-6, 6) * S, y = cy + 3 + q * (h * 0.42 + R.range(0, 5)) * (0.4 + 0.6 * q);
    riseMote(p, x, y, C, Math.sin(q * Math.PI) * 0.9, false);
  });
  burst(3, seed + 5, (R) => {
    const t0 = 0.45 + R.range(0, 0.35), life = R.range(0.22, 0.32), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    twinkle(p, cx + R.range(-9, 9) * S, cy + R.range(-6, 6) * S, 1 + 0.8 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
  });
}
