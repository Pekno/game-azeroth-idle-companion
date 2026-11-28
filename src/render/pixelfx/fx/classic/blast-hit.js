import { fit, burst, stream, fly, flyV, seg, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot, puff, body } from "./_lib.js";
import { BLAST_FIRE } from "./blast-wave.js";

// Blast Wave and Fire Nova striking a body, read from the classic client's own state model (spells/firenova_state.m2, 3 s,
// at the body's base, with a red body tint, #ff5155): the burst of the first instants throws 50 embers a tenth of a second out
// at 53 px/s in every direction (#ff2525 → #ffa42d → #ffdb6d, each living 0.8 s) and 150 more at 30 px/s, then red and gold dust
// (dust1_a, 0 → 3 px) wells round the body and drifts. Here the embers fly out from the chest, braking, rising as they cool;
// the body is washed in red light for a moment (the client's tint); puffs of red and gold smoke swirl up off it.

const D = 0.95;

export const meta = {
  name: "Blast hit (Blast Wave, Fire Nova)",
  desc: "A fire nova striking a body: it flashes red and gold, embers fly out in every direction and cool as they rise, and a little red smoke swirls up.",
  tags: ["classic", "mage", "blast wave", "fire nova", "fire", "impact", "hit", "embers", "character", "one-shot"],
  size: [80, 80],
  origin: [40, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); the burst scales with it
  options: { palette: BLAST_FIRE, h: 28, seed: 5 },
};

const RED = hex("#ff2525"), AMBER = hex("#ffa42d"), GOLD = hex("#ffdb6d");
const heat = (q) => (q < 0.5 ? mix(RED, AMBER, q * 2) : mix(AMBER, GOLD, (q - 0.5) * 2));

// ---- the flash: a white heart at the chest, red light washing the body, a ring of heat
function flash(p, t, o, C, cy, s) {
  p.glow(0, cy, 24 * s, C[3], 0.9 * Math.exp(-t * 6));
  p.glow(0, cy, 14 * s, C[5], 0.8 * Math.exp(-t * 9));
  if (t < 0.07) {
    const q = t / 0.07;
    p.circle(0, cy, (4 * (1 - q) + 1.5) * s, C[6]);
    p.circle(0, cy, (2.5 * (1 - q) + 0.5) * s, WHITE);
  }
  const w = seg(t, 0, 0.45);
  if (w > 0 && w < 1) {
    p.glowRing(0, cy, (3 + 14 * ease.outCubic(w)) * s, 4, C[4], 0.4 * (1 - w));
    p.glowRing(0, cy, (3 + 14 * ease.outCubic(w)) * s, 1.5, C[6], 0.25 * (1 - w));
  }
  // the body's red, as the client tints it: a column of light down the body, fading
  p.glowLine(0, cy - 9 * s, 0, cy + 11 * s, 10 * s, C[3], 0.55 * Math.exp(-t * 5));
}

// ---- the embers (ember): thrown out in every direction, braking, then rising as they cool
function embers(p, t, o, C, cy, s) {
  burst(44, o.seed + 1, (Rn) => {
    const life = Rn.range(0.45, 0.8);
    if (t > life) return;
    const g = Rn.range(0, TAU), sp = Rn.range(40, 120) * s, vx = Math.cos(g) * sp, vy = Math.sin(g) * sp * 0.85;
    const [x, y] = fly(0, cy, vx, vy, t, -38, 3.6), [fx, fy] = flyV(vx, vy, t, -38, 3.6), v = Math.hypot(fx, fy) || 1, L = Math.min(4, v / 18), q = t / life;
    p.line(x, y, x - (fx / v) * L, y - (fy / v) * L, heat(Math.min(1, q * 0.9 + 0.25)), 1 - q * q);
    if (q < 0.5) tdot(p, x, y, q < 0.15 ? WHITE : GOLD, 1 - q);
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
}

// ---- the dust (dust1_a): red and gold puffs welling round the body and drifting up
function dust(p, t, o, C, cy, s) {
  stream(t, 0.03, 0.4, 36, o.seed + 3, (g) => g.range(0.4, 0.6), (age, life, Rn) => {
    const q = age / life, g = Rn.range(0, TAU), d = Rn.range(2, 9) * s + age * 10 * s;
    const x = Math.cos(g) * d, y = cy + 6 * s + Math.sin(g) * d * 0.5 - q * Rn.range(8, 20) * s;
    const a = Math.sin(Math.min(1, q * 1.15) * Math.PI);
    p.glow(x, y, (3 + q * 5) * s, q < 0.5 ? C[4] : C[3], 0.42 * a);
    puff(p, x, y, (1 + q * 2) * s, C[4], C[5], 0.3 * a);
  });
  // a little flame licking at the feet
  stream(t, 0.02, 0.3, 24, o.seed + 6, (g) => g.range(0.2, 0.34), (age, life, Rn) => {
    const q = age / life, x = Rn.range(-7, 7) * s, y = -1 - q * Rn.range(5, 11) * s;
    tdot(p, x, y, q < 0.3 ? C[6] : q < 0.65 ? C[5] : C[3], 1 - q);
    if (q < 0.5) tdot(p, x, y - 1, C[5], 0.5 - q);
  });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), s = (o.h ?? 28) / 28, cy = body(o.h ?? 28).chest;
  flash(p, t, o, C, cy, s);
  dust(p, t, o, C, cy, s);
  embers(p, t, o, C, cy, s);
}
