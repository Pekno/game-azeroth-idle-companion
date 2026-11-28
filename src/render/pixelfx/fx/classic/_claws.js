// Shared by the druid's feral strikes (claw-strike, swipe, maul, rake, bloody-burst, ferocious-bite): a helper, not an effect.
// Read from the classic client's spell models: maul.m2 (a snarling bear's head in profile, brown, with three red gashes in front of it),
// rake.m2 (the same with a panther's head, tigerskinblack), maulcasterbase.m2 / swipecaster.m2 (flat blood streaks laid in front of
// the striker), bloodyexplosion.m2 (a red spray of tiny drops, the one every feral blow lands with). The two heads are the models' own
// meshes, lit and sampled to a 12 px a yard sprite (2 yards across, the client's size), kept as rows of palette characters.

import { fit, burst, fly, flyV, seg, ease, clamp, TAU, WHITE, hex } from "../../core/index.js";
import { BLOOD, ray } from "./_blows.js";
import { tdot } from "./_lib.js";

export { BLOOD };
/** A claw's glint: the pale bone-white of a tip, then blood red cooling to black, dark to bright (8 steps). */
export const CLAW = ["#1c0408", "#3e0812", "#6e0e1c", "#a01a26", "#cc2630", "#ee5a52", "#ffb0a0", "#fff2e4"];

// the bear's head, facing right (27 x 22): characters 0..6 are the palette below, dark to bright
export const BEAR = [
  ".....344432................",
  "...36666565432.............",
  "..66666666565422...........",
  "..666666665555531..........",
  "..66666666555565321........",
  ".5655566665445654211.......",
  ".66555655564445643131......",
  ".555444555443334543341.....",
  "34444444444322323233320....",
  "24433454432212222222232....",
  "133323564311111221022345...",
  ".232234563100111110001220..",
  "..221145531001000110.11....",
  "..0201355300000..012.0.....",
  "...00246442000....00.......",
  "....0224431010.............",
  ".....113431010.............",
  "......024531010............",
  "......013553120............",
  "......00355432112..........",
  ".......02466613100.........",
  "........1223303001.........",
];
/** The bear skin (bearskinbrown), lit: the client's own browns. */
export const BEAR_PAL = ["#362114", "#583620", "#6d4227", "#7e4d2d", "#915934", "#9e6139", "#aa6a3f"];

// the panther's forequarters, head and open jaw (31 x 22, from both of the model's skin meshes at 15 px a yard)
export const CAT = [
  "...........66641...............",
  ".......456665644322334453......",
  ".....456666655544445666621.....",
  "....56666665545543455656210....",
  "..66666666655544433455432110...",
  ".6666666555544443333555321240..",
  "55666555554433433333343321431..",
  "44555555544333322222222111310..",
  "23444445443332111111011.1000...",
  "223333334332221110000...061....",
  "22222322332222110000....1......",
  "11112221122221000.0............",
  ".101110001232100...............",
  "..00000002343200...............",
  "..0..00002454310...............",
  ".........2454410...............",
  "..........465521...............",
  "..........266541...............",
  "..........1566644..............",
  "..........115664112............",
  "...........025532110...........",
  ".............33000000..........",
];
/** The panther's skin (tigerskinblack) is near black: lifted here to a cold slate with more contrast so the ghost reads on a dark ground. */
export const CAT_PAL = ["#171a2c", "#242a44", "#323c5e", "#44527c", "#5c6e9c", "#7c90c0", "#a4b8e4"];

/** A sprite of palette characters drawn truly translucent (a ghost), `a` its alpha, `flip` mirrors it; (x, y) its top left. */
export function ghost(p, rows, pal, x, y, a, flip = false, lift = 0, rim = 0) {
  if (a <= 0.02) return;
  const colors = pal.map((h) => hex(h)), W = rows[0].length;
  // a one pixel dark rim round it so the shape reads against the ground
  if (rim) {
    const solid = (r, q) => r >= 0 && r < rows.length && q >= 0 && q < W && rows[r][q] !== "." && rows[r][q] !== " ";
    for (let r = -1; r <= rows.length; r++)
      for (let q = -1; q <= W; q++)
        if (!solid(r, q) && (solid(r - 1, q) || solid(r + 1, q) || solid(r, q - 1) || solid(r, q + 1))) tdot(p, x + (flip ? W - 1 - q : q), y + r, rim, a * 0.85);
  }
  for (let r = 0; r < rows.length; r++)
    for (let q = 0; q < rows[r].length; q++) {
      const ch = rows[r][q];
      if (ch === "." || ch === " ") continue;
      const col = colors[+ch];
      tdot(p, x + (flip ? W - 1 - q : q), y + r, lift > 0 && ch >= "5" ? mixToWhite(col, lift) : col, a);
    }
}
function mixToWhite(c, k) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  return (((r + (255 - r) * k) | 0) << 16) | (((g + (255 - g) * k) | 0) << 8) | ((b + (255 - b) * k) | 0);
}

