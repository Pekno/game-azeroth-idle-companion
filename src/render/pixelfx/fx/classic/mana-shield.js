import { fit, hex, mix, rng, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { steady } from "./_auras.js";

// Mana Shield held on its caster while the absorb lasts, read from the classic client's own aura (spells/manashield_state_base.m2,
// on the caster's base, Stand 0.7 s then Hold, Decay 1.1 s at its end): no particle, only three billboard rings round the body,
// each scaled in from nothing between 0.2 and 0.3 s and held: a soft glow ring (genericglow2b1) and two rings of radial streaks
// (shockwave10b and shockwave10d), the small ones 2.3 yd wide and 2.9 tall, the big 3.2 by 4.1, tinted #5159fd, #5165ff, #516eff,
// a blue with a little violet. On the cast the hands gather violet and cyan sparks (magic_precast_hand, the director's cast-hand)
// and burst a star and a circle of runes (magic_cast_hand).
// Here: the same three rings, the glow ring and the two streak rings turning against each other slowly so the bubble is seen to
// swirl (the owner called it a swirling blue-violet bubble), the near one over the body and the big one behind it, a few violet streaks
// among the blue ones, a pale glint running round the glow ring; on the cast a ring of light runs out over the floor and the rings
// snap out together. On purpose: a little smaller than the client's big ring (it would be 49 px tall over a 28 px body), and it
// fades in 0.3 s when the absorb ends where the client's decay takes 1.1 s (the instance's own fade).

const D = 4;
/** The client's mesh blues: deep blue, #5159fd, the ring's light, a lilac and white at the streaks' tips. */
export const MANA = ["#080a2c", "#161a6c", "#3038b4", "#5159fd", "#7a8cff", "#aab4ff", "#dadcff", "#ffffff"];
const VIOLET = hex("#aa54ed"); // the default accent: a few streaks, the lit side of the film and a glint run violet (the `accent` option)

export const meta = {
  name: "Mana Shield (held)",
  desc: "Mana Shield held while the absorb lasts: a blue-violet bubble of radial streaks round the body, two rings turning against each other, a glint running round it. Loops.",
  tags: ["classic", "arcane", "mana", "shield", "ward", "absorb", "bubble", "mage", "aura", "character", "loop"],
  size: [72, 88],
  origin: [36, 72],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (px)
  options: { palette: MANA, accent: "#aa54ed", h: 28, seed: 6 },
};

/** A ring of radial streaks: dashes between r0 and r1 (fractions of the ring's half width and height), turning by `spin`, bright near the middle of their length. */
function streaks(p, C, rx, ry, cy, k, spin, count, seed, a, big, VIOLET) {
  const R = rng(seed, 9);
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * TAU + R.range(-0.08, 0.08) + spin, len = R.range(0.14, 0.3), r0 = R.range(0.62, 0.76), w = R.range(0.7, 1);
    const violet = R.chance(0.22), steps = Math.max(3, Math.round(len * Math.max(rx, ry) * 1.6));
    for (let s = 0; s <= steps; s++) {
      const u = s / steps, r = (r0 + len * u) * k;
      // the texture's streaks are brightest through their middle, dying off at both ends
      const al = Math.sin(u * Math.PI) ** 0.8 * a * w;
      const x = Math.cos(ang) * rx * r, y = cy + Math.sin(ang) * ry * r;
      const c = u > 0.55 ? (violet ? mix(VIOLET, WHITE, 0.4) : C[6]) : violet ? VIOLET : C[4];
      tdot(p, x, y, c, al * (big ? 0.8 : 1));
      if (u > 0.3 && u < 0.8) p.light(x, y, violet ? VIOLET : C[4], 0.2 * al);
    }
  }
}

