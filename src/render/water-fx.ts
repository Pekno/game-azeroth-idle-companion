import { fnv1a, Rng } from '../sim/rng.ts';
import { canvas, type Ctx2D } from './pixel.ts';
import type { FxFrame, FxInstance, FxModule, FxOptions } from './pixelfx/api.ts';
import { clearFrame, composite, createFrame, createFx } from './pixelfx/core/index.js';
import * as hullWake from './pixelfx/fx/water/hull-wake.js';
import * as postLap from './pixelfx/fx/water/post-lap.js';
import * as shoreSurf from './pixelfx/fx/water/shore-surf.js';
import { H, W } from './stage.ts';

/*
 * The road's water's life (issue #489): pixelfx loops at its seams, which they hide (render/water.ts draws the water, a dither at the shore; a ship's hull and a pier's posts
 * are cut at the surface). The surf at each shore in sight, the wake along a ship's waterline (lapping at rest, a bow wave and a wash under way), the lapping at a pier's
 * posts. Each loop is kept from frame to frame by its key and follows its spot as the road goes by; the ones not asked for are dropped. Cosmetic only: its randomness is its own.
 */

const FX = { surf: shoreSurf as FxModule, wake: hullWake as FxModule, lap: postLap as FxModule } as const;
/** The lapping at the posts in a muted ramp: pixelfx's own water is lit for a spell, too bright for the calm under a pier. */
const CALM = ['#0b1a2c', '#11283f', '#183753', '#204766', '#2c5a78', '#3f6f89', '#5a879c', '#7c9fae'];
const PALETTE: Partial<Record<keyof typeof FX, readonly string[]>> = { lap: CALM };

/** A loop wanted this frame: its kind, a key that keeps it from frame to frame, its spot (the effect's anchor: render/pixelfx/fx/water) and its own options. */
export interface WaterSpot {
  kind: keyof typeof FX;
  key: string;
  x: number;
  y: number;
  options?: FxOptions;
}

/** The most a frame ages the loops (a tab left in the background comes back where it was). */
const MAX_DT = 0.1;

/** One layer of the water's loops (the scene has two: under a pier, and over its posts). */
export class WaterFx {
  private readonly lives = new Map<string, FxInstance>();
  /** The layer's buffers, made at the first draw (the scene is built where there is no canvas: the unit tests). */
  private buf: { frame: FxFrame; image: ImageData; over: ReturnType<typeof canvas> } | null = null;
  private last = -1;

  /**
   * Plays `spots` over the scene at `now` (ms, the effects' clock: render/fx-director.ts `time`, already at the game's pace); `only`, one of their layers (a ring round a
   * post: its back half under the pier, its front half over it, from two layers that keep the same time).
   */
  draw(g: Ctx2D, spots: readonly WaterSpot[], now: number, only?: 'back' | 'front'): void {
    const dt = this.last < 0 ? 0 : Math.max(0, Math.min(MAX_DT, (now - this.last) / 1000));
    this.last = now;
    const keep = new Set(spots.map((s) => s.key));
    for (const k of [...this.lives.keys()]) if (!keep.has(k)) this.lives.delete(k);
    if (!spots.length) return;
    if (!this.buf || this.buf.frame.w !== W) this.buf = { frame: createFrame(W, H), image: new ImageData(W, H), over: canvas(W, H) };
    const { frame, image, over } = this.buf;
    clearFrame(frame);
    const play: FxInstance[] = [];
    for (const s of spots) {
      let fx = this.lives.get(s.key);
      if (!fx) {
        fx = createFx(FX[s.kind], { ...(PALETTE[s.kind] ? { palette: PALETTE[s.kind] } : {}), ...s.options, seed: 1 + (fnv1a(s.key) % 997) });
        // A start phase of its own, so that two loops of a kind don't beat together.
        fx.update(new Rng(fnv1a(s.key)).next() * (FX[s.kind].meta.duration || 1));
        this.lives.set(s.key, fx);
      } else fx.update(dt);
      Object.assign(fx.options, s.options, { x: Math.round(s.x), y: Math.round(s.y) });
      play.push(fx);
    }
    if (only !== 'front') for (const fx of play) fx.draw(frame, 'back');
    if (only !== 'back') for (const fx of play) fx.draw(frame, 'front');
    image.data.fill(0);
    composite(frame, image.data, null);
    const [c, b] = over;
    b.putImageData(image, 0, 0);
    g.drawImage(c, 0, 0);
  }
}
