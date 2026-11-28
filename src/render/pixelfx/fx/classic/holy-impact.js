import { fit, burst, fly, seg, lerp, clamp, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, tdot, twinkle } from "./_lib.js";
import { starFlash, lensFlare, keys } from "./_strikes.js";

// The paladin's holy impact, read from the classic client's own models. `kind: "low"` is holy_impactdd_low_chest.m2 (Judgement,
// Consecration, Repentance, about a second): a gold star flash that blooms on the chest, twelve of the client's eight-rayed
// starflashyellowa sprites born one after another in 0.35 s, each swelling from 2 to 27 px and thinning (yellow, then white, then
// pale gold), with a puff of short gold streaks hanging round it. `kind: "uber"` is holy_impactdd_uber_chest.m2 and
// holy_impactdd_uber_base.m2 (Hammer of Wrath, about 1.7 s): the same star, twice as many and bigger, a wide gold lens flare
// (flare1_tc, 80 px) opening across the chest, a plane of white sparks flying out of it in a tilted disc that turns, and at the
// feet a ring of white sparks running out over the floor. Played where the blow lands, on the chest.
// On purpose: the client's ring at the feet starts 0.6 s in, here 0.42 s, and the lens flare is 64 px wide, not 80 (the scene is
// 384 px wide and a body 28 tall); the stars' bloom is kept as the client has it (the star peaks a third of a second in).

const D = { low: 1.0, uber: 1.5 };