/**
 * One claw gash from (x0, y0) to (x1, y1): `head` 0..1 how far the stroke has run, `tail` 0..1 how far its start has faded away,
 * `age` 0..1 over the whole life. It is a wedge, fat at a third of its length and a hair at each end, white-hot at the head,
 * cooling to dark blood behind it; a second dark pixel under it makes the cut look deep.
 */
export function gash(p, x0, y0, x1, y1, head, tail, age, C, W = 1.6) {
  if (head <= tail) return;
  const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.ceil(L * 1.6)), dx = (x1 - x0) / L, dy = (y1 - y0) / L;
  const nx = -dy, ny = dx, last = C.length - 1;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    if (u > head || u < tail) continue;
    const w = W * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.8);
    if (w < 0.25) continue;
    const x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u;
    const fresh = 1 - clamp((head - u) / 0.5), hot = u > head - 0.12 && age < 0.3;
    const ci = clamp(Math.round(3.6 + fresh * 2.6 - age * 2.4), 1, last - 1);
    const a = 1 - clamp((age - 0.5) / 0.5);
    if (a <= 0.02) continue;
    const col = hot ? C[last] : C[ci];
    tdot(p, x, y, col, a);
    if (w > 0.8) {
      tdot(p, x + nx * 0.9, y + ny * 0.9, C[Math.max(1, ci - 1)], a * 0.9);
      tdot(p, x - nx * 0.9, y - ny * 0.9, C[Math.max(0, ci - 2)], a * 0.8);
    }
    if (w > 1.3) tdot(p, x + nx * 1.7, y + ny * 1.7, C[Math.max(0, ci - 3)], a * 0.6);
  }
}

/** Where a gash of a set of `n` parallel ones starts and ends: the set is centred on (cx, cy), runs along angle `ang` (radians, 0 right, positive down) over `len` px, the strokes `gap` px apart across it. */
export function gashes(cx, cy, ang, len, n, gap) {
  const c = Math.cos(ang), s = Math.sin(ang), out = [];
  for (let i = 0; i < n; i++) {
    const off = (i - (n - 1) / 2) * gap, ox = -s * off, oy = c * off, stag = (i - (n - 1) / 2) * 1.2;
    out.push([cx + ox - c * (len / 2) + c * stag, cy + oy - s * (len / 2) + s * stag, cx + ox + c * (len / 2) + c * stag, cy + oy + s * (len / 2) + s * stag]);
  }
  return out;
}

/**
 * A blood drop in flight: (x, y) its place, q its age 0..1, (vx, vy) its velocity (for the streak behind a fast one), `big` makes it a
 * 2 px bead lit on top. Deep red while it lives, a bright pixel only for its first moments, thinning out at the end.
 */
export function drop(p, x, y, q, vx, vy, C, big = false) {
  const a = 1 - q * q * q;
  if (a <= 0.03) return;
  const sp = Math.hypot(vx, vy);
  if (sp > 55 && q < 0.75) tdot(p, x - (vx / sp) * 1.2, y - (vy / sp) * 1.2, C[2], a * 0.9);
  if (big) {
    tdot(p, x, y, q < 0.25 ? C[6] : C[5], a);
    tdot(p, x + 1, y, C[4], a);
    tdot(p, x, y + 1, C[3], a);
    tdot(p, x + 1, y + 1, C[2], a * 0.9);
  } else tdot(p, x, y, q < 0.2 ? C[6] : q < 0.55 ? C[5] : C[4], a);
  if (q < 0.4) p.light(x, y, C[4], 0.15 * (1 - q * 2.5));
}

export { ray, WHITE, TAU };

/**
 * The ghost beast's lunge shared by Maul (a bear) and Rake (a panther), the whole of both clients' models: the animal's head fades in
 * a few pixels behind where it will land, snaps forward to bite at t = 0.1 with its snout at `reach`, holds a moment and dissolves; three
 * gashes tear open in front of its snout as it lands, with the blood spray. `kind` picks the head and its palette, `ang` the gashes' slant.
 */
