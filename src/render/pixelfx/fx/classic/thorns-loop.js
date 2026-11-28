import { fit, TAU } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { steady } from "./_auras.js";
import { BARK, THORN_GREEN, thornRing } from "./_wild.js";

// Thorns held on its receiver, read from the classic client's own state (spells/thorns_state_base.m2, its Hold sequence, 3.7 s): the same
// ring of barbed thorns as thorns.js, about 11 px from the body at chest height, lit green by a yellow_glow3a quad and a lensflare1a one,
// whose bone turns it a full turn in a second and whose alpha goes from 1 down to 0 by 1.7 s and back to 1 at 3 s.
// On purpose: it turns one turn in 3 s, not one in a second, since it is held for minutes and would be a blur at that speed;
// the alpha breathes between 1 and a third rather than going to nothing, so the thorns are always there to see; a few green
// motes rise now and then and a glint winks on a thorn's tip. A loop of 3 s, seamless.

const D = 3.0;

export const meta = {
  name: "Thorns (held)",
  desc: "Thorns held on the body: a slow ring of barbed thorns turns round the chest in a green glow that breathes. Loops.",
  tags: ["classic", "nature", "druid", "buff", "thorns", "aura", "character", "loop"],
  size: [64, 80],
  origin: [32, 66],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the green of the glow (dark to bright); h: the body's height
  options: { palette: THORN_GREEN, h: 28, seed: 13 },
};

/** The ring's alpha: 1 at 0 s, a third at 1.5 s, 1 at 3 s (the client's 1 to 0 to 1, softened). */
const breathe = (t) => 0.66 + 0.34 * Math.cos((t / D) * TAU);

export function drawBack(p, t, o) {
  const h = o.h, C = fit(o.palette, 8), cy = -h * 0.45, a = breathe(t);
  p.glow(0, cy, 14, C[3], 0.1 + 0.08 * a);
  thornRing(p, true, { cx: 0, cy, r: 11, turn: (t / D) * TAU, a, B: BARK, G: C });
}

export function draw(p, t, o) {
  const h = o.h, C = fit(o.palette, 8), cy = -h * 0.45, a = breathe(t);
  thornRing(p, false, { cx: 0, cy, r: 11, turn: (t / D) * TAU, a, B: BARK, G: C });
  p.glow(0, cy, 12, C[4], 0.08 + 0.1 * a);
  // a few green motes rising off the ring
  steady(t, D, 4, o.seed, 0.9, (age, life, R, i) => {
    const q = age / life, g = R.range(0, TAU), x = Math.cos(g) * 10.5, y = cy + Math.sin(g) * 3.5 - q * 9;
    const al = Math.sin(q * Math.PI) * 0.8;
    tdot(p, x, y, C[6], al);
    tdot(p, x, y + 1, C[4], al * 0.7);
    p.light(x, y, C[4], 0.3 * al);
  });
  steady(t, D, 2, o.seed + 4, 0.5, (age, life, R) => {
    const q = age / life, s = Math.sin(q * Math.PI);
    twinkle(p, R.range(-11, 11), cy + R.range(-6, 3), 1.2 * s, C, s * 0.8);
  });
}
