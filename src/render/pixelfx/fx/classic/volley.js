import { cycle, fly, hex, mix, smooth, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { floorGlow, dotEllipse } from "./_areas.js";
import { arrowBody } from "./arrow.js";
import { AMMO } from "./_shots.js";

// The hunter's Volley over a pack, read from the classic client's own models (spells/arcanevolley_missile.m2, the arcane shot's lights
// on four arrows loosed in a clump, and spells/arcaneshot_area.m2, the ground under them: a blue-violet shockwave ring on the floor,
// flares thrown up where they land, blue glows flung out and falling, the ammo's arrows standing in the ground): a channel of
// arrows falling on the area, each trailing the violet glows and a wake of deep-blue dots that whiten as they age, landing in a
// blue-violet flash and a ring spreading on the floor, a few blue sparks flung up, the arrow quivering in the ground a moment.
// On purpose: the client's four arrows come in one wave; here they fall one by one over the channel's width so the area never
// empties, and the arrows are the Auto Shot's, drawn upright.

const D = 2;

export const meta = {
  name: "Volley (client)",
  desc: "A Volley over a pack, looping: arrows fall trailing violet lights and land in a blue-violet flash and a spreading floor ring, blue sparks flung up.",
  tags: ["classic", "arcane", "area", "rain", "volley", "hunter", "arrows", "channel", "loop"],
  size: [176, 140],
  origin: [88, 126],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  // w: the area's width in px (the pack's); h: where the arrows fall from; density: arrows per second against the default
  options: { w: 56, h: 104, density: 1, seed: 5 },
};

/** The client's colours: the glow and the wake of an arrow, the flash, the ring, the sparks. */
const GLOW = ["#1622a8", "#4e21c9", "#cb67ff"].map(hex);
const WAKE = ["#00009a", "#6143cf", "#f5f5ec"].map(hex);
const FLASH = ["#6731a9", "#48d7e4", "#003cff"].map(hex);
const SPARK = ["#b883f5", "#3c77f1", "#ffffff"].map(hex);
const RING = ["#45bbe6", "#9460ff"].map(hex);
const l3 = (r, q) => (q < 0.5 ? mix(r[0], r[1], q * 2) : mix(r[1], r[2], (q - 0.5) * 2));

const V = 260, LAND = 0.55;

function plan(R, o) {
  const xl = R.range(-o.w / 2 - 2, o.w / 2 + 2), end = R.range(-4, 5), v = V * R.range(0.9, 1.12), top = -o.h;
  return { xl, end, top, tf: (end - top) / v, a: R.next(), b: R.next(), lean: R.range(-0.18, 0.18) };
}

// an arrow falling nearly straight down: its wake of dots and soft glows above it, the arrow itself (head down) at the front
function fall(p, q, age, o) {
  const u = age / q.tf, y = q.top + (q.end - q.top) * u, x = q.xl - q.lean * (q.end - y), a = smooth(q.top, q.top + 22, y);
  const len = 22;
  for (let d = 5; d <= len; d++) {
    const w = d / len, yy = y - d, xx = x + q.lean * d, r = (1 - w * 0.6) * 1.4;
    for (const s of [-1, 1]) if (((d * 7 + s * 3 + Math.floor(age * 60)) % 5) / 5 < 0.85 - w * 0.5) tdot(p, xx + s * (r * ((d * 13) % 3) / 3), yy, l3(WAKE, w), a * (1 - w * 0.5) * 0.9);
    if (d % 6 === 0) p.glow(xx, yy, 3.4 - w * 1.4, l3(GLOW, w), 0.4 * a * (1 - w));
  }
  p.glow(x, y, 7, GLOW[1], 0.5 * a);
  // the arrow, upright: the head at (x, y), the shaft above it, the fletching at its end
  const sh = 9;
  for (let i = 3; i < sh; i++) tdot(p, x + q.lean * i, y - i, i < 5 ? hex(AMMO.wood[3]) : hex(AMMO.wood[2]), a);
  for (const s of [-1, 1]) {
    tdot(p, x + q.lean * sh + s, y - sh + 1, hex(AMMO.feather), a);
    tdot(p, x + q.lean * (sh - 1) + s * 1.6, y - sh + 2, hex(AMMO.feather), a * 0.8);
  }
  tdot(p, x, y, hex(AMMO.steel[3]), a);
  tdot(p, x + q.lean, y - 1, hex(AMMO.steel[3]), a);
  tdot(p, x + q.lean * 2, y - 2, hex(AMMO.steel[2]), a);
}

// where it lands: a flash, a ring spreading on the floor, a few blue sparks flung up, the arrow standing in the ground
function land(p, q, la) {
  const k = la / LAND;
  if (k >= 1) return;
  const x = q.xl, y = q.end;
  if (la < 0.3) {
    const f = 1 - la / 0.3;
    p.glow(x, y - 2, 12, l3(FLASH, 0.5 - f * 0.4), 0.7 * f);
    if (la < 0.08) p.circle(x, y - 1, 2.6 * (1 - la / 0.08) + 1, l3(FLASH, 0.6), 0.9);
  }
  const rr = 2 + 9 * Math.sqrt(Math.min(1, la / 0.4));
  dotEllipse(p, x, y, rr, rr * 0.34, mix(RING[0], RING[1], k), (1 - k) * 0.8, false);
  dotEllipse(p, x, y, rr, rr * 0.34, mix(RING[0], RING[1], k), (1 - k) * 0.5, true);
  for (let s = 0; s < 4; s++) {
    const g = -Math.PI / 2 + (s - 1.5) * 0.7 + (q.b - 0.5) * 0.6, sp = 48 + 30 * ((q.a * 5 + s * 0.3) % 1), life = 0.3 + 0.05 * s;
    if (la > life) continue;
    const [sx, sy] = fly(x, y - 1, Math.cos(g) * sp, Math.sin(g) * sp, la, 330, 1.6);
    if (sy > y + 1) continue;
    tdot(p, sx, sy, l3(SPARK, la / life), 1 - (la / life) * (la / life));
  }
  // the arrow stands in the floor, shaking, then gone
  const quiver = la < 0.12 ? Math.sin(la * 120) * (1 - la / 0.12) * 0.9 : 0, al = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
  for (let i = 0; i < 6; i++) tdot(p, x + q.lean * i * -1 + quiver * (i / 6), y - i, i === 5 ? hex(AMMO.feather) : i > 2 ? hex(AMMO.wood[2]) : hex(AMMO.steel[2]), al);
}

function drops(p, t, o) {
  const n = Math.round(14 * (o.w / 56) * D * (o.density ?? 1)), life = (o.h + 5) / (V * 0.9) + 0.02 + LAND;
  cycle(t, D, n, o.seed, life, (age, L, R) => {
    const q = plan(R, o);
    if (age < q.tf) fall(p, q, age, o);
    else land(p, q, age - q.tf);
  });
}

export function drawBack(p, t, o) {
  const ph = t / D, w = o.w, flick = 0.88 + 0.12 * Math.sin(ph * TAU * 2);
  // the floor under the area: the model's shockwave lights the ground blue-violet
  floorGlow(p, 0, 1, w * 0.62 + 12, 8, FLASH[0], 0.3 * flick);
  floorGlow(p, 0, 1, w * 0.36 + 6, 4.5, FLASH[1], 0.14 * flick);
}

export function draw(p, t, o) {
  drops(p, t, o);
}
