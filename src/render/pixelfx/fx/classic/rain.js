// The fireball's flame puffs, smoke and sparks (fire/_lib.js) are adapted from Sprite Fusion's open-source explosion
// (https://www.spritefusion.com/pixel-art-vfx/explosion), MIT License, Copyright (c) 2026 Hugo Duprez.
import { fit, cycle, fly, flyV, smooth, ease, sparkle, TAU, WHITE, mix, hex } from "../../core/index.js";
import { hotFirst, firePuff, smokePuff, ember } from "../fire/_lib.js";
import { SCHOOL, puff, twinkle, tdot } from "./_lib.js";
import { floorGlow, dustOf, hazeEllipse } from "./_areas.js";

const D = 2;

export const meta = {
  name: "Rain (area channel)",
  desc: "A channeled area over a pack, looping: kind shards (ice shards slanting down onto frost haze, snow drifting), fire (small fireballs streaking down and bursting, embers and smoke), arrows (arrows arcing in and thudding into the ground), motes (school motes falling). The ground under it is lit in the school's light.",
  tags: ["classic", "area", "rain", "blizzard", "rain of fire", "volley", "hurricane", "channel", "school", "loop"],
  size: [176, 132],
  origin: [88, 118],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  // w: the area's width in px (the pack's); kind: shards | fire | arrows | motes; h: where it falls from
  options: { palette: SCHOOL.frost, w: 56, kind: "shards", h: 104, density: 1, seed: 5 },
};

// per kind: drops a second for a 56 px area, speed (px/s), slant (px sideways per px of fall), a drop's longest fall
// (s) and the time its landing lives (s)
const KIND = {
  shards: { rate: 92, v: 270, slant: 0.26, fall: 0.55, land: 0.3 },
  fire: { rate: 17, v: 200, slant: 0.42, fall: 0.75, land: 0.62 },
  arrows: { rate: 22, v: 250, slant: 0, fall: 0.55, land: 0.5 },
  motes: { rate: 62, v: 150, slant: 0.1, fall: 0.85, land: 0.3 },
};

const kindOf = (o) => KIND[o.kind] ?? KIND.motes;

// where drop i is born, lands, how fast it falls: the same numbers every period
function plan(R, o, K) {
  const w = o.w, xl = R.range(-w / 2 - 2, w / 2 + 2), end = R.range(-4, 5), v = K.v * R.range(0.85, 1.15), top = -o.h;
  return { xl, end, top, tf: (end - top) / v, big: R.chance(0.22), a: R.next(), b: R.next() };
}

// ---- the drops of each kind: drop(p, q, age, C, back) draws the fall while age < tf, the landing after
function shard(p, q, age, C) {
  const u = age / q.tf, y = q.top + (q.end - q.top) * u, x = q.xl - 0.26 * (q.end - y);
  const sl = 0.26, n = Math.hypot(sl, 1), ux = sl / n, uy = 1 / n, a = smooth(q.top, q.top + 26, y);
  const len = q.big ? 9 : 6;
  for (let i = 0; i <= len; i++) {
    const c = i === 0 ? C[7] : i < 3 ? C[6] : i < len * 0.6 ? C[5] : C[3];
    tdot(p, x - ux * i, y - uy * i, c, a * (i < len * 0.6 ? 1 : 0.55));
    // the facet: a second lit column through the body, widest a third of the way back
    if (i >= 1 && i < len * 0.7 && (q.big || i < 4)) tdot(p, x - ux * i + 1, y - uy * i, i < 3 ? C[5] : C[3], a * 0.9);
    if (q.big && i >= 2 && i < 5) tdot(p, x - ux * i - 1, y - uy * i, C[6], a * 0.85);
  }
  p.glow(x, y, q.big ? 6 : 4, C[5], 0.34 * a);
}
function shardLand(p, q, la, C, o) {
  const k = la / 0.3;
  if (k >= 1) return;
  if (la < 0.06) {
    p.px(q.xl, q.end, WHITE);
    p.px(q.xl - 1, q.end, C[6]);
    p.px(q.xl + 1, q.end, C[6]);
    p.px(q.xl, q.end - 1, C[7]);
    p.glow(q.xl, q.end - 1, 6, C[5], 0.5);
  }
  const m = q.big ? 3 : 2;
  for (let s = 0; s < m; s++) {
    const a = -Math.PI / 2 + (q.a - 0.5) * 1.8 + (s - (m - 1) / 2) * 0.9, sp = 55 + 40 * ((q.b * 7 + s * 0.37) % 1);
    const [x, y] = fly(q.xl, q.end - 1, Math.cos(a) * sp, Math.sin(a) * sp, la, 420, 1.5);
    if (y > q.end + 1) continue;
    tdot(p, x, y, k < 0.4 ? C[7] : C[6], 1 - k);
  }
}

