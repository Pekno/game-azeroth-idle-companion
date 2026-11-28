import { fit, smooth, ease, TAU, WHITE, burst, fly } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Bloodrage's cast and Berserker Rage's (both play spells/beastragecaster.m2 at the caster's head), read from the classic client's own
// model: a flat red glow of the beastrage texture a yard in front of the face and a yard and a half tall (two lobes down its lower
// half, a black copy under it that darkens its rim), which snaps in at one and a half times its size, settles in an eighth of a
// second, holds for a second with its jaws chomping a hair, then swells and collapses to nothing in the last tenth; as it goes,
// a red shock ring (shockwavewater1, (255, 20, 20) going pale pink) leaves the mouth, a few of them in the last quarter second.
// On purpose (the owner, 2026-11-25: "a red skull in front of the player, not a blob"): the glow is drawn as a skull, with sockets, a nose and teeth, where the client's card is a soft beast shape; the model is a flat card facing the camera behind the caster, edge-on to this side view: it is drawn facing us in front
// (the owner, 2026-11-25, second round: « about half the size »: the skull is `skull` 0.5, 7 px wide, the rings are untouched)
// of the face, 14 px wide, with its dark rim; the rings are drawn twice the client's size (11 px across the client's, 22 here) so they
// read; the whole cast is run a quarter faster (the client's holds 1.5 s and its last ring lives 0.5 s more).

const D = 1.6;
const RED = ["#0c0000", "#380000", "#7a0000", "#bf0000", "#ff1414", "#ff5a4a", "#f89797", "#fff0f0"];

export const meta = {
  name: "Beast Rage",
  desc: "A warrior's rage roaring out at his head: a red skull with a dark rim snaps in before his face, throbs, then bursts into red shock rings. Bloodrage and Berserker Rage.",
  tags: ["classic", "bloodrage", "berserker rage", "warrior", "rage", "roar", "head", "buff", "one-shot"],
  size: [76, 60],
  origin: [26, 48],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // origin = the caster's feet; h: his height; palette: the roar's red; speed: 1 plays the client's timing; skull: the skull's scale (the rings keep theirs)
  options: { palette: RED, h: 28, speed: 1.25, skull: 0.5, seed: 7 },
};

// the roar's size over the client's 1.5 s: 1.47 down to 1 in an eighth of a second, 1 until 1.275 s, 1.25 at 1.375, 0.045 at 1.5
const size = (t) => (t < 0.125 ? 1.47 - 0.47 * (t / 0.125) : t < 1.275 ? 1 : t < 1.375 ? 1 + 0.25 * ((t - 1.275) / 0.1) : 1.25 - 1.205 * smooth(0, 1, (t - 1.375) / 0.125));
const alpha = (t) => (t < 0.125 ? t / 0.125 : t < 1.375 ? 1 : Math.max(0, 1 - (t - 1.375) / 0.125));

export function draw(p, time, o) {
  const C = fit(o.palette, 8), t = time * o.speed, head = -o.h * 0.8, S = o.seed;
  const mx = 13, my = head - 1;
  const s = size(t), a = alpha(t);
  if (a > 0.02 && s > 0.05) {
    const throb = 1 + 0.05 * Math.sin(t * 14), K = s * throb * o.skull;
    // the black copy that darkens the rim, then a red skull lit from within: a domed cranium over a narrower jaw, two dark sockets with an ember in each,
    // the nose's notch and a row of teeth (the owner, 2026-11-25: "more of a red skull in front of the player, now it is just a red blob")
    p.disc(mx, my + 0.5 * K, 10.5 * K, C[0], 0.5 * a);
    p.each(mx - 10 * K, my - 12 * K, mx + 10 * K, my + 13 * K, (x, y) => {
      const u = (x - mx) / (8.4 * K), v = (y - my) / (10.2 * K);
      const cranium = (u / 0.98) ** 2 + ((v + 0.22) / 0.78) ** 2;
      const jaw = Math.abs(u) < 0.5 - Math.max(0, v - 0.7) * 0.5 && v > 0.3 && v < 1;
      const cheek = Math.abs(u) < 0.74 && v > 0.1 && v < 0.5 && cranium < 1.25;
      if (cranium > 1 && !jaw && !cheek) return;
      // the sockets (with a hot ember low in each), the nose, the gaps between the teeth
      const eye = Math.hypot((Math.abs(u) - 0.4) / 0.27, (v + 0.08) / 0.25);
      if (eye < 1) return p.blend(x, y, eye < 0.45 && v > -0.08 ? C[5] : C[0], a * 0.95);
      if (v > 0.2 && v < 0.5 && Math.abs(u) < 0.14 * (1 + (v - 0.2) * 3)) return p.blend(x, y, C[0], a * 0.95);
      if (v > 0.66 && v < 0.94 && Math.abs(u) < 0.46) {
        const col = Math.floor((u + 0.46) / 0.92 * 5);
        if (v > 0.66 && Math.abs(((u + 0.46) / 0.92) * 5 - col - 0.5) > 0.4) return p.blend(x, y, C[0], a * 0.9);
      }
      if (v > 0.6 && v < 0.7 && Math.abs(u) < 0.5) return p.blend(x, y, C[1], a * 0.9);
      // lit from the upper left, darker on the rim
      const lit = 0.75 - 0.22 * u - 0.12 * v - Math.max(0, cranium - 0.55) * 0.9;
      const i = lit > 0.78 ? 6 : lit > 0.55 ? 5 : lit > 0.32 ? 4 : lit > 0.12 ? 3 : 2;
      p.blend(x, y, C[i], a * 0.92);
    });
    p.glow(mx, my, 18 * K, C[3], 0.35 * a);
    p.glow(mx, my + 3 * K, 7 * K, C[5], 0.3 * a);
    // embers lifting off it
    burst(6, S + 3, (R, i) => {
      const t0 = R.range(0.1, 1.1), life = R.range(0.35, 0.6), u = t - t0;
      if (u < 0 || u > life) return;
      const q = u / life, x = mx + R.range(-6, 6) * o.skull + Math.sin(u * 9 + i) * 1.2, y = my - 6 * o.skull - u * R.range(14, 26);
      p.dot(x, y, q < 0.4 ? C[6] : C[4], (1 - q) * a);
      p.light(x, y, C[4], 0.25 * (1 - q));
    });
  }
  // the shock rings: one every ~0.1 s over the last quarter second, from the mouth, growing and fading to pale pink
  for (let i = 0; i < 3; i++) {
    const t0 = 1.25 + i * 0.09, u = (t - t0) / 0.5;
    if (u < 0 || u > 1) continue;
    const r = (0.65 + 5.2 * ease.outCubic(u)) * 2.2, n = Math.ceil(r * TAU * 1.6), al = (u < 0.45 ? 1 : 1 - (u - 0.45) / 0.55) * 0.85;
    for (let k = 0; k < n; k++) tdot(p, mx + Math.cos((k / n) * TAU) * r * 0.85, my + Math.sin((k / n) * TAU) * r, u < 0.3 ? C[6] : u < 0.65 ? C[5] : C[4], al);
    p.glow(mx, my, r * 1.2, C[4], 0.2 * (1 - u));
  }
  // red sparks flung off as it bursts
  burst(8, S, (R) => {
    const t0 = 1.3 + R.range(0, 0.15), life = R.range(0.2, 0.4), u = t - t0;
    if (u < 0 || u > life) return;
    const ang = R.range(0, TAU), sp = R.range(25, 55), [x, y] = fly(mx, my, Math.cos(ang) * sp, Math.sin(ang) * sp, u, 40, 2), q = u / life;
    p.dot(x, y, q < 0.4 ? C[6] : C[4], 1 - q * q);
    p.light(x, y, C[4], 0.25 * (1 - q));
  });
}
