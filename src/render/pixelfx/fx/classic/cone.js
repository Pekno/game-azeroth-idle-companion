import { fit, stream, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";

// A spell sprayed in a cone from the hand (Cone of Cold, a dragon's breath), read from the classic client's own cone model and
// turned into a quick tornado: in the client, the snow emitters sit tilted on bones that spin round the cone's axis (a turn every
// 0.8 s), so the snow corkscrews out, and the clouds swell from nothing as they rush away (each lives 0.4 s, white → pale blue
// → violet) with star sparks flung in a 45° cone. Here everything rides a helix round the axis, faster than the client's so it
// reads at a glance, three strands of wind give the vortex its shape, and the spiral's near side is brighter than its far side.

const EMIT = 0.45, D = 1.2;
/** Turns a second round the axis, and turns along the cone's length. */
const SPIN = 3.5, TWIST = 1.25;

export const meta = {
  name: "Cone (hand spray)",
  desc: "A quick tornado sprayed from the hand, facing right: a palm flash, then a twisting cone of school-coloured clouds, wind strands, sparks and flakes over `reach` px.",
  tags: ["classic", "cone", "cone of cold", "breath", "spray", "tornado", "vortex", "aoe", "frost", "school", "one-shot"],
  size: [200, 96],
  origin: [16, 52],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // reach: how far the cone runs (px, up to 150); flakes: the snowflakes (frost), 0 for a breath of another school
  options: { palette: [...SCHOOL.frost], reach: 96, flakes: 1, seed: 6 },
};

/** The client's Cone of Cold colours, dark to bright: violet shade, blue body, white heart. */
export const CONE_FROST = ["#0c0a30", "#1e1a78", "#2d27b0", "#4a3ee6", "#6274ff", "#97d2ff", "#defffa", "#ffffff"];
meta.options.palette = CONE_FROST;

/** The cone's radius at distance d along the axis (px), for a reach R. */
const widthAt = (d, R) => 2 + d * 0.3 * Math.min(1, 96 / R + 0.15);

/**
 * A point of the helix: d along the axis, at angle g round it, at f of the cone's radius. The vertical is the angle's sine
 * (squashed below the hand, where the floor is); a sliver of the angle's cosine leans it along the axis, for depth.
 * Returns [x, y, near], near 0 (far side) .. 1 (near side).
 */
function helix(d, g, f, R) {
  const r = widthAt(d, R) * f, s = Math.sin(g), c = Math.cos(g);
  return [d + c * r * 0.2, s * r * (s > 0 ? 0.72 : 1), 0.5 + 0.5 * c];
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, R = Math.min(150, o.reach), k = R / 96;
  const on = 1 - seg(t, EMIT - 0.05, EMIT + 0.1);
  const spin = (age) => age * SPIN * TAU;
  const twist = (d) => -(d / R) * TWIST * TAU;

  // the hand: a pool of the school's light while it pours, a white flash on release
  p.glow(0, 0, 16, C[5], 0.5 * on + 0.6 * Math.exp(-t * 14));
  p.glow(R * 0.45, 0, R * 0.5, C[4], 0.1 * on * seg(t, 0, 0.12));
  if (t < 0.08) {
    p.circle(0, 0, 4 * (1 - t / 0.08) + 1.5, C[6]);
    p.circle(0, 0, 2.5 * (1 - t / 0.08) + 0.5, WHITE);
  }
  if (t < 0.16) sparkle(p, 0, 0, 9 * (1 - t / 0.16) + 1, C[6], C[5], 0.7);
  if (on > 0) {
    p.circle(0, 0, 1.6, C[6], on);
    p.px(0, 0, WHITE);
  }

  // the wind: five strands corkscrewing out of the hand at different widths, broken into gusts that race out along them, their
  // head reaching the reach at once, their tail let go after the cast
  const head = R * ease.outCubic(seg(t, 0, 0.16)), tail = R * ease.inQuad(seg(t, EMIT - 0.05, EMIT + 0.3));
  const STRANDS = [[0, 1], [0.21, 0.62], [0.47, 0.9], [0.66, 0.5], [0.83, 0.78]];
  if (head > tail + 1)
    for (let s = 0; s < STRANDS.length; s++) {
      const [ph, w] = STRANDS[s], g0 = ph * TAU + spin(t);
      for (let d = Math.max(2, tail); d < head; d += 0.6) {
        const gust = (((d - t * R * 2.6) / (22 + 5 * s) + ph * 3) % 1 + 1) % 1;
        if (gust > 0.8) continue;
        const [x, y, near] = helix(d, g0 + twist(d) * (0.9 + 0.05 * s), w, R);
        const ends = Math.min(1, (d - tail) / 10) * Math.min(1, (head - d) / 14) * Math.sin((gust / 0.8) * Math.PI) ** 0.5;
        const a = ends * (0.25 + 0.75 * near * near) * (1 - 0.35 * (d / R)) * (0.55 + 0.45 * w);
        const c = near > 0.8 ? C[7] : near > 0.55 ? C[6] : near > 0.3 ? C[5] : C[4];
        tdot(p, x, y, c, a);
        if (near > 0.6) p.light(x, y, C[5], 0.12 * a);
      }
    }

  // the clouds: born at the hand, swelling from nothing as they rush out in their 0.4 s, each riding the vortex; additive in the
  // client: mostly light, a thin translucent body, dimmer and smaller on the far side
  stream(t, 0, EMIT, 90, S, (g) => g.range(0.34, 0.44), (age, life, Rn) => {
    const q = age / life, d = R * q * Rn.range(0.85, 1.02), g = Rn.range(0, TAU) + spin(age) + twist(d);
    const [x, y, near] = helix(d, g, Rn.range(0.45, 1), R);
    const big = Rn.pick([5, 6, 8, 9, 11, 14]) * k * (0.8 + 0.2 * near);
    const r = big * q + 0.5, fade = (q < 0.7 ? 1 : 1 - (q - 0.7) / 0.3) * (0.55 + 0.45 * near);
    const body = q < 0.25 ? C[6] : q < 0.55 ? C[5] : q < 0.8 ? C[4] : C[3];
    p.glow(x, y, r * 1.5 + 2, q < 0.4 ? C[5] : C[4], 0.24 * fade);
    p.disc(x, y, r, body, 0.12 * fade);
    p.disc(x, y, r * 0.72, body, 0.15 * fade);
    p.disc(x - r * 0.18, y - r * 0.22, r * 0.42, q < 0.5 ? C[7] : C[6], 0.2 * fade);
  });

  // the sparks: star glints thrown round the vortex, faster than it turns, braking hard as they go out
  stream(t, 0.02, EMIT, 100, S + 1, (g) => g.range(0.35, 0.6), (age, life, Rn, i) => {
    const q = age / life, v = Rn.range(0.55, 1.08), d = R * 1.05 * v * (1 - Math.exp(-age * 3.2)) / (1 - Math.exp(-life * 3.2));
    const g = Rn.range(0, TAU) + spin(age) * 1.3 + twist(d);
    const [x, y, near] = helix(d, g, Rn.range(0.6, 1.2), R);
    const al = Math.sin(Math.min(1, q * 2) * Math.PI * 0.5) * (1 - q * q) * (0.4 + 0.6 * near);
    const c = q < 0.35 ? C[7] : q < 0.65 ? C[6] : C[5];
    tdot(p, x, y, c, al);
    if (i % 7 === 0 && q > 0.2 && q < 0.7) {
      tdot(p, x - 1, y, C[5], al * 0.7);
      tdot(p, x + 1, y, C[5], al * 0.7);
      tdot(p, x, y - 1, C[5], al * 0.7);
      tdot(p, x, y + 1, C[5], al * 0.7);
    }
    p.light(x, y, C[5], 0.3 * al);
  });

  // the flakes: snow wound tight round the axis (the client's tilted emitters on their spinning bones), slower, drifting on
  if (o.flakes)
    stream(t, 0.04, EMIT, 44, S + 2, (g) => g.range(0.5, 0.75), (age, life, Rn) => {
      const q = age / life, d = R * Rn.range(0.5, 0.95) * (1 - Math.exp(-age * 4)), g = Rn.range(0, TAU) + spin(age) * 0.8 + twist(d);
      const [x, y, near] = helix(d, g, Rn.range(0.2, 0.6), R);
      const al = Math.sin(q * Math.PI) * (0.5 + 0.5 * near), c = q < 0.4 ? C[7] : q < 0.7 ? C[6] : C[5];
      tdot(p, x, y + q * 3, c, al);
    });
}
