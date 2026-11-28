import { fit, cycle, ease, TAU, WHITE, noise } from "../../core/index.js";
import { SCHOOL, puff, twinkle } from "./_lib.js";

const D = 1.2;

export const meta = {
  name: "Cast (hand)",
  desc: "A spell gathering at the caster's hand while the cast bar fills: motes of the school spiral in to a pulsing knot of light, with the school's own wisps (smoke, flame, sparkle, frost, crackle) curling off it.",
  tags: ["classic", "cast", "precast", "hand", "charge", "school", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // style: smoke (shadow), flame (fire), sparkle (holy, hearth), magic (arcane), frost, crackle (storm), motes (the rest)
  options: { palette: SCHOOL.shadow, style: "smoke", seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, ph = t / D, style = o.style;
  const pulse = 0.5 + 0.5 * Math.sin(ph * TAU * 2);
  const dark = style === "smoke";

  // a soft pool of the school's light round the hand
  p.glow(0, 0, 13, C[4], dark ? 0.22 : 0.32 + 0.1 * pulse);
  p.glow(0, 0, 5, C[6], 0.22 + 0.18 * pulse);

  // the school's wisps, curling up off the hand
  if (style === "smoke")
    cycle(t, D, 9, S, (g) => g.range(0.55, 0.85), (age, life, R) => {
      const q = age / life, sw = R.range(0, TAU);
      const x = R.range(-1.5, 1.5) + Math.sin(q * 5 + sw) * 2.2 * q, y = -1 - q * R.range(8, 12);
      puff(p, x, y, 0.8 + q * 2, q < 0.4 ? C[3] : C[2], C[4], (1 - q) * 0.65);
    });
  else if (style === "flame")
    cycle(t, D, 12, S, (g) => g.range(0.25, 0.4), (age, life, R) => {
      const q = age / life, x = R.range(-1.5, 1.5) + Math.sin(q * 6 + R.range(0, 6)) * 0.8, y = -1 - q * R.range(6, 10);
      const c = q < 0.25 ? C[7] : q < 0.5 ? C[6] : q < 0.75 ? C[5] : C[3];
      p.dot(x, y, c, 1 - q * 0.6);
      if (q < 0.6) p.dot(x, y - 1, c, 0.7);
      p.light(x, y, C[5], 0.35 * (1 - q));
      if (q > 0.7) puff(p, x, y - 2, 1 + (q - 0.7) * 4, C[1], 0, (1 - q) * 1.2);
    });
  else if (style === "sparkle")
    cycle(t, D, 5, S, (g) => g.range(0.45, 0.7), (age, life, R) => {
      const q = age / life, x = R.range(-6, 6), y = R.range(-3, 3) - q * 7;
      twinkle(p, x, y, Math.sin(q * Math.PI) * 1.6, C, Math.sin(q * Math.PI));
    });
  else if (style === "frost")
    cycle(t, D, 8, S, (g) => g.range(0.5, 0.8), (age, life, R) => {
      const q = age / life, x = R.range(-5, 5) + Math.sin(q * 4 + R.range(0, 6)), y = R.range(-2, 2) + q * 6;
      p.dot(x, y, q < 0.5 ? C[7] : C[6], 1 - q);
      puff(p, x * 0.6, y - 2, 1 + q * 2, C[5], 0, (1 - q) * 0.25);
    });
  // the client's magic precast (spells/magic_precast_hand.m2: the arcane lines' own, Polymorph, Counterspell, Arcane Explosion, Mage Armor,
  // Mana Shield, Starfire): violet shockwave rings pulsing out of the hand, ten a second, each 1.7 to 6.7 px over 0.4 s, white at the rim
  else if (style === "magic")
    cycle(t, D, 12, S, 0.4, (age, life, R, i) => {
      const q = age / life, r = 1.7 + 5 * ease.outQuad(q), n = Math.max(10, Math.ceil(r * TAU * 1.3)), c = q < 0.3 ? C[6] : q < 0.65 ? C[5] : C[4];
      for (let k = 0; k < n; k++) {
        const g = (k / n) * TAU + i;
        p.blend(Math.cos(g) * r, Math.sin(g) * r * 0.85, c, (1 - q) * 0.9);
      }
      p.light(0, 0, C[4], 0.3 * (1 - q));
    });
  else if (style === "crackle") {
    const f = Math.floor(t * 20);
    for (let i = 0; i < 2; i++) {
      const a = noise(f * 3.1 + i * 7, S) * TAU * 2, L = 4 + 4 * Math.abs(noise(f * 1.7 + i, S + 1));
      let x = 0, y = 0;
      for (let k = 0; k < 3; k++) {
        const nx = x + Math.cos(a + noise(f + k * 5 + i, S + 2) * 1.6) * (L / 3), ny = y + Math.sin(a + noise(f + k * 3 + i, S + 3) * 1.6) * (L / 3);
        p.line(x, y, nx, ny, k ? C[6] : WHITE);
        x = nx;
        y = ny;
      }
      p.light(x, y, C[5], 0.5);
    }
  }

  // motes spiralling in to the hand, brightening as they near it
  cycle(t, D, 14, S + 1, (g) => g.range(0.35, 0.55), (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), d0 = R.range(7, 12), spin = R.range(2, 3.4) * (R.chance(0.5) ? 1 : -1);
    const a = a0 + spin * q, d = d0 * (1 - ease.inQuad(q)) + 1;
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.8;
    const c = q > 0.75 ? C[7] : q > 0.4 ? C[6] : C[5];
    p.dot(x, y, c, Math.min(1, q * 4));
    p.light(x, y, C[5], 0.35);
  });

  // the knot at the hand: dark with a lit rim for shadow, white-hot for the rest
  const r = 1 + 0.7 * pulse;
  if (dark) {
    // a small dark orb wrapped in violet light: lit from the top left, its heart dark
    p.circle(0, 0, r + 0.9, C[4]);
    p.circle(0.3, 0.3, r + 0.1, C[3]);
    p.px(0, 0, C[1]);
    p.px(-1, -1, C[6]);
    p.glow(0, 0, 7, C[5], 0.35 + 0.15 * pulse);
  } else {
    p.circle(0, 0, r + 1, C[5]);
    p.circle(0, 0, r, C[6]);
    p.px(0, 0, WHITE);
  }
}