function fireball(p, q, age, C, H) {
  const u = age / q.tf, y = q.top + (q.end - q.top) * (0.25 * u + 0.75 * u * u), x = q.xl - 0.42 * (q.end - y);
  const sl = 0.42, n = Math.hypot(sl, 1), ux = sl / n, uy = 1 / n, a = smooth(q.top, q.top + 24, y);
  const r = q.big ? 2.1 : 1.5;
  // the tail: flame cooling into red embers, a puff of smoke at its end
  for (let i = 12; i >= 1; i--) {
    const k = i / 12, tx = x - ux * i * 1.4 + Math.sin(i * 0.8 + q.a * 9) * 0.5, ty = y - uy * i * 1.4;
    const c = k < 0.25 ? C[6] : k < 0.5 ? C[5] : k < 0.75 ? C[4] : C[3];
    tdot(p, tx, ty, c, a * (1 - k) * 0.95);
    if (k < 0.5) tdot(p, tx + 1, ty, k < 0.25 ? C[5] : C[4], a * (0.5 - k));
    if (k < 0.34) tdot(p, tx - 1, ty, C[4], a * (0.34 - k) * 2);
  }
  p.glowLine(x, y, x - ux * 12, y - uy * 12, 5, C[4], 0.28 * a);
  p.circle(x, y, r + 0.8, C[4], a);
  p.circle(x, y, r, C[6], a);
  p.px(x, y, WHITE);
  p.glow(x, y, q.big ? 12 : 9, C[4], 0.5 * a);
}
function fireLand(p, q, la, C, o, H) {
  const k = la / 0.62;
  if (k >= 1) return;
  const x = q.xl, y = q.end;
  if (la < 0.07) {
    p.circle(x, y - 1, q.big ? 4.5 : 3.4, C[6]);
    p.circle(x, y - 1, q.big ? 2.8 : 2, WHITE);
  }
  p.glow(x, y - 2, 16, C[4], 0.65 * Math.exp(-la * 7));
  // flame thrown up off the ground, cooling as it rises
  for (let j = 0; j < 4; j++) {
    const fl = 0.14 + 0.1 * ((q.b * 5 + j * 0.31) % 1);
    if (la > fl) continue;
    const a = -Math.PI / 2 + (j - 1.5) * 0.7 + (q.a - 0.5) * 0.4, sp = 38 + 22 * ((q.a * 3 + j * 0.2) % 1);
    const [fx, fy] = fly(x, y - 1, Math.cos(a) * sp, Math.sin(a) * sp, la, 140, 3);
    firePuff(p, fx, Math.min(fy, y), 1 - la / fl, (q.big ? 2.3 : 1.7) * (1 + la / fl * 0.4), (q.b + j * 0.2) % 1, H, 0.1);
  }
  // sparks and an ember
  for (let s = 0; s < 4; s++) {
    const a = -Math.PI / 2 + (s - 1.5) * 0.65 + (q.b - 0.5) * 0.5, sp = 70 + 50 * ((q.a * 5 + s * 0.27) % 1), life = 0.28 + 0.1 * s;
    if (la > life) continue;
    const [sx, sy] = fly(x, y - 1, Math.cos(a) * sp, Math.sin(a) * sp, la, 480, 1.8), [vx, vy] = flyV(Math.cos(a) * sp, Math.sin(a) * sp, la, 480, 1.8);
    const v = Math.hypot(vx, vy) || 1, L = Math.min(3, v / 35), kk = la / life;
    if (sy > y + 1) continue;
    p.line(sx, sy, sx - (vx / v) * L, sy - (vy / v) * L, kk < 0.5 ? C[7] : C[5], 1 - kk * kk);
  }
  const e = ((q.a * 13) % 1 > 0.5);
  if (e) ember(p, x + (q.b - 0.5) * 6 + Math.sin(la * 9) * 1.5, y - 2 - la * 22, 1 - k, 1, [C[7], C[5], C[4], C[2]], q.a * 40 + la * 30);
  // smoke curling up behind it
  if (la > 0.1) smokePuff(p, x + Math.sin(la * 7 + q.a * 6) * 1.5, y - 5 - (la - 0.1) * 26, 1 - (la - 0.1) / 0.52, q.big ? 3 : 2.3, mix(hex("#4a4350"), C[2], 0.3));
}

