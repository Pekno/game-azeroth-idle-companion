import { fit, burst, fly, seg, ease, TAU } from "../../core/index.js";
import { DUST, toonPuff } from "./_feral.js";
import { tdot } from "./_lib.js";

// A cloud of dust kicked up at the feet (Feral Charge's take-off), read from the classic client's own model (spells/dustcloud_land.m2, at the
// base): two emitters of the `smoke_loose_02` flipbook (a loose tan smoke, #9b8b6f -> #cab898, alpha, very faint: 0.17 at most), one
// throwing puffs out along the ground at 53 px/s with a heavy drag (they stop after a body's length), one letting go of slower ones (13 px/s),
// 1.7 to 5 px, spinning, a second long. The client's are faint and small; here the puffs are a little bigger and denser so the dust reads
// at game size, and lean away from the way he runs (`bias`: 0 even, 1 all backwards; he faces right, so back is left).

const D = 1.1;

export const meta = {
  name: "Dust cloud (kick-up)",
  desc: "A low cloud of tan dust kicked out along the ground at the feet, puffs stopping short and swelling as they thin, a few specks. Leans away from the way he runs.",
  tags: ["classic", "druid", "feral charge", "charge", "dust", "kick-up", "leap", "land", "ground", "one-shot"],
  size: [96, 40],
  origin: [48, 32],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // size: scale, bias: how much of the dust goes behind (left, he faces right), palette: the client's tan, dark to light
  options: { palette: DUST, size: 1, bias: 0.55, seed: 9 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, S = o.seed, bias = o.bias;
  // the quick puffs: thrown out along the ground, stopping short (drag), swelling and thinning
  burst(16, S, (R) => {
    const t0 = R.range(0, 0.08), life = R.range(0.7, 0.95), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const dir = R.next() < 0.5 + bias * 0.5 ? -1 : 1, sp = R.range(45, 110) * (dir < 0 ? 1 : 0.6);
    const [x, y] = fly(R.range(-3, 3), -1, dir * sp, -R.range(0, 16), t - t0, -4, 2.3);
    const r = (1.4 + 3.2 * ease.outQuad(u)) * k, a = Math.sin(Math.PI * Math.min(1, u ** 0.6)) * 0.5;
    toonPuff(p, x * k, Math.min(0, y) * k - r * 0.3, r, a, C);
  });
  // the slow ones: they stay about the feet and rise a little
  burst(9, S + 1, (R) => {
    const t0 = R.range(0.02, 0.2), life = R.range(0.8, 1.0), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const dir = R.next() < 0.5 + bias * 0.4 ? -1 : 1, [x, y] = fly(R.range(-4, 4), -1, dir * R.range(6, 18), -R.range(4, 9), t - t0, 0, 2);
    const r = (2 + 2.6 * ease.outQuad(u)) * k, a = Math.sin(Math.PI * Math.min(1, u ** 0.6)) * 0.45;
    toonPuff(p, x * k, y * k - r * 0.3, r, a, C);
  });
  // specks of grit kicked off the floor, falling back
  burst(8, S + 2, (R) => {
    const t0 = R.range(0, 0.1), life = R.range(0.3, 0.5), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const dir = R.next() < 0.5 + bias * 0.5 ? -1 : 1, [x, y] = fly(0, -1, dir * R.range(20, 55), -R.range(25, 50), t - t0, 260);
    if (y > 0) return;
    tdot(p, x * k, y * k, u < 0.5 ? C[6] : C[5], 1 - u);
  });
}
