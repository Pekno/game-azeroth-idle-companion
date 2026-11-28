import { fit, smooth } from "../../core/index.js";
import { REJUVENATION, rejuvRibbons, rejuvGlints } from "./_nature.js";

// Rejuvenation held on an ally: the same swirl as rejuvenation.js (spells/rejuvenation_impact_base.m2: the model's 3 s sequence closes on
// itself, its bones' keys end where they start), played as a loop with no fade in or out and the trails wrapping round the seam: five
// green ribbons whirling in tilted loops round the body like a double helix, green flares and pale flashes glinting round the chest.
// The client has no separate aura model for the heal over time: this is the impact's look held. A little fainter than the landing (a
// held aura must not hide the body for ten seconds): `strength` scales it.

const D = 3;

export const meta = {
  name: "Rejuvenation (held)",
  desc: "Rejuvenation held on an ally: five green ribbons whirl round the body on tilted loops like a double helix, green flares glint round the chest. Loops, 3 s.",
  tags: ["classic", "nature", "heal", "hot", "druid", "rejuvenation", "ribbons", "swirl", "character", "loop"],
  size: [64, 80],
  origin: [32, 68],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: its ramp; h: the body's height; scale: pixels a yard; strength: 0..1 how bright it is held
  options: { palette: REJUVENATION, h: 28, scale: 13, strength: 0.8, seed: 4 },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), a = o.strength;
  p.glow(0, -o.h * 0.45, 16, C[3], 0.08 * a);
  rejuvRibbons(p, t, C, { px: o.scale, a, grow: false, side: 1 });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), a = o.strength;
  rejuvRibbons(p, t, C, { px: o.scale, a, grow: false, side: 2 });
  rejuvGlints(p, t, C, { a, seed: o.seed, h: o.h, loop: true });
  void smooth;
}
