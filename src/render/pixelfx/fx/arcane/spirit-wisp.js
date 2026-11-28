// Spirit wisp: a ball of raw blue energy drifting over the ground, with no outline and no face. Its body is a field of soft lumps
// turning round a white-hot heart, mottled by scrolling noise and cut into hard ramp steps with dithered edges: the outer steps are
// translucent, so it dissolves into its own light instead of ending on a rim. Fine filaments flick off it and it lights the floor.
import { fit, cycle, rng, tileFbm, tileNoise, smooth, clamp, wrap, TAU, WHITE } from "../../core/index.js";
import { tone } from "./_lib.js";

const D = 12;
// Whole numbers, or the loop shows a seam: how many noise cells the body's mottling and warp scroll through per loop.
const MOTTLE = 9, WARP = 7;

export const meta = {
  name: "Spirit wisp",
  desc: "A faceless ball of blue energy adrift: lumps of light turn round a white heart, its edge melts into glow, filaments flick off it and it lights the floor.",
  tags: ["arcane", "wisp", "spirit", "energy", "orb", "ghost", "flying", "magic", "loop"],
  size: [112, 96],
  origin: [56, 88],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  options: {
    palette: ["#061650", "#0a2a94", "#1250dc", "#1d86ff", "#35c0ff", "#82eaff", "#d2fbff", "#ffffff"],
    // how high it floats over its anchor, how far it wanders each way (px), and the body's scale
    hover: 30,
    wander: 14,
    size: 1,
    seed: 1,
  },
};

/** Where it is at time t, from t alone: a slow wander with a gentle bob on it. */
function at(t, o) {
  const a = (t / D) * TAU;
  return {
    x: o.wander * (Math.sin(a) + 0.32 * Math.sin(3 * a + 1)),
    y: -o.hover + 0.36 * o.wander * Math.sin(2 * a + 0.6) + 1.6 * Math.sin(7 * a),
  };
}

