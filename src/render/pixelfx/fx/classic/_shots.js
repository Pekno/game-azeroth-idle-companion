import { cycle, fly, hex, mix, rand, rng, clamp, WHITE } from "../../core/index.js";
import { meta as ARROW, arrowBody } from "./arrow.js";

// Shared by the hunter's ranged shots (files starting with _ are helpers, not effects).
//
// The client's ability missiles (arcaneshot_missile, multishot_missile, blindingshot_missile) are particle models with no mesh: each is
// attached to the projectile the hunter's ammo gives (their texture slots read item/objectcomponents/ammo and weapon: the arrow, the
// bullet), so a shot is the arrow itself with the model's lights round it. Each model has the same four emitters: a soft glow
// (genericglow5, 6.7 a second, 0.75 s, 1.7 to 3.2 px) left drifting along the path, two spinning flare specks (20 and 10 a second,
// 1.1 s, a pixel or less), a dense dotted wake (a flare, 100 a second, half a second, 2.3 px shrinking to a speck, whose colour
// runs through three steps over its life), and a thin white ribbon (1.3 to 2 px wide, a quarter alpha) behind the bone.
// The particles are born in the world and stay where they were born, so what the eye sees is the wake: a band the length of
// speed x life, deep at the head and breaking up into specks behind.
// On purpose: the wake is cut to `tail` px (the client's, at a flight of 40 yd/s and the game's 12 px a yard, would run 70 px and
// out of the scene), and the soft glows are drawn a third bigger than the client's, which would not read at 1x.

/** The ammo the arrow is made of (the Auto Shot's own). */
export const AMMO = { wood: ARROW.options.wood, steel: ARROW.options.steel, feather: ARROW.options.feather };

const ramp3 = (K, u) => (u < 0.5 ? mix(hex(K[0]), hex(K[1]), u * 2) : mix(hex(K[1]), hex(K[2]), (u - 0.5) * 2));
const tri = (a, b, c, u) => (u < 0.5 ? a + (b - a) * u * 2 : b + (c - b) * (u - 0.5) * 2);

/**
 * The model's lights behind a head at the origin, flying right at `o.speed` px a second. `K`: `halo` (3 colours, or none), `haloA`
 * (alpha at 3 steps of its life), `flares` (two 3-colour ramps), `spark` (3 colours) and `sparkA`, `sparkW` (its size over its life,
 * px), `ribbon` (a colour), `ribbonA`, `ribbonW`.
 */
export function wake(p, t, o, K) {
  const S = o.seed, tail = o.tail, v = Math.max(30, o.speed), f = Math.floor(t * 30 + 1e-6);
  // the ribbon: a thin line behind the bone, fading with its length
  const rc = hex(K.ribbon);
  p.line(-3, 0, -tail * 0.95, 0, () => rc, (u) => K.ribbonA * 2.2 * Math.pow(1 - u, 0.8));
  p.glowLine(-4, 0, -tail * 0.7, 0, 3, rc, K.ribbonA * 0.5);
  // the dotted wake: dense and deep at the head, lightening and thinning to specks as it ages
  for (let d = 3; d <= tail; d++) {
    const u = d / tail, r = (tri(K.sparkW[0], K.sparkW[1], K.sparkW[2], u) / 2) * 1.3;
    const a = tri(K.sparkA[0], K.sparkA[1], K.sparkA[2], u);
    const c = ramp3(K.spark, u);
    const n = r > 1 ? 3 : 2;
    for (let k = 0; k < n; k++) {
      if (rand(d, f, S + k * 7) > 0.9 - u * 0.45) continue;
      const y = (rand(d, f, S + 31 + k) - 0.5) * 2 * r;
      p.dot(-d + rand(f, d, S + 5) - 0.5, y, c, Math.min(1, a * 2.2));
    }
    if (d % 3 === 0) p.light(-d, 0, c, 0.3 * a * (1 - u * 0.5));
  }
  // the soft glows left along the path, each swelling and fading: the model's genericglow5
  if (K.halo) {
    const life = 0.75, cap = Math.min(life, (tail * 0.9) / v);
    cycle(t, 0.6, 4, S + 3, cap, (age, L, R) => {
      const q = age / L, x = -age * (tail * 0.9) / cap, y = R.range(-0.8, 0.8);
      const r = tri(0.85, 1.6, 0.85, q) * 1.4, a = tri(K.haloA[0], K.haloA[1], K.haloA[2], q), c = ramp3(K.halo, q);
      p.glow(x, y, r * 3.2, c, 0.4 * a);
      p.disc(x, y, r, c, 0.5 * a);
    });
  }
  // the two flare emitters' specks, drifting off the path and fading
  K.flares.forEach((F, j) => {
    cycle(t, 0.5, j ? 3 : 5, S + 9 + j, 0.5, (age, L, R) => {
      const q = age / L, x = -R.range(3, tail * 0.9) + R.range(-1, 1), y = R.range(-3, 3) * (0.5 + q), c = ramp3(F, q);
      p.dot(x, y, c, tri(1, 1, 0, q));
      p.light(x, y, c, 0.25 * (1 - q));
    });
  });
  // the glow at the head
  if (K.halo) {
    const c = ramp3(K.halo, 0.65);
    p.glow(-2, 0, 8, c, 0.55);
    p.glow(0, 0, 4, ramp3(K.halo, 1), 0.4);
  }
}