function arrow(p, q, age, C) {
  const u = age / q.tf, y = q.top + (q.end - q.top) * u, x = q.xl - 26 * (1 - u) * (1 - u) - 8 * (1 - u);
  const vx = (52 * (1 - u) + 8) / q.tf, vy = (q.end - q.top) / q.tf, n = Math.hypot(vx, vy), ux = vx / n, uy = vy / n, a = smooth(q.top, q.top + 22, y);
  const L = q.big ? 10 : 8.5;
  // the air it cuts, then shaft, fletching, head
  p.line(x - ux * L * 1.9, y - uy * L * 1.9, x - ux * L, y - uy * L, C[5], 0.3 * a);
  p.line(x - ux * L, y - uy * L, x - ux * 2, y - uy * 2, C[3], a);
  // fletching: two vanes, a V open to the rear
  for (const s of [-1, 1]) {
    tdot(p, x - ux * L - uy * s * 1 + ux * 0, y - uy * L + ux * s * 1, C[6], a);
    tdot(p, x - ux * (L - 1.5) - uy * s * 1, y - uy * (L - 1.5) + ux * s * 1, C[5], a);
  }
  tdot(p, x - ux * L, y - uy * L, C[6], a);
  tdot(p, x - ux * (L - 1), y - uy * (L - 1), C[5], a);
  p.line(x - ux * 2, y - uy * 2, x, y, C[7], a);
  tdot(p, x + ux, y + uy, WHITE, a);
  p.glow(x, y, 4, C[5], 0.2 * a);
}
function arrowLand(p, q, la, C, o) {
  const k = la / 0.5;
  if (k >= 1) return;
  const x = q.xl, y = q.end, L = q.big ? 8 : 7, lean = (q.a - 0.5) * 0.7 + 0.15;
  // stuck in the ground, quivering, then gone
  const quiver = la < 0.12 ? Math.sin(la * 120) * (1 - la / 0.12) * 0.9 : 0, al = k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35;
  for (let i = 0; i < L; i++) {
    const px = x + lean * i + quiver * (i / L), py = y - i;
    tdot(p, px, py, i === L - 1 ? C[7] : i > L - 4 ? C[6] : C[4], al);
    // the fletching splayed at the top
    if (i > L - 4 && i < L - 1) {
      tdot(p, px - 1, py - 0.5, C[5], al);
      tdot(p, px + 1, py - 0.5, C[5], al * 0.9);
    }
  }
  if (la < 0.1) p.glow(x, y - 1, 5, C[5], 0.35 * (1 - la / 0.1));
  // a little dust kicked up
  if (la < 0.32) {
    const d = la / 0.32;
    puff(p, x - 1.5, y - 1 - d * 3, 1 + d * 1.6, dustOf(C), 0, (1 - d) * 0.5);
    puff(p, x + 1.5, y - d * 2, 0.8 + d * 1.4, dustOf(C), 0, (1 - d) * 0.4);
  }
}

function mote(p, q, age, C) {
  const u = age / q.tf, y = q.top + (q.end - q.top) * u, x = q.xl - 0.1 * (q.end - y) + Math.sin(u * 9 + q.a * TAU) * 1.4;
  const a = smooth(q.top, q.top + 24, y);
  if (q.big) twinkle(p, x, y, 1.2, C, a * 0.95);
  else {
    tdot(p, x, y, C[7], a);
    tdot(p, x - 0.1, y - 1, C[6], a);
    tdot(p, x - 0.2, y - 2, C[5], a * 0.8);
    tdot(p, x - 0.3, y - 3, C[4], a * 0.5);
    p.glow(x, y, 4, C[5], 0.3 * a);
  }
}
function moteLand(p, q, la, C) {
  const k = la / 0.3;
  if (k >= 1) return;
  const r = 1 + k * 4;
  for (let i = 0; i < 4; i++) {
    const g = (i / 4) * TAU + q.a * 3;
    tdot(p, q.xl + Math.cos(g) * r, q.end + Math.sin(g) * r * 0.3, k < 0.35 ? C[7] : C[5], 1 - k);
  }
  if (la < 0.05) p.glow(q.xl, q.end - 1, 6, C[5], 0.5);
  tdot(p, q.xl, q.end - 1 - k * 5, C[6], 1 - k);
}

const DROP = { shards: [shard, shardLand], fire: [fireball, fireLand], arrows: [arrow, arrowLand], motes: [mote, moteLand] };

function drops(p, t, o, C, back) {
  const K = kindOf(o), [fall, land] = DROP[KIND[o.kind] ? o.kind : "motes"], H = hotFirst(fit(o.palette, 9));
  const n = Math.round(K.rate * (o.w / 56) * D * (o.density ?? 1)), life = (o.h + 5) / (K.v * 0.85) + 0.02 + K.land;
  cycle(t, D, n, o.seed, life, (age, L, R) => {
    const q = plan(R, o, K);
    // the far rows (landing behind the bodies' feet) are drawn behind them, the near rows in front
    if (q.end < -0.5 !== back) return;
    if (age < q.tf) fall(p, q, age, C, H);
    else land(p, q, age - q.tf, C, o, H);
  });
}

