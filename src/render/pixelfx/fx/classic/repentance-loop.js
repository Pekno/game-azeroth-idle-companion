import { fit, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Repentance held on a head (an incapacitate: the target stands still, "praying"), read from the classic client's own state model
// (spells/shadowwordbefuddle_head.m2, the one Repentance and Shadow Word: Befuddle share): three violet eight-pointed stars
// (star8b, #b400f7, 4 to 7 px, pulsing) a third of a turn apart race round the head on a ring that tumbles about its forward axis
// (a turn every 0.8 s), each trailing two long violet ribbons (0.8 to 1.65 s of path behind it, so the three trails close into
// a glowing ring). Violet, not gold: it is the client's befuddle, whatever the spell.
// On purpose: the ring is horizontal (the owner, 2026-11-25: "horizontal rather than vertical"), a halo seen a little from above, 22 px across by 7 tall, the near half passing in front of the head and the
// far half behind it; the ribbons are 1 px with a soft glow, the trail one turn long.

const D = 0.8;

/** The client's violet, dark to bright. */
export const BEFUDDLE = ["#10062a", "#2a0f5a", "#4b1a99", "#7a2ad8", "#b400f7", "#b95be4", "#e8ccff", "#ffffff"];

export const meta = {
  name: "Repentance, lasting",
  desc: "An incapacitate held on a head: three violet stars race round it on a tumbling ring, each trailing a long violet ribbon so the three close into a glowing halo. Loops.",
  tags: ["classic", "holy", "arcane", "paladin", "repentance", "incapacitate", "befuddle", "debuff", "stars", "ring", "loop"],
  size: [48, 64],
  origin: [24, 54],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (feet at the origin); size: scale of the ring; palette: the ribbons and stars (the client's violet by default)
  options: { palette: BEFUDDLE, h: 28, size: 1, seed: 8 },
};

// the three stars' positions at angle th: the ring seen from the side, rx across and ry tall
const ring = (cx, cy, rx, ry, th) => ({ x: cx + Math.cos(th) * rx, y: cy + Math.sin(th) * ry, near: Math.sin(th) > 0 });

function pass(p, t, o, back) {
  const C = fit(o.palette, 8), z = o.size, h = o.h, ph = (t / D) * TAU;
  const cx = 0, cy = -h * 0.8 - 3, rx = 11 * z, ry = 3.6 * z;
  for (let k = 0; k < 3; k++) {
    const th0 = ph + (k * TAU) / 3;
    // the two ribbons: a long one (a turn) and a shorter one, fading back along the ring; each point is drawn by the half it is on
    for (const [len, w0, off] of [[TAU * 1.0, 1, 0], [TAU * 0.62, 0.7, 0.35]]) {
      const n = Math.ceil(len * 7);
      for (let i = 1; i <= n; i++) {
        const u = i / n, q = ring(cx, cy, rx + off * u, ry + off * u, th0 - u * len);
        if (q.near === back) continue;
        const al = (1 - u) ** 1.3 * w0 * (back ? 0.65 : 1);
        const c = u < 0.1 ? C[6] : u < 0.35 ? C[5] : u < 0.65 ? C[4] : C[3];
        tdot(p, q.x, q.y, c, Math.min(1, al * 1.1));
        if (i % 3 === 0) p.light(q.x, q.y, C[4], 0.22 * al);
      }
    }
    // the star: an eight-pointed cross pulsing between small and large, a white heart, a violet glow
    const s = ring(cx, cy, rx, ry, th0);
    if (s.near === back) continue;
    const dim = back ? 0.7 : 1, pulse = 0.5 + 0.5 * Math.sin(ph * 5 + k * 2.1), arm = 2 + Math.round(pulse * 1.6 * z);
    for (let d = 1; d <= arm; d++) {
      const c = d === arm ? C[5] : C[6];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) p.dot(s.x + dx * d, s.y + dy * d, c, dim * (1 - (d - 1) / (arm + 1)));
      if (d <= 2) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) p.dot(s.x + dx * d * 0.8, s.y + dy * d * 0.8, C[5], dim * 0.7);
    }
    p.dot(s.x, s.y, WHITE, dim);
    p.glow(s.x, s.y, 5 + pulse * 2, C[4], 0.5 * dim);
    p.light(s.x, s.y, C[5], 0.4 * dim);
  }
}

export function drawBack(p, t, o) {
  pass(p, t, o, true);
}

export function draw(p, t, o) {
  pass(p, t, o, false);
  // a soft violet haze round the head
  const C = fit(o.palette, 8), h = o.h;
  p.glow(0, -h * 0.8 - 3, 13 * o.size, C[3], 0.2);
}
