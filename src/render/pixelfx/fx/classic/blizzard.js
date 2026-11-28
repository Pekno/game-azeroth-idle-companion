import { fit, cycle, fly, flyV, smooth, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { floorGlow, hazeEllipse } from "./_areas.js";

// Blizzard, read from the classic client's own area model (spells/blizzard_impact_base.m2, 3.3 s, at the area's base; its caster
// hands carry ice_precast_low_hand while it channels): glowing ice comes down in blue-white clouds (frost3, pale blue #d5f2ff →
// deep blue #0030ff, with a hot cyan streak #48d7e4 trailing the fall), 0.8 s from far above to the ground, and lands in a burst:
// a blue glow gathers (blue_glow2, violet → blue → white) and a spray of big snowflakes (snowflake2, white, 3 px) arcs up and falls
// back on gravity; a ring of radial streaks (shockwave10a) runs out over the floor and a patch of pale ice (ice3b_c) lies where it
// fell; between impacts the area snows (snowflake2 drifting down, white at 50 % alpha).
// Here it loops, as the channel does: two dozen chunks of ice fall at an angle every second over the whole pack, each on its own
// beat, over a frosty cloud that drifts low and slowly circles over the ground, cold blue light pooled on the floor, a crust of
// frost under it. The falls and landings are the client's; the cloud and the crust are what the client's ice patch and snow
// read as at this size.

const D = 2.4;
/** How far a fall slants (px sideways per px down), a drop's speed (px/s), and how long its landing lives (s). */
const SLANT = 0.3, SPEED = 300, LAND = 0.62;

export const meta = {
  name: "Blizzard (ice storm over a pack)",
  desc: "A channeled frost area, looping: glowing ice falls at an angle through snow and lands in a ring, snowflakes and a patch of frost, over a pale cloud circling low on a lit floor.",
  tags: ["classic", "mage", "blizzard", "frost", "ice", "area", "rain", "snow", "channel", "loop"],
  size: [176, 140],
  origin: [88, 118],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  // w: the area's width in px (the pack's); h: where the ice falls from; density: chunks a second, 1 = 24 for a 56 px area
  options: { palette: null, w: 56, h: 104, density: 1, seed: 9 },
};

/** The client's frost, dark to bright: night blue, deep blue, ultramarine, blue, sky, ice, pale ice, white. */
export const BLIZZARD = ["#08102c", "#102460", "#1c46c0", "#3a82ec", "#62bcf8", "#a2e2ff", "#dcf6ff", "#ffffff"];
meta.options.palette = BLIZZARD;

/** The client's hot streak behind a falling chunk (cyan), the cloud's blue-white. */
const CYAN = hex("#48d7e4"), VIOLET = hex("#8a56f0"), MIST = hex("#d8eeff");
/** The floor's squash. */
const SY = 0.32;

/** A chunk's plan: where it lands, how long it falls. The same numbers every period. */
function plan(R, o) {
  const w = o.w, xl = R.range(-w / 2 - 3, w / 2 + 3), end = R.range(-4, 5), v = SPEED * R.range(0.85, 1.15), top = -o.h;
  return { xl, end, top, tf: (end - top) / v, big: R.chance(0.3), a: R.next(), b: R.next() };
}

/** The falling ice: a hot cyan streak and a blue-white glow behind it, a small faceted crystal at its head. */
function chunk(p, q, age, C) {
  const u = age / q.tf, y = q.top + (q.end - q.top) * u, x = q.xl - SLANT * (q.end - y);
  const n = Math.hypot(SLANT, 1), ux = SLANT / n, uy = 1 / n, a = smooth(q.top, q.top + 24, y);
  const L = q.big ? 15 : 11;
  // the glow trail (frost3): pale blue near the head, deepening to blue, thinning out behind
  for (let i = L; i >= 1; i--) {
    const k = i / L, tx = x - ux * i, ty = y - uy * i;
    tdot(p, tx, ty, k < 0.25 ? C[6] : k < 0.55 ? C[5] : k < 0.8 ? C[4] : C[3], a * (1 - k) * 0.85);
    if (k < 0.6) tdot(p, tx + 1, ty, k < 0.3 ? C[5] : C[4], a * (0.6 - k) * 0.9);
    if (k < 0.4) tdot(p, tx - 1, ty, k < 0.2 ? C[5] : C[3], a * (0.4 - k) * 0.9);
  }
  // the hot cyan thread down the middle
  p.line(x - ux * L * 0.7, y - uy * L * 0.7, x - ux * 2, y - uy * 2, (c) => (c < 0.5 ? mix(VIOLET, CYAN, c * 2) : mix(CYAN, C[6], (c - 0.5) * 2)), a * 0.8);
  p.glowLine(x, y, x - ux * L, y - uy * L, 5, C[4], 0.3 * a);
  // the crystal: a three-pixel diamond with a dark blue rim and a white edge
  const px = -uy, py = ux;
  tdot(p, x + ux * 2, y + uy * 2, C[6], a);
  tdot(p, x + px, y + py, C[5], a);
  tdot(p, x - px, y - py, C[3], a);
  tdot(p, x, y, WHITE, a);
  tdot(p, x - ux, y - uy, C[7], a);
  tdot(p, x - ux * 2, y - uy * 2, C[5], a);
  if (q.big) {
    tdot(p, x + px * 2, y + py * 2, C[4], a * 0.8);
    tdot(p, x - px * 2, y - py * 2, C[2], a * 0.8);
    tdot(p, x - ux * 3 + px, y - uy * 3 + py, C[5], a * 0.8);
  }
  p.glow(x, y, q.big ? 8 : 6, C[5], 0.4 * a);
}

/** A big snowflake (snowflake2 thrown up by the landing): a white-hearted cross, its arms in ice. */
function flake(p, x, y, big, C, a) {
  if (a <= 0.02) return;
  p.dot(x, y, WHITE, a);
  const c = C[6];
  p.dot(x - 1, y, c, a);
  p.dot(x + 1, y, c, a);
  p.dot(x, y - 1, c, a);
  p.dot(x, y + 1, c, a);
  if (big) {
    p.dot(x - 1, y - 1, C[5], a * 0.7);
    p.dot(x + 1, y - 1, C[5], a * 0.7);
    p.dot(x - 1, y + 1, C[5], a * 0.7);
    p.dot(x + 1, y + 1, C[5], a * 0.7);
  }
}

/** The landing: a flash, the glow gathering, the ring of streaks, the spray of snowflakes, the patch of ice. */
function land(p, q, la, C) {
  if (la >= LAND) return;
  const x = q.xl, y = q.end;
  // the flash, then the blue glow (blue_glow2) the client gathers where it lands
  if (la < 0.07) {
    const u = 1 - la / 0.07;
    p.circle(x, y - 1, (q.big ? 3.4 : 2.6) * u + 0.8, C[6]);
    p.circle(x, y - 1, (q.big ? 2 : 1.4) * u + 0.4, WHITE);
  }
  p.glow(x, y - 2, q.big ? 15 : 11, C[4], 0.6 * Math.exp(-la * 7));
  // the ring of radial streaks (shockwave10a) running out over the floor
  if (la < 0.34) {
    const u = la / 0.34, r = (q.big ? 11 : 8) * ease.outCubic(u) + 1, a = 1 - u;
    const n = q.big ? 16 : 12;
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU + q.a * 3, cx = Math.cos(g), cy = Math.sin(g) * SY;
      const r0 = r * 0.72;
      tdot(p, x + cx * r, y + cy * r, u < 0.3 ? C[7] : C[6], a);
      tdot(p, x + cx * (r - 1.4), y + cy * (r - 1.4), C[5], a * 0.8);
      if (r0 > 2) tdot(p, x + cx * r0, y + cy * r0, C[4], a * 0.5);
    }
    p.glowRing(x, y, r, 3, C[4], 0.22 * a);
  }
  // the spray (snowflake2: 5 yd/s up, gravity): big flakes arcing up and falling back, with small blue sparks between
  const m = q.big ? 4 : 3;
  for (let s = 0; s < m; s++) {
    const g = -Math.PI / 2 + (s - (m - 1) / 2) * 0.62 + (q.a - 0.5) * 0.7, sp = 66 + 30 * ((q.b * 7 + s * 0.37) % 1), life = 0.44 + 0.07 * s;
    if (la > life) continue;
    const [fx, fy] = fly(x, y - 1, Math.cos(g) * sp, Math.sin(g) * sp, la, 330, 0.8);
    if (fy > y + 1) continue;
    flake(p, fx, fy, q.big && s % 2 === 0, C, 1 - (la / life) ** 2);
    p.light(fx, fy, C[5], 0.3 * (1 - la / life));
  }
  for (let s = 0; s < 4; s++) {
    const g = -Math.PI / 2 + (s - 1.5) * 0.9 + (q.b - 0.5) * 0.5, sp = 48 + 40 * ((q.a * 5 + s * 0.27) % 1), life = 0.26 + 0.06 * s;
    if (la > life) continue;
    const [sx, sy] = fly(x, y - 1, Math.cos(g) * sp, Math.sin(g) * sp, la, 300, 1.4), [vx, vy] = flyV(Math.cos(g) * sp, Math.sin(g) * sp, la, 300, 1.4);
    if (sy > y + 1) continue;
    const v = Math.hypot(vx, vy) || 1, Ls = Math.min(3, v / 28), kk = la / life;
    p.line(sx, sy, sx - (vx / v) * Ls, sy - (vy / v) * Ls, kk < 0.4 ? C[6] : C[4], 1 - kk * kk);
  }
  // the patch of ice where it fell (ice3b_c): pale, mottled, lingering after the rest, thawing last
  const ice = smooth(0, 0.08, la) * (1 - smooth(0.26, LAND, la));
  if (ice > 0.02) {
    const rr = q.big ? 6 : 4.5;
    hazeEllipse(p, x, y + 0.5, rr + 1, rr * SY * 1.3 + 0.8, mix(C[4], MIST, 0.55), 0.5 * ice);
    hazeEllipse(p, x - 0.5, y, rr * 0.6, rr * SY * 0.9 + 0.5, C[6], 0.45 * ice);
    if (la < 0.4 && q.a > 0.45) tdot(p, x + (q.b - 0.5) * 5, y - 1, WHITE, 0.9 * ice);
  }
}