export function beastBite(p, t, o, kind, ang, len) {
  const C = fit(o.palette, 8), S = o.seed, R = o.reach;
  const rows = kind === "bear" ? BEAR : CAT, pal = kind === "bear" ? BEAR_PAL : CAT_PAL, W = rows[0].length, H = rows.length;
  const cy = -16, bite = 0.1;

  // the head: fades in over 60 ms drawing back, lunges forward 6 px by the bite, opens its jaws on the lunge (the lower jaw's rows
  // dip), holds to 0.3 s and dissolves
  const fin = seg(t, 0, 0.06), lunge = ease.outCubic(seg(t, 0.03, bite)), out = 1 - seg(t, 0.3, 0.6);
  const a = 0.92 * fin * out;
  const x = Math.round(R - W + 1 - 7 + 8 * lunge + 2 * seg(t, bite, 0.5)), y = Math.round(cy - H / 2 - 1);
  if (a > 0.02) {
    // a faint halo behind it, the spirit's own glow
    p.glow(x + W * 0.5, y + H * 0.5, 22, kind === "bear" ? C[3] : "#6a7cc0", 0.25 * a);
    ghost(p, rows, pal, x, y, a, false, 0.12 * (1 - lunge), kind === "bear" ? 0x1a0d07 : 0x0a0c16);
    // the eye: a point of light in the head
    const ex = kind === "bear" ? x + 17 : x + 24, ey = kind === "bear" ? y + 7 : y + 6;
    if (a > 0.3) {
      p.px(ex, ey, C[6]);
      p.light(ex, ey, kind === "bear" ? C[5] : "#9ab0ff", 0.45 * a);
    }
  }

  // the gashes in front of the snout
  if (t >= bite) {
    const set = gashes(R + 6, cy + 1, ang, len, 3, 4.6);
    set.forEach(([x0, y0, x1, y1], i) => {
      const u = t - bite - i * 0.02;
      if (u < 0) return;
      const head = ease.outCubic(clamp(u / 0.08)), age = clamp(u / 0.55);
      gash(p, x0, y0, x1, y1, head, 0, age, C, 2.4);
      if (u < 0.1) {
        const hx = x0 + (x1 - x0) * head, hy = y0 + (y1 - y0) * head;
        p.px(hx, hy, WHITE);
        p.glow(hx, hy, 6, C[5], 0.5 * (1 - u / 0.1));
      }
    });
    if (t < bite + 0.35) p.glow(R + 2, cy, 24, C[4], 0.4 * (1 - (t - bite) / 0.35) ** 2);
  }

  // the spray thrown from the snout as it lands, falling
  burst(22, S, (r, i) => {
    const t0 = bite + r.range(0, 0.12), life = r.range(0.28, 0.55), u = t - t0;
    if (u < 0 || u > life) return;
    const g = r.range(-0.85, 0.7), sp = r.range(30, 110), vx = Math.cos(g) * sp, vy = Math.sin(g) * sp - 18;
    const [px, py] = fly(R + r.range(-2, 4), cy + r.range(-4, 6), vx, vy, u, 250, 0.9), [wx, wy] = flyV(vx, vy, u, 250, 0.9);
    drop(p, px, py, u / life, wx, wy, C, i % 6 === 0);
  });
}

/** One paw print seen from above, its toes pointing along `ang` (radians, 0 right, positive down), `s` its scale: a broad pad, four toe pads in a fan, a claw out of each toe. `pal` is the skin's ramp (dark to bright hex strings). */
export function paw(p, x, y, ang, s, pal, a, claw, longClaws) {
  if (a <= 0.02) return;
  const col = pal.map((h) => hex(h)), fx = Math.cos(ang), fy = Math.sin(ang), nx = -fy, ny = fx;
  const at = (f, n) => [x + fx * f + nx * n, y + fy * f + ny * n];
  const toes = [[-0.9, 6.2], [-0.32, 8.0], [0.32, 8.0], [0.9, 6.2]].map(([th, d]) => at(Math.cos(th) * d * s, Math.sin(th) * d * s));
  // the claws first (they come out beyond the toes), a dark outline under the pads, then the pads lit from above
  const cl = (longClaws ? 5.6 : 4.2) * s;
  for (const [tx, ty] of toes) {
    const n = Math.max(2, Math.ceil(cl));
    for (let i = 1; i <= n; i++) {
      const u = i / n, bend = longClaws ? Math.sin(u * 2.4) * 0.9 * s : 0;
      tdot(p, tx + fx * cl * u + nx * bend, ty + fy * cl * u + ny * bend, u > 0.55 ? claw : 0xe8e0d0, a);
    }
  }
  p.disc(x, y, 4.6 * s + 1, col[0], a * 0.9);
  for (const [tx, ty] of toes) p.disc(tx, ty, 2.1 * s + 0.9, col[0], a * 0.9);
  p.disc(x, y, 4.6 * s, (d) => (d < 0.45 ? col[4] : d < 0.8 ? col[3] : col[2]), a);
  for (const [tx, ty] of toes) p.disc(tx, ty, 2.1 * s, (d) => (d < 0.5 ? col[5] : col[3]), a);
}

