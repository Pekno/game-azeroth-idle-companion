import { fnv1a, Rng } from '../sim/rng.ts';
import { AMBIENT_FX, widen, type AmbientSpec } from './glue-ambient.ts';
import { canvas, type Ctx2D } from './pixel.ts';
import { CENTER_X, GZ, H, W } from './stage.ts';
import { clearFrame, composite, createFrame, createFx } from './pixelfx/core/index.js';
import type { FxFrame, FxInstance, FxOptions } from './pixelfx/api.ts';

/*
 * The small animated details of a dungeon's or a raid's fights (render/arena.ts): pixelfx loops laid over the instance's scene, by
 * its set of tools/bake-models/flora.json: lava that glows and drips in Molten Core, torches on the Scarlet Monastery's walls.
 * `instanceAmbient` is the pure description, placed by a seed of the fight's stretch of the scene so that each pack and boss has its
 * own; `InstanceAmbient` plays it. Cosmetic only: its randomness is its own, the sim's streams are never touched.
 */

/** Loops of one kind in a set's scene: `n` of them spread over the screen's width, each somewhere on the rows `y`. */
export interface AmbientRule {
  fx: string;
  layer: 'back' | 'front';
  n: number;
  /** Rows of its anchor: the floor's for what lies on it (the fighters' feet are from GZ + 12 to GZ + 22). */
  y: readonly [number, number];
  /** The columns they share (the whole width when left out), or the canvas's middle (a weather effect, centred whatever the view's width). */
  x?: readonly [number, number] | 'center';
  options?: FxOptions;
  /** Numeric options drawn for each: their [low, high]. */
  vary?: Readonly<Record<string, readonly [number, number]>>;
}

// The ramps, dark to bright. A puddle's sheen is its skin's lit colours: the effect's own is an oily violet and teal.
const LAVA = ['#14060a', '#380a10', '#6e1210', '#ac2410', '#e8501a', '#ff8c2a', '#ffd25a', '#fff0a0'];
const LAVA_SHEEN = ['#6e1210', '#ac2410', '#ff8c2a', '#ffd25a'];
const SLIME = ['#06070a', '#0c100c', '#141a10', '#1e2814', '#2e3c18', '#5a7a1c', '#a6d42a', '#ecff86'];
const SLIME_SHEEN = ['#1e2814', '#2e3c18', '#5a7a1c', '#a6d42a'];
/** Flames other than a torch's own orange: the ogres' coloured wall torches, a sickly glow. */
const FLAME_GREEN = ['#0c2a12', '#14501c', '#1e8a2a', '#3ab83a', '#6ad84a', '#a4f06a', '#d6ff9a', '#f4ffd0', '#ffffff'];
const FLAME_BLUE = ['#0c1a4a', '#143080', '#1e50c0', '#2a80e0', '#4ab0f0', '#7ad0ff', '#aae4ff', '#d8f4ff', '#ffffff'];
/** Motes in the air, dark to bright. */
const DUST = ['#3a2c18', '#6a5430', '#a08850', '#d8c490'];
const GOLD = ['#6a5418', '#b08a28', '#e8c44a', '#fff0a0', '#ffffff'];
const ASH = ['#28262a', '#4a484e', '#78767c', '#b0aeb4'];
const SPORE = ['#2a3a10', '#5a7a1a', '#9ad02a', '#d6ff5a', '#f4ffb8'];
const ICE = ['#102a3a', '#205a70', '#4a9ab0', '#90d8e8', '#e0ffff'];
/** A bat in the shadows, not the effect's own lit pink. */
const BAT = ['#07060a', '#100c14', '#1c1622', '#2a2230', '#3a3040', '#4a3e50', '#5c5062'];