export function create(o) {
  let age = 0;
  const ACC = hex(o.accent);
  const geom = () => {
    const h = o.h;
    // the rings snap out together a touch too big at 0.2 s and settle by 0.55 s (the client's bones: nothing to full between 0.2 and 0.3 s)
    const k = age < 0.1 ? 0 : 0.3 + 0.7 * ease.outBack(seg(age, 0.1, 0.5), 2);
    return { h, cy: -h * 0.5 - 1, k, form: smooth(0.1, 0.4, age) };
  };
  return {
    update(dt) {
      age += dt;
    },
    drawBack(p) {
      const C = fit(o.palette, 8), { h, cy, k, form } = geom();
      if (k <= 0.02) return;
      // the big ring, behind the body, turning one way
      streaks(p, C, h * 0.7, h * 0.86, cy, k, age * 0.35, 22, o.seed, 0.5 * form, true, ACC);
      p.glow(0, cy, h * 0.75, C[3], 0.09 * form * (0.9 + 0.1 * Math.sin(age * 2.4)));
      // the bubble's volume: a film that thickens towards the rim, a little violet where the light sits
      const rx = h * 0.5 * k, ry = h * 0.66 * k;
      p.each(-rx - 1, cy - ry - 1, rx + 1, cy + ry + 1, (x, y, sx, sy) => {
        const d = Math.hypot(x / rx, (y - cy) / ry);
        if (d >= 1.04) return;
        const lit = Math.max(0, -(x / rx) * 0.6 - ((y - cy) / ry) * 0.8);
        p.blendPx(sx, sy, lit > 0.5 ? mix(C[4], ACC, 0.4) : C[3], (0.02 + 0.2 * d ** 4 + 0.05 * lit * d * d) * form);
      });
    },
    draw(p) {
      const C = fit(o.palette, 8), { h, cy, k, form } = geom();
      // the cast: a ring of light runs out over the floor and a violet flash on the chest as the rings snap out
      if (age < 0.6) {
        const u = age / 0.6;
        if (age > 0.1) p.glow(0, cy, 18, mix(C[5], ACC, 0.5), 0.7 * Math.exp(-(age - 0.1) * 8));
        for (let j = 0; j < 20; j++) {
          const a = (j / 20) * TAU, d = 4 + 22 * ease.outCubic(u);
          tdot(p, Math.cos(a) * d, Math.sin(a) * d * 0.3, u < 0.35 ? C[6] : C[4], 0.8 * (1 - u));
        }
      }
      if (k <= 0.02) return;
      // the near ring, over the body, turning the other way
      streaks(p, C, h * 0.52, h * 0.68, cy, k, -age * 0.5, 18, o.seed + 1, 0.75 * form, false, ACC);
      // the glow ring between them, breathing
      const breathe = 0.85 + 0.15 * Math.sin(age * 2.4);
      p.glowRing(0, cy, h * 0.5 * k, h * 0.16, C[3], 0.3 * form * breathe);
      p.glowRing(0, cy, h * 0.58 * k, 4, C[4], 0.22 * form * breathe);
      // a thin ring of light on its inner edge
      const m = Math.ceil(h * 2.6);
      for (let j = 0; j < m; j++) {
        const a = (j / m) * TAU, hot = Math.max(0, Math.cos(a - age * 1.5));
        tdot(p, Math.cos(a) * h * 0.46 * k, cy + Math.sin(a) * h * 0.62 * k, hot > 0.85 ? C[7] : hot > 0.4 ? C[6] : C[5], (0.18 + 0.5 * hot ** 2) * form);
      }
      // two glints running round it
      for (let g = 0; g < 2; g++) {
        const a = age * 1.5 + g * Math.PI + 0.3, x = Math.cos(a) * h * 0.46 * k, y = cy + Math.sin(a) * h * 0.62 * k;
        p.glow(x, y, 4, g ? ACC : C[5], 0.5 * form);
        tdot(p, x, y, WHITE, 0.9 * form);
      }
      // motes drifting off the ring, a few at a time
      steady(age, D, 5, o.seed + 2, 0.9, (a, life, R) => {
        const q = a / life, th = R.range(0, TAU), r = (0.62 + q * 0.3) * k, s = Math.sin(q * Math.PI);
        tdot(p, Math.cos(th) * h * 0.5 * r / 0.6, cy + Math.sin(th) * h * 0.66 * r / 0.6, R.chance(0.3) ? ACC : C[6], s * 0.8 * form);
      });
    },
  };
}
