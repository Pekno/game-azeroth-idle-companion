import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nativeFactor, NATIVE_KEY } from '../../src/assets/native-index.ts';
import { atlasOf, packShelves } from '../../tools/lib/native-pack.ts';
import { geometry, nativeScale, nativeTwin, pixelize, type Rgba } from '../../tools/lib/pixelize.ts';
import type { Client, ClientAtlas } from '../../src/assets/client.ts';
import { CLIENT as RAW } from './helpers/content.ts';
import { pictureSize } from '../../src/assets/types.ts';
import { DRAWN } from '../../src/assets/drawn.ts';

const CLIENT = RAW as Client;

/* The UI at the client's resolution: the twin's geometry, the one-page atlas, and the asset layer's `scale`. */

function image(w: number, h: number, color: (x: number, y: number) => [number, number, number, number?]): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a = 255] = color(x, y);
      data.set([r, g, b, a], (y * w + x) * 4);
    }
  }
  return { width: w, height: h, data };
}

const px = (img: Rgba, x: number, y: number): number[] => Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

describe('the native twin', () => {
  it('is a whole multiple of the bitmap, N = the source texels per bitmap pixel', () => {
    const big = image(64, 64, (x, y) => [x * 4, y * 4, 90]);
    for (const o of [{ size: 16, height: 0, crop: 0.08 }, { size: 12, height: 0, crop: 0.08 }, { size: 20, height: 0, crop: 0 }, { size: 8, height: 14, crop: 0 }]) {
      const g = geometry(big, o);
      const bitmap = pixelize(big, { ...o, colors: 8 }).bitmap;
      // The bitmap is the geometry's size: one function says it for both.
      expect([bitmap[0].length, bitmap.length]).toEqual([g.w, g.h]);
      const n = nativeScale(g);
      const t = nativeTwin(big, { ...o, brightness: 1 });
      expect([t.width, t.height]).toEqual([n * g.w, n * g.h]);
      expect(t.data.length).toBe(t.width * t.height * 4);
    }
    // 64 px at 16: with the 0.08 crop 53.76 texels a 16-px bitmap is N = 3; uncropped, 4.
    expect(nativeScale(geometry(big, { size: 16, height: 0, crop: 0.08 }))).toBe(3);
    expect(nativeScale(geometry(big, { size: 16, height: 0, crop: 0 }))).toBe(4);
    // A source smaller than its bitmap is not upscaled below 1.
    expect(nativeScale(geometry(image(10, 10, () => [0, 0, 0]), { size: 16, height: 0, crop: 0 }))).toBe(1);
  });

  it('samples the same region as pixelize: the crop and the stretch to a height', () => {
    // A red frame around a green middle: the crop drops the frame in both looks.
    const framed = image(40, 40, (x, y) => (x < 4 || y < 4 || x >= 36 || y >= 36 ? [255, 0, 0] : [0, 255, 0]));
    const o = { size: 8, height: 0, crop: 0.1 };
    const t = nativeTwin(framed, { ...o, brightness: 1 });
    for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width; x++) expect(px(t, x, y).slice(0, 3), `${x},${y}`).toEqual([0, 255, 0]);
    const bm = pixelize(framed, { ...o, colors: 4 });
    expect(Object.values(bm.palette)).toEqual(['#00ff00']);
    // Stretched: a 2-row picture (top red, bottom blue) to 6 rows keeps 3 + 3.
    const two = image(6, 2, (_x, y) => (y === 0 ? [255, 0, 0] : [0, 0, 255]));
    const s = nativeTwin(two, { size: 6, height: 6, crop: 0, brightness: 1 });
    expect([s.width, s.height]).toEqual([6, 6]);
    expect(px(s, 0, 2).slice(0, 3)).toEqual([255, 0, 0]);
    expect(px(s, 0, 3).slice(0, 3)).toEqual([0, 0, 255]);
  });

  it('keeps the source colors and alpha, a brightness under 1 and not the pixel look’s boost', () => {
    const src = image(6, 6, (x) => [100, 150, 200, x < 3 ? 255 : 0]);
    const plain = nativeTwin(src, { size: 6, height: 0, crop: 0, brightness: 1 });
    expect(px(plain, 0, 0)).toEqual([100, 150, 200, 255]);
    expect(px(plain, 5, 0)[3]).toBe(0);
    expect(px(nativeTwin(src, { size: 6, height: 0, crop: 0, brightness: 2 }), 0, 0)).toEqual([100, 150, 200, 255]);
    expect(px(nativeTwin(src, { size: 6, height: 0, crop: 0, brightness: 0.5 }), 0, 0)).toEqual([50, 75, 100, 255]);
  });
});

