import { fit, hex, WHITE } from "../../core/index.js";
import { pop, stars, sparks, halo } from "./_warrior-stances.js";
import { LOOKS } from "./_seals.js";
import { tdot } from "./_lib.js";

// The logo over a blessed head, the paladin's blessings answering the warrior's stances (the owner, 2026-11-25: "the blessings should also
// show their own logo ... on top of the target, like the warrior's stances", then, seeing the raw client icon: "No, don't use the icon
// directly: redraw the glove/hand of Blessing of Might, the ankh for Blessing of Wisdom, etc. You did it nicely for Aspect of the Hawk").
// The stances' own structure (battlestance_impact_head.m2, see _warrior-stances.js): an emblem popping from nothing, a glow behind it, a
// short flare, four-point stars winking round it and a dozen sparks thrown up, in the blessing's own colours (the rune pillar's, `LOOKS`
// of _seals.js). The emblem is drawn here from polygons, one picture per blessing, each read off the spell's own client icon (about
// 12 px across at the pop's rest, the stances' size): Might the mailed fist in a blue light, Wisdom the gold flared cross (an ankh's
// long stem) in its ring, Kings the visored helm, Sanctuary the shield in a blue rim, Protection the gold crown in a silver ring,
// Righteous Fury the sword in flame-gold wings. Two seconds, a stance's three played a little faster.

export const D = 2.4;

const bar = (p, x0, y0, x1, y1, w, c, a = 1) => p.beam(x0, y0, x1, y1, w, c, a);
const at = (cx, cy, s) => (pts) => pts.map(([x, y]) => [cx + x * s, cy + y * s]);

/** The mailed fist of Blessing of Might: four tan knuckles over a steel back of the hand, the cuff below, a thumb at the left. */
function fist(p, cx, cy, s, a) {
  const P = at(cx, cy, s);
  p.poly(P([[-5.4, -5.6], [5.2, -5.6], [5.8, 2.2], [4.6, 6.4], [-4.2, 6.4], [-5.8, 1]]), hex("#14102a"), a);
  // the four knuckles, tan with a lit top
  for (let k = 0; k < 4; k++) {
    const x = -4 + k * 2.5;
    p.rect(cx + x * s, cy - 4.8 * s, 2.2 * s, 3.2 * s, hex("#c8905a"), a);
    p.rect(cx + x * s, cy - 4.8 * s, 2.2 * s, 1 * s, hex("#f4c890"), a);
    p.rect(cx + x * s, cy - 2.2 * s, 2.2 * s, 0.9 * s, hex("#8a5a30"), a);
    if (k) bar(p, cx + (x - 0.15) * s, cy - 4.8 * s, cx + (x - 0.15) * s, cy - 0.6 * s, 0.5 * s, hex("#3a2210"), a);
  }
  // the steel back of the hand with its lit edge, then the cuff
  p.poly(P([[-4.6, -1.6], [4.8, -1.6], [4.4, 3], [-3.6, 3]]), hex("#7e889e"), a);
  bar(p, cx - 4.2 * s, cy - 1 * s, cx + 4.2 * s, cy - 1 * s, 0.9 * s, hex("#d4dcec"), a);
  p.poly(P([[-4, 3], [4.2, 3], [4.6, 5.8], [-3.6, 5.8]]), hex("#4a5266"), a);
  bar(p, cx - 3.6 * s, cy + 3.4 * s, cx + 4 * s, cy + 3.4 * s, 0.8 * s, hex("#a8b4cc"), a);
  // the thumb across the fingers
  p.poly(P([[-5.6, 0.2], [-3.2, -0.4], [-2.4, 2.4], [-4.8, 3.2]]), hex("#c8905a"), a);
}

