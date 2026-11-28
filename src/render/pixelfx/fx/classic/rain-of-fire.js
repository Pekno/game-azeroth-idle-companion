import { fit, cycle, fly, flyV, smooth, ease, noise2, hash, TAU, WHITE, mix, hex, clamp } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";
import { floorGlow, dotEllipse, hazeEllipse } from "./_areas.js";
import { hotFirst, firePuff, smokePuff, ember } from "../fire/_lib.js";

// Rain of Fire, read from the classic client's spells/rainoffire_impact_base.m2 (3.3 s, at the area's base) and the immolate
// burn it shares: each meteor is a thick orange cloud streak (clouds8x8, #ff9c00 → #ff5400 → red, 8 px wide, thrown at 200 px/s,
// a sixth of a second of it hanging in the air) that falls for ~0.9 s and lands in a flash: a ring of radial streaks (shockwave10a)
// swells on the ground, flares (#ffba00 → #d10000) are thrown up and fall back, a red-gold glow bursts (red_glow2), grey-brown
// toon smoke curls up (toonsmoke16, #a56023 → grey) and a patch of molten rock (moltenrock, the cracked lava texture, opaque) glows
// where it fell. Loops, as the channel does: meteors keep falling across the whole area, the ground under it glows with lava.
// Here the lava is a translucent crust so the floor shows through, and the rain is denser than one client model's.

const D = 2.4;

export const meta = {
  name: "Rain of Fire (meteors over a pack)",
  desc: "A channeled fire area, looping: lava glows on the ground while fiery meteors with thick orange trails fall and land in a flash, a ring, embers and smoke.",
  tags: ["classic", "warlock", "rain of fire", "fire", "area", "rain", "meteor", "lava", "ground", "channel", "loop"],
  size: [176, 140],
  origin: [88, 124],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  // w: the area's width in px (the pack's); h: where the meteors fall from; density: meteors per second, 1 = 11 for a 56 px area
  options: { palette: SCHOOL.fire, w: 56, h: 104, density: 1, seed: 41 },
};

const SOOT = hex("#2a1714"), ASH = hex("#160806"), SMOKE = hex("#6b5546");
/** The floor's squash: a ring on the ground is this much flatter than round. */
const SY = 0.34;

/** The pack's lava: a disc of crust (rx, ry) with cracks: the distance to the nearest cell centre against the second nearest. */
function crack(x, y, seed) {
  const S = 9, cx = Math.floor(x / S), cy = Math.floor(y / S);
  let f1 = 1e9, f2 = 1e9;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const h = hash(cx + i, cy + j, seed);
      const px = (cx + i + 0.15 + 0.7 * ((h & 1023) / 1023)) * S, py = (cy + j + 0.15 + 0.7 * (((h >>> 10) & 1023) / 1023)) * S;
      const d = Math.hypot(x - px, y - py);
      if (d < f1) [f1, f2] = [d, f1];
      else if (d < f2) f2 = d;
    }
  return f2 - f1;
}

/** Where the lava lies: its radii. */
const lavaR = (o) => [o.w * 0.56 + 8, (o.w * 0.56 + 8) * SY];

function lava(p, t, o, C) {
  const [rx, ry] = lavaR(o), ph = (t / D) * TAU;
  p.shade(-rx - 3, -ry - 3, rx + 3, ry + 3, (x, y, out) => {
    const d = Math.hypot(x / rx, y / ry);
    // the rim torn in spikes, as the client's texture
    const rim = 1 + 0.1 * noise2(Math.atan2(y / ry, x / rx) * 4, 0.5, o.seed) + 0.05 * Math.sin(Math.atan2(y, x) * 11 + o.seed);
    if (d > rim) return;
    const edge = clamp((rim - d) / 0.35);
    // the cracks glow in turn, a slow shimmer through whole turns of the loop
    const c0 = crack(x + 60, y / 0.5 + 60, o.seed + 1);
    const sh = 0.7 + 0.3 * Math.sin(ph * 2 + (x * 0.23 + y * 0.9)) * Math.sin(ph + x * 0.11);
    if (c0 < 0.8) {
      const heat = (0.5 + 0.3 * (1 - d)) * sh;
      tdot(p, x, y, heat > 0.6 ? C[5] : heat > 0.42 ? C[4] : C[3], 0.65 * edge);
      out.l = C[4];
      out.k = 0.1 * edge * sh;
    } else {
      tdot(p, x, y, d > rim - 0.2 ? ASH : mix(SOOT, C[2], 0.25 * (1 - d)), 0.3 * edge);
    }
  });
  floorGlow(p, 0, 0, rx * 1.05, ry * 1.25, C[3], 0.4 + 0.07 * Math.sin(ph * 3));
}