export const meta = {
  name: "Holy impact",
  desc: "A holy blow landing on a chest: a gold eight-rayed star flash blooms and thins. The uber kind adds a gold lens flare, a disc of white sparks and a ring on the floor.",
  tags: ["classic", "holy", "paladin", "impact", "hit", "star", "flash", "judgement", "hammer of wrath", "repentance", "one-shot"],
  size: [120, 84],
  origin: [60, 40],
  duration: 1.5,
  loop: false,
  fps: 30,
  bg: "dark",
  // kind: "low" (a star flash) or "uber" (a lens flare, a disc of sparks, a ring on the floor); floor: how far below the origin the feet
  // are (the ring's height), size: scale of the stars
  options: { palette: SCHOOL.holy, kind: "low", floor: 13, size: 1, seed: 7 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, z = o.size, uber = o.kind === "uber";
  if (t >= D[uber ? "uber" : "low"]) return;

  // ---- the stars: the client's repeated starflashyellowa, each born, swelling to its size at half its life, thinning
  // low: 12 stars between 0.07 and 0.4 s, 27 px at most; uber: 8 smaller from 0.07, then 21 larger from 0.27 to 0.6
  const stars = [];
  if (!uber) for (let i = 0; i < 12; i++) stars.push([0.07 + i * 0.028, 0.5, 26.7]);
  else {
    for (let i = 0; i < 8; i++) stars.push([0.07 + i * 0.045, 0.45, 20]);
    for (let i = 0; i < 14; i++) stars.push([0.27 + i * 0.026, 0.5, 30]);
  }
  let heart = 0;
  for (let i = 0; i < stars.length; i++) {
    const [b, life, big] = stars[i], q = (t - b) / life;
    if (q <= 0 || q >= 1) continue;
    // size 2 -> big at q 0.5 -> 0.3; alpha 0.3 -> 1 -> 0 (the client's curves)
    const R = (q < 0.5 ? lerp(2, big, q * 2) : lerp(big, 0.3, (q - 0.5) * 2)) * 0.5 * z, a = q < 0.5 ? lerp(0.3, 1, q * 2) : lerp(1, 0, (q - 0.5) * 2);
    heart = Math.max(heart, R * a);
    // stacked they would all draw the same star: only every other one draws its rays, all add their light
    if (i % 2 === 0 || q > 0.4) starFlash(p, 0, 0, R, a * (i % 2 ? 0.5 : 0.85), C, 0.2 + i * 0.02);
  }
  // the heart that stays white while the stars overlap
  if (heart > 1) {
    p.glow(0, 0, heart * 1.1, C[5], 0.4);
    p.circle(0, 0, Math.min(3.2, heart * 0.17), WHITE, 0.9);
  }

  // ---- the gold streaks hanging round it: short bright dashes born over 0.1 to 0.4 s, drifting out slowly, thinning over 0.75 s
  burst(uber ? 26 : 15, S, (R, i) => {
    const b = (uber ? 0.04 : 0.1) + R.range(0, 0.3), life = 0.75, age = t - b;
    if (age < 0 || age >= life) return;
    const q = age / life, a = R.range(0, TAU), r0 = R.range(1.5, 4.5) * z, sp = R.range(6, 16) * z, len = R.range(2, 5) * z * (1 - q * 0.6);
    const r = r0 + sp * age, cx = Math.cos(a), cy = Math.sin(a);
    const al = (q < 0.25 ? 0.84 : lerp(0.78, 0, (q - 0.25) / 0.75)) * (1 - q * 0.3);
    p.line(cx * r, cy * r * 0.9, cx * (r + len), cy * (r + len) * 0.9, (u) => (u < 0.4 ? WHITE : C[5]), al);
    if (q < 0.5) p.light(cx * r, cy * r * 0.9, C[4], 0.25 * (1 - q * 2));
  });

  if (!uber) return;

  // ---- the lens flare: the client's flare1_tc, a razor line across a wide halo, 6.7 x 2.8 yd shrinking to 3.1 x 1.3 at half life
  // (opening from black over the first 8 %), its colour pale yellow, then orange, then pale again; here 32 x 11 px at most
  {
    const b = 0.14, life = 0.8, q = (t - b) / life;
    if (q > 0 && q < 1) {
      const sc = q < 0.51 ? lerp(1, 0.465, q / 0.51) : lerp(0.465, 0.004, (q - 0.51) / 0.49);
      const a = clamp(q / 0.08, 0, 1) * (q > 0.89 ? (1 - q) / 0.11 : 1);
      const col = q < 0.2 ? C[5] : q < 0.51 ? C[4] : q < 0.8 ? C[5] : C[3];
      lensFlare(p, 0, 0, 32 * sc * z, 11 * sc * z, a * 0.9, col, q < 0.2 ? WHITE : C[6]);
    }
  }

  // ---- the disc of white sparks: born 0.27 to 0.9 s (thickest at 0.4), flying out of the chest in a tilted plane that turns on its
  // own; the client's speed 1.7 yd/s, a surge of 5.6 at 0.4 s, back to 1.7 to 2.2; each thins from half its life
  {
    const spd = [[0.27, 20], [0.4, 66], [0.57, 20], [1.07, 27]];
    burst(52, S + 1, (R, i) => {
      const b = 0.27 + R.range(0, 0.62) ** 1.2 * 0.7 * 1.0 + (i < 22 ? -0.03 : 0.0), life = 0.75, age = t - b;
      if (age < 0 || age >= life) return;
      const q = age / life, th = R.range(0, TAU), sp = keys(spd, b) * R.range(0.75, 1.25) * z;
      const r = sp * 0.6 * (1 - Math.exp(-age * 5)) + sp * 0.15 * age;
      // the plane turns: its tilt and its direction change over the whole sequence (the client's bone turns 139 degrees)
      const tilt = 0.42 + 0.1 * Math.sin(t * 3.5), phi = -0.5 + (t / 1.67) * 1.1;
      const ex = Math.cos(th) * r, ey = Math.sin(th) * r * tilt;
      const x = ex * Math.cos(phi) - ey * Math.sin(phi), y = ex * Math.sin(phi) + ey * Math.cos(phi);
      const al = q < 0.25 ? 1 : 1 - (q - 0.25) / 0.75;
      const tw = Math.sin(age * 38 + i * 1.7) > -0.2 ? 1 : 0.4;
      tdot(p, x, y, WHITE, al * tw);
      // a few are bigger glints
      if (i % 4 === 0 && q < 0.7) twinkle(p, x, y, 1.2 * (1 - q), C, al * 0.8);
      else tdot(p, x - Math.cos(phi) * Math.cos(th) * 1.2, y - Math.sin(phi) * Math.cos(th) * 1.2, C[6], al * tw * 0.5);
      if (i % 3 === 0) p.light(x, y, C[5], 0.25 * al);
    });
  }

  // ---- the ring of sparks on the floor, two waves (the client's two emitters, the second a fifth of a second after the first):
  // 1 px white sparks running out flat over the ground, thin trails, gone in 0.3 s
  {
    const f = o.floor;
    for (const [w, t0] of [[0, 0.42], [1, 0.62]]) {
      burst(26, S + 5 + w, (R) => {
        const b = t0 + R.range(0, 0.22), life = 0.3, age = t - b;
        if (age < 0 || age >= life) return;
        const q = age / life, a = R.range(0, TAU), sp = R.range(22, 66) * z, r = R.range(0, 4) + sp * age * (1 - q * 0.45);
        const x = Math.cos(a) * r, y = f + Math.sin(a) * r * 0.3 - 3 * q * (1 - q);
        const al = 1 - q * q;
        tdot(p, x, y, WHITE, Math.min(1, al * 1.4));
        tdot(p, x - Math.cos(a) * 2, y - Math.sin(a) * 0.6, q < 0.5 ? C[6] : C[5], al * 0.7);
        if (R.next() < 0.3) p.light(x, y, C[5], 0.3 * al);
      });
      const u = seg(t, t0, t0 + 0.4);
      if (u > 0 && u < 1) p.glow(0, f, 16 + 12 * u, C[4], 0.28 * (1 - u));
    }
  }
}