// ---- what lies under and around the rain
function ground(p, t, o, C, back) {
  const ph = t / D, w = o.w, kind = KIND[o.kind] ? o.kind : "motes";
  if (back) {
    const flick = kind === "fire" ? 0.8 + 0.2 * Math.sin(ph * TAU * 5) * Math.sin(ph * TAU * 3 + 1) : 0.88 + 0.12 * Math.sin(ph * TAU * 2);
    const k = { shards: 0.42, fire: 0.5, arrows: 0.16, motes: 0.34 }[kind];
    floorGlow(p, 0, 1, w * 0.62 + 12, 8, kind === "fire" ? C[3] : C[4], k * flick);
    floorGlow(p, 0, 1, w * 0.36 + 6, 4.5, C[5], k * 0.55 * flick);
    // low haze over the ground: cold mist for ice, thin smoke for fire, pale vapour otherwise
    if (kind !== "arrows")
      cycle(t, D, Math.round(12 * (w / 56)), o.seed + 21, 1.8, (age, L, R) => {
        const q = age / L, x = R.range(-w / 2 - 4, w / 2 + 4) + (q - 0.5) * 10, y = -R.range(-1, 3) - q * 2, a = Math.sin(q * Math.PI);
        if (kind === "fire") hazeEllipse(p, x, y - 4 - q * 6, 6 + q * 3, 5 + q * 2, mix(hex("#3a3340"), C[2], 0.3), a * 0.3);
        else hazeEllipse(p, x, y - 1, 10 + q * 5, 4 + q * 2, kind === "shards" ? C[5] : C[4], a * (kind === "shards" ? 0.3 : 0.2));
      });
    // the frost the ice lays on the ground: a crust of pale specks, breathing
    if (kind === "shards") {
      const br = 0.75 + 0.25 * Math.sin(ph * TAU * 2);
      for (let x = Math.floor(-w / 2 - 6); x <= w / 2 + 6; x++)
        for (let y = -1; y <= 4; y++) {
          const e = (x / (w / 2 + 8)) ** 2 + ((y - 1.5) / 4) ** 2;
          if (e >= 1) continue;
          const h = ((x * 73856093) ^ (y * 19349663)) >>> 0, r = (h % 1000) / 1000;
          if (r < 0.34 * (1 - e)) tdot(p, x, y, r < 0.08 ? WHITE : r < 0.2 ? C[6] : C[5], (1 - e) * 0.9 * br);
        }
    }
  } else if (kind === "shards") {
    // snow drifting down through the area, in front
    cycle(t, D, Math.round(20 * (w / 56)), o.seed + 31, 1.9, (age, L, R) => {
      const q = age / L, x = R.range(-w / 2 - 4, w / 2 + 4) + Math.sin(q * 5 + R.range(0, TAU)) * 2.2 + q * 7, y = -o.h * 0.8 + q * (o.h * 0.8 - R.range(-2, 4));
      const a = Math.sin(q * Math.PI) * 0.95;
      tdot(p, x, y, R.chance(0.6) ? WHITE : C[6], a);
      if (R.chance(0.22)) {
        tdot(p, x - 1, y, C[6], a * 0.6);
        tdot(p, x + 1, y, C[6], a * 0.6);
        tdot(p, x, y - 1, C[6], a * 0.6);
        tdot(p, x, y + 1, C[6], a * 0.6);
      }
    });
  } else if (kind === "fire") {
    // embers rising off the burning ground
    cycle(t, D, Math.round(9 * (w / 56)), o.seed + 41, 1.3, (age, L, R) => {
      const q = age / L, x = R.range(-w / 2, w / 2) + Math.sin(q * 6 + R.range(0, TAU)) * 2, y = -q * R.range(14, 30);
      ember(p, x, y, 1 - q, 1, [C[7], C[6], C[5], C[3]], R.range(0, 40) + q * 30);
    });
  }
  // glints on the lit ground
  if (!back && kind !== "fire" && kind !== "arrows")
    cycle(t, D, Math.round(5 * (w / 56)), o.seed + 51, 0.55, (age, L, R) => {
      const q = age / L, s = Math.sin(q * Math.PI);
      twinkle(p, R.range(-w / 2, w / 2), R.range(-2, 3), 1.4 * s, C, s * 0.8);
    });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  ground(p, t, o, C, true);
  drops(p, t, o, fit(o.palette, 8), true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  drops(p, t, o, C, false);
  ground(p, t, o, C, false);
}
