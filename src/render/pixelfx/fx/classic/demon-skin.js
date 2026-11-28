import { fit, burst, seg, ease, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle, puff } from "./_lib.js";

// Demon Skin (and Demon Armor, the same model) landing on its caster, read from the classic client's own impact
// (spells/demonarmor_impact_head.m2, played at the head, 3 s): the same pop-up plate as Frost Armor, a square plate about a yard
// over the head in a stone frame with a purple panel in which a green demon's face grins (demonarmor64: a horned brow, a glowing
// green eye, white fangs round a black mouth; the mesh is tinted green, #32b000), a blue-green glow behind it. Its bone scales it
// from nothing to x1.65 wide, x2 tall at 0.27 s, settles at x1.5, holds, and folds at 2.8 s. Its particles: a green ring opening
// round the head in the first third of a second (shockwavewater1, 5 to 16 px), a burst of lavender smoke thrown out and stopping
// (toonsmoke16, 0.07-0.6 s), purple mist rising off the plate all along, and from 0.7 s a rising stream of lime-green sparks.
// On purpose: the plate is a little bigger than the client's 11 x 10 px so the face reads, the sparks climb from the head to the
// plate rather than stream off its slit, the smoke is a few puffs, and the plate fades out as it folds.

const D = 3.0;

export const meta = {
  name: "Demon Skin",
  desc: "Demon Skin: a stone-framed plate with a grinning green demon pops up over the head in a green ring and lavender smoke, lime sparks climb into it, then it folds away.",
  tags: ["classic", "shadow", "buff", "armor", "demon", "warlock", "aura", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 86],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the green of the demon's glow and sparks (dark to bright); h: the body's height; size: the plate's scale
  options: { palette: ["#06120c", "#0f2a18", "#1a5428", "#2a8a2a", "#44b81a", "#8aee30", "#d8fa7a", "#ffffff"], h: 28, size: 1, seed: 6 },
};

/** The client's scale keys (wide, tall) over time, already divided by its resting x1.5. */
const KEYS = [
  [0, 0, 0],
  [0.167, 0, 0],
  [0.267, 1.1, 1.33],
  [0.367, 0.93, 0.93],
  [0.467, 1, 1],
  [2.8, 1, 1],
  [2.9, 1, 0.93],
  [3.0, 0, 0.5],
];
function scaleAt(t) {
  for (let i = 1; i < KEYS.length; i++) {
    const [t1, w1, h1] = KEYS[i];
    if (t <= t1) {
      const [t0, w0, h0] = KEYS[i - 1], u = (t - t0) / (t1 - t0);
      return [w0 + (w1 - w0) * u, h0 + (h1 - h0) * u];
    }
  }
  return [0, 0];
}

// The plate, a cell per pixel (13 x 11): the stone frame, the purple panel, the face. Letters: S lit stone, s stone, d shaded stone,
// P purple, p dark purple, G green, g dark green, E eye, W fang, K mouth.
const FACE = [
  "PGPPPPPGP",
  "PPGGPGGPP",
  "PGEEGEEGP",
  "PPGGGGGPP",
  "PPgKKKgPP",
  "PPWKKKWPP",
  "PPPgggPPP",
];
const GRID = (() => {
  const W = 13, H = 11, g = [];
  for (let y = 0; y < H; y++) {
    let row = "";
    for (let x = 0; x < W; x++) {
      const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
      if (edge === 0) row += x + y < 9 ? "S" : "d";
      else if (edge === 1) row += x < 3 || y < 3 ? "s" : "d";
      else row += FACE[y - 2][x - 2];
    }
    g.push(row);
  }
  return g;
})();
const PW = 13, PH = 11;

