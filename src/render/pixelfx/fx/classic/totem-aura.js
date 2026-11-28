import { fit, burst, stream, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { twinkle, tdot, envelope } from "./_lib.js";
import { riseMote } from "./_auras.js";

// What a shaman's totem puts on the party, read from the classic client's state models on the totems' own auras (the party wears
// them from the moment the totem's aura lands): the buffs (Strength of Earth, Stoneskin, Grace of Air, Windwall, Tranquil Air, the
// three resistances) and Healing Stream all wear spells/lesserheal_base.m2, Mana Spring spells/manainfuse_base.m2 and Mana Tide
// spells/manatideinfuse_base.m2, each at the receiver's base.
//   lesserheal_base (1.87 s): its emitter rides a bone that rises 1.67 yd (20 px) while it turns, and throws stars (star5a,
//   yellow_star_dim, 8 to 9 a second, 1 s each, size 0 → 1.7 px → 0, #ff9c00 → #feff9c → white) and fine sparks (ribbonblur1bd,
//   1 px) outward round it: a spiral of gold stars climbing from the feet to the head.
//   manainfuse_base: the same fountain in blue (#0012ff → #1e97f4 → #a0d5fe; star7 and star8b, 20 and 8 a second).
//   manatideinfuse_base (1.07 s): a mesh of stunwhirl (a pale spiral of two arms, #0094e9) 21 yd wide that shrinks to a tenth
//   of that while it turns once about the vertical: a whirl closing in on the receiver's feet.
// Here the stars are drawn larger than the client's (a pixel star is a cross), the spiral kept to the body's width, and the tide's
// whirl closes from 30 px to the feet in the client's 1.07 s.

const D = 2.8;
/** The floor's squash, as the other floor effects'. */
const SY = 0.3;
/** The fountain: when its emitter starts and stops rising (the client's 1.87 s climb), and when it stops throwing stars. */
const RISE = 1.87, EMIT0 = 0.05, EMIT1 = 1.55;

/** The client's totem gold (lesserheal_base: #ff9c00 → #feff9c → white), dark to bright. */
export const TOTEM_GOLD = ["#2a1204", "#6a3206", "#b45e08", "#f08c06", "#ffb41e", "#fedc66", "#feff9c", "#ffffff"];

/** The client's mana blue, dark to bright. */
export const MANA_BLUE = ["#050a30", "#0a1c80", "#1030d8", "#1e6cf0", "#2f97f4", "#6cbefc", "#b4e0ff", "#ffffff"];

export const meta = {
  name: "Totem aura (client)",
  desc: "A totem's aura landing on a receiver: a spiral of stars climbs from the feet to the head; kind gold, blue (Mana Spring) or tide (Mana Tide, a closing whirl).",
  tags: ["classic", "shaman", "totem", "buff", "aura", "strength of earth", "stoneskin", "healing stream", "mana spring", "mana tide", "character", "one-shot"],
  size: [64, 84],
  origin: [32, 68],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // kind: gold | blue | tide; h: the body's height; amount: the share of the client's stars and sparks drawn (the owner, 2026-11-25: Healing Stream and Mana Spring "fewer particles": the game asks 0.4)
  options: { palette: null, h: 28, kind: "gold", amount: 1, seed: 12 },
};

/** The emitter's height over the feet at t (px): it climbs to the head and stays. */
const emitY = (t, h) => -ease.inOutQuad(seg(t, 0, RISE)) * (h * 0.85) - 2;

meta.options.palette = TOTEM_GOLD;

/** One star of the fountain: a cross that twinkles in and out, with a trail of fine sparks behind it. */
function star(p, x, y, q, C, big) {
  const s = Math.sin(q * Math.PI), a = Math.min(1, s * 1.4);
  if (a <= 0.05) return;
  const L = (big ? 2 : 1) + (s > 0.6 && big ? 1 : 0);
  for (let k = 1; k <= L; k++) {
    const c = k === L ? C[4] : C[5];
    tdot(p, x - k, y, c, a);
    tdot(p, x + k, y, c, a);
    tdot(p, x, y - k, c, a);
    tdot(p, x, y + k, c, a);
  }
  tdot(p, x, y, WHITE, a);
  p.glow(x, y, 3 + L * 1.5, C[4], 0.4 * a);
}

/** The fountain, far half (back: the stars that fly away from us) or near. */
function fountain(p, t, o, C, back) {
  const h = o.h, blue = o.kind !== "gold", rate = (blue ? 17 : 13) * o.amount;
  stream(t, EMIT0, EMIT1, rate, o.seed + 1, (g) => g.range(0.7, 1.05), (age, life, R, i) => {
    const q = age / life, birth = t - age, a = R.range(0, TAU) + birth * 7;
    // each star leaves the rising emitter at a speed of its own, outward and a little up, slowing as it goes
    const d = R.range(6, 13) * ease.outCubic(q), y0 = emitY(birth, h);
    const far = Math.sin(a) < 0;
    if (far !== back) return;
    const x = Math.cos(a) * d, y = y0 + Math.sin(a) * d * SY * 1.6 - q * 4;
    star(p, x, y, q, C, i % 4 === 0);
  });
  // the fine sparks (ribbonblur): single bright pixels with a short tail thrown a little farther
  stream(t, EMIT0, EMIT1 + 0.1, 26 * o.amount, o.seed + 2, (g) => g.range(0.45, 0.8), (age, life, R) => {
    const q = age / life, birth = t - age, a = R.range(0, TAU) + birth * 7;
    if ((Math.sin(a) < 0) !== back) return;
    const d = R.range(5, 15) * ease.outQuad(q), y0 = emitY(birth, h);
    riseMote(p, Math.cos(a) * d, y0 + Math.sin(a) * d * SY * 1.6 - q * 3, C, Math.sin(q * Math.PI) * 0.7);
  });
}

/** The tide's whirl: two pale spiral arms on the floor round the receiver, closing in as they turn once; far half or near. */
function whirl(p, t, o, C, back) {
  const u = seg(t, 0, 1.07);
  if (u <= 0 || u >= 1) return;
  const R0 = 30, r1 = R0 * (1 - ease.inOutQuad(u) * 0.8), spin = u * TAU, a = Math.sin(u * Math.PI) * 0.95;
  for (let arm = 0; arm < 2; arm++) {
    const n = 80;
    for (let s = 0; s < n; s++) {
      const v = s / n, r = r1 * (0.18 + 0.82 * v), ang = arm * Math.PI + spin + v * 4.1;
      if ((Math.sin(ang) < 0) !== back) continue;
      const x = Math.cos(ang) * r, y = Math.sin(ang) * r * SY;
      const c = v > 0.7 ? C[6] : v > 0.35 ? C[5] : C[4];
      tdot(p, x, y, c, a * (0.4 + 0.6 * v));
      tdot(p, x, y + 1, C[4], a * 0.6 * v);
      if (v > 0.25) tdot(p, x, y - 1, C[3], a * 0.5 * v);
      if (v > 0.55 && r > 7) tdot(p, x + 1, y, C[5], a * 0.5);
    }
  }
  if (!back) p.glow(0, -1, r1 * 0.8 + 4, C[4], 0.3 * a);
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), env = envelope(t, 0, D - 0.1, 0.1);
  p.glow(0, -1, 13, C[4], 0.28 * env);
  if (o.kind === "tide") whirl(p, t, o, C, true);
  fountain(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, env = envelope(t, 0, D - 0.1, 0.1);
  // the flash at the feet as the aura lands, and the glow that breathes there while the stars climb
  if (t < 0.3) {
    p.glow(0, -2, 15, C[5], 0.8 * Math.exp(-t * 9));
    p.glow(0, -3, 7, WHITE, 0.5 * Math.exp(-t * 18));
  }
  p.glow(0, -h * 0.5, 14, C[5], 0.12 * env);
  if (o.kind === "tide") whirl(p, t, o, C, false);
  fountain(p, t, o, C, false);
  // a glint at the head as the emitter tops out
  const g = seg(t, RISE * 0.8, RISE * 0.8 + 0.4);
  if (g > 0 && g < 1) twinkle(p, 0, -h - 3, 1.5 * Math.sin(g * Math.PI) + 0.5, C, Math.sin(g * Math.PI) * 0.8);
}