/** Puddles on the floor, behind the fighters' feet (their feet are from GZ + 12 down): lava, or a green sludge. */
const lavaPool = (n: number): AmbientRule => ({ fx: 'nature/toxic-puddle', layer: 'back', n, y: [GZ + 3, GZ + 9], options: { palette: LAVA, sheen: LAVA_SHEEN }, vary: { width: [12, 22] } });
const slimePool = (n: number): AmbientRule => ({ fx: 'nature/toxic-puddle', layer: 'back', n, y: [GZ + 3, GZ + 9], options: { palette: SLIME, sheen: SLIME_SHEEN }, vary: { width: [12, 22] } });
/** A drop off the ceiling, out of sight above the screen, to a small pool on the floor. */
const lavaDrip = (n: number): AmbientRule => ({ fx: 'water/drip', layer: 'back', n, y: [GZ + 3, GZ + 7], options: { palette: LAVA, source: false, height: GZ - 6 } });
const waterDrip = (n: number): AmbientRule => ({ fx: 'water/drip', layer: 'back', n, y: [GZ + 3, GZ + 7], options: { source: false, height: GZ - 6 } });
/** Torches on the wall (their bracket's foot at the anchor), candles standing by it, small fires on the open ground. */
const torches = (n: number, palette?: readonly string[]): AmbientRule => ({ fx: 'fire/torch', layer: 'back', n, y: [GZ - 40, GZ - 32], options: palette ? { palette } : {} });
const candles = (n: number): AmbientRule => ({ fx: 'fire/candle', layer: 'back', n, y: [GZ - 2, GZ + 1] });
const campfires = (n: number): AmbientRule => ({ fx: 'fire/campfire', layer: 'back', n, y: [GZ, GZ + 3], options: { height: 11 } });
/** What drifts over everyone, the whole screen's width: light, so that it never hides a fight. */
const embers = (count: number): AmbientRule => ({ fx: 'weather/embers', layer: 'front', n: 1, x: 'center', y: [H - 2, H - 2], options: { count, height: H - 30, wind: 10 } });
const motes = (palette: readonly string[], count = 14): AmbientRule => ({ fx: 'weather/motes', layer: 'front', n: 1, x: 'center', y: [H - 30, H - 30], options: { palette, count, top: -130, bottom: -30 } });
const fog = (density: number): AmbientRule => ({ fx: 'weather/fog', layer: 'back', n: 1, x: 'center', y: [H + 4, H + 4], options: { density } });
/** A wisp adrift, a bat crossing, behind everyone. */
const wisp = (palette?: readonly string[]): AmbientRule => ({ fx: 'arcane/spirit-wisp', layer: 'back', n: 1, y: [GZ - 24, GZ - 6], options: palette ? { palette } : {} });
const bat = (): AmbientRule => ({ fx: 'critters/bat', layer: 'back', n: 1, y: [34, 56], options: { palette: BAT, light: 0.3 } });

/** What each set's scene plays. A set with no entry has nothing moving on it. */
const RULES: Readonly<Record<string, readonly AmbientRule[]>> = {
  ragefire: [lavaPool(2), torches(1), embers(20)],
  deadmines: [torches(2), motes(DUST)],
  wailing: [waterDrip(2), motes(SPORE, 18)],
  shadowfang: [torches(2), bat(), motes(ASH, 10)],
  blackfathom: [waterDrip(3), motes(ICE, 12)],
  stockade: [torches(2), motes(DUST, 10)],
  razorfenkraul: [torches(2, FLAME_GREEN), motes(DUST, 12)],
  razorfendowns: [torches(2, FLAME_BLUE), fog(0.25), motes(ASH, 10)],
  gnomeregan: [slimePool(2), waterDrip(1), motes(SPORE, 8)],
  scarletgraveyard: [fog(0.35), bat()],
  scarletlibrary: [candles(3), motes(GOLD, 12)],
  scarletarmory: [torches(2), motes(DUST, 10)],
  scarletcathedral: [candles(3), motes(GOLD, 16)],
  uldaman: [torches(2), motes(DUST, 16)],
  maraudoninner: [waterDrip(2), motes(SPORE, 14)],
  zulfarrak: [campfires(1), motes(DUST, 14)],
  sunkentemple: [waterDrip(2), slimePool(1), torches(2, FLAME_GREEN)],
  blackrockdepths: [lavaPool(1), lavaDrip(1), torches(2), embers(20)],
  diremauleast: [waterDrip(1), motes(SPORE, 16)],
  diremaulwest: [wisp(), candles(2), motes(ICE, 10)],
  diremaulnorth: [torches(2), motes(DUST, 8)],
  brslower: [torches(2), embers(14)],
  brsupper: [torches(2), lavaDrip(1), embers(22)],
  stratholme: [fog(0.3), embers(16), motes(ASH, 12)],
  scholomance: [candles(2), slimePool(1), fog(0.2), motes(ASH, 10)],
  onyxia: [lavaPool(2), lavaDrip(1), embers(26)],
  moltencore: [lavaPool(2), lavaDrip(2), embers(34)],
  zulgurub: [campfires(2), motes(SPORE, 8)],
  blackwinglair: [lavaPool(1), torches(2), embers(18)],
  ruinsahnqiraj: [motes(DUST, 22)],
  templeahnqiraj: [slimePool(1), torches(2, FLAME_GREEN), motes(SPORE, 12)],
  naxxramas: [slimePool(2), fog(0.3), motes(ICE, 10), bat()],
};

