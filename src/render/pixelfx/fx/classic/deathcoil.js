import { fit, cycle, hex, mix, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The Death Coil missile, read from the classic client's own model (spells/deathcoil_missile.m2, which Shadow Bolt flies too): a
// skull (a mesh, its texture tinted #623fbc) rolling on its axis (a turn every 0.67 s) inside two soft glows, a violet knot that
// ages to green; behind it a trail of glow puffs born violet, turning green and dying dark green over 0.7 s, and two thin black
// ribbons winding round its line. The owner asked for a dark greenish skull with a green trail, so the Coil's skull is tinted green
// and its trail reads green; Shadow Bolt keeps the client's violet tint ("look: bolt": a smaller skull in a dark violet orb).

const D = 0.667;

/** The Coil's green, dark to bright (the skull's bone tint, the glow, the trail). */
export const COIL = ["#020a04", "#06220c", "#0d4a14", "#1f8a1e", "#3fc02a", "#8be84a", "#d2ff8a", "#f4ffd0"];
/** Shadow Bolt's tint: the client's #623fbc skull under a violet glow. */
export const BOLT = ["#06030c", "#140a24", "#2e1a58", "#4f2f9a", "#7c52d8", "#a98af0", "#d6c4fb", "#f4eeff"];

export const meta = {
  name: "Death Coil (missile)",
  desc: "A death coil flying right, head at the origin: a green skull (look bolt: a dark violet orb) in a violet-to-green glow, a trail of glow puffs aging dark, two black ribbons winding.",
  tags: ["classic", "shadow", "death coil", "shadow bolt", "warlock", "projectile", "bolt", "missile", "skull", "directional", "loop"],
  size: [104, 40],
  origin: [84, 20],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // look: coil (a green skull, a green trail) or bolt (Shadow Bolt: a violet skull, smaller, in a dark violet orb);
  // accent: the glow's colour at birth; speed: how fast the trail falls behind (px/s); size: the skull's scale
  options: { palette: COIL, look: "coil", accent: "#8027d3", speed: 60, size: 1, seed: 7 },
};

// A skull in profile, face to the right: # outline, b bone, l lit bone, s shade, e eye socket, t teeth, d dark mouth.
const SKULL = [
  "...#####....",
  "..#bllllb#..",
  ".#bllllllbb#",
  ".#bllllbbbb#",
  ".#blllbddbb#",
  ".#bbbbbddbb#",
  "..#sbbbbbsn#",
  "...#sbbbbs#.",
  "...#tttttt#.",
  "...#tdtdtd#.",
  "....######..",
];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, V = o.speed, z = o.size, bolt = o.look === "bolt";
  const ACC = hex(o.accent), ph = (t / D) * TAU;
  // the trail's colour over a puff's life: the accent at its birth, the ramp's bright, then its dark
  const trail = (q) => (q < 0.12 ? ACC : q < 0.35 ? mix(ACC, C[4], (q - 0.12) / 0.23) : q < 0.6 ? mix(C[4], C[3], (q - 0.35) / 0.25) : mix(C[3], C[1], (q - 0.6) / 0.4));

  // the ribbons: two black strands winding round the line behind the head (the client's bone turns 360 degrees in 0.67 s),
  // a green edge lit on the far side so they read against a dark ground
  for (const side of [0, 1]) {
    const L = 30 + side * 6;
    for (let i = 0; i < L; i++) {
      const u = i / L, a = ph * 1.5 - i * 0.3 + side * Math.PI, w = (1.2 + u * 2.6) * Math.sin(a);
      tdot(p, -5 - i, w, C[0], 0.95 * (1 - u * 0.7));
      tdot(p, -5 - i, w - (Math.cos(a) > 0 ? 1 : -1), C[3], 0.7 * (1 - u));
    }
  }

  // the glow puffs: born at the skull, falling behind at the flight's pace, the accent turning green then dark
  cycle(t, D, 26, S, 0.62, (age, life, R) => {
    const q = age / life, x = -2 - age * V * R.range(0.8, 1.1), y = R.range(-1.4, 1.4) + Math.sin(age * 8 + R.range(0, TAU)) * q * 2;
    const r = (1.9 + (1 - q) * 1.6) * z, a = 0.5 * (1 - q) * (q < 0.1 ? q * 10 : 1);
    p.disc(x, y, r, trail(q), a);
    p.glow(x, y, r + 3, trail(q * 0.8), 0.12 * (1 - q));
  });
  // green flecks shed off the skull, drifting off and glittering
  cycle(t, D, 22, S + 1, (g) => g.range(0.3, 0.55), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), sp = R.range(4, 9);
    const x = -age * V * R.range(0.85, 1) + Math.cos(a) * sp * age, y = Math.sin(a) * sp * age + age * 3;
    tdot(p, x, y, q < 0.3 ? C[7] : q < 0.7 ? C[5] : C[4], (1 - q) * (Math.sin(age * 22 + R.range(0, TAU)) > 0 ? 1 : 0.5));
  });

  // the two glows round the skull: a wide pool in the trail's colour, a tight knot behind it (kept soft, the skull must read)
  p.glow(-1, 0, (bolt ? 13 : 14) * z, C[3], 0.28);
  p.glow(-5, 0, 6 * z, mix(ACC, C[4], 0.5), 0.3);
  // a dark ground under the skull so its bone reads against the glow
  p.disc(0, 0, (bolt ? 6 : 7) * z, C[0], 0.6);

  if (bolt) {
    // Shadow Bolt: the client's skull under its violet tint reads, at this size, as a dark orb with a bright rim; two wisps wind
    // round it as it rolls and two pale points glint where the sockets are
    const R0 = 4.6 * z;
    p.disc(0, 0, R0 + 1.5, C[1], 0.9);
    p.circle(0, 0, R0, C[2]);
    p.circle(-0.6, 0.4, R0 - 1.4, C[1]);
    for (let k = 0; k < 2; k++) {
      const a = ph * 1.5 + k * Math.PI, side = Math.cos(a), x = Math.sin(a) * 1.5, y = side * (R0 - 0.5);
      for (let j = 0; j < 7; j++) {
        const a2 = a - j * 0.28;
        tdot(p, Math.sin(a2) * 1.5 - j * 0.5, Math.cos(a2) * (R0 - 0.5), j < 2 ? C[6] : j < 4 ? C[5] : C[4], (1 - j / 7) * (Math.cos(a2) > -0.2 ? 1 : 0.4));
      }
      tdot(p, x, y, C[7], Math.cos(a) > -0.2 ? 1 : 0.4);
    }
    p.px(Math.round(1.6 * z), -1, C[6]);
    p.px(Math.round(1.6 * z), 1, C[5]);
    p.glow(0, 0, 5 * z, C[5], 0.35);
    return;
  }

  // the skull wobbles as it rolls on its axis (seen from the side, the roll swings the jaw): tilted a little each way, the lit
  // side turning with it
  const sc = (bolt ? 0.75 : 1) * z, tilt = Math.sin(ph) * 0.3, ca = Math.cos(tilt), sa = Math.sin(tilt), lit = Math.cos(ph) > 0;
  const PAL = { "#": C[0], b: C[3], l: lit ? C[4] : C[3], s: C[2], n: C[2], t: C[6], d: C[0] };
  const cols = SKULL[0].length, rows = SKULL.length, cx = cols * 0.5 - 0.5, cy = rows * 0.5;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = SKULL[r][c];
      if (ch === ".") continue;
      const u = (c - cx) * sc, v = (r - cy) * sc;
      p.rect(Math.round(u * ca - v * sa), Math.round(u * sa + v * ca), Math.max(1, Math.round(sc)), Math.max(1, Math.round(sc)), PAL[ch]);
    }
  }
  // the eyes burn: a bright point in each socket
  const eye = (c, r, col) => p.px(Math.round(((c - cx) * ca - (r - cy) * sa) * sc), Math.round(((c - cx) * sa + (r - cy) * ca) * sc), col);
  eye(7, 4, C[7]);
  eye(8, 5, C[6]);
  p.light(3, 0, C[5], 0.15);
}
