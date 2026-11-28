/*
 * The typed boundary of the vendored pixelfx (plain JS, no types): what render/fx-director.ts and the tests may say
 * about it. The declarations in `types.d.ts` hand these to each vendored module; nothing outside this folder knows the
 * library is untyped. Hand-written (tools/sync-pixelfx.ts never touches `.ts` files).
 */

/** An effect's options: where it is played and how it looks, plus its own (`radius`, `reach`, `style`, `hammer`…). */
export interface FxOptions {
  /** Where its anchor is, in the frame's world (px). */
  x?: number;
  y?: number;
  /** A ramp of colors, dark to bright (hex strings); the effect resamples it to the length it wants. */
  palette?: readonly string[];
  seed?: number;
  /** Glow strength (1: as authored). */
  light?: number;
  flip?: boolean;
  angle?: number;
  [own: string]: unknown;
}

/** What an effect file says about itself. */
export interface FxMeta {
  name: string;
  /** Seconds a one-shot lasts (it draws nothing at its end), or the loop's period. */
  duration: number;
  loop: boolean;
  /** The canvas the effect was authored for, and where its anchor sits in it (px). */
  size: readonly [number, number];
  origin: readonly [number, number];
  options?: FxOptions;
}

/** An effect file as `import * as` gives it: a simulated one has `create`, a pure one `draw` (and maybe `drawBack`). */
export interface FxModule {
  meta: FxMeta;
  create?: (o: FxOptions) => unknown;
  draw?: (p: unknown, t: number, o: FxOptions) => void;
  drawBack?: (p: unknown, t: number, o: FxOptions) => void;
}

/** A frame: `w × h` pixels whose top-left sits at (`ox`, `oy`) in world space; `color` opaque pixels, `light` additive glow. */
export interface FxFrame {
  w: number;
  h: number;
  ox: number;
  oy: number;
  color: Uint32Array;
  light: Uint32Array;
}

/** A live effect: ages by seconds, draws one layer of a frame, stops softly (a loop fades out), says when it is over. */
export interface FxInstance {
  readonly meta: FxMeta;
  readonly options: FxOptions;
  /** Seconds lived. */
  readonly t: number;
  update(dt: number): void;
  draw(frame: FxFrame, layer?: 'back' | 'front'): void;
  stop(): void;
  done(): boolean;
}

/** The core the game uses. */
export interface FxCore {
  createFrame(w: number, h: number, ox?: number, oy?: number): FxFrame;
  clearFrame(f: FxFrame): FxFrame;
  createFx(mod: FxModule, o?: FxOptions): FxInstance;
  /** Color over `bg` (the canvas's own pixels: a Uint32Array of the frame's size) plus light, into RGBA bytes. */
  composite(f: FxFrame, out: Uint8ClampedArray, bg?: Uint32Array | number | null, lightK?: number): Uint8ClampedArray;
}
