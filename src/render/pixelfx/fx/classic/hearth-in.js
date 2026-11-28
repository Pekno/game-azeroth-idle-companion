import { fit, burst, fly, smooth, seg, ease, sparkle, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, tdot } from "./_lib.js";

const D = 1.1, FLASH = 0.24;

export const meta = {
  name: "Hearthstone (arrive)",
  desc: "Arriving by hearthstone: a thread of cold light drops onto the spot while a ring closes at the feet, the body flashes in from white, the column swells and thins away, motes settle and a ring runs out. Hidden until the flash.",
  tags: ["classic", "hearthstone", "recall", "teleport", "arrive", "character", "one-shot"],
  size: [64, 116],
  origin: [32, 102],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.hearth, h: 28, seed: 7 },
};

/** The hero is nowhere until the flash, then there. */
export const actorAlpha = (t) => (t < FLASH ? 0 : 1);

const TOP = -96;

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  const cu = seg(t, 0, FLASH + 0.5);
  // the column behind the body: it drops in as a thread, swells at the flash, thins and goes
  if (cu > 0 && cu < 1) {
    const drop = t < FLASH ? ease.inQuad(t / FLASH) : 1, tip = TOP * (1 - drop), half = t < FLASH ? 1.2 : 5.5 * (1 - ease.inQuad(seg(t, FLASH, FLASH + 0.5))) + 0.4;
    const bright = t < FLASH ? 0.7 : 1 - seg(t, FLASH, FLASH + 0.5);
    for (let y = Math.floor(TOP); y <= 0; y++) {
      const lit = t < FLASH ? (y >= tip - 18 && y <= tip + 2 ? 1 - Math.abs(y - (tip - 8)) / 12 : 0) : Math.min(1, (y - TOP) / 22);
      if (lit <= 0) continue;
      for (let dx = -Math.ceil(half); dx <= Math.ceil(half); dx++) {
        const e = Math.abs(dx) / Math.max(0.6, half);
        if (e > 1) continue;
        tdot(p, dx, y, e < 0.2 ? WHITE : e < 0.6 ? C[6] : C[5], lit * bright * (e < 0.2 ? 1 : e < 0.6 ? 0.75 : 0.45));
      }
    }
    p.glowLine(0, Math.max(TOP, t < FLASH ? tip - 14 : TOP + 30), 0, 0, 8, C[5], 0.5 * bright);
  }
  // the ring closing at the feet before the flash, far half
  if (t < FLASH) floorRing(p, 0, 0, 5 + 14 * (1 - ease.inQuad(t / FLASH)), 0.3, C[6], 0.3 + 0.6 * (t / FLASH), true);
  const ru = seg(t, FLASH, FLASH + 0.5);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 20, 0.3, ru < 0.3 ? WHITE : C[6], 1 - ru, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  // the thread's tip, a hot point of light falling
  if (t < FLASH) {
    const drop = ease.inQuad(t / FLASH), y = TOP * (1 - drop);
    p.glow(0, y, 7 + 5 * drop, C[5], 0.7);
    p.circle(0, y, 1.3, WHITE);
    p.glow(0, 0, 14, C[4], 0.5 * (t / FLASH) ** 2);
    floorRing(p, 0, 0, 5 + 14 * (1 - ease.inQuad(t / FLASH)), 0.3, WHITE, 0.3 + 0.6 * (t / FLASH), false);
  }
  if (t >= FLASH) {
    const u = t - FLASH;
    // the flash: the body is white light that settles back into itself
    p.glow(0, -h * 0.5, 16 + 12 * Math.exp(-u * 10), C[5], 1.1 * Math.exp(-u * 7));
    if (u < 0.1) {
      p.ellipse(0, -h * 0.5, 5 * (1 - u / 0.1) + 1, h * 0.5, C[7], 1 - u / 0.1);
      sparkle(p, 0, -h * 0.5, 9 * (1 - u / 0.1) + 1, C[6], C[5], 0.7);
    }
    p.glow(0, -h * 0.5, 13, C[5], 0.3 * (1 - smooth(0.1, 0.6, u)));
    const ru = seg(t, FLASH, FLASH + 0.5);
    if (ru > 0 && ru < 1) floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 20, 0.3, ru < 0.3 ? WHITE : C[6], 1 - ru, false);
    // motes shed from over the head, falling and settling round the body
    burst(18, o.seed, (R) => {
      const t0 = R.range(0, 0.15), life = R.range(0.45, 0.8), a = u - t0;
      if (a < 0 || a > life) return;
      const [x, y] = fly(R.range(-8, 8), -h - R.range(2, 22), R.range(-6, 6), R.range(-10, 6), a, 90, 4), q = a / life;
      tdot(p, x, y, q < 0.25 ? WHITE : R.chance(0.5) ? C[6] : C[5], 1 - q * q);
      tdot(p, x, y - 1, C[5], (1 - q * q) * 0.5);
      p.light(x, y, C[5], 0.35 * (1 - q));
    });
  }
}
