// The bolt shape and inking (lightning/_lib.js) are adapted from Sprite Fusion's open-source lightning
// (https://www.spritefusion.com/pixel-art-vfx/lightning), MIT License, Copyright (c) 2026 Hugo Duprez.
import { fit, smooth, sparkle } from "../../core/index.js";
import { zigzag, stroke, frameRng } from "../lightning/_lib.js";
import { ZAP, at } from "./_zap.js";
import * as hit from "./lightning-hit.js";

// One hop of the shaman's Chain Lightning, spawned once per body it strikes. The client draws the link as a procedural beam between the
// two bodies (the cast's `procedural type 12`: a flickering white-blue arc of lightning, thicker and brighter than a bolt's strands) and
// plays spells/chainlightning_impact_chest.m2 on every body the chain reaches: a big star flash, a burst of blue-white glow balls that
// brake and go violet, grey smoke (see lightning-hit.js, `kind: "chain"`). Here: a forked bolt snaps from one chest to the next, flickers
// as it re-forks every other frame, and the chain's hit blooms on the struck body. The client's `procedural type 13` on the struck body
// (a grey-violet tint of the body, 0x6c6c7f) is not drawn: the pictures have no body tint.

const D = 1.6, GROW = 0.05, HOLD = 0.2, FADE = 0.1;

export const meta = {
  name: "Chain Lightning (hop)",
  desc: "One hop of Chain Lightning: a jagged white-blue bolt snaps from one chest to the next (dx, dy), and the struck chest bursts in the chain's star flash and sparks.",
  tags: ["classic", "lightning", "storm", "chain lightning", "shaman", "hop", "directional", "one-shot"],
  size: [170, 110],
  origin: [60, 55],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // dx, dy: the next body from this one's chest
  options: { palette: ZAP, dx: 40, dy: 0, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), f = Math.floor(t * 30), X = o.dx, Y = o.dy;
  if (t < HOLD + FADE) {
    const R = frameRng(o.seed, Math.floor(f / 2));
    const z = zigzag(R, 0, 0, X, Y, 0.16, 0.3), b = t < GROW ? { paths: [z.paths[0]] } : z;
    const k = t < HOLD ? (f % 3 === 2 ? 0.75 : 1) : 1 - (t - HOLD) / FADE;
    stroke(p, b, k, C, 0.95, { upTo: Math.min(1, t / GROW), hero: t >= GROW && t < GROW + 0.04, light: 0.45 });
  }
  // the body it leaves: a small flare while the bolt holds
  if (t < HOLD) {
    p.glow(0, 0, 10, C[4], 0.45 * (1 - t / HOLD));
    sparkle(p, 0, 0, t < GROW ? 3 : 1 + (f % 2), C[6], C[5], 0.4);
  }
  if (t < GROW) return;
  // the struck body: the chain's own hit, as the bolt arrives
  at(p, X, Y, () => hit.draw(p, t - GROW, { palette: o.palette, kind: "chain", size: 0.85, seed: o.seed + 4 }));
  p.glow(0, 0, 7, C[4], 0.25 * (1 - smooth(GROW, HOLD + FADE, t)));
}
