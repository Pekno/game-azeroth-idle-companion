import { fit, smooth, hex, mix, rng, WHITE } from "../../core/index.js";
import { CREST } from "./_rogue-bleeds.js";
import { keys } from "./_strikes.js";
import { tdot } from "./_lib.js";

// The rogue's Expose Armor, read from the classic client's own exposearmor_head.m2 (on the target's head, three seconds): a silver
// shield crest is stamped over the head (the model starts it 1.5 times too big, hanging high, and squashes it down into
// place: wide and short, then tall and narrow, then settled), lit gold at first and turning blue as it settles, with a blue glow
// behind it. Gold-white-cyan four-pointed stars twinkle round it for the first two thirds of a second, pink-violet-blue motes are
// sucked into it, and a thin blue mist rises round it while it hangs there. It fades in the last 0.2 s. The model's one-shot
// ends there; the game keeps the debuff on its own icon. Passing `palette` recolours the blue (the gold stays).
// Changed on purpose (the owner, 2026-11-25: « slower, and more a shield breaking in half »): the stamping runs 1.5 times slower than the
// client's, the crest hangs a moment, then a jagged crack runs down it and it breaks in two, the halves tilting apart and falling
// away with a few shards, the glow and the mist going out with them. The armour is broken: that is what Expose Armor does.
// Changed again (the owner, 2026-11-25, second round: « remove the first part of the animation, keep only the shield breaking in half »): the
// crest is no longer stamped in (no gold, no squashing, no stars, no sucked-in motes, no mist): it is there already, blue and settled, hangs
// a moment (BREAK, 0.35 s), then the crack, the halves falling, the shards.

const D = 1.7;
/** The crest breaks at BREAK s, its halves are gone by D. */
const BREAK = 0.35;

export const meta = {
  name: "Expose armor",
  desc: "A blue shield crest over a head cracks down the middle and breaks in two, the halves tilting apart and falling with a few shards.",
  tags: ["classic", "rogue", "expose armor", "debuff", "armor", "shield", "break", "head", "physical", "one-shot"],
  size: [72, 92],
  origin: [36, 78],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  options: { palette: CREST, h: 28, seed: 9 },
};

/** The silver crest lit gold (dark to bright), what the model's first 0.67 s tint it. */
const GOLD = ["#2a1c08", "#5a3e10", "#8a6218", "#c08c20", "#e8b830", "#ffd84a", "#fff09a", "#ffffff"].map(hex);

// the model's own scale on the crest, [t, size]: 1.5 high up at first, then wide and short, tall and narrow, settled
const SX = [[0, 1.5], [0.7, 1.5], [0.8, 1.7], [0.9, 0.8], [1, 1]];
const SY = [[0, 1.5], [0.7, 1.5], [0.8, 1.3], [0.9, 1.2], [1, 1]];

