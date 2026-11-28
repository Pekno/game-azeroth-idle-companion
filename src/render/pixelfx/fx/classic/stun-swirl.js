import { fit, cycle, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A stun held on a head, read from the classic client's own state model (spells/stunswirl_state_head.m2, the one every stun of the
// game puts on its victim): a small spiral cone of cyan light (#00c0ff, the soft dotted glow texture) hovering over the head, its
// bright eye at the middle, its arms thinning out to the rim, turning once a second (bone 0 turns 361 degrees in 1000 ms). It is
// half a yard wide in the client (6 px); here 9 px wide, three arms, with a little glitter thrown off its rim, and it breathes.
// It lifts into a shallow bowl (the eye lowest, the rim higher), seen from a little above.

const D = 1;

/** The client's cyan, dark to bright. */
export const SWIRL = ["#001a30", "#003a66", "#006aa8", "#00a0e0", "#00c0ff", "#78e0ff", "#c4f4ff", "#ffffff"];

export const meta = {
  name: "Stun swirl",
  desc: "A stun held on a head: a small spiral of cyan light hovers over it, bright at the eye, its three arms thinning to the rim, turning once a second, glitter flung off. Loops.",
  tags: ["classic", "stun", "swirl", "spiral", "debuff", "hammer of justice", "charge", "cheap shot", "kidney shot", "bash", "loop"],
  size: [48, 64],
  origin: [24, 54],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (feet at the origin); size: scale of the swirl; palette: its ramp (the client's cyan by default)
  options: { palette: SWIRL, h: 28, size: 1, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size, h = o.h, ph = (t / D) * TAU;
  const cx = 0, cy = -h - 3 + Math.sin(ph) * 0.5, R = 10 * z, tilt = 0.42;
  // the pool of light under it, breathing
  p.glow(cx, cy, R * 1.5, C[3], 0.32 + 0.06 * Math.sin(ph * 2));
  p.glow(cx, cy, R * 0.55, C[5], 0.4);

  // the arms: three, each a spiral from the eye out to the rim, winding the way it turns; brightest in, thin and dim out
  const ARMS = 3, STEPS = Math.ceil(R * 3.2);
  for (let arm = 0; arm < ARMS; arm++) {
    for (let i = 0; i <= STEPS; i++) {
      const u = i / STEPS, r = 0.5 + u * (R - 0.5);
      const g = ph + (arm * TAU) / ARMS + u * 3.4;
      // a shallow bowl: the rim sits higher than the eye; the near half (below the centre) is a touch brighter
      const x = cx + Math.cos(g) * r, y = cy + Math.sin(g) * r * tilt - u * 1.6;
      const near = Math.sin(g) > 0 ? 1 : 0.7, a = (1 - u) ** 0.8 * near;
      const c = u < 0.18 ? WHITE : u < 0.4 ? C[6] : u < 0.7 ? C[5] : C[4];
      tdot(p, x, y, c, Math.min(1, a * 1.25));
      // the arm is two pixels wide near the eye
      if (u < 0.8) tdot(p, x, y + 1, C[4], a * 0.7);
      if (i % 4 === 0) p.light(x, y, C[4], 0.2 * a);
    }
  }
  // the eye
  p.circle(cx, cy, 1.4 * z, WHITE, 0.95);
  p.glow(cx, cy, 3 * z, C[6], 0.8);

  // glitter flung off the rim now and then, drifting up and thinning
  cycle(t, D, 6, o.seed, 0.55, (age, life, R2) => {
    const q = age / life, g = R2.range(0, TAU) + ph, r = R * (0.9 + 0.5 * q);
    const x = cx + Math.cos(g) * r, y = cy + Math.sin(g) * r * tilt - age * 7;
    tdot(p, x, y, q < 0.5 ? C[6] : C[5], Math.sin(q * Math.PI));
    p.light(x, y, C[4], 0.25 * Math.sin(q * Math.PI));
  });
}
