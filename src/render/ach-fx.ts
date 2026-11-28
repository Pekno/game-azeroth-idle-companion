import { artCanvas } from '../assets/index.ts';
import { fxRng, type Ctx2D } from './pixel.ts';

/*
 * The achievement's sparkle round the hero, as the client's visual does: the client's star sprites rising and twinkling
 * round them, two thin gold rings sweeping up and round, a few gold motes. Drawn with `lighter` on the scene's canvas, in
 * the scene's pixels (crisp, no smoothing). Short: ACH_FX_MS. Cosmetic randomness only (fxRng), picked once per
 * achievement; the sim never sees it.
 */

export const ACH_FX_MS = 1500;

interface Star {
  a: number;
  r: number;
  ph: number;
  big: boolean;
}
interface Mote {
  x: number;
  ph: number;
  v: number;
}

let stars: Star[] = [];
let motes: Mote[] = [];
let last = 0;

/** New phases for a new sparkle (the remaining time went up: another achievement). */
function reroll(): void {
  stars = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * Math.PI * 2 + fxRng.next() * 0.6, r: 9 + fxRng.int(9), ph: fxRng.next(), big: i % 3 === 0 }));
  motes = Array.from({ length: 14 }, () => ({ x: fxRng.int(21) - 10, ph: fxRng.next(), v: 0.6 + fxRng.next() * 0.8 }));
}

/** A thin ring of pixels on an ellipse at (cx, cy), the arc of `span` turns ending at `head` (turns), fading towards its tail. */
function ring(g: Ctx2D, cx: number, cy: number, rx: number, ry: number, head: number, span: number, a: number): void {
  const n = 28;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const th = (head - f * span) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(th) * rx);
    const y = Math.round(cy + Math.sin(th) * ry);
    g.globalAlpha = a * (1 - f) * 0.9;
    g.fillStyle = f < 0.25 ? '#fff2b0' : '#e6a830';
    g.fillRect(x, y, 1, 1);
  }
}

/**
 * The sparkle round a character whose middle is `cx` and feet `feet`, `left` ms before it ends. Nothing when it is over.
 */
export function achSparkle(g: Ctx2D, cx: number, feet: number, left: number): void {
  if (left <= 0) {
    last = 0;
    return;
  }
  if (left > last) reroll();
  last = left;
  const t = 1 - left / ACH_FX_MS;
  const env = Math.min(1, t * 6, (1 - t) * 3);
  const cy = feet - 11;
  const star = artCanvas('achf:star');
  const glow = artCanvas('achf:glowStar');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.imageSmoothingEnabled = false;
  // The rings: two, one turning each way, rising round the hero and closing in.
  for (let j = 0; j < 2; j++) {
    const u = (t * 1.3 + j * 0.28) % 1.1;
    const y = feet - 2 - u * 26;
    const k = Math.sin(Math.min(1, u) * Math.PI);
    ring(g, cx, y, 5 + 8 * k, 2 + 2.5 * k, (j ? -1 : 1) * t * 2 + j * 0.5, 0.45, env);
  }
  // The motes: gold pixels rising and fading.
  g.fillStyle = '#ffd36b';
  for (const m of motes) {
    const p = (t * m.v + m.ph) % 1;
    g.globalAlpha = env * (1 - p);
    g.fillRect(Math.round(cx + m.x + Math.sin(p * 6 + m.ph * 9) * 2), Math.round(feet - 2 - p * 30), 1, 1);
  }
  // The stars: round the hero, drifting up, twinkling.
  for (const s of stars) {
    const tw = Math.sin(Math.PI * ((t * 2.2 + s.ph) % 1));
    if (tw <= 0.05) continue;
    const ang = s.a + t * 1.2;
    const x = cx + Math.cos(ang) * s.r;
    const y = cy - t * 8 + Math.sin(ang) * s.r * 0.45 - 4;
    const size = s.big ? 12 : 8;
    g.globalAlpha = env * tw;
    g.drawImage(s.big ? star : glow, Math.round(x - size / 2), Math.round(y - size / 2), size, size);
  }
  g.restore();
}
