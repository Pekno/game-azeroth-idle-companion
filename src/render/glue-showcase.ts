import type { Pose } from './body.ts';
import { handsOf } from './fx-director.ts';
import { clearFrame, composite, createFrame, createFx } from './pixelfx/core/index.js';
import { canvas, type Ctx2D } from './pixel.ts';
import { H, W } from './stage.ts';
import type { FxFrame, FxInstance, FxModule, FxOptions } from './pixelfx/api.ts';
import * as arcaneExplosion from './pixelfx/fx/classic/arcane-explosion.js';
import * as aspect from './pixelfx/fx/classic/aspect.js';
import * as fortitude from './pixelfx/fx/classic/fortitude.js';
import * as judgement from './pixelfx/fx/classic/judgement.js';
import * as lifeTap from './pixelfx/fx/classic/life-tap.js';
import * as lightningShield from './pixelfx/fx/classic/lightning-shield.js';
import * as markWild from './pixelfx/fx/classic/mark-wild.js';
import * as natureHand from './pixelfx/fx/classic/nature-hand.js';
import * as sinisterStrike from './pixelfx/fx/classic/sinister-strike.js';
import * as thunderclap from './pixelfx/fx/classic/thunderclap.js';

/*
 * The creation screen's class showcase: when a class is picked, the hero strikes a pose of that class and plays one of the
 * effects the fights play for it (the same pixelfx modules, none new), on themselves. The table is « iconic », not « level 1 »:
 * a showcase of the class, not what a level-1 hero can cast. This file is the timeline; it draws nothing and touches no DOM.
 * No randomness: each module takes its own fixed seed.
 */

/** Where the hero stands, in the showcase's own small frame (the canvas ÷ 3, `smallOf`): x and feet, whether they face left, and their height `h` in sprite pixels. */
export interface ShowAt {
  x: number;
  feet: number;
  left: boolean;
  h: number;
}

export interface ShowRow {
  /** The Classic spell, as in `content.classSpells[cls].lines[].line`. */
  line: string;
  /** The hero's poses: [pose, frame, until ms after the pick]. The last `until` is at most 1500. */
  poses: ReadonlyArray<readonly [Pose, number, number]>;
  /** When the effect starts (ms after the pick, at most 500). */
  at: number;
  mod: FxModule;
  opts(o: ShowAt): FxOptions;
  /** A second module started at both hands. */
  hands?: FxModule;
  /** `'aspect'`: played in the fights by the aspects lane, not by a rotation. */
  lane?: 'aspect';
}

const side = (o: ShowAt): number => (o.left ? -1 : 1);

/** The nine classes' showcase, by class id. */
export const SHOWCASE: Readonly<Record<string, ShowRow>> = {
  Guerrier: {
    line: 'Thunder Clap',
    poses: [['windup', 0, 250], ['strike', 0, 750], ['ready', 0, 1100]],
    at: 250,
    mod: thunderclap,
    opts: (o) => ({ x: o.x, y: o.feet, seed: 31 }),
  },
  Paladin: {
    line: 'Judgement',
    poses: [['windup', 0, 200], ['strike', 0, 750], ['ready', 0, 1150]],
    at: 0,
    mod: judgement,
    opts: (o) => ({ x: o.x + 20 * side(o), y: o.feet, h: o.h, hammer: true, seed: 5 }),
  },
  Voleur: {
    line: 'Sinister Strike',
    poses: [['windup', 0, 180], ['strike', 0, 600], ['ready', 0, 1000]],
    at: 180,
    mod: sinisterStrike,
    opts: (o) => ({ x: o.x + 12 * side(o), y: o.feet, flip: o.left, seed: 6 }),
  },
  Chasseur: {
    line: 'Aspect of the Hawk',
    poses: [['cast', 0, 300], ['cast', 1, 800], ['ready', 0, 1100]],
    at: 150,
    mod: aspect,
    opts: (o) => ({ x: o.x, y: o.feet, animal: 'hawk', h: o.h, seed: 1 }),
    hands: natureHand,
    lane: 'aspect',
  },
  Mage: {
    line: 'Arcane Explosion',
    poses: [['cast', 0, 300], ['cast', 1, 900], ['ready', 0, 1200]],
    at: 300,
    mod: arcaneExplosion,
    // Narrower than the fights' ARCANE_REACH (38): at 3x the dome would run under the creation panels.
    opts: (o) => ({ x: o.x, y: o.feet, reach: 28, seed: 3 }),
  },
  Prêtre: {
    line: 'Power Word: Fortitude',
    poses: [['heal', 0, 300], ['heal', 1, 900], ['ready', 0, 1200]],
    at: 200,
    mod: fortitude,
    opts: (o) => ({ x: o.x, y: o.feet, h: o.h, seed: 4 }),
  },
  Démoniste: {
    line: 'Life Tap',
    poses: [['cast', 0, 300], ['cast', 1, 900], ['ready', 0, 1200]],
    at: 250,
    mod: lifeTap,
    opts: (o) => ({ x: o.x, y: o.feet, seed: 5 }),
  },
  Chaman: {
    line: 'Lightning Shield',
    poses: [['cast', 0, 300], ['cast', 1, 900], ['ready', 0, 1200]],
    at: 250,
    mod: lightningShield,
    opts: (o) => ({ x: o.x, y: o.feet, h: o.h, seed: 5 }),
  },
  Druide: {
    line: 'Mark of the Wild',
    poses: [['cast', 0, 300], ['cast', 1, 900], ['ready', 0, 1200]],
    at: 250,
    mod: markWild,
    opts: (o) => ({ x: o.x, y: o.feet, h: o.h, seed: 11 }),
  },
};