describe('the atlas', () => {
  it('packs every item in a page of at most 4096 without overlap, and opens a page when one is full', () => {
    const items = Array.from({ length: 900 }, (_, i) => ({ key: `k${i}`, width: 48 + (i % 3) * 6, height: 48 + (i % 5) * 4 }));
    items.push({ key: 'wide', width: 4096, height: 4000 });
    const { pages, rects } = packShelves(items);
    expect(pages.length).toBeGreaterThan(1);
    expect(Object.keys(rects)).toHaveLength(items.length);
    for (const p of pages) expect(Math.max(p.width, p.height)).toBeLessThanOrEqual(4096);
    const all = Object.entries(rects);
    for (const [k, [pg, x, y, w, h]] of all) {
      const it = items.find((i) => i.key === k)!;
      expect([w, h]).toEqual([it.width, it.height]);
      expect(x + w).toBeLessThanOrEqual(pages[pg].width);
      expect(y + h).toBeLessThanOrEqual(pages[pg].height);
    }
    for (let i = 0; i < all.length; i += 7) {
      for (let j = i + 1; j < all.length; j += 11) {
        const [, a] = [all[i][0], all[i][1]];
        const [, b] = [all[j][0], all[j][1]];
        if (a[0] !== b[0]) continue;
        const apart = a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1] || a[2] + a[4] <= b[2] || b[2] + b[4] <= a[2];
        expect(apart, `${all[i][0]} / ${all[j][0]}`).toBe(true);
      }
    }
    expect(() => packShelves([{ key: 'huge', width: 5000, height: 10 }])).toThrow(/more than/);
  });

  it('is one page: atlasOf gives rects inside it, and throws when the twins need a second', () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ key: `k${i}`, width: 48 + (i % 3) * 6, height: 48 + (i % 5) * 4 }));
    const atlas = atlasOf(items);
    expect(Object.keys(atlas.rects)).toHaveLength(40);
    expect(Math.max(atlas.width, atlas.height)).toBeLessThanOrEqual(4096);
    for (const [k, [x, y, w, h]] of Object.entries(atlas.rects)) {
      const it = items.find((i) => i.key === k)!;
      expect([w, h]).toEqual([it.width, it.height]);
      expect(x + w).toBeLessThanOrEqual(atlas.width);
      expect(y + h).toBeLessThanOrEqual(atlas.height);
    }
    expect(() => atlasOf([{ key: 'a', width: 4096, height: 3000 }, { key: 'b', width: 4096, height: 3000 }])).toThrow(/one page/);
    // The keys of each kind of picture, and the whole factor.
    expect([NATIVE_KEY.art('a'), NATIVE_KEY.item('i'), NATIVE_KEY.spell('s'), NATIVE_KEY.ui('u'), NATIVE_KEY.class('c'), NATIVE_KEY.race('r', 'f'), NATIVE_KEY.crest('h'), NATIVE_KEY.faction('f')]).toEqual([
      'art:a', 'item:i', 'spell:s', 'ui:u', 'class:c', 'race:r:f', 'crest:h', 'faction:f',
    ]);
    expect(nativeFactor(48, 96, 16, 32)).toBe(3);
    expect(nativeFactor(50, 96, 16, 32)).toBeNull();
    expect(nativeFactor(48, 90, 16, 32)).toBeNull();
  });
});

/* ---- the asset layer, on a stand-in DOM: a canvas that records its size in its data URL ---- */

function fakeCanvas() {
  const c = {
    width: 0,
    height: 0,
    getContext: () => ({
      fillRect() {},
      drawImage() {},
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      imageSmoothingEnabled: true,
      fillStyle: '',
    }),
    toDataURL: () => `data:${c.width}x${c.height}`,
  };
  return c;
}

const props = new Map<string, string>();
function stubDom(atlas: ClientAtlas | undefined) {
  props.clear();
  vi.stubGlobal('document', { createElement: fakeCanvas, getElementById: () => ({ style: { setProperty: (k: string, v: string) => props.set(k, v) } }) });
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      naturalWidth = atlas?.width ?? 0;
      naturalHeight = atlas?.height ?? 0;
      decode = async () => {};
    },
  );
}

const dims = (id: string) => pictureSize(CLIENT.art[id]);

/** An atlas with a 3× twin of each id, the way the tool writes them. */
function atlasOfIds(ids: string[], n = 3): ClientAtlas {
  let y = 0;
  const rects: ClientAtlas['rects'] = {};
  for (const id of ids) {
    const [w, h] = dims(id);
    rects[NATIVE_KEY.art(id)] = [0, y, w * n, h * n];
    y += h * n;
  }
  return { width: 2000, height: Math.max(y, 1), rects };
}

/** An atlas with an n× twin of each `ui` picture, under NATIVE_KEY.ui. */
function uiAtlasOf(ids: string[], n = 3): ClientAtlas {
  let y = 0;
  const rects: ClientAtlas['rects'] = {};
  for (const id of ids) {
    const [w, h] = pictureSize(CLIENT.ui[id]);
    rects[NATIVE_KEY.ui(id)] = [0, y, w * n, h * n];
    y += h * n;
  }
  return { width: 2000, height: Math.max(y, 1), rects };
}