/** The lumps of the body this frame: a round soft mass, shallow lobes turning under its surface, and small knots that swell out of the rim and sink back. */
function lumps(ph, S, size) {
  const out = [{ x: 0, y: 0, w: 1.3, s: 8.6 * size }];
  for (let i = 0; i < 5; i++) {
    const r = rng(S * 13 + 3, i), a0 = r.range(0, TAU), turns = r.chance(0.5) ? 1 : -1, rad = r.range(5, 8), w0 = r.range(0.2, 0.36), s = r.range(2.8, 4);
    const a = a0 + turns * ph * TAU, q = rad + 1.2 * Math.sin(ph * TAU * (2 + i) + a0);
    out.push({ x: Math.cos(a) * q * size, y: Math.sin(a) * q * size, w: w0, s: s * size });
  }
  for (let i = 0; i < 5; i++) {
    const r = rng(S * 13 + 5, i), a0 = r.range(0, TAU), n = 2 + (i % 3), off = r.next(), s = r.range(1.5, 2.1);
    const up = Math.max(0, Math.sin((ph * n + off) * TAU)), a = a0 + ph * TAU;
    out.push({ x: Math.cos(a) * (9.5 + 3 * up) * size, y: Math.sin(a) * (9.5 + 3 * up) * size, w: 0.12 + 0.62 * up, s: s * size });
  }
  return out;
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, Z = o.size, ph = t / D, { x: X, y: Y } = at(t, o);
  const flick = 0.96 + 0.04 * tileNoise(ph * 60, 0.5, 60, 0, S + 2), L = lumps(ph, S, Z), R = 19 * Z;
  // the ramp the body is cut from: mostly blue and cyan, white kept for the heart alone
  const BODY = [C[3], C[3], C[4], C[4], C[5], C[5], C[6], C[7]];

  // motes it sheds behind it, hanging in the air and rising slowly
  cycle(t, D, 26, S * 7 + 1, (g) => g.range(1.2, 2.4), (age, life, r) => {
    const q = at(wrap(t - age, D), o), u = age / life, an = r.range(0, TAU), rad = r.range(5, 13) * Z;
    const x = q.x + Math.cos(an) * rad + Math.sin(age * r.range(1.5, 3) + an) * 1.6, y = q.y + Math.sin(an) * rad - age * r.range(5, 13);
    const a = Math.sin(u * Math.PI);
    p.dot(x, y, a > 0.7 ? C[5] : C[4], a);
    p.glow(x, y, 3, C[3], 0.2 * a);
  });

  // the body
  p.shade(X - R, Y - R, X + R, Y + R, (x, y, out) => {
    const dx = (x - X) / Z, dy = (y - Y) / Z;
    if (dx * dx + dy * dy > 361) return;
    // the lumps are read through a slow warp, so the surface is never a clean circle
    const wx = tileNoise(dx * 0.17 + 7, dy * 0.17 - ph * WARP, 0, WARP, S + 3) * 1.5, wy = tileNoise(dx * 0.17 - ph * WARP, dy * 0.17 + 19, WARP, 0, S + 4) * 1.5;
    let F = 0;
    for (const b of L) {
      const ex = (dx + wx) * Z - b.x, ey = (dy + wy) * Z - b.y;
      F += b.w * Math.exp(-(ex * ex + ey * ey) / (b.s * b.s));
    }
    // mottling: bright clots and darker veins through the mass
    const m = tileFbm(dx * 0.3, dy * 0.3 + ph * MOTTLE, 0, MOTTLE, S + 11, 2);
    const I = F * (1 + 0.5 * m) * flick;
    if (I < 0.1) return;
    if (I < 0.36) {
      // the soft edge: real translucency, so the body melts into its halo
      const u = smooth(0.1, 0.36, I);
      p.blend(x, y, u > 0.6 ? C[3] : C[2], 0.1 + 0.62 * u);
      out.l = C[3];
      out.k = 0.05 + 0.1 * u;
      return;
    }
    const c = I > 1.42 ? WHITE : tone(BODY, clamp((I - 0.36) / 1.06), x, y, 0, 0.55);
    out.l = C[4];
    out.k = 0.04 + 0.1 * clamp((I - 0.36) / 1);
    return c;
  });

  // fine filaments flicked off the rim, thinning as they curl away
  cycle(t, D, 70, S * 7 + 2, (g) => g.range(0.3, 0.7), (age, life, r) => {
    const an = r.range(0, TAU), curl = r.range(-0.8, 0.8), r0 = r.range(6.5, 11) * Z, len = r.range(5, 12) * Z, u = age / life;
    const head = r0 + len * u, tail = r0 + len * Math.max(0, u - 0.55);
    const px = (q) => X + Math.cos(an + curl * (q / (r0 + len))) * q, py = (q) => Y + Math.sin(an + curl * (q / (r0 + len))) * q;
    const a = Math.sin(u * Math.PI);
    p.line(px(tail), py(tail), px(head), py(head), (k) => (k > 0.65 ? C[6] : C[4]), (k) => a * (0.45 + 0.55 * k));
    p.glow(px(head), py(head), 3, C[4], 0.3 * a);
  });

  // the light: a wide cold pool, a tighter one on the mass, a small hot heart
  p.glow(X, Y, 46 * Z, C[3], 0.3 * flick);
  p.glow(X, Y, 24 * Z, C[3], 0.26 * flick);
  p.glow(X, Y, 8 * Z, C[6], 0.3 * flick);
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), Z = o.size, { x: X, y: Y } = at(t, o), near = clamp(1 - (-Y - o.hover * 0.55) / (o.hover * 0.9));
  // the floor lit cold beneath it, flat with the ground, brighter as it dips
  for (let i = -5; i <= 5; i++) p.glow(X + i * 5 * Z, -1 + Math.abs(i) * 0.2, 13 * Z, C[4], (0.05 + 0.07 * near) * (1 - Math.abs(i) / 7));
}
