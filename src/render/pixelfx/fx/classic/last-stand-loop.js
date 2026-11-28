import { fit, hex, cycle, TAU, WHITE, smooth } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { FLAME } from "./last-stand.js";

// The warrior's Last Stand while it lasts: the client holds a body tint (#f88c02, orange) on the caster for the aura's 20 s and nothing
// else. Here it is a loop of orange light on the body, breathing slowly, with a few embers rising off it.
// On purpose: light and embers, not a recolor: the director has no per-pixel tint of a body.

const D = 2.0;

export const meta = {
  name: "Last Stand (held)",
  desc: "The orange flush of a Last Stand held on the body: a slow-breathing orange light and a few embers rising off it. Loops.",
  tags: ["classic", "warrior", "last stand", "aura", "embers", "orange", "loop", "character"],
  size: [48, 64],
  origin: [24, 52],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (px); palette: orange, dark to bright
  options: { palette: FLAME, h: 28, seed: 12 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, br = 0.5 + 0.5 * Math.sin((t / D) * TAU);
  p.glow(0, -h * 0.5, 15, C[4], 0.22 + 0.08 * br);
  p.glow(0, -h * 0.85, 8, C[5], 0.13 + 0.05 * br);
  p.glow(0, -2, 11, C[3], 0.13);
  cycle(t, D, 7, o.seed, (g) => g.range(0.9, 1.4), (age, life, R) => {
    const q = age / life, x = R.range(-6, 6) + Math.sin(q * 5 + R.range(0, TAU)) * 1.4, y = -R.range(2, h * 0.7) - q * 10;
    const a = Math.sin(q * Math.PI) ** 0.8;
    tdot(p, x, y, q < 0.5 ? C[6] : C[4], a);
    tdot(p, x, y + 1, C[3], a * 0.6);
    p.light(x, y, C[4], 0.3 * a);
  });
}
