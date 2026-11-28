import { pulse, meta as ring } from "./presence-of-mind.js";
import { weightAt, tintRamp, tintAt } from "./deterrence.js";

// Deterrence while it lasts, read from the classic client's own state model (spells/deterrence_state_base.m2, its Hold sequence, 1.5 s,
// played again and again at the caster's feet): the cast's ring (deterrence.js) in the held tint, green (#31d200) turning yellow
// (#ffde00) over the 0.47 s the ring is seen, a burst of light across the floor every 1.5 s with a second of nothing between.
// `lead` (seconds, 0 by default) is how long it waits before the first burst: the game plays the cast's own ring (deterrence.js, the
// model's Stand sequence) first, and the held rings take over a sequence later.

const D = 1.5;
export const HOLD_TINT = ["#31d200", "#ffde00", "#31d200"];

export const meta = {
  ...ring,
  name: "Deterrence (held)",
  desc: "Deterrence while it lasts: a ring of green-yellow light bursts out of the caster's feet across the floor and fades, every second and a half. Loops.",
  tags: ["classic", "hunter", "deterrence", "buff", "ring", "ground", "aura", "character", "loop"],
  duration: D,
  loop: true,
  options: { reach: 20, k: 1.2, lead: 0, seed: 2 },
};

const burst = (p, t, o, back) => {
  const w = weightAt(t);
  if (w <= 0.01) return;
  pulse(p, t, { ...o, palette: tintRamp(tintAt(HOLD_TINT, t)) }, w, back);
};

export function create(o) {
  let t = 0;
  return {
    update(dt) {
      t += dt;
    },
    drawBack(p) {
      if (t >= o.lead) burst(p, (t - o.lead) % D, o, true);
    },
    draw(p) {
      if (t >= o.lead) burst(p, (t - o.lead) % D, o, false);
    },
  };
}
