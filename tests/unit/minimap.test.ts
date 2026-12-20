import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import { gatherPoint, nearNodes, nodePoints } from '../../src/sim/zone/spawns.ts';
import { arrowWidth, heading, minimapArrowState, MINIMAP_PX, minimapDensity, zoneWindow } from '../../src/render/minimap.ts';

describe('minimap density', () => {
  it('reads k from the picture, 3 without one', () => {
    expect(minimapDensity(900, 300)).toBe(3);
    expect(minimapDensity(null, 300)).toBe(3);
  });
  it('makes the canvas MINIMAP_PX for the zone maps', () => {
    expect(56 * minimapDensity(900, 300)).toBe(MINIMAP_PX);
  });
  it('scrolls the zone window by fractions of a picture pixel', () => {
    const [sx, sy, side] = zoneWindow(100.4, 50.7, 3);
    expect(Number.isInteger(sx)).toBe(false);
    expect(Number.isInteger(sy)).toBe(false);
    expect(side).toBe(168);
  });
});

describe('minimap arrow heading', () => {
  it('points up, right, and holds when still', () => {
    expect(heading(0, -1, 0)).toBe(0);
    expect(heading(1, 0, 0)).toBeCloseTo(Math.PI / 2);
    expect(heading(0, 0, 1.2)).toBe(1.2);
  });
});

describe('minimap arrow size', () => {
  it('scales the client texture to our smaller minimap', () => {
    expect(arrowWidth(17, 3)).toBeCloseTo(6.8 * 3);
    expect(arrowWidth(17, 3)).toBeLessThan(0.2 * 56 * 3);
  });
});

describe('minimap arrow state (issue #411)', () => {
  it('starts hidden, upright and not ghost: the screen draws the arrow only once a frame turned it on', () => {
    expect(minimapArrowState()).toEqual({ on: false, facing: 0, ghost: false });
  });
});

describe('minimap arrow follows the frame (issue #411)', () => {
  it('drawMinimap clears the arrow when a frame has no hero to show, and the overlay hides', async () => {
    const { drawMinimap } = await import('../../src/render/minimap.ts');
    const { syncMinimapArrow } = await import('../../src/ui/hud.ts');
    const { game } = await import('./helpers/content.ts');
    const { initZoneMaps } = await import('../../src/assets/zone-maps.ts');
    const { initAssets } = await import('../../src/assets/index.ts');
    const { CLIENT } = await import('./helpers/content.ts');
    initAssets(CLIENT);
    const g = game(1);
    class FakeImage {
      naturalWidth = 0; // not loaded yet: the first frames of a zone stay empty
      naturalHeight = 0;
      complete = false;
      src = '';
    }
    (globalThis as { Image?: unknown }).Image = FakeImage;
    initZoneMaps({ [`${g.zoneDef().map!.replace('zoneMap:', '')}.png`]: 'maps/z.png' });
    Object.assign(minimapArrowState() as object, { on: true });
    const el = { hidden: false, style: { transform: '' }, classList: { toggle() {} } };
    const fakeCanvas = () => ({ width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {}, drawImage() {} }), toDataURL: () => 'data:' });
    (globalThis as { document?: unknown }).document = { getElementById: () => el, createElement: fakeCanvas };
    try {
      const ctx = { canvas: { width: 168, height: 168, classList: { add() {} } }, clearRect() {}, fillRect() {}, drawImage() {} };
      drawMinimap(ctx as never, g, null); // the picture is not loaded: nothing is drawn, no arrow
      expect(minimapArrowState().on).toBe(false);
      syncMinimapArrow();
      expect(el.hidden).toBe(true);
    } finally {
      delete (globalThis as { document?: unknown }).document;
      delete (globalThis as { Image?: unknown }).Image;
    }
  });

  it('the overlay is shown, turned by CSS and tinted from the state', async () => {
    const { syncMinimapArrow } = await import('../../src/ui/hud.ts');
    const st = minimapArrowState() as { on: boolean; facing: number; ghost: boolean };
    const tog: [string, boolean][] = [];
    const el = { hidden: true, style: { transform: '' }, classList: { toggle: (c: string, f: boolean) => tog.push([c, f]) } };
    (globalThis as { document?: unknown }).document = { getElementById: () => el };
    Object.assign(st, { on: true, facing: 1.5, ghost: true });
    try {
      syncMinimapArrow();
      expect(el.hidden).toBe(false);
      expect(el.style.transform).toBe('translate(-50%,-50%) rotate(1.5rad)');
      expect(tog).toEqual([['ghost', true]]);
    } finally {
      Object.assign(st, { on: false, facing: 0, ghost: false });
      delete (globalThis as { document?: unknown }).document;
    }
  });
});

describe('world map hero pin (issue #411)', () => {
  it('sits on the middle of the zone, sized in the picture pixels of the displayed canvas', async () => {
    const { heroPin } = await import('../../src/render/world-map.ts');
    const m = { rows: ['....', '.aa.', '.aa.', '....'], legend: { a: 'z' } } as never;
    // Zone cells 1..2 both ways: centre (1.5+.5)=2 of 4 cells; the canvas shown at 80 px → 20 px a cell.
    const p = heroPin(m, 'z', { w: 80, h: 80 }, { w: 4, h: 2 })!;
    expect(p).toEqual({ left: 40 - 40, top: 40 - 20, w: 80, h: 40 });
    expect(heroPin(m, 'nope', { w: 80, h: 80 }, { w: 4, h: 2 })).toBeNull();
  });
});

describe('the minimap\'s nodes (#499)', () => {
  function herbGame() {
    for (const z of ['zone:12', 'zone:14', 'zone:17', 'zone:40', 'zone:44']) {
      const g = game(5, { zone: z, level: 30 });
      if (nodePoints(g.zoneDef()).some((p) => p.node.prof === 'herbalism' && p.pool < 0)) return g;
    }
    throw new Error('no zone with herb points');
  }

  it('gives a herbalist his herb points and a hero without the profession none', () => {
    const g = herbGame();
    expect(nearNodes(g)).toEqual([]);
    g.player.professions.herbalism = { skill: 300, max: 300 };
    const near = nearNodes(g);
    expect(near.length).toBeGreaterThan(0);
    expect(near.every((n) => n.prof === 'herbalism')).toBe(true);
    // No ore for a herbalist.
    expect(near.some((n) => n.p.node.prof === 'mining')).toBe(false);
  });

  it('leaves a down point out until its respawn', () => {
    const g = herbGame();
    g.player.professions.herbalism = { skill: 300, max: 300 };
    const p = nearNodes(g).find((n) => n.p.pool < 0)!.p;
    gatherPoint(g, g.player.zone, p.i);
    expect(nearNodes(g).map((n) => n.p.i)).not.toContain(p.i);
    g.time += (p.respawnMax + 1) * 1000;
    expect(nearNodes(g).map((n) => n.p.i)).toContain(p.i);
  });
});
