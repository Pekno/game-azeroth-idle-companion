import { fit, burst, fly, smooth, sparkle, WHITE } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";
import { at } from "./_zap.js";
import { zigzag, stroke, frameRng } from "../lightning/_lib.js";
import * as impact from "./holy-impact.js";

// One link of the shaman's Chain Heal, from the healed body's chest to the next one's. Read from the classic client's own spell: the link is
// a procedural beam between the two bodies (the cast's `procedural type 12`, here its parameter 2: the heal's, where Chain Lightning's is 1)
// and every body the chain reaches gets spells/holy_impactdd_low_chest.m2, the paladin's gold star flash (holy-impact.js, `kind: "low"`).
// The owner, 2026-11-25: "shouldn't bounce between targets but be a real chain like Chain Lightning, linking all targets in an instant": like Chain
// Lightning's hop (chain-lightning.js) the link is there at once, a gold beam of light snapping from chest to chest in a blink, flickering as it
// holds (re-forked every other frame, smoother and with fewer forks than the lightning's), then fading; the holy star flash blooms on the body
// it reaches as the beam arrives, and a few motes are shed along it.

const D = 1.35, GROW = 0.05, HOLD = 0.25, FADE = 0.12;

export const meta = {
  name: "Chain heal",
  desc: "One link of a chain heal, chest to chest (dx, dy): a gold beam of light snaps across in a blink and flickers as it holds, the holy star flash blooms on the body it reaches.",
  tags: ["classic", "heal", "chain", "link", "shaman", "holy", "directional", "one-shot"],
  size: [128, 128],
  origin: [64, 64],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: SCHOOL.holy, dx: 40, dy: 6, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), f = Math.floor(t * 30), X = o.dx, Y = o.dy;
  if (t < HOLD + FADE) {
    const R = frameRng(o.seed, Math.floor(f / 2));
    const z = zigzag(R, 0, 0, X, Y, 0.1, 0.12), b = t < GROW ? { paths: [z.paths[0]] } : z;
    const k = t < HOLD ? (f % 3 === 2 ? 0.8 : 1) : 1 - (t - HOLD) / FADE;
    stroke(p, b, k, C, 1.05, { upTo: Math.min(1, t / GROW), hero: t >= GROW && t < GROW + 0.04, light: 0.5 });
  }
  // the body it leaves: a flicker of light at the chest while the beam holds
  if (t < HOLD) {
    p.glow(0, 0, 10, C[5], 0.5 * (1 - t / HOLD));
    sparkle(p, 0, 0, t < GROW ? 3 : 1 + (f % 2), C[6], C[5], 0.4);
  }
  // along the way: motes shed by the beam, rising
  burst(7, o.seed, (R) => {
    const u0 = R.range(0.1, 0.9), t0 = R.range(GROW, HOLD), age = t - t0, life = R.range(0.2, 0.34);
    if (age < 0 || age > life) return;
    const [x, y] = fly(X * u0, Y * u0, R.range(-8, 8), -R.range(4, 16), age, 40, 3), q = age / life;
    tdot(p, x, y, q < 0.3 ? C[7] : C[6], 1 - q * q);
    p.light(x, y, C[5], 0.25 * (1 - q));
  });
  if (t < GROW) return;
  // the body it reaches: the holy star flash on its chest, as the beam arrives
  at(p, X, Y, () => impact.draw(p, t - GROW, { palette: o.palette, kind: "low", floor: 13, size: 0.9, seed: o.seed + 3 }));
  p.glow(0, 0, 7, C[5], 0.25 * (1 - smooth(GROW, HOLD + FADE, t)));
}
