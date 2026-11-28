import { fit, smooth } from "../../core/index.js";
import { REJUVENATION, rejuvRibbons, rejuvGlints } from "./_nature.js";

// The druid's Rejuvenation landing, read from the classic client's own model (spells/rejuvenation_impact_base.m2, 3 s on the target's
// base, the same sequence flags as the hand's looping precast: the model that is also the heal's lasting look, see rejuvenation-loop):
// five ribbons (crystalball, a soft ball-textured band 3.3 px wide, alpha 0.5, 35 edges a second living 0.75 s: dark green #00ac31, olive
// #465b0d, lime #9ce436, #5dc40c, deep #188000) whirling round the body's axis, each on a bone carried by parents that turn about the
// vertical (4.25 turns in 3 s, with a dwell) and about tilted axes (2 turns), so the heads trace tilted loops 0.8 to 1 yd (10 to 12 px) out at
// 2 to 23 px high and cross each other like a double helix; 20 green-white flares a second (3.3 px) and 29 pale star flashes a second round the
// chest. The paths are the model's own keys (see _nature.js).
// On purpose: the client's olive ribbon is lifted to a visible green; the star flashes are drawn as a flickering soft glow; it fades in over
// a quarter second and out over the last half so the swirl does not pop.

const D = 3.4;

export const meta = {
  name: "Rejuvenation (heal)",
  desc: "A druid's Rejuvenation landing: five green ribbons whirl round the body on tilted loops like a double helix, green flares and pale flashes glint round the chest. One-shot, 3 s.",
  tags: ["classic", "nature", "heal", "druid", "rejuvenation", "ribbons", "swirl", "character", "one-shot"],
  size: [64, 80],
  origin: [32, 68],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: its ramp (the client's greens by default); h: the body's height; scale: pixels a yard (the client's 12, a little wider here)
  options: { palette: REJUVENATION, h: 28, scale: 13, seed: 4 },
};

const env = (t) => smooth(0, 0.25, t) * (1 - smooth(2.9, 3.3, t));

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), a = env(t);
  p.glow(0, -o.h * 0.45, 16, C[3], 0.1 * a);
  rejuvRibbons(p, t, C, { px: o.scale, a, side: 1 });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), a = env(t);
  rejuvRibbons(p, t, C, { px: o.scale, a, side: 2 });
  rejuvGlints(p, t, C, { a, seed: o.seed, h: o.h });
}
