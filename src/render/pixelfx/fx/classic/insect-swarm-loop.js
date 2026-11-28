import { fit, cycle, TAU, WHITE, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { SWARM, soft } from "./_balance.js";

// Insect Swarm held on a body, read from the classic client's own aura (spells/insectswarm_state_chest.m2, on the chest, its Hold sequence
// of 4 s): a cloud of tiny flies (fly02, a body and two pale wings, dark olive, a third of a pixel at 12 px a yard, 100 a second, each
// living a second and wandering at 2 px/s) born in a thin tall ellipsoid (0.28 by 1.11 yd) that turns about the horizontal axis about
// three times in the 4 s, so the cloud is a spinning bar of flies; with a pale green mist (plaguemushroomspore and green_glow2a, #317b36 to
// #b5cfb9, 8 to 17 px across, two a second, thin) breathing round the chest and four faint green ribbons (crystalball, 0.7 px) trailing the
// same bones. Changes on purpose: the flies are drawn a pixel or two big, a dozen and a half of them, with a flicker of wing, to read.

const D = 2;

export const meta = {
  name: "Insect Swarm, lasting",
  desc: "Insect Swarm held on a body: a thin bar of tiny flies spinning round the chest, a pale green mist breathing round them, faint green ribbons. Loops.",
  tags: ["classic", "nature", "insect swarm", "druid", "debuff", "dot", "flies", "aura", "loop"],
  size: [64, 64],
  origin: [32, 46],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (the swarm sits on its chest, as tall as it is)
  options: { palette: SWARM, h: 28, size: 1, seed: 13 },
};

const BODY = hex("#8a8448"), WING = hex("#e4e4dc");

/** A fly's place: [x, y, depth] for fly i of the cloud at time t. The cloud is a bar of half-length L turning about the horizontal axis. */
function fly(t, i, cy, L, age, R) {
  const turns = i % 2 ? 2 : 1, ph = (t / D) * TAU * turns + R.range(0, TAU) * 0.15 + (i % 2) * 1.6;
  const u = R.range(-1, 1), side = R.range(-7, 7);
  const wx = Math.sin(age * 5 + i) * 1.2, wy = Math.cos(age * 4 + i * 1.3) * 1.2;
  return [side + wx, cy + u * L * Math.cos(ph) + wy - age * 2, Math.sin(ph) * u];
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), cy = -o.h * 0.47, ph = (t / D) * TAU;
  // the mist: green glow pulses swelling from the chest, two a loop
  for (let k = 0; k < 2; k++) {
    const q = (t / D * 2 + k * 0.5) % 1, r = (6 + 9 * q) * o.size, a = Math.sin(Math.PI * Math.min(1, q * 1.1));
    p.glow(0, cy, r * 1.2, C[3], 0.55 * a);
    p.glow(0, cy, r * 0.6, C[4], 0.35 * a);
  }
  // the far side of the ribbons and flies
  ribbons(p, t, C, cy, o.h, false);
  cycle(t, D, 30, o.seed, 1.0, (age, life, R, i) => {
    const [x, y, z] = fly(t, i, cy, o.h * 0.6, age, R);
    if (z >= 0) return;
    const a = Math.sin(Math.min(1, age / life) * Math.PI);
    tdot(p, x, y, BODY, 0.6 * a);
    tdot(p, x, y + 1, BODY, 0.45 * a);
  });
  p.glow(0, cy, 4, C[5], 0.1 + 0.05 * Math.sin(ph));
}

function ribbons(p, t, C, cy, h, near) {
  // four faint green strands wound round the bar, each the path a bone has just left
  for (let k = 0; k < 4; k++) {
    const turns = k < 2 ? 1 : 2;
    let px = null;
    for (let s = 0; s <= 12; s++) {
      const tt = t - s * 0.012 * 4, ph = (tt / D) * TAU * turns + k * 1.57, ang = ph * 3;
      const x = 3 * Math.cos(ang), y = cy + h * 0.5 * Math.cos(ph) * (0.5 + 0.5 * Math.sin(k * 2.2)), z = Math.sin(ph);
      if (px && (z >= 0) === near) soft(p, px[0], px[1], x, y, k % 2 ? C[4] : C[5], 0.45 * (1 - s / 12));
      px = [x, y];
    }
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -o.h * 0.47;
  ribbons(p, t, C, cy, o.h, true);
  // the flies of the near side, a body pixel and a wing that flickers over it
  cycle(t, D, 30, o.seed, 1.0, (age, life, R, i) => {
    const [x, y, z] = fly(t, i, cy, o.h * 0.6, age, R);
    if (z < 0) return;
    const a = Math.sin(Math.min(1, age / life) * Math.PI);
    tdot(p, x, y, BODY, a);
    tdot(p, x, y + 1, BODY, a * 0.8);
    if (Math.sin(t * 60 + i * 2.3) > 0) { tdot(p, x - 1, y - 1, WING, a * 0.9); tdot(p, x + 1, y - 1, WING, a * 0.9); }
    else tdot(p, x, y - 1, WING, a * 0.7);
  });
  // a few motes of mist-lit spore drifting up through them
  cycle(t, D, 6, o.seed + 4, 0.9, (age, life, R) => {
    const q = age / life, x = R.range(-6, 6), y = cy + R.range(-6, 6) - age * 6;
    tdot(p, x, y, q < 0.3 ? C[7] : C[5], Math.sin(q * Math.PI) * 0.8);
    p.light(x, y, C[4], 0.2 * (1 - q));
  });
}