function drops(p, t, o, C, back) {
  const n = Math.round(24 * (Math.max(o.w, 48) / 56) * D * (o.density ?? 1)), life = (o.h + 5) / (SPEED * 0.85) + 0.02 + LAND;
  cycle(t, D, n, o.seed, life, (age, L, R) => {
    const q = plan(R, o);
    // the far rows (landing behind the bodies' feet) are drawn behind them, the near rows in front
    if (q.end < -0.5 !== back) return;
    if (age < q.tf) chunk(p, q, age, C);
    else land(p, q, age - q.tf, C);
  });
}

/** The cloud's radii over the ground: wider than the pack, a little taller than the floor's squash. */
const cloud = (o) => [o.w * 0.62 + 12, (o.w * 0.62 + 12) * SY];

// ---- the cold under and over the ground: blue light on the floor, a crust of frost, the low cloud circling slowly
function ground(p, t, o, C, back) {
  const ph = t / D, w = o.w, [rx, ry] = cloud(o);
  if (back) {
    const br = 0.86 + 0.14 * Math.sin(ph * TAU * 2);
    floorGlow(p, 0, 1, rx + 4, ry + 3, C[3], 0.5 * br);
    floorGlow(p, 0, 1, rx * 0.62, ry * 0.7, C[5], 0.3 * br);
    // the crust of frost the ice lays down: pale specks, breathing
    for (let x = Math.floor(-w / 2 - 8); x <= w / 2 + 8; x++)
      for (let y = -2; y <= 5; y++) {
        const e = (x / (w / 2 + 10)) ** 2 + ((y - 1.5) / 5) ** 2;
        if (e >= 1) continue;
        const h = ((x * 73856093) ^ (y * 19349663)) >>> 0, r = (h % 1000) / 1000;
        if (r < 0.4 * (1 - e)) tdot(p, x, y, r < 0.07 ? WHITE : r < 0.2 ? C[6] : C[5], (1 - e) * 0.85 * br);
      }
    // the far half of the cloud: puffs circling on the floor's ellipse, pale and thin
    cycle(t, D, Math.round(18 * (Math.max(w, 48) / 56)), o.seed + 21, D, (age, L, R) => {
      const g = R.range(0, TAU) + (age / L) * TAU, s = Math.sin(g);
      if (s > 0) return;
      const rr = R.range(0.35, 1), x = Math.cos(g) * rx * rr, y = s * ry * rr - R.range(1, 4), a = Math.sin((age / L) * Math.PI) * 0.5 + 0.2;
      hazeEllipse(p, x, y, 11 + R.range(0, 6), 4.2 + R.range(0, 2.5), mix(MIST, C[4], 0.4), a * 0.5);
    });
  } else {
    // the near half, in front of the bodies' feet: denser and brighter, with its lit top
    cycle(t, D, Math.round(18 * (Math.max(w, 48) / 56)), o.seed + 22, D, (age, L, R) => {
      const g = R.range(0, TAU) + (age / L) * TAU, s = Math.sin(g);
      if (s <= 0) return;
      const rr = R.range(0.35, 1), x = Math.cos(g) * rx * rr, y = s * ry * rr - R.range(0, 3), a = Math.sin((age / L) * Math.PI) * 0.5 + 0.2;
      hazeEllipse(p, x, y - 1, 12 + R.range(0, 6), 4.4 + R.range(0, 2.5), mix(MIST, C[4], 0.35), a * 0.42);
      hazeEllipse(p, x - 1, y - 3, 7 + R.range(0, 3), 2.6, MIST, a * 0.3);
    });
    // snow drifting down through the area, slanted with the ice, a few as crosses
    cycle(t, D, Math.round(26 * (w / 56)), o.seed + 31, 1.8, (age, L, R) => {
      const u = age / L, x = R.range(-w / 2 - 6, w / 2 + 6) + Math.sin(u * 5 + R.range(0, TAU)) * 2.2 + u * o.h * 0.14 * SLANT * 2, y = -o.h * 0.8 + u * (o.h * 0.8 - R.range(-2, 4));
      const a = Math.sin(u * Math.PI) * 0.95;
      tdot(p, x, y, R.chance(0.6) ? WHITE : C[6], a);
      if (R.chance(0.2)) {
        tdot(p, x - 1, y, C[6], a * 0.6);
        tdot(p, x + 1, y, C[6], a * 0.6);
        tdot(p, x, y - 1, C[6], a * 0.6);
        tdot(p, x, y + 1, C[6], a * 0.6);
      }
    });
    // glints on the frosted ground
    cycle(t, D, Math.round(6 * (w / 56)), o.seed + 51, 0.55, (age, L, R) => {
      const u = age / L, s = Math.sin(u * Math.PI);
      twinkle(p, R.range(-w / 2, w / 2), R.range(-2, 4), 1.5 * s, C, s * 0.85);
    });
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  ground(p, t, o, C, true);
  drops(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  drops(p, t, o, C, false);
  ground(p, t, o, C, false);
}