/** The flared gold cross of Blessing of Wisdom (an ankh's long stem), in a gold ring over a dark disc. */
function ankh(p, cx, cy, s, a) {
  p.disc(cx, cy, 6.4 * s, hex("#f0c040"), a);
  p.disc(cx, cy, 5.2 * s, hex("#2a2438"), a);
  // the flared arms: a bar widening to a notched end, the stem longer than the arms
  const G = hex("#f6d255"), L = hex("#fff2a8");
  p.poly(at(cx, cy, s)([[-1, -4.6], [1, -4.6], [1.4, -1.2], [4.2, -1.8], [4.2, 1.6], [1.4, 1], [1.6, 4.4], [-1.6, 4.4], [-1.4, 1], [-4.2, 1.6], [-4.2, -1.8], [-1.4, -1.2]]), G, a);
  bar(p, cx - 0.4 * s, cy - 4.2 * s, cx - 0.4 * s, cy + 3.8 * s, 0.7 * s, L, a * 0.9);
  bar(p, cx - 3.8 * s, cy - 1.4 * s, cx - 1.6 * s, cy - 0.9 * s, 0.7 * s, L, a * 0.9);
  tdot(p, cx, cy - 0.2 * s, hex("#8a6a10"), a);
  tdot(p, cx - 0.2 * s, cy + 2.8 * s, hex("#8a6a10"), a * 0.8);
}

/** The visored helm of Blessing of Kings: a steel dome, a dark T of a visor, gold trim at the brow and a lit left flank. */
function helm(p, cx, cy, s, a) {
  const P = at(cx, cy, s);
  p.poly(P([[-5.2, 5.4], [-5.6, -1], [-3.4, -5], [0, -6.4], [3.4, -5], [5.6, -1], [5.2, 5.4], [2.6, 6.2], [-2.6, 6.2]]), hex("#10102a"), a);
  p.poly(P([[-4.4, 4.8], [-4.6, -0.6], [-2.8, -4.2], [0, -5.4], [2.8, -4.2], [4.6, -0.6], [4.4, 4.8], [2.2, 5.4], [-2.2, 5.4]]), hex("#98a2b8"), a);
  // the lit left flank and the crest ridge
  p.poly(P([[-4.4, 4.8], [-4.6, -0.6], [-2.8, -4.2], [-1.4, -4.8], [-2.6, 0], [-2.2, 5.2]]), hex("#d0d8e8"), a);
  bar(p, cx, cy - 5.2 * s, cx, cy - 1.4 * s, 0.9 * s, hex("#e8eef8"), a);
  // the visor: a slot across and a breath slit down, both dark
  p.rect(cx - 3.6 * s, cy - 0.6 * s, 7.2 * s, 1.5 * s, hex("#1a1630"), a);
  p.rect(cx - 0.6 * s, cy - 0.6 * s, 1.2 * s, 5 * s, hex("#1a1630"), a);
  // the gold trim along the brow
  bar(p, cx - 4.4 * s, cy - 1.4 * s, cx + 4.4 * s, cy - 1.4 * s, 0.7 * s, hex("#e8b830"), a);
}

/** The shield of Blessing of Sanctuary: a black field in a glowing blue rim, a few motes of the same blue at its foot. */
function ward(p, cx, cy, s, a) {
  const P = at(cx, cy, s);
  const out = (k, dy = 0) => P([[-5.2 * k, -5.8 * k + dy], [5.2 * k, -5.8 * k + dy], [5.4 * k, 0.6 * k + dy], [0, 6.6 * k + dy], [-5.4 * k, 0.6 * k + dy]]);
  p.poly(out(1.12), hex("#101040"), a);
  p.poly(out(1), hex("#3aa8ff"), a);
  p.poly(out(0.78, 0.1), hex("#0c0a26"), a);
  // the lit top-left rim and a pale glint
  bar(p, cx - 4.8 * s, cy - 5.4 * s, cx + 4.8 * s, cy - 5.4 * s, 0.7 * s, hex("#b8e8ff"), a);
  bar(p, cx - 5 * s, cy - 5 * s, cx - 5.1 * s, cy + 0.4 * s, 0.7 * s, hex("#b8e8ff"), a * 0.8);
  bar(p, cx - 2.2 * s, cy - 3 * s, cx - 2.2 * s, cy - 0.6 * s, 0.6 * s, hex("#5a50c0"), a * 0.9);
}

