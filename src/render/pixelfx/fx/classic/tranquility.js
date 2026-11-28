import { fit, smooth, TAU, WHITE, fly } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { steady } from "./_auras.js";
import { floorGlow } from "./_areas.js";
import { CALM } from "./_wild.js";

// Tranquility channelled round the druid, read from the classic client's own area (spells/tranquility_area.m2, played on the caster's origin
// for the whole channel; Stand 1.9 s, then Hold looped). A mesh-less model of three emitters, all of star glints (star8b: a four-ray glint with
// a soft halo; star1: a soft square glow) in cold periwinkle to lavender (#546cb0 to #bbcbe6, #c1b2e4 to white): two fields of 150 a second
// each, spread over a plane 28 yards wide that its bone spins a full turn every 1.3 s (so the field is a wheel of stars turning through the
// space round the druid), each drifting 20 to 26 px/s away from its plane, a pixel or two big, fading in and out over 2 s; and a third, a
// fountain from the druid itself at 20 to 27 a second, 33 px/s in every direction slowing as it goes (drag 0.5), 4 px at birth, 3 s long,
// that carries the glints out to the edge of the area.
// On purpose: the field is a few dozen glints inside a radius of 46 px (the area is 28 yards wide, and the screen only 32), most of them
// over the floor and a few high; the fountain is the one that reads, so it is the strongest; a soft violet pool on the floor under the whole
// area breathes slowly, so the calm is something to look at and not only sparkles. Options: `radius` (px) sets the area.
// A loop of 3 s, seamless: start it with the channel, stop it with it.

const D = 3.0;

export const meta = {
  name: "Tranquility",
  desc: "Tranquility channelled: periwinkle and lavender star glints twinkle through the area round the druid, a fountain of them streams out, over a violet pool. Loops.",
  tags: ["classic", "nature", "druid", "channel", "area", "tranquility", "stars", "heal", "ground", "character", "loop"],
  size: [152, 112],
  origin: [76, 88],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the glints' ramp (dark to bright); radius: the area's half width in px; h: the body's height
  options: { palette: CALM, radius: 46, h: 28, seed: 16 },
};

const SQ = 0.38;

/** One glint: a bright core with a soft halo, and a four-ray cross when it is big and at its peak. */
function glint(p, x, y, size, C, a, hot = false) {
  if (a <= 0.03) return;
  tdot(p, x, y, hot ? WHITE : C[6], a);
  p.glow(x, y, 2 + size, C[4], 0.22 * a);
  if (size >= 1.5 && a > 0.4) {
    const l = size >= 2.6 ? 2 : 1;
    for (let k = 1; k <= l; k++) {
      const c = k === l ? C[4] : C[6];
      tdot(p, x - k, y, c, a * 0.85);
      tdot(p, x + k, y, c, a * 0.85);
      tdot(p, x, y - k, c, a * 0.85);
      tdot(p, x, y + k, c, a * 0.85);
    }
    if (size >= 2.6) p.glow(x, y, 4, C[5], 0.2 * a);
  }
}

function field(p, t, o, C, back) {
  const R = o.radius, seed = o.seed;
  // the wheel of stars: scattered through the half-ellipsoid round the druid, drifting upward and fading in and out
  steady(t, D, 70, seed, (g) => g.range(1.4, 2.2), (age, life, r, i) => {
    const q = age / life, ang = r.range(0, TAU), rad = Math.sqrt(r.next()) * R;
    const x = Math.cos(ang) * rad, gy = Math.sin(ang) * rad * SQ, far = Math.sin(ang) < 0;
    if (far !== back) return;
    const y = gy - r.range(0, 1) ** 1.6 * 38 - q * r.range(8, 16);
    const a = Math.sin(q * Math.PI) ** 1.2 * (far ? 0.75 : 1);
    glint(p, x, y, 1 + r.range(0, 2) * Math.sin(q * Math.PI), C, a * 0.95, r.chance(0.18));
  });
}

function fountain(p, t, o, C, back) {
  const h = o.h, R = o.radius;
  // from the druid's chest in every direction, 33 px/s slowing (drag 0.5), 3 s: out to the edge of the area, flattened to the floor's plane a little
  steady(t, D, 36, o.seed + 9, D * 0.985, (age, life, r, i) => {
    const q = age / life, ang = r.range(0, TAU), v = r.range(22, 40) * (R / 46);
    const [dx, dy] = fly(0, 0, Math.cos(ang) * v, Math.sin(ang) * v * 0.62, age, 0, 0.5);
    const far = Math.sin(ang) < 0;
    if (far !== back) return;
    const x = dx, y = -h * 0.4 + dy - q * 3;
    const a = Math.sin(Math.min(1, q * 1.6) * Math.PI * 0.5) * (1 - smooth(0.55, 1, q)) * (far ? 0.7 : 1);
    glint(p, x, y, 3 - 2.4 * q, C, a * 0.95, r.chance(0.12));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), R = o.radius, ph = (t / D) * TAU;
  floorGlow(p, 0, 0, R, R * SQ * 0.9, C[3], 0.42 + 0.08 * Math.sin(ph));
  floorGlow(p, 0, 0, R * 0.55, R * SQ * 0.5, C[5], 0.26 + 0.06 * Math.sin(ph + 1.4));
  field(p, t, o, C, true);
  fountain(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ph = (t / D) * TAU;
  field(p, t, o, C, false);
  fountain(p, t, o, C, false);
  // the druid's own glow: a calm breathing lavender on the chest, where the fountain starts
  p.glow(0, -h * 0.45, 10, C[5], 0.16 + 0.06 * Math.sin(ph * 2));
}
