import { seg, ease, clamp, burst, fly, hex, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A rogue's Kick, the owner's rework (2026-11-25, second round: the drawn leg from the hip "looks like his D***", "use the same kind of animation as
// Maul and Rake"; then "from bottom to top, like you're kicking a football"): a boot starts low behind the kicker, near the ground, and swings
// forward and UP through the one struck, toe leading upward, with ghost images trailing below it (the paw strikes' timing, _claws.js pawStrike),
// meets the body ON the target with a flash and a short ring of shock, carries on a little upward as it fades, and kicks a scuff of dust off the
// ground where it started.
// No leg, no shaft: a short-cuffed boot (a dark sole, a leather upper with a lit toe cap, a lace line), the only thing drawn of the kicker.
// Origin: the striker's feet, facing right; `reach` is where the boot lands (px from the feet), at chest height.

const D = 0.6;
const LEATHER = ["#1a0e08", "#3a2412", "#80502a", "#a66e3a", "#cc8e50", "#ecb676", "#f8d8a2", "#fff0d0"];

export const meta = {
  name: "Kick (boot)",
  desc: "A boot starts low behind the kicker and swings forward and up through the target like a football kick, ghost images below, a flash and ring at the hit, a scuff of dust.",
  tags: ["classic", "rogue", "kick", "interrupt", "melee", "boot", "directional", "one-shot"],
  size: [104, 88],
  origin: [20, 56],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // reach: x of the boot when it lands (px from the feet)
  options: { palette: LEATHER, reach: 34, seed: 4 },
};

// A boot in profile, toe to the right: # outline, b leather, l lit leather, t toe cap, s sole, w lace, c cuff.
const BOOT = [
  "..#cccc#......",
  "..#cbbb#......",
  "..#bbbl#......",
  ".#bbwbbl#.....",
  ".#bbbwbbl####.",
  ".#bbbbbbllttt#",
  ".#bbbbbbbltttt#",
  ".##ssssssssss##",
  "...############",
];

function boot(p, x, y, ang, a, C, lit) {
  if (a <= 0.02) return;
  const PAL = { "#": C[0], b: C[2], l: C[4], t: C[5], s: C[1], w: C[6], c: C[3] };
  const rows = BOOT.length, cols = BOOT[0].length, cx = cols * 0.5, cy = rows * 0.5, ca = Math.cos(ang), sa = Math.sin(ang);
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const ch = BOOT[r][q];
      if (ch === "." ) continue;
      const u = q - cx, v = r - cy;
      tdot(p, x + Math.round(u * ca - v * sa), y + Math.round(u * sa + v * ca), lit && (ch === "t" || ch === "l") ? C[7] : PAL[ch], a);
    }
}

export function draw(p, t, o) {
  const C = o.palette.map(hex), S = o.seed, R = o.reach;
  const cy = -16, hit = 0.2, WIND = 0.1;
  // the boot's path: low and behind, near the ground, then forward and up through the target, toe leading; it tilts from toe-down to toe-up
  // as it swings, and carries on a little upward after the hit
  const carry = ease.outCubic(clamp((t - hit) / 0.25));
  const path = (u) => {
    const q = ease.inCubic(clamp(u));
    return [R - 22 + 22 * q + 6 * carry, cy + 14 - 16 * q + Math.sin(Math.PI * q) * 4 - 8 * carry, 0.7 - 1.2 * q - 0.4 * carry];
  };
  const swipe = (t - WIND) / (hit - WIND), fin = seg(t, 0, WIND), out = 1 - seg(t, 0.3, 0.5), a = fin * out;
  if (a > 0.02) {
    const u = t < WIND ? -0.15 * (1 - t / WIND) : swipe;
    if (swipe > 0 && swipe < 1.3) for (let k = 3; k >= 1; k--) { const [gx, gy, ga] = path(u - k * 0.13); boot(p, gx, gy, ga, a * (0.3 - k * 0.07), C, false); }
    const [x, y, ga] = path(Math.max(-0.2, u));
    if (u >= 0 && u < 1) p.glow(x, y, 12, C[4], 0.25 * a);
    boot(p, x, y, ga, a, C, t > hit && t < hit + 0.06);
  }
  // the landing: a flash, a short ring of shock, a scuff of dust off the ground
  if (t >= hit) {
    const u = t - hit;
    if (u < 0.12) {
      p.glow(R + 2, cy - 1, 14, C[6], 0.6 * (1 - u / 0.12));
      if (u < 0.05) p.circle(R + 2, cy - 1, 2.5, WHITE);
    }
    if (u < 0.22) {
      const q = u / 0.22, r = 3 + 9 * ease.outCubic(q);
      for (let k = 0; k < 18; k++) {
        const th = (k / 18) * Math.PI * 2;
        tdot(p, R + 2 + Math.cos(th) * r, cy - 1 + Math.sin(th) * r * 0.8, q < 0.4 ? C[7] : C[6], 1 - q);
      }
    }
  }
  burst(9, S, (r) => {
    const t0 = WIND + r.range(0, 0.08), life = r.range(0.18, 0.3), u = t - t0;
    if (u < 0 || u > life) return;
    const g = r.range(-0.9, 0.9), sp = r.range(14, 34), [px, py] = fly(R - 22 + r.range(-4, 4), -1, Math.cos(g) * sp * 0.8 - 6, -Math.abs(Math.sin(g)) * sp - 6, u, 90, 0.9), q = u / life;
    p.disc(px, py, 1.4 + q * 1.6, C[5], 0.35 * (1 - q));
  });
}
