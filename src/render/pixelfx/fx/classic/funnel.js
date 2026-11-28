import { fit, cycle, TAU, WHITE, fract, hex } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { run, hazeEllipse } from "./_areas.js";

// The warlock's channels between two bodies (Drain Life, Drain Soul, Drain Mana, Health Funnel), read from the classic client's
// lifetap_state_chest.m2 / soulfunnel_impact_chest.m2 / manafunnel_impact_chest.m2: the same model, tinted. The client's channel is a
// state on each end (a starflash mesh at the chest of the caster and of the target, its bone scaling it up and down, with slow
// flare motes drifting off it and short tapered streaks, gradient64flipa, thrown out of it in every direction, half a second each)
// and a procedural beam between them in the model's colour: #00e86d for Drain Life and Health Funnel (the body tint #1db015),
// #8400ff for Drain Soul, #31b4ff for Drain Mana. Here the beam is a rope of two braided strands round a wavering centre line with
// a swell of light travelling down it and motes riding it (flow -1 runs from the target to the hand: the drains; flow 1 runs to
// the target: Health Funnel), a starflash at each end (the receiving one larger and pulsing as the swell lands) and the streaks.
// style: "life" is the plain rope, "soul" slower with soft wisps in it (a soul leaving), "mana" quicker with winking diamonds, "flay"
// Mind Flay's (the priest's, the same manafunnel model and the same #31b4ff tint, flowing to the target): a livelier rope, soft wisps
// riding it and the client's black streaks (its gradient64flipa, alpha-blended black, 27 px/s) thrown out of both ends beside the bright
// ones, so that the end of the beam reads as something being torn rather than fed.

const D = 1.2;

export const meta = {
  name: "Funnel (drain / life / soul / mana)",
  desc: "A warlock channel between two bodies, looping: a braided rope with a swell of light running down it, a starflash and streaks at each end. flow -1 drains to the hand, 1 gives.",
  tags: ["classic", "channel", "funnel", "drain", "drain life", "drain soul", "drain mana", "health funnel", "warlock", "beam", "directional", "loop"],
  size: [130, 90],
  origin: [24, 45],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // dx, dy: the other body from the hand, updated every frame; flow: -1 toward the origin, 1 toward the target
  options: { palette: [], dx: 50, dy: 0, flow: -1, style: "life", seed: 11 },
};

/** The client's tints, dark to bright: Drain Life and Health Funnel's #00e86d, Drain Soul's #8400ff, Drain Mana's #31b4ff. */
export const FUNNEL_LIFE = ["#021a0c", "#05361a", "#0a6a30", "#10a247", "#00e86d", "#5cf59a", "#b6ffd2", "#f2fff7"];
export const FUNNEL_SOUL = ["#08020f", "#1a0638", "#3a0a7a", "#6a14c8", "#8400ff", "#b070ff", "#dcc0ff", "#fbf4ff"];
export const FUNNEL_MANA = ["#040e26", "#0a2a5e", "#0f4f9c", "#1c86e0", "#31b4ff", "#7cd2ff", "#c4ecff", "#ffffff"];
meta.options.palette = FUNNEL_LIFE;

const STYLE = {
  life: { amp: 1, speed: 1, wisps: 8, diamonds: 0 },
  soul: { amp: 1.35, speed: 0.5, wisps: 20, diamonds: 0 },
  mana: { amp: 0.7, speed: 1, wisps: 3, diamonds: 6 },
  flay: { amp: 1.25, speed: 1, wisps: 6, diamonds: 0, ink: 9 },
};

const INK = hex("#05061a");

