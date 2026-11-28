import { fit, hex, burst, seg, smooth, ease, sparkle, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The warrior's Shield Block, read from the classic client's own model (spells/shieldwall_impact_base.m2, a one-shot of one second on the
// base while the caster plays the ShieldBlock pose): a golden shell, a starburst (yellow_star_dim) on a lens 2.3 yd tall that bulges 0.9 yd
// out in front of him, tinted #f8a900 and fading from full to nothing over the second while its bones pull it in to a fifth of its size,
// back into his body; a soft yellow glow (yellow_glow) on a plane swells to 13 x its size by half a second and shrinks back.
// Here: the lens seen from the side is a golden arc bulging toward the foe, bright at its front edge, with a starburst on it; it
// snaps in at full size with a flash, then is drawn back into the caster as it fades, a big soft yellow bloom peaking at 0.5 s.
// On purpose: the lens is 28 px tall and 11 px deep as the client's, but its starburst is drawn as a few rays and a glint; the pulled-in
// sparks along it are added so the collapse is seen.

const D = 1.15;

export const GOLD = ["#2a1604", "#6a3a06", "#b06a0a", "#f8a900", "#ffcf40", "#ffe88a", "#fff6cc", "#ffffff"];

export const meta = {
  name: "Shield Block",
  desc: "A block raised: a golden shell snaps in front of the caster with a flash, then is drawn back into him as it fades, a soft yellow bloom swelling round it.",
  tags: ["classic", "warrior", "shield block", "block", "shell", "gold", "buff", "character", "one-shot"],
  size: [56, 56],
  origin: [20, 44],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); palette: gold, dark to bright
  options: { palette: GOLD, h: 28, seed: 8 },
};

/** How much of the shell is left at t: its size (1 to 0.2 over 0.8 s) and its alpha (1 to 0 over 1 s). */
const sizeAt = (t) => 1 - 0.8 * ease.inOutQuad(seg(t, 0, 0.8));
const alphaAt = (t) => 1 - ease.inQuad(seg(t, 0.08, 1.0));

/** The arc's front edge at v (-1 bottom, 1 top): x of the lens' outer face for a shell `sz` big, pulled in toward the body by `pull`. */
function face(v, sz, h, pull) {
  const H = h * 0.5 * sz;
  return { x: 6 + 9 * sz * (1 - v * v) - pull, y: -h * 0.5 + (-v * H) + (h * 0.5 - h * 0.5 * sz) * 0.55, thick: 0.9 + 3.8 * sz * (1 - v * v) };
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h * 1.05, sz = sizeAt(t), a = alphaAt(t), pull = 7 * ease.inQuad(seg(t, 0.1, 0.8));
  // the bloom: the client's glow plane swelling to 13 x by 0.5 s
  const bloom = Math.sin(Math.PI * seg(t, 0, 1.0));
  p.glow(5 - pull * 0.4, -h * 0.5, 7 + 12 * bloom, C[4], 0.28 * bloom);
  p.glow(4, -h * 0.5, 5 + 5 * bloom, C[6], 0.14 * bloom);
  // the hero frame: a flash and a star at the front of the shell
  if (t < 0.2) {
    p.glow(14, -h * 0.5, 14, C[5], 0.5 * (1 - t / 0.2));
    sparkle(p, 15, -h * 0.5, 7 * (1 - t / 0.2) + 1, C[5], WHITE, 0.9);
  }
  // the lens: columns of the arc from its front face back, bright at the face, orange behind
  const n = 46;
  for (let i = 0; i <= n; i++) {
    const v = (i / n) * 2 - 1, f = face(v, sz, h, pull), L = Math.max(1, Math.round(f.thick));
    for (let k = 0; k < L; k++) {
      const u = k / L, c = u < 0.2 ? C[6] : u < 0.5 ? C[4] : u < 0.8 ? C[3] : C[2];
      tdot(p, f.x - k, f.y, c, a * (1 - u * 0.35));
    }
    if (i % 3 === 0) p.light(f.x, f.y, C[3], 0.16 * a);
  }
  // the starburst's rays across the lens: a few thin lines from its middle toward its rim, fading with the shell
  const mid = face(0, sz, h, pull), rays = 7;
  for (let r = 0; r < rays; r++) {
    const v = (r / (rays - 1)) * 1.7 - 0.85, e = face(v, sz, h, pull), q = Math.abs(v);
    p.line(mid.x - 2 * sz, mid.y, e.x - 1, e.y, C[5], a * (0.55 - 0.3 * q));
  }
  p.glow(mid.x - 2, mid.y, 6 * sz + 2, C[6], 0.3 * a);
  // sparks pulled back in with the shell
  burst(12, o.seed, (R) => {
    const v = R.range(-0.9, 0.9), t0 = R.range(0, 0.3), age = t - t0;
    if (age < 0 || age > 0.55) return;
    const f = face(v, 1, h, 0), q = age / 0.55, x = f.x - (f.x + 1) * ease.inQuad(q) * 0.9, y = f.y + (-h * 0.45 - f.y) * ease.inQuad(q) * 0.4;
    tdot(p, x, y, q < 0.5 ? C[6] : C[4], 1 - q * q);
    tdot(p, x + 1.5, y, C[4], (1 - q) * 0.5);
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
}