/**
 * Maul's bear paw and Rake's cat paw: a paw raised behind and above the striker comes down in an arc through the one struck (ghost
 * images trailing it), claw gashes tearing open where it lands (three broad ones for the bear, four fine ones for the cat) with the
 * blood spray, and it fades. `kind` picks the paw (the bear's skin, blunt claws; the cat's slate, long curved ones), `ang` the gashes' slant.
 */
export function pawStrike(p, t, o, kind, ang, len) {
  const C = fit(o.palette, 8), S = o.seed, R = o.reach, bear = kind === "bear", pal = bear ? BEAR_PAL : CAT_PAL, s = bear ? 1.5 : 1.05;
  const cy = -16, hit = 0.2, WIND = 0.1;
  // the paw's path: up and behind, then down and through the target
  const path = (u) => {
    const q = ease.inCubic(clamp(u));
    const a0 = [R - 20, cy - 24], a1 = [R + 2, cy + 7];
    return [a0[0] + (a1[0] - a0[0]) * q, a0[1] + (a1[1] - a0[1]) * q - Math.sin(Math.PI * q) * 4];
  };
  const swipe = (t - WIND) / (hit - WIND), fin = seg(t, 0, WIND), out = 1 - seg(t, 0.32, 0.6);
  const a = fin * out;
  if (a > 0.02) {
    const u = t < WIND ? -0.15 * (1 - t / WIND) : swipe;
    // the afterimages of the swing
    if (swipe > 0 && swipe < 1.3) for (let k = 3; k >= 1; k--) { const [gx, gy] = path(u - k * 0.13); paw(p, gx, gy, 1.0, s, pal, a * (0.3 - k * 0.07), C[6], !bear); }
    const [x, y] = path(Math.max(-0.2, u));
    if (u >= 0 && u < 1) p.glow(x, y, 16, bear ? C[3] : "#6a7cc0", 0.3 * a);
    paw(p, x, y, 1.0, s, pal, a, C[7], !bear);
  }
  // the gashes where it lands
  if (t >= hit) {
    const n = bear ? 3 : 4, set = gashes(R + 5, cy + 1, ang, len, n, bear ? 5 : 3.6);
    set.forEach(([x0, y0, x1, y1], i) => {
      const u = t - hit - i * 0.02;
      if (u < 0) return;
      const head = ease.outCubic(clamp(u / 0.08)), age = clamp(u / 0.55);
      gash(p, x0, y0, x1, y1, head, 0, age, C, bear ? 2.8 : 1.8);
      if (u < 0.1) {
        const hx = x0 + (x1 - x0) * head, hy = y0 + (y1 - y0) * head;
        p.px(hx, hy, WHITE);
        p.glow(hx, hy, 6, C[5], 0.5 * (1 - u / 0.1));
      }
    });
    if (t < hit + 0.35) p.glow(R + 2, cy, 24, C[4], 0.4 * (1 - (t - hit) / 0.35) ** 2);
  }
  burst(16, S, (r, i) => {
    const t0 = hit + r.range(0, 0.12), life = r.range(0.28, 0.5), u = t - t0;
    if (u < 0 || u > life) return;
    const g = r.range(-0.85, 0.7), sp = r.range(30, 100), vx = Math.cos(g) * sp, vy = Math.sin(g) * sp - 18;
    const [px, py] = fly(R + r.range(-2, 4), cy + r.range(-4, 6), vx, vy, u, 250, 0.9), [wx, wy] = flyV(vx, vy, u, 250, 0.9);
    drop(p, px, py, u / life, wx, wy, C, i % 6 === 0);
  });
}
