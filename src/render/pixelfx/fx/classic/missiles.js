import { fit, burst, fly, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, tdot, twinkle } from "./_lib.js";
import { run } from "./_areas.js";

// Arcane Missiles, read from the client's arcane_missile_lvl1-3.m2: a violet glowing knot (its mesh #3f0086 under a
// purple glow) trailing a purple ribbon, landing in magic_impact_chest's violet star flash. The client looses one each
// second; here each tick's volley is three, on purpose: the middle one flies straight, the two others bow out wide
// near the hand and close in on it to land together (the owner, 2026-11-24).

const D = 0.74;

export const meta = {
  name: "Missiles (arcane)",
  desc: "An Arcane Missiles volley: three violet bolts with ribbon tails, the middle straight, the outer two bowing out near the hand and closing in to land with it in one star burst.",
  tags: ["classic", "arcane", "missile", "arcane missiles", "mage", "bolt", "volley", "directional", "school", "one-shot"],
  size: [130, 90],
  origin: [24, 45],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // dx, dy: the target from the hand; spread: how far the outer two bow out from the middle one (px, at 50 px of flight)
  options: { palette: SCHOOL.arcane, dx: 50, dy: 0, spread: 11, seed: 2 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), r = run(o), FT = 0.12 + r.L * 0.0016, S = o.seed;
  // the outer two's reach: wider on a longer flight, never past the body's height
  const W = o.spread * Math.min(1.3, Math.max(0.75, r.L / 50));
  // a missile's sideways offset at share s of the flight: 0 at the hand, its widest a third of the way, back to 0 at the target
  const bow = (s) => 6.75 * s * (1 - s) * (1 - s);
  const paths = [
    { side: 0, lag: 0, k: 1 },
    { side: -1, lag: 0.025, k: 0.9 },
    { side: 1, lag: 0.04, k: 0.9 },
  ];

  // the hand: a violet spark as they leave
  if (t < 0.1) {
    p.glow(0, 0, 10, C[5], 0.65 * (1 - t / 0.1));
    sparkle(p, 0, 0, 3.5 * (1 - t / 0.1) + 1, C[6], C[5], 0.45);
  }
  let flying = false;
  for (const m of paths) {
    const tm = t - m.lag;
    if (tm < 0 || tm >= FT) continue;
    flying = true;
    const at = (s, off = 0) => r.at(s, m.side * W * bow(Math.max(0, s)) + off);
    const s = ease.inQuad(tm / FT) * 0.35 + (tm / FT) * 0.65, [x, y] = at(s);
    const ph = S + m.side * 2.1;
    // a ribbon of two strands twisting about the path, thinning to a point, fading as it goes
    const n = 20;
    for (let j = n; j >= 1; j--) {
      const sj = s - j * 0.024;
      if (sj < 0) continue;
      const w = 2.2 * Math.sin(Math.PI * Math.min(1, (j / n) * 1.15)) * (1 - j / n) + 0.4, tw = Math.sin(j * 0.6 - tm * 60 + ph), k = Math.pow(1 - j / n, 0.8) * m.k;
      for (const sgn of [1, -1]) {
        const [qx, qy] = at(sj, sgn * tw * w);
        tdot(p, qx, qy, j < 5 ? C[6] : j < 11 ? C[5] : j < 16 ? C[4] : C[3], k * (sgn * tw > 0 ? 1 : 0.7));
        if (j < 12) tdot(p, qx, qy + 1, C[3], k * 0.5);
      }
      if (j % 4 === 0) {
        const [cx, cy] = at(sj);
        p.glow(cx, cy, 4, C[4], 0.14 * k);
      }
    }
    // the head: a dark violet rim, a lit knot, a white heart
    p.circle(x, y, 2.4, C[2]);
    p.circle(x, y, 1.8, C[4]);
    p.circle(x, y, 1, C[5]);
    p.px(x, y, WHITE);
    p.glow(x, y, 9, C[3], 0.4 * m.k);
    p.glow(x, y, 4, C[4], 0.3 * m.k);
    // a glint shed behind
    const sj = s - 0.14, a = Math.sin((S * 3 + m.side * 5) % 6.28);
    if (sj > 0) twinkle(p, ...at(sj, a * 2.5), 1, C, 0.6 * m.k);
  }
  const land = FT + paths[paths.length - 1].lag;
  if (flying && t < land) return;
  // the pop on the target as the last one lands: a white flash, a star, a ring, sparks and a drift of motes
  const u = t - land, X = r.dx, Y = r.dy;
  if (u < 0) return;
  p.glow(X, Y, 20, C[4], 0.75 * Math.exp(-u * 11));
  if (u < 0.07) {
    p.circle(X, Y, 4 * (1 - u / 0.07) + 1, C[4]);
    p.circle(X, Y, 2.4 * (1 - u / 0.07) + 0.5, C[6]);
  }
  if (u < 0.22) sparkle(p, X, Y, 7.5 * (1 - u / 0.22) + 1, C[5], C[4], 0.5);
  const ru = seg(u, 0, 0.22);
  if (ru > 0 && ru < 1) p.ring(X, Y, 2 + ease.outCubic(ru) * 9, 1, ru < 0.4 ? C[7] : C[5], (1 - ru) * 0.9);
  burst(11, o.seed + 1, (R) => {
    const life = R.range(0.15, 0.32);
    if (u > life) return;
    const a = R.range(0, TAU), sp = R.range(45, 95), ca = Math.cos(a), sa = Math.sin(a), q = u / life;
    const d0 = 2 + sp * u * (1 - 0.4 * q);
    p.line(X + ca * d0, Y + sa * d0, X + ca * (d0 - 2.5), Y + sa * (d0 - 2.5), (c) => (c < 0.3 ? C[6] : C[5]), 1 - q * q);
    p.light(X + ca * d0, Y + sa * d0, C[5], 0.3 * (1 - q));
  });
  burst(5, o.seed + 2, (R) => {
    const life = R.range(0.3, 0.45);
    if (u > life) return;
    const [x, y] = fly(X + R.range(-3, 3), Y + R.range(-3, 3), R.range(-6, 6), -R.range(10, 22), u, -8, 2);
    tdot(p, x, y, C[6], Math.sin((u / life) * Math.PI * 0.9));
  });
}
