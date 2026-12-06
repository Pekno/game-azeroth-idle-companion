import { glueInfo, glueSheet } from '../assets/sheets.ts';
import { clockAt, drawActor, headTop, type ActorSpec } from './actor.ts';
import type { Pose } from './body.ts';
import { GlueAmbient } from './glue-ambient.ts';
import { smallOf, type GlueShowcase } from './glue-showcase.ts';
import { fxRng, type Ctx2D } from './pixel.ts';
import { CENTER_X, GLUE_CROP_X, H, W } from './stage.ts';

/*
 * The glue screens' stage (the login, the character select and the creation): one W×H canvas, its loop drawing the middle of the baked
 * backdrop of a scene (assets/sheets.ts glueSheet: the client's glue models, baked), then the scene's ambient effects, then
 * the hero standing on the scene's foot point (glues.json `hero`) when there is one. Read-only on the sim: nothing here
 * touches a game. Cosmetic randomness (the ambient effects' and the pulse's) is `fxRng`'s (render/pixel.ts), never the sim's.
 */

/** How long a quarter turn of the hero takes (ms). */
const TURN_MS = 380;
/** How long the hero stays white when the creation's choice changes them (ms). */
const FLASH_MS = 140;

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  col: string;
}

export class GlueScene {
  private scene = '';
  private hero: ActorSpec | null = null;
  private ambient: GlueAmbient | null = null;
  /** The view's width the ambient loops were placed for (they are placed again when it changes). */
  private ambientW = 0;
  /** The hero's turn: the angle shown and the one it goes to (radians, a half turn per click: the sheets only look sideways). */
  private yaw = 0;
  private goal = 0;
  private raf = 0;
  private last = 0;
  private flash = 0;
  /** The class's move and its effect (the creation sets one), or null. */
  private show_: GlueShowcase | null = null;
  private sparks: Spark[] = [];
  private readonly g: Ctx2D;

  constructor(canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  /** The scene shown: its backdrop and, in a race's scene, the foot point of the hero. */
  show(scene: string): void {
    if (scene === this.scene) return;
    this.scene = scene;
    this.ambient = new GlueAmbient(scene);
    this.ambientW = W;
  }

  /** Who stands in the scene (null: nobody, the login's). A new hero faces right again, unless `keepTurn`. */
  setHero(spec: ActorSpec | null, keepTurn = false): void {
    if (!keepTurn) this.yaw = this.goal = 0;
    this.hero = spec;
  }

  /** A half turn of the hero, one way or the other. */
  turn(dir: 1 | -1): void {
    this.goal += dir * Math.PI;
  }

  /** The creation's class showcase (null: none, the other screens'). */
  setShowcase(s: GlueShowcase | null): void {
    this.show_?.clear();
    this.show_ = s;
  }

  /** The hero just changed (the creation): a white flash and a burst in the class color; `cls` also plays that class's move. */
  pulse(col: string, cls?: string): void {
    if (!this.scene) return;
    const [x, y] = this.feet();
    this.flash = FLASH_MS;
    if (cls && this.show_ && this.hero) {
      const [sx, sy] = [smallOf(x, y).sx, smallOf(x, y).sy];
      const h = y - headTop(this.hero, y);
      this.show_.play(cls, { x: sx, feet: sy, left: Math.cos(this.goal) < 0, h });
    }
    for (let i = 0; i < 26; i++) {
      const a = -Math.PI * (0.1 + fxRng.next() * 0.8);
      const v = 0.03 + fxRng.next() * 0.07;
      this.sparks.push({ x: x + fxRng.int(40) - 20, y: y - 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 500 + fxRng.int(400), col: fxRng.chance(0.3) ? '#ffffff' : col });
    }
  }

  /** The loop runs until stop(). */
  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(50, now - this.last);
      this.last = now;
      this.draw(dt, now);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  /** Stops the loop and the ambient effects (the screen closes). */
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.ambient = null;
    this.scene = '';
    this.show_?.clear();
  }

  /** Where the hero stands in the scene shown. */
  private feet(): readonly [number, number] {
    const hero = glueInfo(this.scene).hero;
    return hero ? [hero[0] - GLUE_CROP_X, hero[1]] : [CENTER_X, H - 16];
  }

  private draw(dt: number, now: number): void {
    if (!this.scene) return;
    const g = this.g;
    g.imageSmoothingEnabled = false;
    if (this.ambient && this.ambientW !== W) {
      this.ambient = new GlueAmbient(this.scene);
      this.ambientW = W;
    }
    g.drawImage(glueSheet(this.scene), GLUE_CROP_X, 0, W, H, 0, 0, W, H);
    this.ambient?.update(dt / 1000);
    this.ambient?.draw(g, 'back');
    if (!this.hero) {
      this.ambient?.draw(g, 'front');
      return;
    }
    const [x, y] = this.feet();
    const sh = this.show_;
    sh?.step(dt);
    sh?.draw(g, 'back', [x, y]);
    const step = (Math.PI * dt) / TURN_MS;
    this.yaw = this.goal > this.yaw ? Math.min(this.goal, this.yaw + step) : Math.max(this.goal, this.yaw - step);
    let pose: Pose = 'idle';
    let frame = clockAt(this.hero, 'idle', now);
    const mv = sh?.pose();
    if (mv) ({ pose, frame } = mv);
    // A turn squeezes the hero's width through nothing and out the other way, mirrored (the sheets have no front or back view).
    const c = Math.cos(this.yaw);
    g.save();
    g.translate(x, 0);
    g.scale(Math.max(0.05, Math.abs(c)), 1);
    drawActor(g, this.hero, pose, frame, 0, y, { scale: 3, front: true, left: c < 0, tint: this.flash > 0 ? 'white' : 'none' });
    g.restore();
    this.flash = Math.max(0, this.flash - dt);
    sh?.draw(g, 'front', [x, y]);
    this.ambient?.draw(g, 'front');
    this.sparks = this.sparks.filter((p) => (p.t += dt) < p.life);
    for (const p of this.sparks) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.00008 * dt;
      g.fillStyle = p.col;
      g.fillRect(p.x | 0, p.y | 0, 1, 1);
    }
  }
}
