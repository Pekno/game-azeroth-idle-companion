import { fit, stream, seg, smooth, ease, sparkle, TAU, WHITE, mix } from "../../core/index.js";
import { frameRng } from "../lightning/_lib.js";
import { tdot } from "./_lib.js";
import { hazeEllipse } from "./_areas.js";
import { CLAP } from "./_warrior-area.js";

// The lightning that jumps on a chest when Thunder Clap lands, read from the classic client's own impact (spells/lightningbolt_impact_chest.m2,
// on the caster's and on every target's chest): a cyanstarflash (a hot blue-white star with long thin rays) that holds and fades over
// 1.6 s, zap1 sparks (60 a second, blue-white, 3 to 5 px, 40 px/s, twinkling, living 0.2 s) spat out all round the chest, and a
// pale toonsmoke puff rising off it late.
// On purpose: the star fades in half a second, not 1.6 s (the blow is over by then); the zaps are two-segment crackles; the smoke is one soft pale puff.

const D = 0.8;

export const meta = {
  name: "Thunder Clap spark",
  desc: "Lightning on a chest: a blue-white star flash with long rays that fades, small jagged zaps spat out all round, a pale puff of smoke rising off it.",
  tags: ["classic", "warrior", "thunder clap", "lightning", "impact", "hit", "storm", "one-shot"],
  size: [56, 56],
  origin: [28, 34],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the client's white to blue by default; size: scale of the whole effect
  options: { palette: CLAP, size: 1, seed: 33 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size, S = o.seed;
  // the star: long cardinal rays and shorter diagonals, white at the core going blue at the tips, quick to flare, slow to go
  const k = t < 0.05 ? 1 : 1 - smooth(0.05, 0.55, t), arm = (12 * (t < 0.05 ? 1.1 : 1) * (0.55 + 0.45 * k)) * z;
  if (k > 0.03) {
    for (let a = 0; a < 8; a++) {
      const g = a * Math.PI / 4 + 0.2, major = a % 2 === 0, L = arm * (major ? 1 : 0.5), cx = Math.cos(g), cy = Math.sin(g);
      for (let i = 1; i <= L; i++) {
        const u = i / L, c = u < 0.3 ? WHITE : u < 0.6 ? C[6] : u < 0.85 ? C[5] : C[4];
        tdot(p, cx * i, cy * i, c, k * (1 - u * u) ** 0.8);
        if (major && u < 0.5) { tdot(p, cx * i - cy, cy * i + cx, C[5], k * 0.5 * (1 - u)); tdot(p, cx * i + cy, cy * i - cx, C[5], k * 0.5 * (1 - u)); }
      }
    }
    p.circle(0, 0, 1.8 * z * (0.5 + 0.5 * k), WHITE, k);
    p.glow(0, 0, 14 * z, C[5], 0.65 * k);
    p.glow(0, 0, 6 * z, C[7], 0.6 * k);
  }
  // the zaps spat out all round, each a short jagged line that twinkles for a moment
  stream(t, 0, 0.5, 46, S, 0.2, (age, life, R) => {
    const q = age / life, g = R.range(0, TAU), r0 = R.range(2, 5) * z, r1 = (r0 + R.range(3, 7) * z) * (0.5 + 0.7 * ease.outQuad(q));
    const rm = (r0 + r1) * 0.5, j = R.range(-0.5, 0.5) * rm, mx = Math.cos(g) * rm - Math.sin(g) * j, my = Math.sin(g) * rm + Math.cos(g) * j;
    const a = (1 - q) * (R.chance(0.3) && age * 60 % 2 < 1 ? 0.4 : 1);
    p.line(Math.cos(g) * r0, Math.sin(g) * r0, mx, my, WHITE, a);
    p.line(mx, my, Math.cos(g) * r1, Math.sin(g) * r1, q < 0.5 ? C[6] : C[5], a);
    p.light(mx, my, C[5], 0.3 * a);
  });
  // a pale puff of smoke lifting off the chest late
  const su = seg(t, 0.12, D);
  if (su > 0 && su < 1) {
    const a = Math.sin(su * Math.PI) * 0.4;
    hazeEllipse(p, 0, -3 - ease.outQuad(su) * 8, 6 + su * 5, 5 + su * 4, mix(C[4], C[6], 0.5), a * 0.5);
  }
}