/** The gold crown of Blessing of Protection, in a silver ring over a deep blue disc. */
function crown(p, cx, cy, s, a) {
  const P = at(cx, cy, s);
  p.disc(cx, cy, 6.4 * s, hex("#d4dae8"), a);
  p.disc(cx, cy, 5.2 * s, hex("#1c2060"), a);
  p.poly(P([[-4, 2], [-4.4, -3.4], [-2, -0.6], [0, -4.4], [2, -0.6], [4.4, -3.4], [4, 2]]), hex("#f0c040"), a);
  p.rect(cx - 4 * s, cy + 1.8 * s, 8 * s, 1.6 * s, hex("#c89418"), a);
  tdot(p, cx, cy - 4.4 * s, hex("#fff2a8"), a);
  tdot(p, cx - 4.4 * s, cy - 3.4 * s, hex("#fff2a8"), a);
  tdot(p, cx + 4.4 * s, cy - 3.4 * s, hex("#fff2a8"), a);
  bar(p, cx - 3.2 * s, cy + 0.4 * s, cx + 3.2 * s, cy + 0.4 * s, 0.6 * s, hex("#fff2a8"), a * 0.8);
}

/** The sword of Righteous Fury in two flame-gold wings: a pale blade up the middle, a gold guard, the wings sweeping down and out. */
function wings(p, cx, cy, s, a) {
  const P = at(cx, cy, s);
  for (const d of [-1, 1]) {
    p.poly(P([[d * 1.2, -4], [d * 5.8, -5.4], [d * 6.4, -1], [d * 4.6, 3.8], [d * 2.2, 5.4], [d * 3.6, 1.2]]), hex("#e0600c"), a);
    p.poly(P([[d * 1.6, -3], [d * 4.6, -4], [d * 4.8, -0.6], [d * 3.4, 2.6], [d * 2.6, 0.2]]), hex("#f8b030"), a);
  }
  p.poly(P([[-1, -6.8], [1, -6.8], [1.2, 3.4], [0, 5.4], [-1.2, 3.4]]), hex("#e8ecf4"), a);
  bar(p, cx - 0.4 * s, cy - 6.4 * s, cx - 0.4 * s, cy + 3 * s, 0.6 * s, WHITE, a * 0.9);
  p.rect(cx - 3 * s, cy - 1.2 * s, 6 * s, 1.4 * s, hex("#f0c040"), a);
  p.rect(cx - 0.8 * s, cy + 4.6 * s, 1.6 * s, 1.6 * s, hex("#c89418"), a);
}

/** The emblems, by blessing: each draws itself at (cx, cy), scale s (1: 13 px across), alpha a. */
export const EMBLEMS = { might: fist, wisdom: ankh, kings: helm, sanctuary: ward, protection: crown, righteous: wings };

export const meta = {
  name: "Blessing logo",
  desc: "A blessing's emblem popped over the head: fist, cross, helm, shield, crown or winged sword, in a glow with winking stars.",
  tags: ["classic", "holy", "paladin", "blessing", "logo", "emblem", "head", "stars", "buff", "character", "one-shot"],
  size: [56, 72],
  origin: [28, 60],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // look: might, wisdom, sanctuary, protection or fury (the light's colours, the rune pillar's); emblem: might, wisdom, kings, sanctuary,
  // protection or righteous (the picture, the look's name when left out); h: the body's height (px)
  options: { look: "might", emblem: "", h: 28, seed: 4 },
};

export function draw(p, t, o) {
  const L = LOOKS[o.look] ?? LOOKS.might, C = fit(L.ramp, 8), cy = -(o.h * 0.8 + 12), s = pop(t * 1.25);
  halo(p, 0, cy, s, C, 0.32, 12);
  if (t < 0.25) p.glow(0, cy, 13, C[6], 0.4 * (1 - t / 0.25));
  const name = o.emblem || (o.look === "fury" ? "righteous" : o.look);
  if (s > 0.05) (EMBLEMS[name] ?? fist)(p, 0, cy, s * 1.4, 1);
  stars(p, t * 1.25, 0, cy, o.seed, [hex(L.spark[0]), WHITE, hex(L.spark[1])]);
  sparks(p, t * 1.25, 0, cy, o.seed + 9, [hex(L.spark[1]), hex(L.spark[2])]);
}
