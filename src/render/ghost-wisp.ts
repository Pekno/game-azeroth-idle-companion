import { racialsOf } from '../content/index.ts';
import type { Content } from '../content/types.ts';
import { fnv1a } from '../sim/rng.ts';
import { AMBIENT_FX } from './glue-ambient.ts';
import { ambientDt } from './instance-ambient.ts';
import { canvas, type Ctx2D } from './pixel.ts';
import { H, W } from './stage.ts';
import { clearFrame, composite, createFrame, createFx } from './pixelfx/core/index.js';
import type { FxFrame, FxInstance, FxOptions } from './pixelfx/api.ts';

/*
 * A dead night elf is a wisp, as in Classic (Wisp Spirit): pixelfx's `arcane/spirit-wisp` played in place of the ghost's body, one
 * live instance per ghost, all composed in one frame laid over the scene. A wisp no longer placed is released at the next frame, so
 * nobody has to say when a ghost ends. Cosmetic only: the sim is never touched.
 */

const EFFECT = 'arcane/spirit-wisp';

/** Whether a race's ghost is a wisp: it holds the racial that makes it one in Classic (the faster ghost, `ghostSpeedK`'s test). */
export const isWispGhost = (content: Content, race: string): boolean => racialsOf(content, race).some((r) => r.world?.what === 'ghostSpeed');

/** The effect's options for a ghost `bodyH` px tall whose feet are at (`x`, `feet`); `key` (who it is) gives it a seed of its own. */
export function wispOptions(x: number, feet: number, bodyH: number, key: string): FxOptions & { x: number; y: number } {
  return { x, y: feet, size: bodyH / 40, hover: Math.round(bodyH / 2), wander: 1.5, seed: 1 + (fnv1a(key) % 999) };
}

/** The wisps on screen, by the ghost's key. A frame is `begin`, then `place` for each ghost, then `draw`. */
export class GhostWisps {
  private readonly lives = new Map<string, FxInstance>();
  private readonly placed = new Set<string>();
  private last: number | null = null;
  private over: { frame: FxFrame; image: ImageData; canvas: HTMLCanvasElement; g: Ctx2D } | null = null;

  /** A new frame at `now` ms: releases the wisps the previous one did not place and ages the others at the game's pace `rate`. */
  begin(now: number, rate: number): void {
    const dt = ambientDt(now, this.last ?? now, rate);
    this.last = now;
    for (const [key, fx] of this.lives) {
      if (this.placed.has(key)) fx.update(dt);
      else this.lives.delete(key);
    }
    this.placed.clear();
  }

  place(key: string, x: number, feet: number, bodyH: number): void {
    const fx = this.lives.get(key);
    if (fx) {
      // The effect reads its anchor in its options at each draw.
      fx.options.x = x;
      fx.options.y = feet;
    } else {
      const mod = AMBIENT_FX[EFFECT];
      if (!mod) throw new Error(`ghost wisp: no effect ${EFFECT}`);
      this.lives.set(key, createFx(mod, wispOptions(x, feet, bodyH, key)));
    }
    this.placed.add(key);
  }

  /** Lays the wisps placed this frame over the scene `g`. */
  draw(g: Ctx2D): void {
    if (!this.placed.size) return;
    // (The view's width can change: the frame is as wide as the scene.)
    if (this.over?.frame.w !== W) {
      const [c, b] = canvas(W, H);
      this.over = { frame: createFrame(W, H), image: new ImageData(W, H), canvas: c, g: b };
    }
    const { frame, image } = this.over;
    const lives = [...this.placed].map((key) => this.lives.get(key)!);
    clearFrame(frame);
    for (const fx of lives) fx.draw(frame, 'back');
    for (const fx of lives) fx.draw(frame, 'front');
    composite(frame, image.data, null);
    this.over.g.putImageData(image, 0, 0);
    g.drawImage(this.over.canvas, 0, 0);
  }

  /** How many instances are alive. */
  count(): number {
    return this.lives.size;
  }
}