/** The enlargement of the effects on the glue canvas: the hero sprite's own scale. */
const K = 3;

/**
 * The small frame's cell of a canvas point: `sx`, `sy` is the point in the frame's world (the canvas divided by 3, floored) and
 * `dx`, `dy` where the enlarged frame is drawn on the canvas, so that 3·sx + dx + 3 === x: the point lands on the 3× pixel grid.
 */
export function smallOf(x: number, y: number): { sx: number; sy: number; dx: number; dy: number } {
  const sx = Math.floor(x / K);
  const sy = Math.floor(y / K);
  return { sx, sy, dx: x - K * sx - K, dy: y - K * sy - K };
}

/** An effect alive: its instance and whether it has a back layer. */
interface Live {
  fx: FxInstance;
  back: boolean;
}

export class GlueShowcase {
  /** Called as an effect starts (the tests'). */
  onSpawn: ((name: string, x: number, y: number) => void) | null = null;
  private live: Live[] = [];
  private row: ShowRow | null = null;
  private where: ShowAt | null = null;
  private clock = 0;
  private started = false;
  private frame: FxFrame | null = null;
  private small: HTMLCanvasElement | null = null;
  private sctx: Ctx2D | null = null;

  /** Plays a class's move, cutting any under way. A class with no row is an error. */
  play(cls: string, at: ShowAt): void {
    const row = SHOWCASE[cls];
    if (!row) throw new Error(`glue showcase: no row for class "${cls}"`);
    this.clear();
    this.row = row;
    this.where = at;
    this.clock = 0;
    this.started = false;
  }

  /** Advances the move by `dtMs`: starts the effect when due, ages the live ones, drops the finished. */
  step(dtMs: number): void {
    if (!this.row || !this.where) return;
    this.clock += dtMs;
    if (!this.started && this.clock >= this.row.at) {
      this.started = true;
      const o = this.where;
      this.spawn(this.row.mod, this.row.opts(o));
      if (this.row.hands) for (const [hx, hy] of handsOf(o.x, o.feet, o.left)) this.spawn(this.row.hands, { x: hx, y: hy, seed: 5 });
    }
    for (const l of this.live) l.fx.update(dtMs / 1000);
    this.live = this.live.filter((l) => !l.fx.done());
  }

  /** The pose at the clock, or null once the poses are over. */
  pose(): { pose: Pose; frame: number } | null {
    if (!this.row) return null;
    for (const [pose, frame, until] of this.row.poses) if (this.clock < until) return { pose, frame };
    return null;
  }

  get size(): number {
    return this.live.length;
  }

  /** The live effects, for the drawing. */
  get effects(): ReadonlyArray<Live> {
    return this.live;
  }

  /**
   * Draws a layer of the live effects, each pass into a frame at a third of the canvas's resolution, enlarged 3× without
   * smoothing: the colour as it is, then the light added (`lighter`). The context is never scaled. Nothing live: nothing done.
   */
  draw(g: CanvasRenderingContext2D, layer: 'back' | 'front', feet: readonly [number, number]): void {
    const lives = this.live.filter((l) => layer === 'front' || l.back);
    if (!lives.length) return;
    const w = Math.ceil(W / K) + 2;
    const h = Math.ceil(H / K) + 2;
    if (!this.frame || this.frame.w !== w || this.frame.h !== h) {
      this.frame = createFrame(w, h);
      [this.small, this.sctx] = canvas(w, h);
    }
    const f = this.frame;
    const small = this.small!;
    const sctx = this.sctx!;
    const { dx, dy } = smallOf(feet[0], feet[1]);
    for (const pass of ['color', 'light'] as const) {
      clearFrame(f);
      f.ox = -1;
      f.oy = -1;
      // The effects were started at the feet's small-frame cell (`smallOf`, by the scene), so the frame's world is the canvas / 3.
      for (const l of lives) l.fx.draw(f, layer);
      const img = sctx.createImageData(w, h);
      if (pass === 'color') {
        f.light.fill(0);
        composite(f, img.data, null);
      } else {
        f.color.fill(0);
        composite(f, img.data, 0xff000000);
      }
      sctx.putImageData(img, 0, 0);
      const prev = g.globalCompositeOperation;
      const smooth = g.imageSmoothingEnabled;
      g.imageSmoothingEnabled = false;
      g.globalCompositeOperation = pass === 'light' ? 'lighter' : 'source-over';
      g.drawImage(small, dx, dy, w * K, h * K);
      g.globalCompositeOperation = prev;
      g.imageSmoothingEnabled = smooth;
    }
  }

  clear(): void {
    this.live = [];
    this.row = null;
    this.where = null;
    this.started = false;
    this.clock = 0;
  }

  private spawn(mod: FxModule, o: FxOptions): void {
    const fx = createFx(mod, o);
    this.live.push({ fx, back: !!mod.create || !!mod.drawBack });
    this.onSpawn?.(fx.meta.name, o.x ?? 0, o.y ?? 0);
  }
}
