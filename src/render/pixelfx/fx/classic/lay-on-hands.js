import { fit, ease, seg, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { HOLY_HAND, ribbons } from "./_holy.js";

// Lay on Hands landing, read from the classic client's own impact (spells/layonhands_low_chest.m2, played at the chest of the healed, 2.2 s):
// a mesh and three ribbons, no particles. The mesh: a big soft gold glow (yellow_glow3a, 17 px across, pulsing from 1.15 to 0.95 and back
// every half second, at 0.7 strength from 0.1 to 0.6 s, held to 1.6 s, gone by 2.0 s) with a faint ring-glow (genericglow2c, 0.125) behind
// it, and two nested low-poly balls tumbling 480 degrees every 1.3 s (additive, flat 50 % grey): a cream one (#fffad7, 2.4 px) inside a
// gold-orange one (#ffbe6a, 5 px), fading in by 0.5 s, held to 1.6 s, out by 2.1 s. The ribbons are the hands' own three gold trails
// (holy-hand) on the same bones spun round the chest on a reach 2.2 times wider (5 to 6.5 px), fading in from 0.2 to 1.0 s, held to 1.47 s,
// out by 2.0 s.
// On purpose: the balls are drawn as shaded balls (lit top left, with a rim) so they read as light orbs and not flat discs; the ribbons
// orbit a little wider still (7 to 11 px, kept off the feet) and a few glints wink on the glow as it holds, so the heal reads at the body's size.

const D = 2.2;

export const meta = {
  name: "Lay on Hands",
  desc: "Lay on Hands: a soft gold glow swells on the chest round two nested orbs of light, three gold ribbons whirling round them, then it all fades.",
  tags: ["classic", "holy", "heal", "paladin", "chest", "orb", "ribbons", "character", "one-shot"],
  size: [64, 80],
  origin: [32, 62],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: HOLY_HAND, h: 28, seed: 7 },
};

/** A track of [t, v] keys, linear. */
function keys(t, k) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (t - k[i - 1][0])) / (k[i][0] - k[i - 1][0]);
  return k[k.length - 1][1];
}
const GLOW = [[0, 0], [0.1, 0], [0.6, 0.7], [1.6, 0.7], [2.0, 0], [2.2, 0]];
const ORB = [[0, 0], [0.5, 1], [1.6, 1], [2.1, 0], [2.2, 0]];
const RIB = [[0, 0], [0.2, 0], [1.0, 1], [1.47, 1], [2.0, 0], [2.2, 0]];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -o.h * 0.47, S = o.seed;
  const CREAM = hex("#fffad7"), ORANGE = hex("#ffbe6a");
  const g = keys(t, GLOW), orb = keys(t, ORB), rib = keys(t, RIB);
  // the client's pulse: 1.15 to 0.95 and back in 0.53 s
  const pulse = 1.05 + 0.1 * Math.cos((t / 0.533) * TAU);

  // the big glow and the faint ring glow behind it
  if (g > 0.01) {
    p.glow(0, cy, 14 * pulse, C[4], 0.42 * g);
    p.disc(0, cy, 8.5 * pulse, C[4], 0.26 * g);
    p.disc(0, cy, 5.5 * pulse, C[5], 0.22 * g);
    p.glow(0, cy, 8, WHITE, 0.2 * g);
  }
  // the far halves of the ribbons, behind the orbs
  ribbons(p, t, C, { px: 12 * 1.7, k: 2.17, a: rib, side: 1, cy });

  // the two orbs: a gold-orange ball round a cream one, tumbling (a rim that turns), lit from the top left
  if (orb > 0.01) {
    const spin = (t / 1.333) * TAU * 1.33;
    const ball = (r, c, hi, a) => {
      p.disc(0, cy, r, c, 0.5 * a);
      p.circle(0, cy, r - 0.6, mix(c, hi, 0.2), a * 0.55);
      // the rim: a turning facet or two
      for (let i = 0; i < 3; i++) {
        const q = spin + (i * TAU) / 3, x = Math.cos(q) * r * 0.65, y = Math.sin(q * 0.8) * r * 0.55;
        tdot(p, x, cy + y, mix(hi, WHITE, 0.3), a * 0.7);
      }
      tdot(p, -r * 0.4, cy - r * 0.45, hi, a);
    };
    ball(5 * pulse, ORANGE, C[6], orb);
    ball(2.4 * pulse, CREAM, WHITE, orb);
    p.glow(0, cy, 6, C[5], 0.4 * orb);
    p.px(0, cy, WHITE);
  }
  // the near halves of the ribbons, in front
  ribbons(p, t, C, { px: 12 * 1.7, k: 2.17, a: rib, side: 2, cy });

  // a few glints winking on the glow while it holds
  for (let i = 0; i < 7; i++) {
    const t0 = 0.55 + i * 0.19, life = 0.3, q = (t - t0) / life;
    if (q < 0 || q > 1) continue;
    const a0 = i * 2.4, r = 5 + (i % 3) * 2.2;
    twinkle(p, Math.cos(a0) * r, cy + Math.sin(a0) * r * 0.9, 0.8 + Math.sin(q * Math.PI) * 1.1, C, Math.sin(q * Math.PI) * g);
  }
  // the white hero frame as the glow comes up
  if (t < 0.3) p.glow(0, cy, 10, WHITE, 0.3 * ease.outQuad(seg(t, 0.1, 0.25)) * (1 - seg(t, 0.25, 0.3)));
}
