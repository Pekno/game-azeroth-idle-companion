import { pulse, meta as once } from "./presence-of-mind.js";

// Presence of Mind while its aura waits for the next spell: the client keeps the same model on the caster for the aura's length
// (spells/presenceofmind_cast_base.m2, its Hold sequence, which is the same 1.5 s swell played again and again), so the ring of
// light sinks into the feet and swells out of them as long as the spell is not used. Here it is the cast's pulse (presence-of-mind.js),
// fainter, in a loop with no hole in it: the pulse is on a 1.5 s breath, quieter the second it ends and begins.

const D = 1.5;

export const meta = {
  name: "Presence of Mind (held)",
  desc: "Presence of Mind waiting: a faint pale ring of light swells out of the caster's feet and sinks back, again and again, until the spell is cast. Loops.",
  tags: ["classic", "arcane", "buff", "presence of mind", "ring", "ground", "aura", "character", "loop"],
  size: once.size,
  origin: once.origin,
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { ...once.options, k: 0.55 },
};

/** The pulse's fade at the ends of the loop, so the faint ring is a breath, not a blink. */
const edge = (t) => Math.min(1, Math.sin((t / D) * Math.PI) * 3.2);

export function drawBack(p, t, o) {
  pulse(p, t, o, edge(t), true);
}

export function draw(p, t, o) {
  pulse(p, t, o, edge(t), false);
}
