import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { initGlueInfo, type GlueMark } from '../../src/assets/sheets.ts';
import { AMBIENT_FX, GlueAmbient, glueAmbient } from '../../src/render/glue-ambient.ts';
import { GLUE_CROP_X, GLUE_PIC_W, H, W } from '../../src/render/stage.ts';

/*
 * The ambient loops of the login and the character select (render/glue-ambient.ts): every baked glue scene has some, they name
 * effects the vendored pixelfx has, they sit on the scene's canvas (their marks are in the baked picture's pixels, the canvas shows its middle), and the player draws them over a canvas's own pixels.
 */

const glues = JSON.parse(readFileSync('src/assets/sheets/glues.json', 'utf8')) as {
  races: Record<string, string>;
  scenes: Record<string, { w: number; h: number; marks: Record<string, GlueMark> }>;
};
const SCENES = Object.keys(glues.scenes);

describe('the glue scenes ambient loops', () => {
  it('are baked as wide as the widest view, and the canvas is its middle', () => {
    for (const scene of SCENES) expect([glues.scenes[scene].w, glues.scenes[scene].h], scene).toEqual([GLUE_PIC_W, H]);
    expect(GLUE_CROP_X * 2 + W).toBe(GLUE_PIC_W);
  });

  it('covers the main menu and every race scene', () => {
    expect(SCENES).toContain('mainmenu');
    for (const scene of Object.values(glues.races)) expect(SCENES, scene).toContain(scene);
  });

  it('gives every scene at least one loop, of an effect the vendored library has', () => {
    for (const scene of SCENES) {
      const specs = glueAmbient(scene, glues.scenes[scene].marks);
      expect(specs.length, scene).toBeGreaterThan(0);
      for (const s of specs) {
        expect(AMBIENT_FX[s.fx], `${scene}: ${s.fx}`).toBeTruthy();
        expect(existsSync(`src/render/pixelfx/fx/${s.fx}.js`), s.fx).toBe(true);
        expect(['back', 'front']).toContain(s.layer);
      }
    }
  });

  it('places every loop on the canvas, the picture’s middle (the marks are the picture’s pixels)', () => {
    for (const scene of SCENES) {
      for (const s of glueAmbient(scene, glues.scenes[scene].marks)) {
        expect(s.options.x, `${scene} ${s.fx} x`).toBeGreaterThanOrEqual(0);
        expect(s.options.x, `${scene} ${s.fx} x`).toBeLessThanOrEqual(W);
        expect(s.options.y, `${scene} ${s.fx} y`).toBeGreaterThanOrEqual(0);
        expect(s.options.y, `${scene} ${s.fx} y`).toBeLessThanOrEqual(H + 20);
      }
    }
  });

  it('lays each weather loop once, as wide as the view and on its middle (its `w` option)', () => {
    for (const scene of SCENES) {
      const weather = glueAmbient(scene, glues.scenes[scene].marks).filter((s) => s.fx.startsWith('weather/'));
      expect(new Set(weather.map((s) => s.fx)).size, scene).toBe(weather.length);
      for (const s of weather) expect([s.options.x, s.options.w], `${scene} ${s.fx}`).toEqual([W / 2, W]);
    }
  });

  it('puts the void in the arch, fitted to the outline of the opening, and a brazier fire on each of the two braziers on the main menu, and a fire on each of the tauren fires', () => {
    const menu = glueAmbient('mainmenu', glues.scenes.mainmenu.marks);
    const gate = menu.filter((s) => s.fx === 'arcane/void-gate');
    expect(gate).toHaveLength(1);
    const { x, y, shape } = gate[0].options as { x: number; y: number; shape: number[][] };
    const mark = (m: GlueMark | undefined) => (m as unknown as number[][]).map(([mx, my]) => [mx - GLUE_CROP_X, my]);
    expect(shape.map(([sx, sy]) => [sx + x, sy + y])).toEqual(mark(glues.scenes.mainmenu.marks.gate));
    const braziers = menu.filter((s) => s.fx === 'fire/brazier');
    expect(braziers).toHaveLength(2);
    expect(braziers.map((s) => [s.options.x, s.options.y])).toEqual(mark(glues.scenes.mainmenu.marks.braziers));
    const fires = glueAmbient('ui_tauren', glues.scenes.ui_tauren.marks).filter((s) => s.fx === 'fire/campfire');
    expect(fires).toHaveLength(2);
  });

  it('has the night elf wisp be the faceless spirit wisp, adrift on the hero\'s left and in the clear of him', () => {
    const wisps = glueAmbient('ui_nightelf', glues.scenes.ui_nightelf.marks).filter((s) => s.fx === 'arcane/spirit-wisp');
    expect(wisps).toHaveLength(1);
    // The hero stands at the canvas's middle, about 46 px wide; the wisp wanders ≈ 18 px from its anchor and its body is ≈ 24 px across.
    expect(wisps[0].options.x + 18 + 12).toBeLessThanOrEqual(W / 2 - 23);
    expect(existsSync('src/render/pixelfx/fx/critters/wisp.js')).toBe(false);
  });

  it('is a pure description: the same marks give the same loops', () => {
    for (const scene of SCENES) {
      const a = glueAmbient(scene, glues.scenes[scene].marks);
      expect(glueAmbient(scene, glues.scenes[scene].marks)).toEqual(a);
    }
  });

  it('throws on a scene it has no loops for, and on a main menu without the outline of the gate', () => {
    expect(() => glueAmbient('ui_gnome', {})).toThrow();
    expect(() => glueAmbient('mainmenu', {})).toThrow(/gate/);
  });

  it('plays: updates the loops and composes them over the canvas pixels, layer by layer', () => {
    initGlueInfo(glues);
    for (const scene of SCENES) {
      const amb = new GlueAmbient(scene);
      const data = new Uint8ClampedArray(W * H * 4).fill(40);
      const ctx = {
        getImageData: () => ({ data }),
        putImageData: () => {},
      } as unknown as CanvasRenderingContext2D;
      for (let i = 0; i < 60; i++) amb.update(1 / 30);
      amb.draw(ctx, 'back');
      amb.draw(ctx, 'front');
      amb.draw(ctx);
      expect(data.some((v) => v !== 40), scene).toBe(true);
    }
  });
});
