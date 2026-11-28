import { dither, fxRng, type Ctx2D } from './pixel.ts';
import { H, W } from './stage.ts';

/* The finder teleport: Bayer-dither fade, portal rings and a particle spiral, then a white flash. */

/** Portal palette, light to dark (6 tones). */
export const PORTAL = ['#ffffff', '#e3d4ff', '#b48cff', '#8a5cff', '#5b34c9', '#2e1a6e'];

/** Real-time milestones (ms): the dungeon is entered under the portal, the flash then fades. */
export const TP_ENTER = 2050;
export const TP_END = 2350;

interface Particle {
  a: number;
  r: number;
  d: number;
  c: string;
}

export class Teleport {
  t = 0;
  private sp: Particle[];

  constructor(groupColors: readonly string[]) {
    this.sp = Array.from({ length: Math.round((130 * W) / 320) }, () => ({
      a: fxRng.next() * 6.283,
      r: 30 + fxRng.next() * 110,
      d: fxRng.next() * 0.3,
      c: fxRng.chance(0.5) && groupColors.length ? fxRng.pick(groupColors) : fxRng.pick(PORTAL),
    }));
  }

  /** Draws the frame at `t` (real ms since start, not scaled by game speed). */
  draw(g: Ctx2D): void {
    const t = this.t;
    g.clearRect(0, 0, W, H);
    if (t < 700) {
      dither(g, t / 700, '#07060b');
    } else if (t < TP_ENTER) {
      g.fillStyle = '#07060b';
      g.fillRect(0, 0, W, H);
      const p = (t - 700) / 1350;
      const cx = W / 2;
      const cy = H / 2;
      const M = Math.min(W, H) * 0.45;
      for (let n = 0; n < 5; n++) {
        const rr = ((p * 3 + n / 5) % 1) * M;
        const c = PORTAL[Math.min(5, 1 + ((rr / M) * 5) | 0)];
        const m = Math.max(12, (rr * 7) | 0);
        g.fillStyle = c;
        for (let k = 0; k < m; k++) {
          const a = (k / m) * 6.283;
          g.fillRect((cx + Math.cos(a) * rr) | 0, (cy + Math.sin(a) * rr) | 0, 2, 2);
        }
      }
      for (const s of this.sp) {
        const q = Math.min(1, p * 1.2 + s.d);
        const rr = s.r * (1 - q);
        const a = s.a + q * 7;
        g.fillStyle = s.c;
        g.fillRect((cx + Math.cos(a) * rr) | 0, (cy + Math.sin(a) * rr) | 0, 2, 2);
      }
      for (const [r, c] of [[2 + p * 12, PORTAL[2]], [1 + p * 7, '#ffffff']] as const) {
        g.fillStyle = c;
        const R = Math.ceil(r);
        for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= r * r) g.fillRect((cx | 0) + x, (cy | 0) + y, 1, 1);
      }
    } else if (t < TP_END) {
      g.globalAlpha = 1 - (t - TP_ENTER) / (TP_END - TP_ENTER);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
  }
}
