import { fit, cycle, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { leaflet } from "./_auras.js";
import { NATURE_HAND, handRibbons } from "./_nature.js";

// The druid's nature spell gathering at the hand, read from the classic client's own model (spells/nature_precast_low_hand.m2, played on
// both hands for the whole cast: Healing Touch, Regrowth, Rejuvenation, Rebirth, Innervate, Swiftmend, Wrath's kin, Mark of the Wild,
// Thorns and the shapeshifts all start with it): three green ribbons (#3cff00, #51ff1b, #3cff00, a soft ring-textured band 1 to 1.3 px
// wide, 50 edges a second living 0.4, 0.6 and 0.5 s) whirling round the hand on three planes, each on a bone that spins once round a tilted
// axis in 0.57, 0.70 and 0.80 s on a parent that wobbles (the very bones of the paladin's holy precast, so the paths are read from
// _holy.js), a second long, looping; and 11 brown-gold leaves a second (leafbrown, white turning lime #d7f91d, 0.3 to 0.9 px) hanging
// in the air round the hand for 0.8 s each.
// On purpose: the client's orbit is 2.3 px wide, a blob at this size, so it is drawn three times wider (7 px); the two longest wobbles
// are fitted to the 1 s loop (as in the holy hand); the leaves, under a pixel in the client, are drawn as little 3 px leaflets.

const D = 1.0;

export const meta = {
  name: "Nature cast (hand)",
  desc: "A nature spell gathering at the hand: three green ribbons whirl round it on three planes, lime leaflets hang in the air, a soft green light pulses. Loops.",
  tags: ["classic", "cast", "precast", "hand", "charge", "nature", "druid", "ribbons", "leaves", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // reach: how much wider than the client's the ribbons orbit (1 = the 7 px of the game's hand)
  options: { palette: NATURE_HAND, reach: 1, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  const pulse = 0.5 + 0.5 * Math.sin((t / D) * TAU * 2);

  // the pool of green light round the hand (green_glow3)
  p.glow(0, 0, 11, C[3], 0.1 + 0.04 * pulse);
  p.glow(0, 0, 4, C[6], 0.1 + 0.06 * pulse);

  // the three ribbons, a touch wider than the holy ones so the loops open and the leaves show
  handRibbons(p, t, C, { px: 40 * o.reach, k: 1, width: 0.7 });

  // leaves hanging in the air round the hand, each turning where it floats, in the client's lime-gold (#d7f91d)
  const LEAF = [C[1], C[2], hex("#a8c814"), hex("#d7f91d"), hex("#e8fa60"), C[6], C[6], WHITE];
  cycle(t, D, 6, S + 2, (g) => g.range(0.7, 0.9), (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), r = R.range(5, 10), x = Math.cos(a0) * r, y = Math.sin(a0) * r * 0.8 - age * 2;
    const a = Math.min(1, q * 5) * (1 - q * q);
    leaflet(p, x, y, a0 + 0.9 + q * 1.5, 5, LEAF, a, a0 + q * 5);
  });

  // the knot at the hand
  tdot(p, 0, 0, WHITE, 0.9);
  tdot(p, -1, 0, C[5], 0.5 + 0.3 * pulse);
  tdot(p, 1, 0, C[5], 0.5 + 0.3 * pulse);
  tdot(p, 0, -1, C[5], 0.5 + 0.3 * pulse);
  tdot(p, 0, 1, C[5], 0.5 + 0.3 * pulse);
}
