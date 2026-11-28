import { fit, TAU, WHITE, smooth, seg, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A rogue coating a weapon (Instant Poison, Deadly Poison: the two spells share the visual), read from the classic client's own models
// (spells/potiona_spellobject.m2, a blue flask on the right hand, 6.7 s, and potionb_spellobject.m2, a purple one on the left, 3 s, both
// played for the whole cast, the caster in the directed-channel pose, both hands held out): two meshes and nothing else, no particles, no
// ribbons, no animation of their own. Each is a small corked glass flask 0.46 yd long and 0.2 across (5.5 by 2.4 px: a pale neck, a
// round belly full of liquid, the item's own texture, misc_1h_potion_b_01blue's cyan-blue and misc_1h_potion_a_01purple's violet, with
// a glassy sheen laid over it, armorreflectpotion). The client plays them on the cast only: when a poison lands on a hit nothing is drawn
// by the poison spells themselves (the proc is another spell).
// So here: two flasks held out at the hand, the blue one in the near hand and the violet one a little behind it in the far hand, tipped
// mouth forward and bobbing gently, a glint on each glass. A loop for the length of the cast.
// On purpose: the flasks are drawn 1.5 times the client's size (a 2.4 px flask is a speck), tipped a little further and given a slow
// nod, and a drop of the near flask's liquid falls from its mouth once a loop (a coat going on): the client's flasks pour nothing.

const D = 1.5;

export const meta = {
  name: "Poison coat",
  desc: "A rogue applying a poison: a blue and a violet flask held out at the hands, tipped and bobbing, a glint on the glass, a drop falling from the near one. Loops.",
  tags: ["classic", "rogue", "poison", "instant poison", "deadly poison", "flask", "cast", "precast", "hand", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // near / far: the flasks' liquid (the client's two textures); scale: how much bigger than the client's flask
  options: { palette: ["#0a1830", "#14406a", "#1f6ea0", "#2f9bd8", "#6fc4ee", "#b8e6fb", "#e6f6ff", "#ffffff"], near: "#2f9bd8", far: "#a248d8", scale: 1, seed: 3 },
};

// The flask upright, 3 by 6, mouth up: k cork, n neck glass, g glass, L liquid, l lit liquid, d dark liquid, h sheen
const FLASK = [
  ".k.",
  ".n.",
  "gng",
  "lLd",
  "LLd",
  ".d.",
];
const W = 3, H = FLASK.length;

/** One flask: its belly's centre at (cx, cy), turned `ang` (0 upright, positive leaning forward), liquid colour `liq`, alpha a. */
function flask(p, cx, cy, ang, liq, a, sc) {
  const L = hex(liq), lit = mix(L, hex("#ffffff"), 0.45), dark = mix(L, hex("#05060e"), 0.45), edge = hex("#0a1020");
  const col = { k: hex("#8a5a2a"), n: hex("#cfe6f2"), g: hex("#9fc4d6"), L, l: lit, d: dark };
  const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.ceil((H * sc) / 2 + 3);
  const at = (x, y) => {
    const u = (x * ca + y * sa) / sc, v = (-x * sa + y * ca) / sc;
    const gx = Math.floor(u + W / 2), gy = Math.floor(v + H / 2);
    return gx < 0 || gx >= W || gy < 0 || gy >= H ? "." : FLASK[gy][gx];
  };
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const ch = at(x, y);
      if (ch !== ".") tdot(p, cx + x, cy + y, col[ch], a);
      else if (at(x + 1, y) !== "." || at(x - 1, y) !== "." || at(x, y + 1) !== "." || at(x, y - 1) !== ".") tdot(p, cx + x, cy + y, edge, a * 0.85);
    }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), sc = 1.5 * o.scale, ph = t / D;
  const bob = 0.25 + Math.sin(ph * TAU) * 0.6, nod = Math.sin(ph * TAU * 2) * 0.1;
  // the far flask (violet), a little behind the near hand and higher
  const fx = 5.5, fy = -6.3 + Math.sin(ph * TAU + 1.3) * 0.5;
  p.glow(fx, fy, 4, hex(o.far), 0.18);
  flask(p, fx, fy, 0.5 + nod * 0.6, o.far, 0.95, sc);
  // the near flask (blue), at the hand
  p.glow(-1, bob + 1, 5, hex(o.near), 0.22);
  const ang = 0.95 + nod + 0.18 * smooth(0.5, 0.9, ph) * (1 - smooth(0.9, 1, ph));
  flask(p, -1, bob + 1, ang, o.near, 1, sc);
  // the glints on the glass: a white point that sweeps over each flask's shoulder and winks
  const gl = Math.sin(ph * TAU);
  if (gl > 0.3) {
    tdot(p, -1.5, bob - 1.3, WHITE, (gl - 0.3) / 0.7);
    p.glow(-1.5, bob - 1.3, 2.5, C[6], 0.3 * gl);
  }
  const gl2 = Math.sin(ph * TAU + 2.6);
  if (gl2 > 0.4) tdot(p, fx - 1.5, fy - 1.3, WHITE, (gl2 - 0.4) / 0.6 * 0.9);
  // a drop of the near liquid falls from the mouth once a loop: it forms, drops 6 px and is gone in a puff
  const mouth = [-1 + Math.sin(ang) * 4.4, bob + 1 - Math.cos(ang) * 4.4], d = seg(ph, 0.55, 0.95);
  if (d > 0 && d < 1) {
    const dy = d * d * 7, a = d < 0.7 ? 1 : 1 - (d - 0.7) / 0.3;
    tdot(p, mouth[0] + 1.5, mouth[1] + 1 + dy, hex(o.near), a);
    tdot(p, mouth[0] + 1.5, mouth[1] + 2 + dy, hex(o.near), a * 0.5);
    p.light(mouth[0] + 1.5, mouth[1] + 1 + dy, hex(o.near), 0.25 * a);
  }
}
