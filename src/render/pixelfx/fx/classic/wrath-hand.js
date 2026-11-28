import { fit, cycle, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { WRATH, soft, starflash } from "./_balance.js";

// Wrath gathering at the hand, for the cast bar and the throw, read from the classic client's own spells/wrath_precast_hand.m2
// (played on both hands, from the start of the cast to the release and once more when it is thrown): the missile's own ball, a
// small crackling yellow-green lightning ball in a green glow (green_glow2, lightningball_green), with three ribbons of lightning
// (lightning_green, 2 to 2.7 px) wound round it, each on a bone that circles it every 0.3 to 0.43 s while its plane tips over, so the
// ribbons braid a tumbling cage of lightning round the hand. Changes on purpose: whole turns a loop, and a rim of drifting sparks.

const D = 1;

export const meta = {
  name: "Wrath (hand)",
  desc: "Wrath gathering at the hand: a small crackling yellow-green lightning ball wrapped in three tumbling ribbons of lightning, green glow, sparks.",
  tags: ["classic", "nature", "wrath", "druid", "cast", "precast", "hand", "lightning", "loop"],
  size: [44, 44],
  origin: [22, 22],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  options: { palette: WRATH, size: 1, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, z = o.size, ph = t / D, f = Math.floor(t * 20);
  const pulse = 0.5 + 0.5 * Math.sin(ph * TAU * 3);

  p.glow(0, 0, 14 * z, C[3], 0.3 + 0.1 * pulse);
  p.glow(0, 0, 6 * z, C[5], 0.3 + 0.15 * pulse);

  // the three ribbons: a bone circles the ball (3, 2 and 4 turns a loop) while its plane tips about x (1 or 2 turns), the ribbon is
  // the path it has just left; the half that passes behind the ball is drawn first and dimmer
  const spec = [[3, 1, 0], [2, 2, 2.1], [4, 1, 4.2]];
  const draws = [];
  for (let i = 0; i < 3; i++) {
    const [wz, wx, ph0] = spec[i], N = 18, back = [], r = (7.4 - i * 0.6) * z;
    for (let k = 0; k <= N; k++) {
      const tt = ph - (k / N) * 0.24, th = tt * wz * TAU + ph0, ax = tt * wx * TAU + ph0 * 0.7;
      const x = Math.cos(th) * r, y0 = Math.sin(th) * r, y = y0 * Math.cos(ax), zz = y0 * Math.sin(ax);
      back.push([x, y * 0.9, zz, 1 - k / N]);
    }
    draws.push(back);
  }
  for (const near of [false, true])
    for (const pts of draws)
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k][3], isNear = pts[k][2] >= 0;
        if (isNear !== near) continue;
        const al = (near ? 1 : 0.65) * a ** 1.2;
        soft(p, pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], C[4], al * 0.8, 0);
        soft(p, pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], a > 0.7 ? WHITE : C[6], al);
        if (k % 4 === 0) p.light(pts[k][0], pts[k][1], C[4], 0.3 * al);
      }

  // sparks lifted off the lightning, drifting up
  cycle(t, D, 7, S + 1, (g) => g.range(0.3, 0.5), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), r = R.range(4, 7);
    tdot(p, Math.cos(a) * r, Math.sin(a) * r * 0.8 - age * 8, q < 0.3 ? WHITE : C[5], 1 - q);
  });

  // the ball
  starflash(p, 0, 0, 3.8 * z * (0.9 + 0.2 * pulse), C, 1, ph * TAU * 0.5);
  p.circle(0, 0, 0.9 * z, C[6]);
  p.px(0, 0, WHITE);
  // a lightning flicker across it now and then
  if (f % 4 === 0) p.line(-2, -1, 2, 1, WHITE, 0.8);
}
