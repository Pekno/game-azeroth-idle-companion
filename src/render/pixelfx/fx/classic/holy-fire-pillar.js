import { fit, burst, seg, ease, TAU, WHITE, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { HOLY_FIRE } from "./holy-fire-hit.js";

// Holy Fire's pillar from the sky, played on the target's feet just before its flames (classic/holy-fire-hit): the client draws the
// spell as a column of flame (flamestrike's pillar, spells/flamestrike_impact_base.m2) standing on the target. Here it falls like
// thunder (the owner, 2026-11-25: « a fire pillar coming from the sky into the target, but really quickly »): the head of the column
// drops from the top of the picture to the feet in a twentieth of a second, the column stands white-gold for a tenth, wavering,
// then narrows and gutters out in a third of a second, a flash where it strikes. Origin: the feet; `h` is the column's height (px).

const D = 0.7;

export const meta = {
  name: "Holy Fire (pillar from the sky)",
  desc: "A pillar of holy fire drops from the sky onto the target in a blink, stands white-gold, then narrows and gutters out. One-shot, origin at the feet.",
  tags: ["classic", "holy fire", "priest", "holy", "fire", "pillar", "sky", "thunder", "impact", "feet", "one-shot"],
  size: [40, 124],
  origin: [20, 112],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the holy fire's ramp, dark to bright; h: the column's height (px); w: its width at the base (px)
  options: { palette: HOLY_FIRE, h: 108, w: 5, seed: 14 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), H = o.h, W = o.w;
  const drop = ease.inQuad(seg(t, 0, 0.05));
  const stand = 1 - ease.inQuad(seg(t, 0.14, 0.6));
  if (stand <= 0.01) return;
  const top = -H * drop;
  // the column: width swells toward the sky's end, ragged edges wavering, white core, gold, orange rim
  for (let y = Math.round(top); y <= 0; y++) {
    const u = -y / H, w = W * (0.55 + 0.45 * (1 - u * 0.6)) * (0.35 + 0.65 * stand);
    const wob = Math.sin(y * 0.45 + t * 60) * 0.8 + Math.sin(y * 1.1 - t * 40) * 0.5;
    const head = y - top < 6 ? 1 : 0;
    for (let x = -Math.ceil(w + 1); x <= Math.ceil(w + 1); x++) {
      const d = Math.abs(x - wob * 0.5) / w;
      if (d > 1) continue;
      const c = d < 0.28 ? WHITE : d < 0.55 ? C[6] : d < 0.8 ? C[5] : C[4];
      tdot(p, x, y, head ? WHITE : c, (d > 0.8 ? 0.8 : 1) * Math.min(1, stand * 1.8));
    }
    if (y % 6 === 0) p.light(0, y, C[5], 0.3 * stand);
  }
  p.glow(0, -H * 0.4 * drop, W * 3.2, C[4], 0.35 * stand);
  // the strike where it lands: a flash on the ground, a ring of sparks thrown out flat
  if (t >= 0.04) {
    const k = 1 - seg(t, 0.04, 0.3);
    if (k > 0) {
      p.glow(0, -3, 16 * (1.4 - k * 0.4), C[6], 0.6 * k);
      p.glow(0, -3, 7, WHITE, 0.6 * k);
    }
  }
  burst(8, o.seed + 1, (R) => {
    const t0 = 0.04 + R.range(0, 0.05), life = R.range(0.2, 0.35), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(-Math.PI, 0), d = R.range(4, 12) * (1 - (1 - q) ** 2);
    tdot(p, Math.cos(a) * d, -2 + Math.sin(a) * d * 0.6 - q * 3, q < 0.4 ? WHITE : C[5], 1 - q);
  });
}
