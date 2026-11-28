import { fit, clamp, hex, mix, WHITE } from "../../core/index.js";
import { pulse, meta as ring } from "./presence-of-mind.js";

// Deterrence, read from the classic client's own state model (spells/deterrence_state_base.m2, at the caster's feet: the cast plays its
// Stand sequence, 1.5 s, and the aura its Hold sequence, 1.5 s, again and again): the same three flat squares of one soft white ring
// (genericglow2b) as Presence of Mind's, scaled together from x0.6 to x3.2 in 0.47 s and back by 1.5 s, additive, tinted, and shown
// only while they swell: their weight rises from 0 to 0.6 in the first 0.13 s and is gone again at 0.47 s. The cast's tint runs from
// red (#d20000) to violet (#5a00ff) over that 0.47 s (and back to red, unseen); the held one, deterrence-loop.js, from green (#31d200)
// to yellow (#ffde00). So a ring of red-violet light bursts out of the caster's feet and fades as the spell goes up, and while it lasts
// a ring of green-yellow light does the same every 1.5 s.
// The rings are Presence of Mind's (presence-of-mind.js: the 24 px swell, the dotted rim, the dark hole), with the weight and the tint
// of this model.

/** The ring's weight over the sequence, 0..1: the client's 0 at the start, 0.6 at 0.133 s, 0 at 0.467 s (as a share of its peak). */
export const weightAt = (t) => (t < 0.133 ? t / 0.133 : 1 - clamp((t - 0.133) / 0.334));

/** A ramp (dark to bright, six steps) of one tint, for the ring: the tint itself and its pale rim at the top. */
export function tintRamp(c) {
  const dark = mix(c, 0x000000, 0.8);
  return [dark, mix(c, 0x000000, 0.6), mix(c, 0x000000, 0.35), mix(c, 0x000000, 0.12), c, mix(c, WHITE, 0.45)];
}

/** The client's tint at `t` in a track of three keys (0 s, 0.467 s, 1.5 s). */
export function tintAt(keys, t) {
  const [a, b, c] = keys.map(hex);
  return t < 0.467 ? mix(a, b, t / 0.467) : mix(b, c, clamp((t - 0.467) / 1.033));
}

export const CAST_TINT = ["#d20000", "#5a00ff", "#d20000"];

export const meta = {
  ...ring,
  name: "Deterrence",
  desc: "Deterrence cast: a ring of red-violet light bursts out of the caster's feet across the floor and fades.",
  tags: ["classic", "hunter", "deterrence", "buff", "ring", "ground", "character", "one-shot"],
  duration: 0.5,
  loop: false,
  options: { reach: 20, k: 1.5, seed: 2 },
};

const burst = (p, t, o, back) => {
  const w = weightAt(t);
  if (w <= 0.01) return;
  pulse(p, t, { ...o, palette: tintRamp(tintAt(CAST_TINT, t)) }, w, back);
};

export function drawBack(p, t, o) {
  burst(p, t, o, true);
}

export function draw(p, t, o) {
  burst(p, t, o, false);
}
