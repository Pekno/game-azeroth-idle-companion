import { fit, seg, ease, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Presence of Mind, read from the classic client's own cast model (spells/presenceofmind_cast_base.m2, at the feet, 1.5 s; the
// same model is the aura's while it lasts): no particles, three flat squares of one soft white ring (genericglow2b: a dark hole
// and a pale halo round it) lying on the floor, 1.27, 1.03 and 0.82 yd, scaled together from ×0.6 to ×3.2 in 0.47 s and back to
// ×0.6 by 1.5 s, additive, uncoloured. So a pale ring of light swells out of the caster's feet to four yards across and sinks
// back into them, three layers deep. It is what the caster's body does while the next spell comes at once: this file is the
// cast's one pulse, presence-of-mind-loop.js the same pulse repeating while the aura waits.
// On purpose: the swell is 24 px across at the most (the client's 4 yd would be wider than the party's spacing), and a thin
// dotted rim marks the ring's edge so it reads against a light floor.

const D = 1.5;

export const meta = {
  name: "Presence of Mind",
  desc: "Presence of Mind: a pale ring of light swells out of the caster's feet across the floor and sinks back, three layers deep.",
  tags: ["classic", "arcane", "buff", "presence of mind", "ring", "ground", "cooldown", "character", "one-shot"],
  size: [80, 40],
  origin: [40, 22],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: ["#14142e", "#34347a", "#7878c8", "#b4b4f0", "#dcdcff", "#ffffff"], reach: 20, k: 1, seed: 2 },
};

/** The client's swell: ×0.61 at 0, ×3.24 at 0.467 s, ×0.61 at 1.5 s, eased on both sides. */
export const swellAt = (t) => (t < 0.467 ? 0.613 + 2.63 * ease.outQuad(t / 0.467) : 3.243 - 2.63 * ease.inOutQuad(seg(t, 0.467, D)));

/** One ring-shaped glow on the floor of radius R (px) and squash SY: dark in the hole, bright at 0.4 R, gone at R. */
function halo(p, R, SY, c, k, back) {
  if (R < 1.5 || k <= 0.01) return;
  p.shade(-R, back ? -R * SY - 1 : 0, R, back ? 0 : R * SY + 1, (x, y, out) => {
    const dx = x / R, dy = y / (R * SY), d = Math.sqrt(dx * dx + dy * dy);
    if (d >= 1) return;
    // the hole, a quick rise to the bright ring at 0.42, a long fall to the edge
    const f = d < 0.42 ? ease.inQuad(d / 0.42) : 1 - ease.inOutQuad((d - 0.42) / 0.58);
    out.l = c;
    out.k = f * f * k;
  });
}

/** The pulse at time t (seconds into it), alpha `a`, in `back` (the far half) or the front: three layers of the ring. */
export function pulse(p, t, o, a, back) {
  const C = fit(o.palette, 6), R0 = o.reach / 3.243 * swellAt(t) / 0.9;
  const SY = 0.3;
  for (const [sc, k] of [[1, 0.45], [0.81, 0.4], [0.65, 0.35]]) halo(p, R0 * sc, SY, C[4], k * a * o.k, back);
  // the rim: a thin dotted ellipse where the ring is brightest, faint
  const r = R0 * 0.42 * 2.1;
  const n = Math.max(16, Math.ceil(r * TAU * 1.2));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU;
    if ((Math.sin(g) < 0) !== back) continue;
    tdot(p, Math.cos(g) * r, Math.sin(g) * r * SY, C[5], 0.5 * a * o.k);
  }
}

const alphaAt = (t) => 1 - ease.inQuad(seg(t, 1.2, D - 0.03));

export function drawBack(p, t, o) {
  pulse(p, t, o, alphaAt(t), true);
}

export function draw(p, t, o) {
  pulse(p, t, o, alphaAt(t), false);
}