/** A meteor's plan: where it lands, how long it falls. The same numbers every period. */
function plan(R, o) {
  const w = o.w, xl = R.range(-w / 2 - 2, w / 2 + 2), end = R.range(-4, 5), v = 200 * R.range(0.85, 1.15), top = -o.h;
  return { xl, end, top, tf: (end - top) / v, big: R.chance(0.28), a: R.next(), b: R.next() };
}

/** The falling meteor: a hot head, a thick orange cloud streak stretched behind it, red at its end. */
function meteor(p, q, age, C) {
  const u = age / q.tf, e = 0.3 * u + 0.7 * u * u, y = q.top + (q.end - q.top) * e, x = q.xl - 0.42 * (q.end - y);
  const sl = 0.42, n = Math.hypot(sl, 1), ux = sl / n, uy = 1 / n, a = smooth(q.top, q.top + 22, y);
  const L = q.big ? 20 : 15, r = q.big ? 2.4 : 1.8;
  // the streak: a translucent orange cloud, then a lit core, cooling to red at the tail
  for (let i = L; i >= 1; i--) {
    const k = i / L, tx = x - ux * i * 1.2 + Math.sin(i * 0.7 + q.a * 9) * 0.45, ty = y - uy * i * 1.2;
    p.disc(tx, ty, r * (1 - k * 0.55) + 0.6, k < 0.4 ? C[4] : C[3], a * 0.3 * (1 - k));
    const c = k < 0.2 ? C[6] : k < 0.45 ? C[5] : k < 0.75 ? C[4] : C[3];
    tdot(p, tx, ty, c, a * (1 - k) * 0.95);
    if (k < 0.55) tdot(p, tx + 1, ty, k < 0.3 ? C[5] : C[4], a * (0.55 - k));
    if (k < 0.4) tdot(p, tx - 1, ty, C[4], a * (0.4 - k) * 1.6);
  }
  // sparks shed along it
  if (q.b > 0.4) tdot(p, x - ux * 7 + 2, y - uy * 7 + 3 * Math.sin(age * 40), C[6], a * 0.8);
  p.glowLine(x, y, x - ux * 14, y - uy * 14, 5, C[4], 0.3 * a);
  p.circle(x, y, r + 0.7, C[4], a);
  p.circle(x, y, r, C[6], a);
  p.px(x, y, WHITE);
  p.glow(x, y, q.big ? 13 : 10, C[4], 0.55 * a);
}