describe('the asset layer', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  async function boot(atlas: ClientAtlas | undefined, url: string | undefined = 'ui-atlas.png') {
    stubDom(atlas);
    const native = await import('../../src/assets/native.ts');
    const assets = await import('../../src/assets/index.ts');
    // The client is the committed one, atlas and all; the page the game decodes is the stand-in's.
    assets.initAssets(CLIENT);
    await native.loadAtlas(atlas, url);
    return { native, assets };
  }

  it('serves a twin with scale N and the same width, height and areas, and slices the skin by N', async () => {
    // The skin reads every frame it slices: the stand-in holds a twin of each sized picture.
    const ids = Object.keys(CLIENT.art).filter((id) => !('bitmap' in CLIENT.art[id]));
    const { assets } = await boot(atlasOfIds(ids));
    const [w, h] = dims('tooltipBorder');
    const a = assets.art('tooltipBorder');
    expect([a.scale, a.width, a.height]).toEqual([3, w, h]);
    expect(a.url).toBe(`data:${w * 3}x${h * 3}`);
    expect(a.areas).toEqual(CLIENT.art.tooltipBorder.areas);
    // The skin multiplies a slice by the picture's scale: a third of the border, 3×.
    const { initSkin } = await import('../../src/ui/skin.ts');
    initSkin();
    expect(props.get('--tip-sl')).toBe(String((w / 3) * 3));
    expect(props.get('--tip-w')).toBe(`${(w / 3) * 3}px`);
    expect(props.get('--pb-sl')).toBe('12');
    expect(props.get('--pb-cap')).toBe('12px');
    // A sized picture's canvas is its twin (the scenes ask only for the pictures that keep their bitmaps).
    expect(assets.artCanvas('tooltipBorder').width).toBe(w * 3);
  });

  it('bakes a drawn glyph up by a whole factor', async () => {
    const { assets } = await boot(atlasOfIds(['tooltipBorder']));
    const id = Object.keys(DRAWN.ui.bitmaps).find((k) => !CLIENT.ui[k] && k !== 'tankOff')!;
    const bm = DRAWN.ui.bitmaps[id];
    const k = Math.max(1, Math.min(6, Math.floor(192 / Math.max(bm[0].length, bm.length))));
    expect(k).toBeGreaterThan(1);
    expect(assets.uiIcon(id)).toBe(`data:${bm[0].length * k}x${bm.length * k}`);
  });

  it("draws the dungeon map's skulls from their twins, the dimmed one greyed", async () => {
    const { assets } = await boot(uiAtlasOf(['mapSkull', 'mapSkullRed']));
    for (const id of ['mapSkull', 'mapSkullRed']) {
      const [w, h] = pictureSize(CLIENT.ui[id]);
      const t = assets.uiTwinCanvas(id);
      expect([t.width, t.height]).toEqual([w * 3, h * 3]);
    }
    const [w, h] = pictureSize(CLIENT.ui.mapSkull);
    const off = assets.uiTwinCanvas('mapSkullOff');
    expect([off.width, off.height]).toEqual([w * 3, h * 3]);
    const glyph = Object.keys(DRAWN.ui.bitmaps).find((k) => !CLIENT.ui[k] && k !== 'tankOff')!;
    expect(() => assets.uiTwinCanvas(glyph)).toThrow(/No twin for "ui:/);
    // The bitmap path is unchanged: the size the map scales from.
    expect(assets.uiCanvas('mapSkull').width).toBe(w);
    expect(assets.uiIconSide('mapSkull')).toBe(w);
  });

  it('rejects an atlas with no page, and a page of another size', async () => {
    stubDom(atlasOfIds(['tooltipBorder']));
    const native = await import('../../src/assets/native.ts');
    await expect(native.loadAtlas(atlasOfIds(['tooltipBorder']), undefined)).rejects.toThrow(/ui-atlas\.png.*client:pixelize/);
    const a = atlasOfIds(['tooltipBorder']);
    await expect(native.loadAtlas({ ...a, width: a.width + 1 }, 'ui-atlas.png')).rejects.toThrow(/ui-atlas\.png.*client:pixelize/);
    await expect(native.loadAtlas(undefined, undefined)).rejects.toThrow(/client:pixelize/);
  });

  it('throws naming the key for a sized picture with no rect', async () => {
    const sized = { ...CLIENT.art.panelButton, size: pictureSize(CLIENT.art.panelButton) } as Record<string, unknown>;
    delete sized.bitmap;
    delete sized.palette;
    // client.json's check passes (the rect is there); the page the loader gets lacks it, as a stale page would.
    const atlas = atlasOfIds(['tooltipBorder', 'panelButton']);
    const stale = atlasOfIds(['tooltipBorder']);
    stubDom(atlas);
    const native = await import('../../src/assets/native.ts');
    const assets = await import('../../src/assets/index.ts');
    assets.initAssets({ ...CLIENT, art: { ...CLIENT.art, panelButton: sized } });
    await native.loadAtlas({ ...stale, width: atlas.width, height: atlas.height }, 'ui-atlas.png');
    expect(() => assets.art('panelButton')).toThrow(/art:panelButton/);
  });

  it('keeps the bitmap’s width for a picture a scene draws', async () => {
    const { assets } = await boot(atlasOfIds(['tooltipBorder']));
    expect(assets.artCanvas('zoneMap:10').width).toBe(pictureSize(CLIENT.art['zoneMap:10'])[0]);
  });
});
