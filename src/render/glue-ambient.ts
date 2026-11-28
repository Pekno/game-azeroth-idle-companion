import { glueInfo, type GlueMark } from '../assets/sheets.ts';
import { clearFrame, composite, createFrame, createFx } from './pixelfx/core/index.js';
import type { FxFrame, FxInstance, FxModule, FxOptions } from './pixelfx/api.ts';
import * as spiritWisp from './pixelfx/fx/arcane/spirit-wisp.js';
import * as voidGate from './pixelfx/fx/arcane/void-gate.js';
import * as bat from './pixelfx/fx/critters/bat.js';
import * as bird from './pixelfx/fx/critters/bird.js';
import * as brazier from './pixelfx/fx/fire/brazier.js';
import * as campfire from './pixelfx/fx/fire/campfire.js';
import * as candle from './pixelfx/fx/fire/candle.js';
import * as torch from './pixelfx/fx/fire/torch.js';
import * as toxicPuddle from './pixelfx/fx/nature/toxic-puddle.js';
import * as drip from './pixelfx/fx/water/drip.js';
import * as embers from './pixelfx/fx/weather/embers.js';
import * as fog from './pixelfx/fx/weather/fog.js';
import * as motes from './pixelfx/fx/weather/motes.js';
import * as snow from './pixelfx/fx/weather/snow.js';
import { fxRng } from './pixel.ts';
import { CENTER_X, GLUE_CROP_X, GLUE_PIC_W, H, W } from './stage.ts';

/*
 * The ambient loops of the login and the character select (2026-11-03): pixelfx loops laid over the client's baked glue
 * backdrops (assets/sheets/glues/<scene>.png), placed by the scene's marks (assets/sheets/glues.json). `glueAmbient` is the
 * pure description (what loops, where, in which colors, in front of or behind the hero); `GlueAmbient` plays it on a W×H
 * canvas. Cosmetic randomness only (`fxRng`, the loops' start phases); the sim's streams are never touched.
 */

/** The effect files the ambient loops play (here and render/instance-ambient.ts), by the name a spec gives (the vendored library's `fx/<name>.js`). */
export const AMBIENT_FX: Readonly<Record<string, FxModule>> = {
  'arcane/spirit-wisp': spiritWisp,
  'arcane/void-gate': voidGate,
  'critters/bat': bat,
  'critters/bird': bird,
  'fire/brazier': brazier,
  'fire/campfire': campfire,
  'fire/candle': candle,
  'fire/torch': torch,
  'nature/toxic-puddle': toxicPuddle,
  'water/drip': drip,
  'weather/embers': embers,
  'weather/fog': fog,
  'weather/motes': motes,
  'weather/snow': snow,
};

/** One loop of a scene: the effect (a key of `AMBIENT_FX`), its options (x, y: where its anchor sits on the canvas), and its layer. */
export interface AmbientSpec {
  fx: string;
  /** `back` is drawn before the hero, `front` after him (light, drifting things). */
  layer: 'back' | 'front';
  options: FxOptions & { x: number; y: number };
}

// Ramps, dark to bright (hex).
const SNOW = ['#1c2a44', '#2c4468', '#3c5f90', '#4f78aa', '#6a92c4', '#86aad6', '#a4c2e8', '#ffffff'];
const MOTE = ['#6a5418', '#b08a28', '#e8c44a', '#fff0a0', '#ffffff'];
const WISP = ['#0a2466', '#1250dc', '#1d86ff', '#35c0ff', '#82eaff', '#ffffff'];
const GHOST = ['#08141a', '#12303a', '#245866', '#4a8c98', '#98d0d4', '#e0ffff'];

const isPoint = (m: GlueMark | undefined): m is readonly [number, number] => !!m && typeof m[0] === 'number' && m.length === 2;
/** A mark's points, from the picture's pixels (what glues.json holds) to the canvas's: the scene draws the picture's middle. */
const onCanvas = ([x, y]: readonly [number, number]): readonly [number, number] => [x - GLUE_CROP_X, y];
const points = (m: GlueMark | undefined): ReadonlyArray<readonly [number, number]> =>
  (!m ? [] : typeof m[0] === 'number' ? (m.length === 2 ? [m as readonly [number, number]] : []) : (m as ReadonlyArray<readonly [number, number]>)).map(onCanvas);

/**
 * A weather loop covering the whole view (issues #84, #113): the library's weather effects fill a 320 px canvas of their own unless
 * their `w` option asks for another width, so one instance is laid on the view's middle as wide as the view (384 to 504 px), its
 * particles as many more as the width needs (the density per pixel is the effect's own). A loop that is no weather is returned as it is.
 */
export function widen(spec: AmbientSpec): AmbientSpec {
  if (!spec.fx.startsWith('weather/')) return spec;
  return { ...spec, options: { ...spec.options, x: W / 2, w: W } };
}

/**
 * The loops of a glue scene, from its marks (the picture's pixels). The weather loops fill a canvas of their own as wide as the view, 180 px tall, laid on its middle
 * (origin at its bottom middle, `widen`): their `y` is where that canvas ends. The hero stands at (W / 2, H - 16), 110 px tall: nothing dense is placed on him.
 */
export function glueAmbient(scene: string, marks: Readonly<Record<string, GlueMark>>): AmbientSpec[] {
  return glueSpecs(scene, marks).map(widen);
}