/** A cheap hash for the stone's mottle (fixed per pixel). */
const hash = (x, y, s) => {
  let n = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, S = o.seed, z = o.size;
  const STONE = [hex("#86a8a2"), hex("#4e6c6a"), hex("#26383a")], PUR = [hex("#8a40b0"), hex("#5a2a80")];
  const [sw, sh] = scaleAt(t);
  const HW = 6.4 * z, HH = 5.6 * z; // half width, half height at rest
  const cy = -(h * 0.8 + 13) * (0.9 + 0.1 * z), hw = HW * sw, hh = HH * sh;
  const fade = 1 - ease.inQuad(seg(t, 2.85, D));
  const head = -h * 0.8;

  // the light behind the plate: green, hotter as it pops
  if (hw > 0.5) {
    p.glow(0, cy, 14 * z, C[3], (0.22 + 0.3 * (1 - seg(t, 0.2, 0.6))) * fade);
    p.glow(0, cy, 7 * z, C[5], 0.16 * fade);
  }

  // the green ring opening round the head (0 to 0.33 s), a flat ellipse
  const rg = seg(t, 0, 0.33);
  if (rg > 0 && rg < 1) {
    const rr = 3 + 5.5 * ease.outCubic(rg), n = Math.ceil(rr * TAU * 1.4);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * rr, head + Math.sin(g) * rr * 0.36, rg < 0.3 ? C[7] : C[5], (1 - rg) * 0.9 * (Math.sin(g) < 0 ? 0.6 : 1));
    }
    p.glow(0, head, 10, C[4], 0.35 * (1 - rg));
  }

  // the lavender smoke thrown out of the head and stopping (0.07 to 0.6 s, drag 3.35: out ~12 px, then it hangs and thins)
  burst(13, S, (R, i) => {
    const t0 = R.range(0.07, 0.6), life = 0.75, q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const g = (i / 13) * TAU + R.range(-0.3, 0.3), sp = R.range(32, 46), d = (sp / 3.35) * (1 - Math.exp(-3.35 * (t - t0)));
    const x = Math.cos(g) * d * 1.2, y = head - 3 + Math.sin(g) * d * 0.8;
    const c = mix(hex("#c8a0ec"), hex("#5a3a88"), q);
    const a = (1 - ease.inQuad(q)) * 0.4, r = 3 - 1.4 * q;
    puff(p, x, y, r, c, mix(c, WHITE, 0.2), a);
    p.glow(x, y, r + 2, hex("#9060d0"), 0.25 * a);
  });

  // the purple mist lifting off the plate all along (to 1.8 s), soft and slow
  burst(18, S + 1, (R) => {
    const t0 = R.range(0.2, 2.1), life = R.range(1.0, 1.5), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const x = R.range(-0.9, 0.9) * HW + Math.sin(q * 3 + R.range(0, TAU)) * 1.2, y = cy - HH * R.range(-0.2, 0.7) - q * R.range(5, 9);
    const a = Math.sin(q * Math.PI) * R.range(0.12, 0.22) * fade;
    p.glow(x, y, 3 + 1.5 * q, hex("#6a58d8"), 0.9 * a);
    tdot(p, x, y, mix(hex("#8a7ae8"), hex("#c8c0ff"), R.range(0, 1)), Math.min(1, a * 3));
  });

  // the plate
  if (hw > 0.4 && hh > 0.6) {
    const x0 = Math.floor(-hw - 2), x1 = Math.ceil(hw + 2), y0 = Math.floor(cy - hh - 2), y1 = Math.ceil(cy + hh + 2);
    const inside = (x, y) => Math.abs(x + 0.5) <= hw && Math.abs(y + 0.5 - cy) <= hh;
    const pulse = 0.5 + 0.5 * Math.sin(t * 7);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (!inside(x, y)) {
          // a dark rim outside so it reads over anything
          if (inside(x + 1, y) || inside(x - 1, y) || inside(x, y + 1) || inside(x, y - 1)) tdot(p, x, y, C[0], 0.7 * fade);
          continue;
        }
        const u = (x + 0.5 + hw) / (2 * hw), v = (y + 0.5 - cy + hh) / (2 * hh);
        const ch = GRID[Math.min(PH - 1, Math.floor(v * PH))][Math.min(PW - 1, Math.floor(u * PW))];
        let c;
        const m = hash(x, y, S);
        switch (ch) {
          case "S": c = STONE[0]; break;
          case "s": c = m > 0.7 ? STONE[0] : STONE[1]; break;
          case "d": c = STONE[2]; break;
          case "P": c = m > 0.75 ? PUR[0] : PUR[1]; break;
          case "G": c = C[4]; break;
          case "g": c = C[2]; break;
          case "E": c = mix(C[6], WHITE, pulse * 0.6); break;
          case "W": c = hex("#f0f0e0"); break;
          default: c = C[0];
        }
        tdot(p, x, y, c, fade);
        if (ch === "E") p.light(x, y, C[5], 0.3 * fade);
      }
    // the eyes' glow
    if (hw > 4) {
      p.glow(-1.8 * z * sw, cy - 1.5 * z * sh, 3, C[5], 0.2 * (0.6 + 0.4 * pulse) * fade);
      p.glow(1.8 * z * sw, cy - 1.5 * z * sh, 3, C[5], 0.2 * (0.6 + 0.4 * pulse) * fade);
    }
    // the white hero frame as it pops
    if (t > 0.26 && t < 0.38) p.glow(0, cy, 11, WHITE, 0.55 * (1 - seg(t, 0.26, 0.38)));
  }

  // lime sparks climbing from the head to the plate (on from 0.7 s to 2.3 s, 10 px/s, nearly straight, drag 0.25)
  const on = (tt) => (tt < 0.7 ? 0 : tt > 2.3 ? 0 : Math.min(1, (tt - 0.7) / 0.3) * Math.min(1, (2.3 - tt) / 0.4));
  burst(40, S + 2, (R) => {
    const t0 = R.range(0.7, 2.3), life = R.range(0.5, 0.8), q = (t - t0) / life;
    if (q < 0 || q > 1 || R.next() > on(t0)) return;
    const x = R.range(-4, 4) + Math.sin(q * 4 + R.range(0, TAU)) * 0.6, y = head - 2 - q * 14;
    if (y < cy + HH) return;
    const c = q < 0.3 ? C[7] : q < 0.65 ? C[6] : C[4], a = Math.sin(q * Math.PI);
    tdot(p, x, y, c, a);
    tdot(p, x, y + 1, C[5], a * 0.8);
    tdot(p, x, y + 2, C[4], a * 0.4);
    p.light(x, y, C[5], 0.4 * a);
  });

  // glints on the plate while it holds
  burst(5, S + 3, (R) => {
    const t0 = R.range(0.6, 2.4), life = R.range(0.25, 0.35), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    twinkle(p, R.range(-0.8, 0.8) * HW * sw, cy + R.range(-0.7, 0.7) * HH * sh, 1 + Math.round(Math.sin(q * Math.PI)), C, Math.sin(q * Math.PI) * fade);
  });
}