/** The sets that have loops (the tests). */
export const ambientSets = (): string[] => Object.keys(RULES);

/** The loops of a set's scene, placed by `seed`: the same stretch of the scene always has the same ones (a weather as wide as the view, `widen`). */
export function instanceAmbient(set: string, seed: number): AmbientSpec[] {
  const r = new Rng(seed);
  return (RULES[set] ?? []).flatMap((rule) => {
    const [x0, x1] = rule.x === 'center' ? [CENTER_X, CENTER_X] : (rule.x ?? [12, W - 12]);
    return Array.from({ length: rule.n }, (_, i) => {
      // Each in its own share of the columns, so that two of a kind do not stack.
      const x = x0 + ((i + r.next()) * (x1 - x0)) / rule.n;
      const y = rule.y[0] + r.next() * (rule.y[1] - rule.y[0]);
      const vary = Object.fromEntries(Object.entries(rule.vary ?? {}).map(([k, [lo, hi]]) => [k, Math.round(lo + r.next() * (hi - lo))]));
      const spec: AmbientSpec = { fx: rule.fx, layer: rule.layer, options: { ...rule.options, ...vary, seed: 1 + r.int(999), x: Math.round(x), y: Math.round(y) } };
      // A weather effect is as wide as the view, laid on its middle.
      return rule.x === 'center' ? widen(spec) : spec;
    });
  });
}

interface Live {
  fx: FxInstance;
  layer: 'back' | 'front';
}

/** Plays a set's loops: `update(dt)` ages them, `draw(g, layer)` lays a layer over a W×H canvas, the glow carried by the alpha. */
export class InstanceAmbient {
  private readonly lives: Live[];
  private readonly frame: FxFrame = createFrame(W, H);
  private readonly image = new ImageData(W, H);
  private readonly over = canvas(W, H);

  constructor(specs: readonly AmbientSpec[], seed: number) {
    const r = new Rng(seed ^ 0x2f6e2b1);
    this.lives = specs.map((s) => {
      const mod = AMBIENT_FX[s.fx];
      if (!mod) throw new Error(`instance ambient: no effect ${s.fx}`);
      const fx = createFx(mod, s.options);
      // A start phase of their own, so that two loops of a kind don't beat together.
      fx.update(r.next() * (mod.meta.duration || 1));
      return { fx, layer: s.layer };
    });
  }

  update(dtSeconds: number): void {
    for (const l of this.lives) l.fx.update(dtSeconds);
  }

  draw(g: Ctx2D, layer: 'back' | 'front'): void {
    const lives = this.lives.filter((l) => l.layer === layer);
    if (!lives.length) return;
    clearFrame(this.frame);
    for (const l of lives) l.fx.draw(this.frame, 'back');
    for (const l of lives) l.fx.draw(this.frame, 'front');
    composite(this.frame, this.image.data, null);
    const [c, b] = this.over;
    b.putImageData(this.image, 0, 0);
    g.drawImage(c, 0, 0);
  }
}

let playing: { key: string; ambient: InstanceAmbient; now: number } | null = null;
/** The most a frame ages the loops (a tab left in the background comes back where it was). */
const MAX_DT = 0.1;

/** How far the loops age (s) between two frames `now` ms apart at the game's pace `rate` (render/fx-director.ts fxRate: ×1 and ×2 as played, 0 frozen). */
export const ambientDt = (now: number, last: number, rate: number): number => Math.max(0, Math.min(MAX_DT, (now - last) / 1000)) * rate;

/**
 * The loops of the fight on screen, kept from frame to frame and aged by the time gone by at the game's pace (`rate`: the effects' clock rate,
 * render/fx-director.ts fxRate: ×1 and ×2 as played, 0 while the game is frozen); new when the fight's stretch of the scene changes.
 */
export function arenaAmbient(set: string, stretch: string, now: number, rate = 1): InstanceAmbient {
  // (The view's width is in the key: the loops are spread over it and their frame is as wide.)
  const key = `${set}|${stretch}|${W}`;
  if (playing?.key !== key) {
    const seed = fnv1a(key);
    playing = { key, ambient: new InstanceAmbient(instanceAmbient(set, seed), seed), now };
  }
  playing.ambient.update(ambientDt(now, playing.now, rate));
  playing.now = now;
  return playing.ambient;
}
