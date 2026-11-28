import { fit, burst, stream, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { BARK, THORN_GREEN, thornRing } from "./_wild.js";

// Thorns landing on its receiver, read from the classic client's own impacts (spells/thorns_low_chest.m2 on the chest, thorns_state_base.m2
// on the base, played together, 3 s). The chest model has one emitter and no mesh: 300 a second for the first third of a second of green
// ribbon streaks (ribbonblur1bea_green, #ffffff to green) born on a sphere about 17 px round the chest and flying in at 67 px/s, so a
// green cloud of lines collapses onto the chest. The base model is a mesh: a ring of thorns (a chunk of a thorny tree, the mullgore
// thorn's bark, lit green by a yellow_glow3a quad and a lensflare1a one) about 10 px from the body at chest height, its bone
// turning it 355 degrees a second, whose alpha is 1 at the start, 0 by 1.7 s and 1 again at 3 s.
// On purpose: the streaks are fewer and each is a short line with a bright head; the thorns are drawn bigger than the client's 4 px so the
// bark reads (a lit side, a pale tip), grow out as the streaks arrive and are gone by 1.6 s, and the held state is thorns-loop.js.

const D = 1.8;

export const meta = {
  name: "Thorns",
  desc: "Thorns: a cloud of green streaks collapses onto the chest in a flash, and a ring of barbed thorns spins up round the body, then fades.",
  tags: ["classic", "nature", "druid", "buff", "thorns", "aura", "character", "one-shot"],
  size: [64, 80],
  origin: [32, 66],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the green of the streaks and of the glow (dark to bright); h: the body's height
  options: { palette: THORN_GREEN, h: 28, seed: 12 },
};

const RING_R = 11;

/** The thorns' share of their size and their alpha: grow out as the streaks land (0.15 - 0.5 s), gone by 1.7 s. */
const grow = (t) => ease.outCubic(seg(t, 0.12, 0.5));
const alpha = (t) => smooth(0.1, 0.3, t) * (1 - smooth(1.0, 1.7, t));

export function drawBack(p, t, o) {
  const h = o.h, C = fit(o.palette, 8), cy = -h * 0.45;
  const g = Math.max(0, grow(t)), a = alpha(t);
  p.glow(0, cy, 14, C[3], 0.16 * a);
  thornRing(p, true, { cx: 0, cy, r: RING_R * g, turn: t * TAU * 0.98, a, B: BARK, G: C });
}

export function draw(p, t, o) {
  const h = o.h, C = fit(o.palette, 8), seed = o.seed, cy = -h * 0.45;
  const g = Math.max(0, grow(t)), a = alpha(t);
  thornRing(p, false, { cx: 0, cy, r: RING_R * g, turn: t * TAU * 0.98, a, B: BARK, G: C });
  // the cloud of streaks collapsing on the chest: 0.35 s, from 17 px out, 67 px/s, a bright head and a tail left outward
  stream(t, 0, 0.34, 130, seed, 0.3, (age, life, R) => {
    const q = age / life, ang = R.range(0, TAU), r0 = R.range(11, 18), r = r0 * (1 - q * q * 0.1) * (1 - q);
    const ux = Math.cos(ang), uy = Math.sin(ang) * 0.9, hx = ux * r, hy = cy + uy * r;
    const n = 4 + Math.floor(R.range(0, 3)), al = Math.sin(Math.min(1, q * 1.4) * Math.PI * 0.5) * (1 - q * q * 0.6);
    for (let k = 0; k < n; k++) {
      const u = k / n;
      tdot(p, hx + ux * k, hy + uy * k, k === 0 ? WHITE : u < 0.4 ? C[6] : u < 0.7 ? C[5] : C[4], al * (1 - u * 0.6));
    }
    p.light(hx, hy, C[5], 0.16 * al);
  });
  // where they land: a flash on the chest at 0.3 s and a burst of green sparks
  const fl = Math.exp(-Math.max(0, t - 0.3) * 8) * smooth(0.18, 0.3, t);
  if (fl > 0.02) {
    p.glow(0, cy, 13, C[4], 0.5 * fl);
    p.glow(0, cy, 6, WHITE, 0.45 * fl);
    twinkle(p, 0, cy, 2 + 2 * fl, C, fl);
  }
  burst(8, seed + 3, (R) => {
    const q = (t - 0.32) / R.range(0.3, 0.45);
    if (q < 0 || q > 1) return;
    const ang = R.range(0, TAU), sp = R.range(10, 22) * (1 - (1 - q) ** 2);
    const x = Math.cos(ang) * sp, y = cy + Math.sin(ang) * sp * 0.8 + q * q * 5;
    tdot(p, x, y, C[6], 1 - q);
    tdot(p, x - Math.cos(ang), y - Math.sin(ang) * 0.8, C[4], (1 - q) * 0.7);
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
  p.glow(0, cy, 16, C[3], 0.12 * a);
}
