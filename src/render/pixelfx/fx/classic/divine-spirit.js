import { fit, seg, smooth, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { SPARK_GOLD, converge, starBurst, streakRing } from "./_priest-holy-buffs.js";

// Divine Spirit landing on its receiver, read from the classic client's own impact (spells/holyprotection_chest.m2, on the base, 1.77 s,
// its emitters and its one quad sitting 1.4 yd up the body, at the chest). A gathering and then a release. For the first 0.77 s a
// cloud of tiny specks (grad2db, 160 a second, white to #e6ad00 to #fcff00) is drawn in to the chest from a 9 px sphere at 30 px/s.
// From 0.63 s a rune circle (aurarune8: a ring with eight crosses, 20 px across growing to 28, tinted yellow, then pale lemon) stands
// in front of the chest and holds to 1.3 s; a glow (genericglow64, 12 to 17 px, #fbfd77 through #00caee to #ffc000) swells between 0.67
// and 0.97 s; and at 0.83 s, for 0.27 s, the release: a ring of blue radial streaks (shockwave10b, 15 to 20 px, #0078ff to #00fff6,
// turning), a yellow glow disc (genericglow2c, 15 to 20 px, #ffde00), 100 a second of stars (star5a) and 100 of star flashes
// (starflashyellow) thrown out at 13 px/s and slowing over 0.75 s, and 207 a second of gold specks (grad2db) blown out over 0.6 s.
// Here: the specks drawn in the same way, the rune circle an ellipse standing in front of the chest (the client's quad stands edge-on to
// a side view; it is turned a little towards us), turning slowly, the release the same with fewer, bigger stars.
// On purpose: the specks and stars are a pixel or two (the client's 0.2 to 1 px would vanish), the blue ring a little stronger than
// its 0.29 alpha so that the blue shows against the gold, and the rune circle's crosses are drawn as lit marks.

const D = 1.9;

export const meta = {
  name: "Divine Spirit",
  desc: "Divine Spirit: gold specks rush in to the chest, a pale rune circle stands up before it, then a blue ring, a yellow glow and a spray of stars burst out.",
  tags: ["classic", "holy", "priest", "buff", "divine spirit", "runes", "burst", "stars", "chest", "character", "one-shot"],
  size: [96, 80],
  origin: [48, 62],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the sparks' ramp (#ff9c00, #feff9c, white); rune: the rune circle's (the mesh's yellow to pale lemon); blue: the shockwave's; h: the body's height (px)
  options: {
    palette: SPARK_GOLD,
    rune: ["#2a2408", "#5e5410", "#9c8c20", "#d8c840", "#ecd450", "#fafc58", "#feffba", "#ffffff"],
    blue: ["#041436", "#08307a", "#0050c0", "#0078ff", "#00b4ff", "#00fff6", "#8accff", "#ffffff"],
    h: 28,
    seed: 15,
  },
};

const GATHER = ["#ffffff", "#e6ad00", "#fcff00"];
const STARS = ["#ff9c00", "#feff9c", "#ffffff"];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), Rn = fit(o.rune, 8), B = fit(o.blue, 8), cy = -o.h * 0.5, S = o.seed;

  // the gathering: specks drawn in to the chest from a 9 px sphere, 30 px/s, for 0.77 s, and the chest warming as they arrive
  const warm = smooth(0, 0.7, t) * (1 - smooth(0.85, 1.1, t));
  p.glow(0, cy, 6 + 3 * warm, C[3], 0.2 * warm);
  converge(p, t, { t0: 0, t1: 0.77, rate: 170, cx: 0, cy, R0: 12, speed: 32, life: 0.4, col: GATHER, seed: S });

  // the glow that swells as they arrive (0.67 to 0.97 s): yellow, then cyan-white, then orange
  const gl = smooth(0.67, 0.8, t) * (1 - smooth(0.8, 0.97, t));
  if (gl > 0.01) {
    const q = seg(t, 0.67, 0.97), col = q < 0.5 ? mix(hex("#fbfd77"), hex("#a8f0ff"), q / 0.5) : mix(hex("#a8f0ff"), hex("#ffc000"), (q - 0.5) / 0.5);
    p.glow(0, cy, 9 + 7 * q, col, 0.6 * gl);
  }

  // the rune circle standing before the chest: 0.63 to 1.3 s, 20 px growing to 28 (a half width of 10 to 14), a little turned to us
  const ra = smooth(0.63, 0.8, t) * (1 - smooth(1.0, 1.3, t));
  if (ra > 0.02) {
    const k = 1 + 0.4 * seg(t, 0.63, 1.13), R = 10 * k, X = 6 * Math.min(1, k), turn = t * 0.5;
    const pale = mix(Rn[5], Rn[6], seg(t, 0.8, 1.3));
    const rx = R * 0.55, n = Math.ceil(R * TAU * 1.2);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, X + Math.cos(g) * rx, cy + Math.sin(g) * R, pale, 0.8 * ra);
    }
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      if (i % 2) tdot(p, X + Math.cos(g) * rx * 0.82, cy + Math.sin(g) * R * 0.82, Rn[4], 0.5 * ra);
    }
    // the eight crosses on the rim: a lit mark with a short arm out and in, turning
    for (let k2 = 0; k2 < 8; k2++) {
      const g = turn + (k2 / 8) * TAU, ca = Math.cos(g), sa = Math.sin(g), x = X + ca * rx, y = cy + sa * R;
      tdot(p, x, y, WHITE, ra);
      tdot(p, x + ca * 1.4, y + sa * 2.2, pale, 0.8 * ra);
      tdot(p, x + ca * 2.4, y + sa * 3.6, Rn[4], 0.55 * ra);
      tdot(p, x - ca * 1, y - sa * 1.4, Rn[4], 0.6 * ra);
      p.light(x, y, Rn[5], 0.25 * ra);
    }
    p.glow(X, cy, R * 0.9, Rn[3], 0.14 * ra);
  }

  // the release at 0.83 s: a blue ring of radial streaks (15 to 20 px, turning) and a yellow glow disc
  const rel = seg(t, 0.83, 1.23), ba = rel > 0 && rel < 1 ? Math.sin(rel * Math.PI) : 0;
  if (ba > 0.01) {
    streakRing(p, 0, cy, 8 + 5 * rel, 1, -rel * 1.2, B, 0.9 * ba, 12, S + 5);
    p.glow(0, cy, 9 + 5 * rel, hex("#ffde00"), 0.55 * ba);
    p.glow(0, cy, 4, WHITE, 0.5 * ba * (1 - rel));
  }
  // the stars and the star flashes thrown out (100 a second each for 0.27 s, 13 px/s, slowing over 0.75 s), and the specks blown out with them
  starBurst(p, t, { t0: 0.83, t1: 1.1, rate: 90, cx: 0, cy, spread: 5, speed: 14, drag: 1, life: 0.75, col: STARS, seed: S + 1 });
  starBurst(p, t, { t0: 0.83, t1: 1.1, rate: 60, cx: 0, cy, spread: 5, speed: 15, drag: 2, life: 0.7, col: STARS, seed: S + 2, big: 0.7 });
  starBurst(p, t, { t0: 0.83, t1: 1.1, rate: 110, cx: 0, cy, spread: 4, speed: 13, drag: 2, life: 0.6, col: ["#f6ff00", "#fdad00", "#ffffff"], seed: S + 3, big: 0 });
}