/** A heater shield W x H px centred on (cx, cy): a dark outline, a lit rim (light on the top left), a bevelled panel, in ramp C. */
function shield(p, C, cx, cy, W, H, a, part) {
  const prof = (v) => (v < 0.5 ? 1 : Math.sqrt(Math.max(0, 1 - ((v - 0.5) / 0.5) ** 2)) ** 0.85);
  const top = Math.round(cy - H / 2), n = Math.round(H), mid = Math.round(cx);
  const put = (x, y, c, al, r) => {
    if (!part) return tdot(p, x, y, c, al);
    // a half: its side of the jagged crack, shifted, tilted about its lower inner corner and dropped
    const jag = ((r * 7) % 3) - 1;
    if (part.side < 0 ? x > mid + jag - 1 : x < mid + jag) return;
    const lean = part.side * part.tilt * (n - r);
    tdot(p, x + part.side * part.dx + lean, y + part.dy + part.side * part.tilt * 0.0, c, al);
  };
  for (let r = -1; r <= n; r++) {
    const v = (r + 0.5) / n, hw = (W / 2) * prof(Math.min(1, Math.max(0, v))), y = top + r;
    const x0 = Math.round(cx - hw), x1 = Math.round(cx + hw);
    for (let x = x0 - 1; x <= x1 + 0; x++) {
      const inside = r >= 0 && r < n && x >= x0 && x < x1;
      if (!inside) {
        // the dark outline: pixels touching the shield
        const near = r >= -1 && r <= n && x >= x0 - 1 && x <= x1;
        if (near && (r < 0 || r >= n || x === x0 - 1 || x === x1)) put(x, y, C[0], a, r);
        continue;
      }
      const edgeL = x - x0, edgeR = x1 - 1 - x, edgeT = r, edgeB = n - 1 - r, rim = Math.min(edgeL, edgeR, edgeT, v > 0.6 ? 99 : edgeB);
      let c;
      if (rim < 1) c = edgeL === 0 || edgeT === 0 ? C[6] : C[4];
      else if (rim < 2) c = edgeL === 1 || edgeT === 1 ? C[5] : C[3];
      else if (rim < 3 && W > 8) c = C[2];
      else c = (x - x0) < (x1 - x0) * 0.42 ? C[5] : C[4];
      // the panel's lower right is in shade
      if (rim >= 3 && edgeR < 4 && v > 0.3) c = C[3];
      put(x, y, c, a, r);
    }
  }
}

export function draw(p, t, o) {
  const B = fit(o.palette, 8), h = o.h;
  // the model's own clock, slowed; the break comes after it
  const T = 1, brk = Math.max(0, t - BREAK), gone = smooth(0.35, 1.3, brk);
  const m = smooth(0.667, 1, T), fade = 1 - gone, env = smooth(0, 0.1, t) * fade;
  // the silver takes the blue as the client's (81, 137, 240) tint: a mid blue panel, a pale rim, not the ramp's whitest steps
  const C = B.map((c, i) => mix(GOLD[i], B[Math.max(0, i - 1)], m));
  const sx = keys(SX, T), sy = keys(SY, T);
  const cx = 0, cy = -h * 0.8 - 12 * sy - 1;

  // the blue glow behind (blue_glowd), gold first
  const glow = smooth(0, 0.15, t) * fade * (1 - smooth(0, 0.3, brk) * 0.5), hotC = mix(GOLD[5], B[5], m);
  p.glow(cx, cy, 17, C[3], 0.55 * glow);
  p.glow(cx, cy, 8, hotC, 0.4 * glow);

  // the crest itself
  const W = 11 * sx, H = 12 * sy;
  if (brk <= 0) shield(p, C, cx, cy, W, H, env);
  else {
    // the break: a crack runs down the middle (0.15 s, white), then the halves tilt apart and fall
    const open = smooth(0.12, 0.5, brk), fall = brk > 0.12 ? (brk - 0.12) ** 2 * 14 : 0;
    for (const side of [-1, 1]) shield(p, C, cx, cy, W, H, env, { side, dx: open * 4.5, dy: fall, tilt: open * 0.16 });
    if (brk < 0.3) {
      const k = 1 - brk / 0.3, top = Math.round(cy - H / 2);
      for (let r = 0; r < H; r++) tdot(p, Math.round(cx) + (((r * 7) % 3) - 1), top + r, WHITE, k);
      p.glow(cx, cy, 14, C[6], 0.5 * k);
    }
    // a few shards fly off the crack and fall
    for (let i = 0; i < 9; i++) {
      const r = rng(o.seed + 11, i), a = r.range(-2.6, -0.5), sp = r.range(10, 26), u = brk - 0.05;
      if (u < 0 || u > 0.9) continue;
      const x = cx + r.range(-1, 1) + Math.cos(a) * sp * u, y = cy + r.range(-5, 5) + Math.sin(a) * sp * u + 40 * u * u;
      tdot(p, x, y, i % 2 ? C[6] : C[4], 1 - u / 0.9);
    }
  }
}
