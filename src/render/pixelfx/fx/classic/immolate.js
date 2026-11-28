import { fit, burst, stream, fly, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";
import { hotFirst, firePuff, smokePuff, ember } from "../fire/_lib.js";

// Immolate's landing, read from the classic client's spells/immolate_impact_chest.m2 (a fire burst on the chest, 1.5 s):
// a shockwave (shockwave10: a ring of fine radial streaks) swells four times from the chest to ~18 px across in 0.4 s each,
// yellow → orange → red; glowing orange-red blobs (yellow_glow3a) fly out of it at 37 px/s, 10 px shrinking to 2; and flame
// licks (flamelicksmall, 3 to 7 px, red → orange → gold) are thrown out and burn off over 0.74 s.
// Here the licks rise as flames do, a few embers and a thread of smoke follow, and the ring is a little larger so it reads
// on a 28 px body.

const D = 1.6;

export const meta = {
  name: "Immolate (fire burst on the chest)",
  desc: "A fire burst on the chest: a flash, four rings of radial streaks swelling to red, glowing blobs flung out, flame licks that burn off into embers and smoke.",
  tags: ["classic", "warlock", "immolate", "fire", "dot", "impact", "burst", "character", "one-shot"],
  size: [64, 84],
  origin: [32, 68],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height
  options: { palette: SCHOOL.fire, h: 28, seed: 31 },
};

const SOOT = hex("#2a1714");

/** One shockwave: a ring of fine radial streaks (the client's texture), yellow-white at its birth, orange, then red. */
function wave(p, t, t0, rMax, C, cy, a0 = 1) {
  const age = t - t0, L = 0.45;
  if (age < 0 || age > L) return;
  const q = age / L, r = 2 + ease.outQuad(q) * rMax, a = (1 - q * q) * a0;
  const n = Math.max(20, Math.ceil(r * TAU * 1.3));
  const c = q < 0.2 ? C[7] : q < 0.45 ? C[6] : q < 0.7 ? C[4] : C[3];
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, ca = Math.cos(g), sa = Math.sin(g);
    // the streaks: some run long, some short, out from the ring's rim
    const len = 1 + 1.5 * ((i * 7) % 5) / 4 + (q < 0.5 ? 1 : 0);
    tdot(p, ca * r, cy + sa * r, c, a);
    if (i % 2 === 0) tdot(p, ca * (r + len), cy + sa * (r + len), q < 0.5 ? C[5] : C[3], a * 0.8);
    if (i % 3 === 0) tdot(p, ca * (r - 1), cy + sa * (r - 1), C[2], a * 0.8);
  }
  p.glowRing(0, cy, r, 2.5, C[4], 0.3 * a);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), H = hotFirst(fit(o.palette, 9)), cy = -o.h * 0.5;
  // the flash at the instant of impact: a hot heart in an orange bloom
  if (t < 0.22) {
    const k = 1 - t / 0.22;
    p.glow(0, cy, 22, C[4], 0.7 * k);
    p.glow(0, cy, 10, C[6], 0.7 * k);
    if (t < 0.08) {
      const u = 1 - t / 0.08;
      p.circle(0, cy, 2.2 * u + 1, WHITE);
      p.circle(0, cy, 3.6 * u + 1, C[6], 0.7);
    }
  }
  wave(p, t, 0.0, 10, C, cy);
  wave(p, t, 0.08, 8.5, C, cy, 0.85);
  wave(p, t, 0.16, 7.2, C, cy, 0.7);
  wave(p, t, 0.24, 6, C, cy, 0.55);
  // the glowing blobs flung out: big and hot at first, shrinking as they go
  burst(16, o.seed + 1, (R) => {
    const t0 = R.range(0, 0.3), life = R.range(0.3, 0.5), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(32, 55);
    const [x, y0] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp, u, 0, 2);
    const r = 2.3 * (1 - q) + 0.5, c = q < 0.3 ? C[6] : q < 0.65 ? C[5] : C[3];
    p.circle(x, cy + y0, r, c, 1 - q * q);
    p.glow(x, cy + y0, 5, C[4], 0.45 * (1 - q));
  });
  // flame licks thrown out of the chest, rising and burning off: red → orange → gold on their way
  burst(20, o.seed + 2, (R, i) => {
    const t0 = R.range(0, 0.6), life = R.range(0.6, 0.9), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(14, 24);
    const [x, y0] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.7, u, -55, 2.2);
    firePuff(p, x, cy + y0, 1 - q, 1.6 + 1.4 * R.next(), R.next(), H, 0.1);
  });
  // embers off it and a thread of smoke
  burst(9, o.seed + 3, (R) => {
    const t0 = R.range(0.1, 0.5), life = R.range(0.5, 0.9), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(-Math.PI * 0.9, -Math.PI * 0.1), sp = R.range(22, 46);
    const [x, y0] = fly(R.range(-3, 3), 0, Math.cos(a) * sp, Math.sin(a) * sp, u, -20, 2.4);
    ember(p, x, cy + y0, 1 - q, 1, [C[7], C[6], C[4], C[2]], R.range(0, 40) + q * 30);
  });
  stream(t, 0.25, 0.7, 10, o.seed + 4, (g) => g.range(0.45, 0.65), (age, life, R) => {
    const q = age / life;
    smokePuff(p, R.range(-5, 5) + Math.sin(q * 5 + R.range(0, TAU)) * 1.5, cy - 4 - q * R.range(10, 18), 1 - q, R.range(1.8, 2.6), mix(SOOT, C[2], 0.3), false, 0.5);
  });
 
}
