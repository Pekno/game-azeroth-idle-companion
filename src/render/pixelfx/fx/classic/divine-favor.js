import { fit, burst, ease, seg, mix, hex, sparkle, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Divine Favor landing on the paladin, read from the classic client's own impact (spells/innerfocus_impact_chest.m2, played at the chest, 0.4 s
// of model and particles living on to 1.2 s; the priest's Inner Focus is the same model): four blue ribbons (#0079c6, 2 px wide, 0.5 s
// of edges) start at the corners of a square 19 px from the chest (here 14 px, so they stay off the floor) and spin a full turn in 0.4 s while closing on it, so they wind in as a
// pinwheel; each carries a blue flare (4 px down to 1 px, #101d7e through azure #2c9be1 to pale lavender #b9acdf, 70 a second). As they arrive,
// at 0.34 s, the chest throws sparks out all round in the vertical plane: flares for 60 ms (100 a second, 1 px, 27 px/s, 1 s, blue
// #4079fb turning yellow #ffff00 then red #dc0000) and, from the start to 0.4 s, 24 rays (gradient64flipa, 60 a second, 40 px/s, 0.8 s, up to 1.7 px, violet
// #5800f8 turning red then pale blue #62b5ef).
// On purpose: the pinwheel is turned to face us (the client's lies edge-on to a side view, a vertical streak), the sparks slow down
// (a drag, 20 px of reach instead of 32) and a white flash marks the arrival, so that it reads as a focusing and then a release at a body's size.

const D = 1.3;

/** The client's blues, dark to bright. */
export const FAVOR_BLUE = ["#060a2a", "#101d7e", "#0079c6", "#2c9be1", "#6fc4f2", "#b9acdf", "#e6e0ff", "#ffffff"];

export const meta = {
  name: "Divine Favor",
  desc: "Divine Favor: four blue ribbons wind into the chest as a pinwheel, then it throws sparks out all round, blue, gold and red, with a flash.",
  tags: ["classic", "holy", "buff", "paladin", "chest", "ribbons", "burst", "focus", "character", "one-shot"],
  size: [96, 80],
  origin: [48, 62],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: FAVOR_BLUE, h: 28, seed: 5 },
};

const CORNERS = [[-1, 1], [1, 1], [-1, -1], [1, -1]];
const ARRIVE = 0.4;

/** Head of ribbon i at time s, in px from the chest: winding in from 19 px, a full turn in 0.4 s. */
function head(i, s, k) {
  const u = Math.min(1, Math.max(0, s / ARRIVE)), [cy, cz] = CORNERS[i];
  const r = 1 - u, y = cy * 0.37 * 3 * r, z = cz * 0.37 * 3 * r; // 1.11 yd = 0.37 * 3 each way
  const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
  return [(y * c - z * sn) * 12 * k * 0.95, (y * sn + z * c) * 12 * k];
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -o.h * 0.47, S = o.seed, k = 0.72;
  const BLUE = hex("#0079c6"), fade = 1 - ease.inQuad(seg(t, 0.8, D));

  // the light on the chest: blue as they wind in, a white flash as they arrive, then a lingering pool
  const wind = ease.inQuad(Math.min(1, t / ARRIVE));
  p.glow(0, cy, 9 + 5 * wind, C[3], 0.2 * wind * (t < ARRIVE ? 1 : fade));
  if (t > ARRIVE - 0.08) {
    const f = 1 - seg(t, ARRIVE - 0.08, ARRIVE + 0.4);
    p.glow(0, cy, 16, C[4], 0.35 * f);
    p.glow(0, cy, 7, WHITE, 0.6 * f * f);
  }

  // the four ribbons: trails 0.5 s long behind the heads
  for (let i = 0; i < 4; i++) {
    const n = 25;
    let x0 = null, y0 = null;
    for (let j = n; j >= 0; j--) {
      const s = t - (j * 0.5) / n;
      if (s < 0 || s > ARRIVE + 0.02) continue; // no new edges once the model has played its 0.4 s
      const q = j / n, f = (1 - q) ** 1.1;
      const [hx, hy] = head(i, s, k), x = hx, y = cy + hy;
      const c = q < 0.1 ? C[6] : q < 0.35 ? C[4] : q < 0.65 ? C[3] : C[2];
      if (x0 !== null) {
        if (f > 0.15) p.disc(x, y, 0.8 + 1.1 * f, BLUE, 0.3 * f);
        const m = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0)));
        for (let u = 0; u < m; u++) tdot(p, x0 + ((x - x0) * u) / m, y0 + ((y - y0) * u) / m, c, Math.min(1, 1.1 * f) * fade);
        if (q < 0.4) p.light(x, y, BLUE, 0.35 * f);
      }
      x0 = x;
      y0 = y;
    }
    // the flare riding the head, 4 px down to 1 px as it nears the chest
    if (t < ARRIVE + 0.05) {
      const [hx, hy] = head(i, t, k), sz = 2.2 - 1.4 * (t / ARRIVE);
      p.glow(hx, cy + hy, sz + 1.5, C[3], 0.5);
      p.px(Math.round(hx), Math.round(cy + hy), WHITE);
    }
  }

  // the sparks thrown out of the chest at 0.34 s: rays (violet, red, pale blue) and flares (blue, yellow, red), slowing
  const VIO = hex("#5800f8"), RED = hex("#ff2a1a"), PALE = hex("#62b5ef"), YEL = hex("#ffff00"), DRED = hex("#dc0000"), BL = hex("#4079fb");
  burst(24, S + 3, (R, i) => {
    const t0 = ARRIVE - 0.06 + (i / 24) * 0.12 + R.range(0, 0.02), age = t - t0, life = 0.8;
    if (age < 0 || age > life) return;
    const q = age / life, g = (i / 24) * TAU + R.range(-0.12, 0.12), sp = R.range(32, 48), d = (sp / 2.2) * (1 - Math.exp(-2.2 * age)) + 2;
    const x = Math.cos(g) * d, y = cy + Math.sin(g) * d * (Math.sin(g) > 0 ? 0.5 : 0.95);
    const c = q < 0.2 ? mix(VIO, C[5], 0.4) : q < 0.5 ? RED : PALE;
    const a = Math.sin(Math.min(1, q * 1.15) * Math.PI) ** 0.7 * fade;
    // a short ray: the head and one pixel behind it
    p.dot(x, y, c, a);
    tdot(p, x - Math.cos(g) * 1.5, y - Math.sin(g) * 1.5, c, a * 0.6);
    p.light(x, y, c, 0.4 * a);
  });
  burst(14, S + 9, (R, i) => {
    const t0 = ARRIVE - 0.06 + R.range(0, 0.1), age = t - t0, life = 1.0;
    if (age < 0 || age > life) return;
    const q = age / life, g = R.range(0, TAU), sp = R.range(20, 30), d = (sp / 1.6) * (1 - Math.exp(-1.6 * age)) + 2;
    const x = Math.cos(g) * d, y = cy + Math.sin(g) * d * (Math.sin(g) > 0 ? 0.5 : 0.95);
    const c = q < 0.3 ? mix(BL, WHITE, 0.4) : q < 0.65 ? YEL : DRED;
    const a = (1 - q * q) * fade;
    p.dot(x, y, c, a);
    if (q < 0.5) sparkle(p, x, y, 1, c, c, 0.2 * a);
    p.light(x, y, c, 0.35 * a);
  });
}