/** The client's starflash: eight uneven rays round a white heart, the long ones on the diagonals, slowly turning. */
function starflash(p, x, y, r, C, a, rot) {
  if (a <= 0.02 || r < 1) return;
  p.glow(x, y, r * 2.1, C[4], 0.42 * a);
  p.glow(x, y, r * 0.9, C[6], 0.5 * a);
  for (let k = 0; k < 8; k++) {
    const g = rot + (k * TAU) / 8, len = r * (k % 2 ? 0.5 : 1) * (0.85 + 0.15 * Math.sin(k * 2.7 + rot * 3));
    for (let i = 1; i <= len; i++) {
      const u = i / len, c = u < 0.4 ? C[7] : u < 0.72 ? C[6] : C[5];
      tdot(p, x + Math.cos(g) * i, y + Math.sin(g) * i, c, a * (1 - u * 0.55));
    }
  }
  p.circle(x, y, Math.max(1, r * 0.22), C[6], a);
  p.px(x, y, WHITE);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), r = run(o), flow = o.flow >= 0 ? 1 : -1, ph = t / D, S = o.seed, st = STYLE[o.style] || STYLE.life;
  const amp = Math.min(5, 1.6 + r.L * 0.05) * st.amp;
  // the centre line: swings side to side, pinned at both ends; the phase runs with the flow, a whole number of turns a loop
  const turns = Math.max(1, Math.round(st.speed * 1));
  const wave = (s) => amp * Math.pow(Math.sin(Math.PI * s), 0.8) * Math.sin(s * TAU * 1.2 - flow * ph * TAU * turns);
  const at = (s, off = 0) => r.at(s, wave(s) + off * Math.sin(Math.PI * s) ** 0.6);
  const pulse = 0.85 + 0.15 * Math.sin(ph * TAU * 3);
  // the swell: a share of the rope that runs hotter as it travels
  const swell = (s) => {
    const c = flow > 0 ? fract(ph * 2) : 1 - fract(ph * 2);
    return Math.max(0, 1 - Math.abs(s - c) * 6);
  };

  // soft light along the rope
  const N = 8;
  for (let i = 0; i < N; i++) {
    const [x0, y0] = at(i / N), [x1, y1] = at((i + 1) / N);
    p.glowLine(x0, y0, x1, y1, 11, C[4], 0.28 * pulse);
    p.glowLine(x0, y0, x1, y1, 4, C[6], 0.18 * pulse);
  }
  // soul: soft wisps, a soul leaving, riding the rope
  cycle(t, D, st.wisps, S + 7, 0.95, (age, L, R) => {
    const q = age / L, s = flow > 0 ? q : 1 - q, [x, y] = at(s, R.range(-4, 4)), a = Math.sin(q * Math.PI);
    hazeEllipse(p, x, y, 2.5 + a * 3, 2 + a * 2.2, C[4], a * (st.wisps > 10 ? 0.5 : 0.35));
  });

  // the rope: two strands braided round the centre line, bright on the near side, dim behind
  const steps = Math.ceil(r.L * 0.7);
  for (let side = 0; side < 2; side++) {
    let prev = null;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps, env = Math.min(1, Math.sin(Math.PI * s) * 4), a0 = s * TAU * 1.7 - flow * ph * TAU * 2 + side * Math.PI;
      const cur = at(s, Math.sin(a0) * 2.6), front = Math.cos(a0) > 0, h = swell(s);
      if (prev) {
        const c = h > 0.5 ? WHITE : front ? (h > 0.15 ? C[7] : C[6]) : C[3];
        p.line(prev[0], prev[1], cur[0], cur[1], c, env * (front ? 1 : 0.65));
        if (front) p.line(prev[0], prev[1] + 1, cur[0], cur[1] + 1, h > 0.3 ? C[6] : C[4], env * 0.5);
      }
      prev = cur;
    }
  }
  // motes riding the rope toward whoever receives, brightening as they near them
  cycle(t, D, Math.round(14 + r.L * 0.25), S, (g) => g.range(0.45 * st.speed + 0.15, 0.8), (age, L, R) => {
    const q = age / L, s = flow > 0 ? q : 1 - q, s2 = flow > 0 ? Math.max(0, q - 0.05) : Math.min(1, 1 - q + 0.05), lane = R.range(-3.5, 3.5);
    const [x, y] = at(s, lane), [tx, ty] = at(s2, lane), a = Math.min(1, q * 6) * Math.min(1, (1 - q) * 3.5) ** 0.7;
    tdot(p, tx, ty, C[5], a * 0.7);
    tdot(p, x, y, q > 0.7 ? WHITE : q > 0.35 ? C[7] : C[6], a);
    if (R.chance(0.35)) tdot(p, x + 1, y, C[5], a * 0.7);
    p.light(x, y, C[5], 0.3 * a);
  });
  // mana: diamonds winking along the rope
  cycle(t, D, st.diamonds, S + 3, 0.5, (age, L, R) => {
    const q = age / L, s = R.range(0.1, 0.9), [x, y] = at(s, R.range(-3, 3)), a = Math.sin(q * Math.PI);
    twinkle(p, x, y, 1.6, C, a);
  });

  // the ends: a starflash each (the receiver larger, pulsing as the swell lands), slow flare motes and streaks thrown out of it
  const ends = [[0, 0, flow < 0], [r.dx, r.dy, flow > 0]];
  ends.forEach(([ex, ey, recv], e) => {
    const arrive = swell(recv ? (flow > 0 ? 0.98 : 0.02) : 0.5) * (recv ? 1 : 0);
    const R0 = (recv ? 10 : 7) + arrive * 2.5, rot = (e ? -1 : 1) * ph * TAU * (recv ? 1 : -1) * 0.5 * Math.max(1, turns) + e;
    starflash(p, ex, ey, R0 * (0.85 + 0.15 * Math.sin(ph * TAU * 3 + e)), C, 1, rot);
    // the client's streaks: tapered, every direction, 0.5 s, a dozen px
    cycle(t, D, recv ? 10 : 7, S + 20 + e * 9, 0.5, (age, L, R) => {
      const q = age / L, g = R.range(0, TAU), d0 = R0 * 0.5, d = d0 + q * R.range(8, 14), a = Math.sin(Math.PI * Math.min(1, q * 1.4)) ** 0.8;
      for (let k = 0; k < 4; k++) {
        const dd = d - k * 1.2;
        if (dd < d0) continue;
        tdot(p, ex + Math.cos(g) * dd, ey + Math.sin(g) * dd * 0.8, k === 0 ? C[7] : k < 3 ? C[6] : C[4], a * (1 - k * 0.2));
      }
    });
    // flay: the client's black streaks, thrown out beside the bright ones
    cycle(t, D, (st.ink || 0) * (recv ? 1 : 0.6), S + 60 + e * 5, 0.5, (age, L, R) => {
      const q = age / L, g = R.range(0, TAU), d0 = R0 * 0.35, d = d0 + q * R.range(9, 16), a = Math.sin(Math.PI * Math.min(1, q * 1.4)) ** 0.8;
      for (let k = 0; k < 5; k++) {
        const dd = d - k * 1.2;
        if (dd < d0) continue;
        p.disc(ex + Math.cos(g) * dd, ey + Math.sin(g) * dd * 0.8, 1.1 - k * 0.12, INK, a * (1 - k * 0.15) * 0.85);
      }
    });
    // flare motes drifting off slowly
    cycle(t, D, 5, S + 40 + e * 7, 1.0, (age, L, R) => {
      const q = age / L, g = R.range(0, TAU), d = 3 + q * 15 * R.range(0.5, 1), a = Math.sin(Math.PI * q);
      tdot(p, ex + Math.cos(g) * d, ey + Math.sin(g) * d * 0.8 - q * 3, C[5], a * 0.8);
    });
  });
}