function glueSpecs(scene: string, marks: Readonly<Record<string, GlueMark>>): AmbientSpec[] {
  const at = (fx: string, layer: 'back' | 'front', x: number, y: number, o: FxOptions = {}): AmbientSpec => ({
    fx,
    layer,
    options: { ...o, x: Math.round(x), y: Math.round(y) },
  });
  switch (scene) {
    case 'mainmenu': {
      // The Dark Portal close up: a green void whirling in the arch, filling its opening to the stone (the mark is the opening's outline
      // in the picture, the effect takes it around its anchor, the outline's foot), and a fire in each brazier at the foot of the statues
      // (the brazier's own sparks and embers rise off it).
      const gate = points(marks.gate);
      if (gate.length < 3) throw new Error('glue ambient: the mainmenu has no gate outline');
      const xs = gate.map((q) => q[0]);
      const footX = Math.round((Math.min(...xs) + Math.max(...xs)) / 2);
      const footY = Math.max(...gate.map((q) => q[1]));
      return [
        at('arcane/void-gate', 'back', footX, footY, { shape: gate.map(([x, y]) => [x - footX, y - footY]), seed: 4 }),
        ...points(marks.braziers).map(([x, y], i) => at('fire/brazier', 'back', x, y, { seed: 8 + i * 5 })),
      ];
    }
    case 'ui_human':
      return [
        // Dust turning gold in the evening light, and a bluebird over the street.
        at('weather/motes', 'front', CENTER_X, H - 30, { palette: MOTE, count: 26, top: -150, bottom: -40, seed: 3 }),
        ...points(marks.trees).slice(0, 1).map(([x, y]) => at('critters/bird', 'back', x + 40, y - 70, { seed: 2 })),
      ];
    case 'ui_nightelf': {
      // A wisp (the effect's own blue ramp) adrift on the moonwell's left, in the clear of the hero, over the dark pines; motes of its blue in the air.
      const m = isPoint(marks.moonwell) ? onCanvas(marks.moonwell) : onCanvas([237, 128]);
      return [
        at('weather/motes', 'front', CENTER_X, H - 30, { palette: WISP, count: 30, top: -140, bottom: -25, seed: 2 }),
        at('arcane/spirit-wisp', 'back', m[0] - 48, m[1] + 3, { seed: 3 }),
      ];
    }
    case 'ui_dwarf':
      return [at('weather/snow', 'front', CENTER_X, H - 8, { palette: SNOW, haze: 0, drift: false, seed: 6 })];
    case 'ui_orc':
      return [at('weather/embers', 'front', CENTER_X, H - 2, { count: 90, height: H - 30, wind: 14, seed: 9 })];
    case 'ui_scourge':
      return [
        at('weather/fog', 'front', CENTER_X, H + 4, { density: 0.35, seed: 5 }),
        at('weather/motes', 'front', CENTER_X, H - 30, { palette: GHOST, count: 14, top: -140, bottom: -40, seed: 4 }),
        // (Over the dead tree left of the picture's middle: a point of the picture, 65 px from its centre.)
        at('critters/bat', 'back', ...onCanvas([GLUE_PIC_W / 2 - 65, 43]), { seed: 1 }),
      ];
    case 'ui_tauren':
      return [
        ...points(marks.fires).map(([x, y], i) => at('fire/campfire', 'back', x, y + 6, { height: 11, seed: 3 + i })),
        at('weather/motes', 'front', CENTER_X, H - 30, { palette: MOTE, count: 14, top: -120, bottom: -10, seed: 7 }),
      ];
    default:
      throw new Error(`no ambient loops for the glue scene ${scene}`);
  }
}

interface Live {
  fx: FxInstance;
  layer: 'back' | 'front';
}

/** Plays a glue scene's loops on the W×H canvas: `update(dt)` ages them, `draw(ctx, layer?)` composes them over the canvas's own pixels. */
export class GlueAmbient {
  readonly specs: readonly AmbientSpec[];
  private readonly lives: Live[];
  private readonly frame: FxFrame = createFrame(W, H);

  constructor(scene: string) {
    this.specs = glueAmbient(scene, glueInfo(scene).marks);
    this.lives = this.specs.map((s) => {
      const mod = AMBIENT_FX[s.fx];
      if (!mod) throw new Error(`glue ambient: no effect ${s.fx}`);
      const fx = createFx(mod, s.options);
      // A start phase of their own, so two loops of one scene don't beat together.
      fx.update(fxRng.next() * (mod.meta.duration || 1));
      return { fx, layer: s.layer };
    });
  }

  /** Ages every loop by `dtSeconds` of real time. */
  update(dtSeconds: number): void {
    for (const l of this.lives) l.fx.update(dtSeconds);
  }

  /**
   * Draws the loops of `layer` (both when omitted) over what the canvas holds: call it with `back` before the hero and `front`
   * after him, or once with no layer for all of them behind him. The canvas must be W×H with no transform.
   */
  draw(ctx: CanvasRenderingContext2D, layer?: 'back' | 'front'): void {
    const lives = this.lives.filter((l) => !layer || l.layer === layer);
    if (!lives.length) return;
    clearFrame(this.frame);
    for (const l of lives) l.fx.draw(this.frame, 'back');
    for (const l of lives) l.fx.draw(this.frame, 'front');
    const img = ctx.getImageData(0, 0, W, H);
    composite(this.frame, img.data, new Uint32Array(img.data.buffer));
    ctx.putImageData(img, 0, 0);
  }
}
