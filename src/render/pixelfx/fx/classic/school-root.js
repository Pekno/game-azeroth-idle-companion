import { fit, cycle, TAU } from "../../core/index.js";
import { SCHOOL, tdot, floorRing } from "./_lib.js";

// A foe held by a root of a school the client has no state model for (a shadow root: Soul Drain, Spirit Shock, Shared Bonds; also the
// fire and arcane ones), as long as it lasts. The client's own state for these is a tint and a few motes; here, in the school's colours
// by `palette` (shadow by default): a ground shackle, two flat rings of the school's light at the feet joined by short chain links, wisps
// of the school's mist drawn down to the floor and pinned there, and a dull pool of light. At the target's feet. Loops.

const D = 1.6;

export const meta = {
  name: "School root (held)",
  desc: "A foe held by a school's root: two flat rings and short links on the ground at its feet, wisps drawn into it, in the school's colours (shadow by default). At the feet. Loops.",
  tags: ["classic", "root", "shackle", "shadow", "ground", "aura", "loop"],
  size: [64, 36],
  origin: [32, 26],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  // size: scale (a bigger foe's feet), palette: the school's ramp, dark to bright (shadow by default)
  options: { palette: SCHOOL.shadow, size: 1, seed: 18 },
};

const SY = 0.42, LINKS = 8;

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, ph = (t / D) * TAU;
  p.glow(0, 0, 13 * k, C[2], 0.3 + 0.05 * Math.sin(ph));
  rings(p, t, C, k, true);
  wisps(p, t, o, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size;
  rings(p, t, C, k, false);
  wisps(p, t, o, false);
}

// the shackle: an outer ring and an inner one, turning slowly in opposite ways, joined by links; a bright bead runs along the outer one
function rings(p, t, C, k, back) {
  const ph = (t / D) * TAU;
  floorRing(p, 0, 0, 10.5 * k, SY, (g) => (Math.sin(g * 4 + ph) > 0.7 ? C[6] : C[5]), back ? 0.55 : 0.95, back);
  floorRing(p, 0, 0, 6.5 * k, SY, C[4], back ? 0.45 : 0.8, back);
  for (let i = 0; i < LINKS; i++) {
    const g = (i / LINKS) * TAU + ph * 0.25, far = Math.sin(g) < 0;
    if (far !== back) continue;
    // a link: two beads from the inner ring to the outer
    for (const r of [7.8, 9.2]) tdot(p, Math.cos(g) * r * k, Math.sin(g) * r * k * SY, C[5], back ? 0.5 : 0.9);
  }
  if (!back) {
    const g = -ph, x = Math.cos(g) * 10.5 * k, y = Math.sin(g) * 10.5 * k * SY;
    if (Math.sin(g) >= 0) { tdot(p, x, y, C[7], 1); p.light(x, y, C[5], 0.3); }
  }
}

// wisps rising off the ring, each curling in and sinking into the floor at the feet
function wisps(p, t, o, back) {
  const C = fit(o.palette, 8), k = o.size;
  cycle(t, D, 14, o.seed, 0.9, (age, life, R) => {
    const u = age / life, g = R.range(0, TAU) + u * 1.2, rad = (11 - 6 * u) * k;
    if ((Math.sin(g) < 0) !== back) return;
    const x = Math.cos(g) * rad, y = Math.sin(g) * rad * SY - 7 * Math.sin(Math.PI * u) * k;
    const a = Math.sin(Math.PI * u) * (back ? 0.5 : 0.9);
    tdot(p, x, y, u < 0.5 ? C[6] : C[4], a);
    tdot(p, x, y - 1, C[3], a * 0.6);
  });
}