/** A gun's slug where an arrow would fly: a small white-hot round in a pale rim. */
export function slug(p) {
  const C = [hex("#7a5a2a"), hex("#b8863c"), hex("#ffd27a"), hex("#fff3c8")];
  p.px(-1, -1, C[2]);
  p.px(-2, -1, C[2]);
  p.px(-1, 1, C[1]);
  p.px(-2, 1, C[1]);
  for (let x = -3; x <= 0; x++) p.px(x, 0, WHITE);
  p.px(-3, -1, C[1]);
  p.px(-3, 1, C[0]);
}

/** What flies: the hunter's arrow, or the gun's slug (`o.shape`). */
export function projectile(p, t, o) {
  if (o.shape === "bullet") slug(p);
  else arrowBody(p, t, { ...o, ...AMMO });
}

/** The options every shot missile takes: the flight's speed (px a second: how fast the wake falls behind), the wake's length, the ammo. */
export const SHOT_OPTIONS = { speed: 140, tail: 30, shape: "arrow", seed: 3 };

/**
 * The impact of the Multi-Shot's and the Tranquilizing Shot's models (multishot_impact, blindingshot_impact: the same two emitters in
 * two colourings), on the struck point: a shower of specks (a flare, up to 100 a second swelling over the first 0.27 s, 27 px a second
 * in every direction for a second, their colour going through three steps) and a few spinning arms (gradient64flipa, 10 a second,
 * 40 px a second, a pixel and a half) that light up and shrink. `K`: `speck` and `arm` (3 colours each).
 * On purpose: the client's specks are under a pixel and its arms are a pixel and a half: here a pixel each and the arms four.
 */
export function shower(p, t, o, K) {
  const S = o.seed;
  // the first instant: a small cold flash where the arrow bites
  if (t < 0.09) p.glow(0, 0, 8, ramp3(K.arm, 0.5), 0.5 * (1 - t / 0.09));
  // the specks: born over the first 0.37 s, thickest near 0.27, thrown out and slowing as they fade
  for (let i = 0; i < 22; i++) {
    const R = rng(S, i), born = 0.03 + Math.pow(R.next(), 0.8) * 0.32, life = 0.55 * R.range(0.8, 1.2), age = t - born;
    if (age < 0 || age >= life) continue;
    const q = age / life, a = R.range(-Math.PI * 0.95, Math.PI * 0.25), sp = 27 * R.range(0.8, 1.25) * 1.5;
    const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp, age, 25, 2.2), c = ramp3(K.speck, q);
    p.dot(x, y, c, Math.min(1, 2.2 * (1 - q * q)));
    p.light(x, y, c, 0.35 * (1 - q * q));
  }
  // the arms: a few spinning four-pointed glints thrown out, brightening to their middle and shrinking
  for (let i = 0; i < 3; i++) {
    const R = rng(S + 5, i), born = 0.07 + i * 0.09 + R.range(0, 0.04), life = 0.5, age = t - born;
    if (age < 0 || age >= life) continue;
    const q = age / life, a = R.range(-Math.PI * 0.9, Math.PI * 0.1), sp = 40 * R.range(0.8, 1.1);
    const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp, age, 0, 2.5), c = ramp3(K.arm, q);
    const size = Math.sin(q * Math.PI) * 3.2 + 0.4, spin = -2 * age * Math.PI * 2 * 0.5 + i;
    for (let k = 0; k < 4; k++) {
      const th = spin + (k * Math.PI) / 2, L = size;
      p.line(x, y, x + Math.cos(th) * L, y + Math.sin(th) * L, c, 0.9 * (1 - q * 0.5));
    }
    p.px(x, y, WHITE);
    p.glow(x, y, 3 + size, c, 0.4 * (1 - q));
  }
}
export const lerp3 = tri;
export { ramp3, clamp };
