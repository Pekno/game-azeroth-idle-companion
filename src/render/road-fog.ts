import { canvas, type Ctx2D } from './pixel.ts';

/*
 * The fog over the outing bar's unknown steps (ui/outing.ts): a translucent veil from the horizon to the road's end, its
 * left edge ramped like a bank's, with three banks of mist drifting over it. The look of the scene's fog decor
 * (render/scene.ts: flat #b8c4cc blocks with sine alphas, banks at their own pace), at the bar's half scale. From the
 * time alone, no randomness. The faint dots of the hidden steps show through (the alphas are low on purpose).
 */

const FOG = '#b8c4cc';
/** The veil's alpha; the banks' own (baked in the strip, up to ≈ .18, × .5 / .75 / 1 by bank) bring it to ≈ .35 where they peak. */
const VEIL = 0.18;
/** The left edge: three 2 px columns at 1/3, 2/3 and 1 of the alpha. */
const RAMP = [1 / 3, 2 / 3];
const COL = 2;
const ROWS = [0.25, 0.5, 0.8, 1, 0.8, 0.5];
const TAU = Math.PI * 2;

const banks = new Map<number, HTMLCanvasElement>();

/** A bank as wide as the road, its two ends meeting: thick in its middle rows, in 4 × 2 px blocks. */
function bank(w: number): HTMLCanvasElement {
  let c = banks.get(w);
  if (c) return c;
  let b: Ctx2D;
  [c, b] = canvas(w, 12);
  b.fillStyle = FOG;
  for (let x = 0; x < w; x += 4) {
    const a = 0.08 + 0.07 * Math.sin((x / w) * TAU * 3) + 0.03 * Math.sin((x / w) * TAU * 7);
    ROWS.forEach((k, j) => {
      b.globalAlpha = Math.max(0, a * k);
      b.fillRect(x, j * 2, 4, 2);
    });
  }
  banks.set(w, c);
  return c;
}

const wrap = (x: number, w: number) => ((x % w) + w) % w;

/**
 * Draws the fog on a canvas `w` × `h` (the road at half scale) from column `from` to the right edge; `now` (ms) drives
 * the drift (0 freezes it). Clears first: nothing is drawn when `from` is past the end.
 */
export function drawRoadFog(g: Ctx2D, w: number, h: number, from: number, now: number): void {
  g.clearRect(0, 0, w, h);
  if (from >= w) return;
  from = Math.max(0, from);
  const strip = bank(w);
  // The ramp's slices, then the rest at full strength.
  const spans: Array<[x0: number, x1: number, f: number]> = RAMP.map((f, i) => [from + i * COL, from + (i + 1) * COL, f]);
  spans.push([from + RAMP.length * COL, w, 1]);
  for (const [x0, x1, f] of spans) {
    if (x0 >= w) break;
    g.save();
    g.beginPath();
    g.rect(x0, 0, Math.min(x1, w) - x0, h);
    g.clip();
    g.fillStyle = FOG;
    g.globalAlpha = VEIL * f;
    g.fillRect(x0, 0, x1 - x0, h);
    for (let k = 0; k < 3; k++) {
      const x = -wrap(now * (0.006 + k * 0.003) + k * 97, w);
      g.globalAlpha = (0.5 + k * 0.25) * f;
      g.drawImage(strip, x | 0, k * 4);
      g.drawImage(strip, (x | 0) + w, k * 4);
    }
    g.restore();
  }
  g.globalAlpha = 1;
}
