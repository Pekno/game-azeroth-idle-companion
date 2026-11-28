import { fit, burst, fly, seg, ease, TAU, WHITE } from "../../core/index.js";
import { SHOUT } from "./_feral.js";
import { tdot } from "./_lib.js";

// A roar let out at the caster's feet (Demoralizing Roar), read from the classic client's own model (spells/demoralizingshout_cast_base.m2):
// six flat crescents of white light lying on the ground (the model's `gradientcrescent` texture: a crescent bright along its outer rim,
// fading to its hollow, additive), in two groups of three turned opposite ways, each sliding away from the caster while growing three times
// over 0.7 s, staggered 0.1 s apart (bones at 0, 0.13 and 0.23 s). So: three waves of ground crescents going out to both sides of the caster,
// bright on their leading edge. Facing right: one group runs forward, one back (the director flips it). The client's are 11 px wide at
// first and 32 at the end; here the waves are flatter (the floor is a tilted plane in the game) and a little bigger, so they read.

const D = 1.2;

export const meta = {
  name: "Roar (cast)",
  desc: "A roar at the feet: three waves of ground crescents run out of the caster, forward and back, bright on their leading edge, growing three-fold and fading. Facing right.",
  tags: ["classic", "druid", "demoralizing roar", "roar", "shout", "battle shout", "demoralizing shout", "wave", "ground", "one-shot"],
  size: [112, 40],
  origin: [56, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // palette: the waves (the client's white, warm), size: scale, reach: how far the last wave runs (px)
  options: { palette: SHOUT, size: 1, reach: 30, seed: 3 },
};

const WAVES = [0, 0.13, 0.23];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, S = o.seed, reach = o.reach * k, sy = 0.45;
  // the mouth's breath: a soft pool of light at the feet while the waves leave
  p.glow(0, -2, 14 * k, C[4], 0.28 * Math.exp(-t / 0.2));
  // the instant of the roar: a flare at the mouth's height over the feet
  if (t < 0.1) {
    const f = 1 - t / 0.1;
    p.glow(0, -2, 10 * k, WHITE, 0.6 * f);
    for (const d of [-1, 1]) for (let x = 2; x < 6 + 8 * f; x++) tdot(p, d * x, -1, x < 5 ? C[7] : C[5], f);
  }
  for (let w = 0; w < WAVES.length; w++) {
    const u = (t - WAVES[w]) / 0.85;
    if (u < 0 || u > 1) continue;
    // each wave: its centre slides out and its radius triples (client: bone scale 1 -> 3 while sliding 1.68 yd)
    const grow = ease.outQuad(u), rad = (4 + 16 * grow) * k, slide = (2 + reach * 0.5 * grow);
    const env = Math.sin(Math.PI * Math.min(1, u * 1.1)) ** 0.7;
    for (const dir of [1, -1]) {
      // the arc: a crescent of angle +-span about the way it runs; thick at the middle, thinning to the horns
      const span = 1.0 + 0.35 * (1 - grow), n = Math.ceil(rad * span * 2 * 1.6);
      for (let i = 0; i <= n; i++) {
        const g = -span + (2 * span * i) / n, mid = Math.cos((g / span) * Math.PI * 0.5);
        const th = (1.2 + 3.2 * (1 - u * 0.5)) * mid;
        for (let q = 0; q <= th; q += 0.5) {
          // q = 0 on the outer rim (the bright edge), growing inwards (the hollow, dimmer)
          const rr = rad - q, x = dir * (Math.cos(g) * rr + slide), y = Math.sin(g) * rr * sy + 3 * sy;
          const lit = 1 - q / (th + 0.5);
          const c = q < 0.6 ? (u < 0.25 ? WHITE : C[7]) : lit > 0.6 ? C[6] : lit > 0.35 ? C[5] : lit > 0.15 ? C[4] : C[3];
          tdot(p, x, y, c, env * (0.35 + 0.65 * lit) * (0.5 + 0.5 * mid));
        }
        if (i % 5 === 0) p.light(dir * (Math.cos(g) * rad + slide), Math.sin(g) * rad * sy, C[5], 0.12 * env * mid);
      }
    }
  }
  // dust and ash lifted off the floor by the blast, thrown out low
  burst(16, S, (R) => {
    const t0 = R.range(0.02, 0.35), life = R.range(0.35, 0.6), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const dir = R.next() < 0.5 ? 1 : -1, sp = R.range(26, 58), [x, y] = fly(dir * R.range(2, 8), 0, dir * sp, -R.range(6, 22), t - t0, 40, 3);
    tdot(p, x, Math.min(y, 1), u < 0.5 ? C[5] : C[4], (1 - u) * 0.7);
  });
}