/** The landing: the flash, the ring on the floor, flares thrown up, flames, a scorch that glows and a puff of smoke. */
function land(p, q, la, C, H) {
  const x = q.xl, y = q.end, L = 1.3;
  if (la >= L) return;
  // the flash
  if (la < 0.09) {
    const u = 1 - la / 0.09, R = q.big ? 5 : 4;
    p.circle(x, y - 1, R * u + 1, C[6]);
    p.circle(x, y - 1, (R - 1.6) * u + 0.6, WHITE);
  }
  p.glow(x, y - 2, q.big ? 24 : 19, C[4], 0.7 * Math.exp(-la * 6.5));
  // the ring of radial streaks (the client's shockwave) spreading on the floor
  if (la < 0.38) {
    const k = la / 0.38, r = (q.big ? 11 : 8) * ease.outQuad(k) + 1;
    dotEllipse(p, x, y, r, r * SY, k < 0.3 ? C[7] : k < 0.6 ? C[5] : C[3], 1 - k, false);
    dotEllipse(p, x, y, r + 1.5, (r + 1.5) * SY, C[4], (1 - k) * 0.6, false);
  }
  // flame thrown up, cooling as it rises
  for (let j = 0; j < (q.big ? 5 : 3); j++) {
    const fl = 0.16 + 0.12 * ((q.b * 5 + j * 0.31) % 1);
    if (la > fl) continue;
    const a = -Math.PI / 2 + (j - 1.5) * 0.75 + (q.a - 0.5) * 0.5, sp = 38 + 26 * ((q.a * 3 + j * 0.2) % 1);
    const [fx, fy] = fly(x, y - 1, Math.cos(a) * sp, Math.sin(a) * sp, la, 140, 3);
    firePuff(p, fx, Math.min(fy, y), 1 - la / fl, (q.big ? 2.5 : 1.9) * (1 + (la / fl) * 0.4), (q.b + j * 0.2) % 1, H, 0.1);
  }
  // flares (the client's, #ffba00 → red) thrown up and falling back
  for (let s = 0; s < (q.big ? 6 : 4); s++) {
    const a = -Math.PI / 2 + (s - 1.5) * 0.7 + (q.b - 0.5) * 0.6, sp = 62 + 50 * ((q.a * 5 + s * 0.27) % 1), life = 0.4 + 0.1 * s;
    if (la > life) continue;
    const [sx, sy] = fly(x, y - 1, Math.cos(a) * sp, Math.sin(a) * sp, la, 400, 1.2), [vx, vy] = flyV(Math.cos(a) * sp, Math.sin(a) * sp, la, 400, 1.2);
    if (sy > y + 1) continue;
    const v = Math.hypot(vx, vy) || 1, Ls = Math.min(4, v / 30), kk = la / life;
    p.line(sx, sy, sx - (vx / v) * Ls, sy - (vy / v) * Ls, kk < 0.45 ? C[6] : C[4], 1 - kk * kk);
    tdot(p, sx, sy, kk < 0.6 ? C[7] : C[5], 1 - kk);
    p.light(sx, sy, C[4], 0.3 * (1 - kk));
  }
  // the scorch: molten rock glowing where it fell, going dark
  const sk = smooth(0, 0.1, la) * (1 - smooth(0.5, L, la));
  if (sk > 0.02) {
    const rr = q.big ? 5.5 : 4;
    p.ellipse(x, y + 0.5, rr, rr * SY * 1.3, mix(ASH, C[2], 0.5 * sk), 0.55 * sk);
    p.ellipse(x, y + 0.5, rr * 0.6, rr * SY * 0.8, la < 0.6 ? C[4] : C[3], 0.7 * sk);
  }
  // an ember lifting off it, and grey-brown smoke curling up
  if ((q.a * 13) % 1 > 0.45) ember(p, x + (q.b - 0.5) * 6 + Math.sin(la * 9) * 1.4, y - 2 - la * 20, 1 - la / L, 1, [C[7], C[5], C[4], C[2]], q.a * 40 + la * 30);
  if (la > 0.1) smokePuff(p, x + Math.sin(la * 6 + q.a * 6) * 1.6, y - 5 - (la - 0.1) * 24, 1 - (la - 0.1) / 1.1, q.big ? 3.2 : 2.5, mix(SMOKE, C[2], 0.25));
}

function drops(p, t, o, C, back) {
  const H = hotFirst(fit(o.palette, 9)), n = Math.round(11 * (o.w / 56) * D * (o.density ?? 1)), life = (o.h + 5) / (200 * 0.85) + 0.02 + 1.3;
  cycle(t, D, n, o.seed, life, (age, L, R) => {
    const q = plan(R, o);
    // the far rows (landing behind the bodies' feet) behind them, the near rows in front
    if (q.end < -0.5 !== back) return;
    if (age < q.tf) meteor(p, q, age, C);
    else land(p, q, age - q.tf, C, H);
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), [rx, ry] = lavaR(o);
  lava(p, t, o, C);
  drops(p, t, o, C, true);
  // thin dark smoke low over the burning ground
  cycle(t, D, Math.round(8 * (o.w / 56)), o.seed + 21, 1.8, (age, L, R) => {
    const q = age / L, x = R.range(-rx, rx) * 0.9 + (q - 0.5) * 8, a = Math.sin(q * Math.PI);
    hazeEllipse(p, x, -5 - q * 8, 6 + q * 3, 5 + q * 2, mix(hex("#3a3340"), C[2], 0.3), a * 0.26);
  });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), [rx] = lavaR(o);
  drops(p, t, o, C, false);
  // embers rising off the burning ground
  cycle(t, D, Math.round(9 * (o.w / 56)), o.seed + 41, 1.3, (age, L, R) => {
    const q = age / L, x = R.range(-rx, rx) * 0.9 + Math.sin(q * 6 + R.range(0, TAU)) * 2, y = R.range(-2, 3) - q * R.range(14, 30);
    ember(p, x, y, 1 - q, 1, [C[7], C[6], C[5], C[3]], R.range(0, 40) + q * 30);
  });
}
