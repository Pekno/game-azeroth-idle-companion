import { fit, burst, fly, smooth, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, tdot } from "./_lib.js";

const D = 1.2, FLASH = 0.07, GONE = 0.12;

export const meta = {
  name: "Hearthstone (away)",
  desc: "The hearthstone takes the hero: a white-blue flash swallows the body, a column of cold light shoots up from where they stood and narrows to a thread, motes scatter up and fall away, a ring runs out over the floor.",
  tags: ["classic", "hearthstone", "recall", "teleport", "vanish", "character", "one-shot"],
  size: [64, 116],
  origin: [32, 102],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.hearth, h: 28, seed: 6 },
};

/** The hero is gone from the flash on. */
export const actorAlpha = (t) => (t < GONE ? 1 : 0);

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  const ru = seg(t, FLASH, FLASH + 0.45);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 16, 0.3, ru < 0.3 ? WHITE : C[6], 1 - ru, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  // the body goes to light: a white-blue silhouette of glow that bursts
  if (t < GONE) {
    const k = t / GONE;
    p.glow(0, -h * 0.5, 14 + 10 * k, C[5], 0.4 + 0.8 * k);
    p.ellipse(0, -h * 0.5, 4 + 2 * k, h * 0.5, C[6], k);
    p.ellipse(0, -h * 0.5, 2 + k, h * 0.45, WHITE, k);
  }
  // the column: it shoots up from the feet, narrows to a thread and goes
  const cu = seg(t, FLASH, 0.6);
  if (cu > 0 && cu < 1) {
    const half = 5 * (1 - ease.inQuad(cu)) + 0.4, top = -h - 60 * ease.outCubic(Math.min(1, cu * 3));
    for (let y = Math.floor(top); y <= 0; y++) {
      const fadeTop = Math.min(1, (y - top) / 24);
      for (let dx = -Math.ceil(half); dx <= Math.ceil(half); dx++) {
        const e = Math.abs(dx) / Math.max(0.6, half);
        if (e > 1) continue;
        tdot(p, dx, y, e < 0.2 ? WHITE : e < 0.6 ? C[6] : C[5], fadeTop * (1 - cu) * (e < 0.2 ? 1 : e < 0.6 ? 0.8 : 0.5));
      }
    }
    p.glowLine(0, top, 0, 0, 8, C[5], 0.6 * (1 - cu));
  }
  if (t >= FLASH) {
    const u = t - FLASH;
    if (u < 0.14) sparkle(p, 0, -h * 0.5, 9 * (1 - u / 0.14) + 1, C[6], C[5], 0.7);
    const ru = seg(t, FLASH, FLASH + 0.45);
    if (ru > 0 && ru < 1) floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 16, 0.3, ru < 0.3 ? WHITE : C[6], 1 - ru, false);
    // motes thrown up out of the body, braking, then falling away as they fade
    burst(20, o.seed, (R) => {
      const life = R.range(0.5, 1);
      if (u > life) return;
      const a = R.range(-Math.PI * 0.95, -Math.PI * 0.05), sp = R.range(40, 90);
      const [x, y] = fly(R.range(-4, 4), -R.range(4, h), Math.cos(a) * sp * 0.6, Math.sin(a) * sp, u, 60, 3.5);
      const q = u / life;
      p.dot(x, y, q < 0.3 ? WHITE : R.chance(0.5) ? C[6] : C[5], 1 - q * q);
      p.light(x, y, C[5], 0.35 * (1 - q));
    });
  }
}
