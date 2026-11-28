import { fit, seg, smooth, ease, mix, hex, TAU, WHITE } from "../../core/index.js";
import { SPARK_GOLD, converge, starBurst, streakRing } from "./_priest-holy-buffs.js";

// Prayer of Healing going out of the priest, read from the classic client's own cast (spells/prayerofhealing_chest.m2, on the caster's
// chest, 1.07 s). Three squares of the radial-streak ring (shockwave10b, 2.8 yd across, gold #ffd119 going to #ffec83) turned thirty
// degrees from one another stand in the vertical plane in front of the chest, two of them spinning a full turn in 4 s in opposite
// directions, all three growing from half size to 1.3 times between 0 and 0.9 s (the ring's band 5 to 8 px at the start, 12 to 21 px at
// the end), in at once at 0.1 s, held to 0.6 s, gone by 0.9 s: a golden sunburst opening round the chest. With it, for the first
// 0.27 s, four emitters on the chest: a cloud of tiny specks (grad2db, 300 a second, orange to pale yellow to white) drawn in to it
// over 0.8 s, and star flashes and stars (starflashyellowa and star5a, 150 a second each, up to 1.7 px, spinning both ways) thrown
// out at 20 px/s and slowing (a drag of 0.3) over 0.8 s.
// Here: the three rings drawn flat-on a little squashed (the client's stand edge-on to a side view), a white-gold flash on the chest as
// it opens, the specks and stars the client's, the stars a little more of them so they read at 1.7 px. The party's own heal (a shower
// of light on every head) is prayer-of-healing-hit.
// On purpose: the rings turn and grow as the client's do but are brighter than its texture (a streak is 1 px here); the stars wink.

const D = 1.3;

export const meta = {
  name: "Prayer of Healing (cast)",
  desc: "Prayer of Healing at the chest: a golden sunburst of radial streaks opens and spins round it while gold specks rush in and a cloud of stars is thrown out.",
  tags: ["classic", "holy", "priest", "heal", "prayer", "party", "chest", "burst", "stars", "character", "one-shot"],
  size: [96, 96],
  origin: [48, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the sparks' ramp (#ff9c00, #feff9c, white); ring: the streak rings' ramp (#ffd119 to #ffec83); h: the body's height (px)
  options: {
    palette: SPARK_GOLD,
    ring: ["#2a1c08", "#6a4a08", "#b88a10", "#e8b410", "#ffd119", "#ffec83", "#fff7c8", "#ffffff"],
    h: 28,
    seed: 14,
  },
};

const COL = ["#ff9c00", "#feff9c", "#ffffff"];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), G = fit(o.ring, 8), cy = -o.h * 0.5, S = o.seed;

  // the flash on the chest as it opens, and the light the sunburst throws
  const open = ease.outQuad(seg(t, 0, 0.9)), ra = smooth(0.0, 0.1, t) * (1 - smooth(0.6, 0.9, t));
  p.glow(0, cy, 8 + 14 * open, G[4], 0.4 * ra);
  if (t < 0.4) {
    p.glow(0, cy, 11, C[5], 0.5 * Math.exp(-t * 9));
    p.glow(0, cy, 5, WHITE, 0.4 * Math.exp(-t * 20));
  }

  // the three rings (a soft band of light shows where they stand): half size to 1.3 times (a half width of 16.7 px), two spinning a turn in 4 s the opposite ways
  const k = 0.6 + 0.7 * seg(t, 0, 0.9), r = 16.7 * k;
  p.glowRing(0, cy, r * 0.76, r * 0.16, G[4], 0.22 * ra);
  streakRing(p, 0, cy, r, 0.86, (t / 4) * TAU, G, 0.9 * ra, 10, S);
  streakRing(p, 0, cy, r, 0.86, -(t / 4) * TAU + 0.52, G, 0.7 * ra, 9, S + 1);
  streakRing(p, 0, cy, r, 0.86, 1.05, G, 0.55 * ra, 8, S + 2);

  // the cloud of specks drawn in to the chest: 300 a second for 0.27 s, orange to pale yellow to white, 0.8 s, 20 px/s
  converge(p, t, { t0: 0, t1: 0.27, rate: 80, cx: 0, cy, R0: 11, speed: 18, life: 0.8, col: COL, seed: S + 3 });
  // the stars: four emitters of 150 a second for 0.27 s, thrown out at 20 px/s and slowing
  starBurst(p, t, { t0: 0, t1: 0.27, rate: 70, cx: 0, cy, spread: 5, speed: 20, drag: 0.3, life: 0.8, col: COL, seed: S + 4, sq: 0.9 });
  starBurst(p, t, { t0: 0.02, t1: 0.27, rate: 40, cx: 0, cy, spread: 5, speed: 20, drag: 0.3, life: 0.8, col: ["#ffba4d", "#fdffc8", "#ffffff"], seed: S + 5, big: 0.6, sq: 0.9 });
}
