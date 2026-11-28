import { fit, burst, fly, flyV, smooth, seg, WHITE } from "../../core/index.js";
import { BLOOD, drop } from "./_claws.js";
import { tdot } from "./_lib.js";

// The blood every druid claw, bite and bash lands with, read from the classic client's bloodyexplosion.m2 (on the target's chest):
// 22 emitters on bones that spin 180 to 240 degrees in 0.67 s throw a dense spray of tiny red drops (bloodspurtsmall01, a red blob
// 0.1 yd across, 150 a second each for the first third of a second, 2 to 4 yd/s, gravity, 0.5 s of life, alpha 1 to 0) in every
// direction, so the spray is a fat red cloud that sweeps round and falls. Here the drops are bigger and faster than the client's
// (a 0.1 yd drop would be a fifth of a pixel), thrown mostly along the blow, with a soft red mist at the heart and a hot flash
// as it lands; `heavy` (Ravage, Pounce, Bash) throws more, `aim` is the direction of the blow (0 = right, away from the striker).

const D = 0.85, G = 230;

export const meta = {
  name: "Bloody burst",
  desc: "Blood flung from the chest of one struck: a flash and red mist, then dozens of drops thrown along the blow that arc and fall. `heavy` throws more.",
  tags: ["classic", "druid", "feral", "blood", "impact", "hit", "claw", "bash", "ravage", "pounce", "physical", "one-shot"],
  size: [96, 86],
  origin: [20, 27],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // heavy: more and bigger drops; aim: the blow's direction in radians (0 = right); palette: blood by default
  options: { palette: BLOOD, heavy: false, aim: 0, seed: 11 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), heavy = !!o.heavy, A = o.aim, S = o.seed;
  const k = heavy ? 1.3 : 1;

  // the landing: a short hot flash, a ragged splat of three streaks along and across the blow, then a lingering red glow
  if (t < 0.12) {
    const q = t / 0.12;
    const arms = [[A, 9 * k], [A + 2.6, 5 * k], [A - 2.3, 6 * k], [A + 0.9, 4 * k], [A - 0.9, 4.5 * k]];
    for (const [a, L] of arms) {
      const len = L * (1 - q * 0.45);
      for (let d = 0.8; d <= len; d += 0.5) {
        const c = d < len * 0.35 ? (q < 0.4 ? WHITE : C[7]) : d < len * 0.7 ? C[6] : C[5];
        tdot(p, Math.cos(a) * d, Math.sin(a) * d, c, 1 - q * 0.5);
      }
    }
    p.circle(0, 0, 1.2 * (1 - q) + 0.6, q < 0.35 ? WHITE : C[6]);
  }
  p.glow(0, 0, 16 * k, C[4], 0.55 * Math.exp(-t / 0.12));
  p.glow(0, 0, 6, C[6], 0.4 * Math.exp(-t / 0.05));

  // the mist: soft red puffs swelling at the heart and thinning, thrown a little along the blow
  burst(8, S + 40, (R, i) => {
    const t0 = R.range(0, 0.1), life = R.range(0.28, 0.45), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const a = A + R.range(-0.9, 0.9), d = R.range(0, 9) * (1 - (1 - u) * (1 - u)) * k;
    p.disc(Math.cos(a) * d, Math.sin(a) * d, (3 + 5.5 * u) * k, C[2], 0.75 * (1 - u) * (1 - u));
    p.disc(Math.cos(a) * d, Math.sin(a) * d, (2 + 4 * u) * k, C[3], 0.6 * (1 - u) * (1 - u));
    p.disc(Math.cos(a) * d - 0.8, Math.sin(a) * d - 1, (1.5 + 3 * u) * k, C[4], 0.35 * (1 - u));
  });

  // the spray: the drops thrown out over the first 0.3 s (the client's emitters run 0.33 s), most along the blow, a third every way
  const N = heavy ? 96 : 72;
  burst(N, S, (R, i) => {
    const t0 = R.range(0, 0.26), life = R.range(0.3, 0.5), u = t - t0;
    if (u < 0 || u > life) return;
    const along = R.next() < 0.68;
    const a = along ? A + R.range(-1.15, 1.15) : R.range(0, Math.PI * 2);
    const sp = R.range(18, along ? 100 : 62) * k, vx = Math.cos(a) * sp, vy = Math.sin(a) * sp - 22;
    const [x, y] = fly(R.range(-1.5, 1.5), R.range(-1.5, 1.5), vx, vy, u, G, 1.1), [wx, wy] = flyV(vx, vy, u, G, 1.1);
    drop(p, x, y, u / life, wx, wy, C, i % (heavy ? 3 : 5) === 0);
  });

  // the heavy chunks: a few drops that fly farther and stay lit, with a streak behind them
  burst(heavy ? 6 : 3, S + 90, (R) => {
    const t0 = R.range(0, 0.12), life = R.range(0.45, 0.7), u = t - t0;
    if (u < 0 || u > life) return;
    const a = A + R.range(-0.7, 0.7), sp = R.range(90, 150), vx = Math.cos(a) * sp, vy = Math.sin(a) * sp - 38;
    const [x, y] = fly(0, 0, vx, vy, u, G * 1.1, 0.8), [wx, wy] = flyV(vx, vy, u, G * 1.1, 0.8), q = u / life, v = Math.hypot(wx, wy) || 1;
    const a2 = 1 - q * q;
    for (let s = 1; s <= 3; s++) tdot(p, x - (wx / v) * s * 1.4, y - (wy / v) * s * 1.4, C[3 + (s < 2 ? 1 : 0)], a2 * (1 - s * 0.25));
    tdot(p, x, y, C[6], a2);
    tdot(p, x + 1, y, C[5], a2 * 0.9);
    if (q < 0.5) p.light(x, y, C[4], 0.25 * (1 - q * 2));
  });
}
