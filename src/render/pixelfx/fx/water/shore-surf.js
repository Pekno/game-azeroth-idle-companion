import { fit, noise, rand, WHITE } from "../../core/index.js";
import { WATER } from "./_lib.js";

export const meta = {
  name: "Shore surf",
  desc: "Soft foam streaks over a land/water transition band, denser at the shoreline, sliding toward the land and back as waves wash. Hides a seam.",
  tags: ["water", "shore", "foam", "surf", "seam", "ambient", "loop"],
  size: [96, 84],
  origin: [48, 4],
  duration: 2.4,
  loop: true,
  fps: 30,
  bg: "ground",
  // h: the shore's length, y = 0 (far, the horizon) to y = h (near); side: 1 land on the left, -1 mirrored;
  // band: the width of the transition the foam spreads over, from x = 0 (the shoreline) into the water;
  // shift: null, or each row's x offset of the shoreline (a shore seen in perspective, its rows going by at the ground's paces)
  options: { palette: WATER, seed: 3, h: 76, side: 1, band: 40, shift: null },
};

const D = meta.duration;

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, h = o.h, sd = o.side, band = Math.min(o.band, 46);
  for (let y = 0; y < h; y++) {
    const s = (y + 6) / (h + 6), dx = o.shift ? o.shift[y] || 0 : 0;
    for (let k = 0; k < 2; k++) {
      if (rand(y, k, S + 1) > 0.7) continue;
      const ph = (((t / D + rand(y, k, S)) % 1) + 1) % 1;
      if (ph > 0.55) continue;
      const u = Math.PI * (ph / 0.55), w = Math.sin(u);
      // denser and brighter near the shoreline, thinning toward the far side of the band
      const d = Math.pow(rand(y, k, S + 2), 1.7), xb = d * band, near = 1 - d;
      const len = Math.max(2, Math.round((2 + 6 * rand(y, k, S + 3)) * (0.35 + 0.65 * s)));
      const x0 = Math.round(xb - 6 * s * w + (noise(y * 0.4, S) - 0.1) * 2);
      const a = Math.pow(w, 0.8) * (0.25 + 0.75 * s) * (0.4 + 0.6 * near);
      for (let j = 0; j < len; j++) {
        const e = Math.abs(j - len / 2) / (len / 2), c = near > 0.8 && rand(y, k, j, S) > 0.75 && e < 0.6 ? WHITE : near > 0.5 && e < 0.7 ? C[6] : near > 0.25 ? C[5] : C[4];
        p.dot(dx + sd * (x0 + j), y, c, a * (1 - e * 0.4));
      }
    }
  }
}
