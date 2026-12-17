import type { SpellDef } from '../content/types.ts';
import type { Gender, Item, SlotKey } from '../sim/types.ts';
import { assertClient, buildAssets, FONTS, itemIconName } from './client.ts';
import { DEFAULT_SCENE, DRAWN } from './drawn.ts';
import { nativeCanvas, nativeSize } from './native.ts';
import { nativeFactor, NATIVE_KEY } from './native-index.ts';
import { hasPixels, pictureSize, REST_ICON, type Assets, type Bitmap, type DungeonTheme, type HeroLook, type ClientPicture, type Palette, type PixelIcon, type Rect, type ZoneScene, type Liquid, type LiquidKind, type ZoneWater } from './types.ts';

/*
 * Serves the game's pictures by id: the drawn art (drawn.ts) and the client's pictures (client.ts), put together once
 * at boot by initAssets. Bitmaps are baked to data URLs (or painted on canvases) once. An id the game doesn't have is
 * an error: client.json is checked at boot for everything the game asks of it, and the unit tests check the rest.
 *
 * The UI's pictures (everything but the canvases the scenes draw on, scene-pictures.ts) are cut from the client's own textures at
 * source resolution: each has a "twin" in the atlas (native.ts), a whole multiple N of its bitmap's size (the picture's `scale`).
 * A picture served from its bitmap (the drawn glyphs, and every picture while client.json has no atlas) is baked up by a whole
 * factor so it still reads as crisp blocks.
 */

let current: Assets | null = null;
const cache = new Map<string, string>();
const canvases = new Map<string, HTMLCanvasElement>();

/**
 * The client's pictures (src/assets/client.json, fetched at boot by main.ts and the workshop) with the drawn art.
 * Throws, with every problem found, when they don't parse or lack what the game needs. A second call replaces them.
 */
export function initAssets(client: unknown): void {
  current = buildAssets(DRAWN, assertClient(client));
  cache.clear();
  canvases.clear();
}

/**
 * Registers the client's fonts (client.json's `fonts`, initAssets first) under the families main.css names (client.ts
 * FONTS), and waits until they are ready, so the first screen is written in them. Called once at boot.
 */
export async function loadFonts(): Promise<void> {
  const files = assets().fonts;
  await Promise.all(
    Object.entries(FONTS).map(async ([id, family]) => {
      const face = new FontFace(family, Uint8Array.from(atob(files[id]), (c) => c.charCodeAt(0)));
      document.fonts.add(await face.load());
    }),
  );
}

/** Every picture of the game (initAssets first). */
export function assets(): Assets {
  if (!current) throw new Error('The client’s pictures are not loaded yet (initAssets)');
  return current;
}

/** How many pixels a bitmap pixel served from its bitmap becomes (a whole factor, 6 for a glyph: it divides by 2 and 3 alike). */
function up(w: number, h: number): number {
  return Math.max(1, Math.min(6, Math.floor(192 / Math.max(w, h))));
}

/** A picture's pixels, or a throw: a picture without a bitmap is served from the atlas only. */
function pixels(p: ClientPicture, key: string): PixelIcon {
  if (!hasPixels(p)) throw new Error(`No pixels for "${key}": run npm run client:pixelize`);
  return p;
}

function bake(bm: Bitmap, pal: Palette): string {
  const k = up(bm[0].length, bm.length);
  const c = document.createElement('canvas');
  c.width = bm[0].length * k;
  c.height = bm.length * k;
  const x = c.getContext('2d')!;
  bm.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const col = pal[row[i]];
      if (row[i] !== '.' && col) {
        x.fillStyle = col;
        x.fillRect(i * k, j * k, k, k);
      }
    }
  });
  return c.toDataURL();
}

/** The twin of a picture as a canvas, with its whole factor N over the bitmap; null without a twin, a throw when its size is not a whole multiple. */
function twinOf(key: string, size: readonly [number, number]): { c: HTMLCanvasElement; n: number } | null {
  const c = nativeCanvas(key);
  if (!c) return null;
  const n = nativeFactor(c.width, c.height, size[0], size[1]);
  if (n === null) throw new Error(`${key}: the twin is ${c.width}×${c.height}, not a whole multiple of the ${size[0]}×${size[1]} bitmap: run npm run client:pixelize`);
  return { c, n };
}

/** A picture's data URL from its twin, else null (the caller bakes the bitmap). */
const twinUrl = (key: string, p: ClientPicture): string | null => twinOf(key, pictureSize(p))?.c.toDataURL() ?? null;

/** The factor between the served image and the bitmap: the twin's N, else the bake's. */
function scaleOf(key: string, p: ClientPicture): number {
  const [w, h] = pictureSize(p);
  const z = nativeSize(key);
  return (z && nativeFactor(z[0], z[1], w, h)) || up(w, h);
}

/** A canvas in slate greys of the same lightness (the native twin of `greyed`): the dimmed variant of a picture. */
function greyCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const lo = [0x1e, 0x23, 0x33];
  const hi = [0x8a, 0x93, 0xa8];
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const x = c.getContext('2d')!;
  x.drawImage(src, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const t = (0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2]) / 255;
    for (let k = 0; k < 3; k++) d.data[i + k] = Math.round(lo[k] + (hi[k] - lo[k]) * t);
  }
  x.putImageData(d, 0, 0);
  return c;
}

/** A canvas with every color multiplied by [r, g, b] (0-255): the native twin of a tinted picture. */
function tintCanvas(src: HTMLCanvasElement, k: readonly number[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const x = c.getContext('2d')!;
  x.drawImage(src, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) for (let ch = 0; ch < 3; ch++) d.data[i + ch] = Math.round((d.data[i + ch] * k[ch]) / 255);
  x.putImageData(d, 0, 0);
  return c;
}

/** A canvas as a data URL, its pixels made `k` times bigger (nearest neighbour). */
function scaledUrl(src: HTMLCanvasElement, k: number): string {
  if (k === 1) return src.toDataURL();
  const c = document.createElement('canvas');
  c.width = src.width * k;
  c.height = src.height * k;
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  x.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL();
}

/** A bitmap with a #rrggbb palette painted in one go (the big pictures: maps, banner). */
function paint(bm: Bitmap, pal: Palette): HTMLCanvasElement {
  const w = bm[0].length;
  const h = bm.length;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  const img = x.createImageData(w, h);
  const rgb = new Map(Object.entries(pal).map(([k, v]) => [k, parseInt(v.slice(1), 16)]));
  bm.forEach((row, j) => {
    for (let i = 0; i < w; i++) {
      const n = rgb.get(row[i]);
      if (row[i] === '.' || n === undefined) continue;
      img.data.set([n >> 16, (n >> 8) & 255, n & 255, 255], (j * w + i) * 4);
    }
  });
  x.putImageData(img, 0, 0);
  return c;
}

function cached(key: string, make: () => string): string {
  let v = cache.get(key);
  if (!v) cache.set(key, (v = make()));
  return v;
}

/** A palette in slate greys of the same lightness: the dimmed variant of a picture. */
function greyed(pal: Palette): Palette {
  const lo = [0x1e, 0x23, 0x33];
  const hi = [0x8a, 0x93, 0xa8];
  return Object.fromEntries(
    Object.entries(pal).map(([k, v]) => {
      const n = parseInt(v.slice(1), 16);
      const t = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
      return [k, `#${lo.map((a, i) => Math.round(a + (hi[i] - a) * t).toString(16).padStart(2, '0')).join('')}`];
    }),
  );
}

/** A UI icon's picture: the client's, else a dimmed variant (its base, greyed). */
function uiPicture(id: string): ClientPicture {
  const a = assets();
  const own = a.uiOverrides[id];
  if (own) return own;
  const base = a.uiOff[id];
  const b = base ? a.uiOverrides[base] : undefined;
  if (b) return hasPixels(b) ? { bitmap: b.bitmap, palette: greyed(b.palette) } : b;
  throw new Error(`Unknown UI icon "${id}"`);
}

/** A UI icon by id ("tank", "coin", "tankOff"…) as a data URL. */
export function uiIcon(id: string): string {
  return cached(`ui:${id}`, () => {
    const t = nativeUi(id);
    if (t) return t.toDataURL();
    const { bitmap, palette } = pixels(uiPicture(id), `ui:${id}`);
    return bake(bitmap, palette);
  });
}

/** A UI icon's twin: the client's own, or the greyed twin of its base's; null when there is no twin. */
function nativeUi(id: string): HTMLCanvasElement | null {
  const a = assets();
  const own = a.uiOverrides[id];
  if (own) return twinOf(NATIVE_KEY.ui(id), pictureSize(own))?.c ?? null;
  const base = a.uiOff[id];
  const b = base ? a.uiOverrides[base] : undefined;
  const t = b && twinOf(NATIVE_KEY.ui(base), pictureSize(b));
  return t ? greyCanvas(t.c) : null;
}

/** A UI icon as a canvas, to draw on the scene's canvases (a picture without pixels comes from the atlas: the workshop's Assets tab). */
export function uiCanvas(id: string): HTMLCanvasElement {
  const key = `ui:${id}`;
  let c = canvases.get(key);
  if (!c) {
    const p = uiPicture(id);
    if (hasPixels(p)) c = paint(p.bitmap, p.palette);
    else {
      c = nativeUi(id) ?? undefined;
      if (!c) throw new Error(`No twin for "${key}": run npm run client:pixelize`);
    }
    canvases.set(key, c);
  }
  return c;
}

/** A UI icon's native twin as a canvas: the client's picture at its own resolution, for a canvas that draws it smoothed (the dungeon map's skulls). */
export function uiTwinCanvas(id: string): HTMLCanvasElement {
  const key = `twin:ui:${id}`;
  let c = canvases.get(key);
  if (!c) {
    c = nativeUi(id) ?? undefined;
    if (!c) throw new Error(`No twin for "ui:${id}": run npm run client:pixelize`);
    canvases.set(key, c);
  }
  return c;
}

/** A UI icon's side, in pixels. */
export const uiIconSide = (id: string): number => pictureSize(uiPicture(id))[0];

/** A UI icon's height, in pixels (the PvP emblems are not square: the Alliance's is 16×24). */
export const uiIconHeight = (id: string): number => pictureSize(uiPicture(id))[1];

/** A spell's icon, by the client's icon name (client.json has one for every class spell of the world). */
export function spellIcon(spell: Pick<SpellDef, 'icon'>): string {
  const name = spell.icon;
  const ic = name ? assets().spellIcons[name] : undefined;
  if (!name || !ic) throw new Error(`No icon for the spell icon "${String(name)}"`);
  return cached(`spell:${name}`, () => twinUrl(NATIVE_KEY.spell(name), ic) ?? bake(ic.bitmap, ic.palette));
}

/** A spell's icon as a canvas (12×12), to draw on the scene's canvases; a missing one throws like `spellIcon`. */
export function spellIconCanvas(spell: Pick<SpellDef, 'icon'>): HTMLCanvasElement {
  const name = spell.icon;
  const ic = name ? assets().spellIcons[name] : undefined;
  if (!name || !ic) throw new Error(`No icon for the spell icon "${String(name)}"`);
  const key = `spell:${name}`;
  let c = canvases.get(key);
  if (!c) canvases.set(key, (c = paint(ic.bitmap, ic.palette)));
  return c;
}

/** The rest spell's icon (« Manger et boire »). */
export const restIcon = (): string => spellIcon({ icon: REST_ICON });

/** An item's icon picture: a world item's own, else one of its kind's pool (client.ts itemIconName). */
function itemPicture(it: Pick<Item, 'id' | 'kind' | 'name'>): [name: string, icon: ClientPicture] {
  const a = assets();
  const name = itemIconName(a, it);
  return [name, a.itemIcons[name]];
}

/** Icon of an item, as a data URL: baked once per icon. */
export function itemIcon(it: Pick<Item, 'id' | 'kind' | 'name'>): string {
  const [name, ic] = itemPicture(it);
  return cached(`item:${name}`, () => twinUrl(NATIVE_KEY.item(name), ic) ?? (({ bitmap, palette }) => bake(bitmap, palette))(pixels(ic, NATIVE_KEY.item(name))));
}

/**
 * A client icon by its file base name (« ability_mount_ridinghorse »), as a data URL: the item pool's, else the UI icon of that
 * name (ui-spec.ts, for an icon no world item wears: the mounts of the dwarf, the gnome and the tauren). A name with neither is an error.
 */
export function namedIcon(name: string): string {
  const ic = assets().itemIcons[name];
  if (!ic) return uiIcon(name);
  return cached(`item:${name}`, () => twinUrl(NATIVE_KEY.item(name), ic) ?? (({ bitmap, palette }) => bake(bitmap, palette))(pixels(ic, NATIVE_KEY.item(name))));
}

/** A world achievement's icon, by its id ("ach:<id>"), as a data URL: 16 px like an item's, from the same pool. A throw for an id with none. */
export function achievementIcon(id: string): string {
  const a = assets();
  const name = a.achievementIconOf[id];
  if (!name) throw new Error(`No icon for the achievement ${id}: run npm run client:pixelize after the import`);
  const ic = a.itemIcons[name];
  return cached(`item:${name}`, () => twinUrl(NATIVE_KEY.item(name), ic) ?? (({ bitmap, palette }) => bake(bitmap, palette))(pixels(ic, NATIVE_KEY.item(name))));
}

/** A world profession's icon, by its id ("mining"), as a data URL: 16 px like an item's, from the same pool. A throw for an id with none. */
export function professionIcon(id: string): string {
  const a = assets();
  const name = a.professionIconOf[id];
  if (!name) throw new Error(`No icon for the profession ${id}: run npm run client:pixelize after the import`);
  const ic = a.itemIcons[name];
  return cached(`item:${name}`, () => twinUrl(NATIVE_KEY.item(name), ic) ?? (({ bitmap, palette }) => bake(bitmap, palette))(pixels(ic, NATIVE_KEY.item(name))));
}

/** An item icon's side, in pixels. */
export const itemIconSide = (it: Pick<Item, 'id' | 'kind' | 'name'>): number => pictureSize(itemPicture(it)[1])[0];

/** An empty slot of the paper doll: the client's (`slot:<slot id>`). */
export const slotIcon = (slot: SlotKey): string => art(`slot:${slot}`).url;

/** Inline <img> for an UI icon. */
export const im = (id: string, size = 14, cls = ''): string =>
  `<img class="px ${cls}" src="${uiIcon(id)}" width="${size}" height="${size}" alt="">`;

/** A class's icon (client.json has every class of base.json). */
export function classIcon(cls: string): string {
  const ic = assets().classIcons[cls];
  if (!ic) throw new Error(`No icon for the class "${cls}"`);
  return cached(`class:${cls}`, () => twinUrl(NATIVE_KEY.class(cls), ic) ?? (({ bitmap, palette }) => bake(bitmap, palette))(pixels(ic, NATIVE_KEY.class(cls))));
}

export interface Art {
  url: string;
  width: number;
  height: number;
  slots: readonly Rect[];
  areas: Readonly<Record<string, Rect>>;
  /**
   * Image pixels per bitmap pixel: N for a twin (or for a bitmap baked up). `width`, `height`, `areas`
   * and `slots` stay in bitmap pixels whatever it is, so no layout moves; only what counts in image pixels (a border-image's
   * slice, ui/skin.ts) multiplies by it.
   */
  scale: number;
}

/** A free-standing picture by id ("banner:alliance", "playerFrame", "zoneMap:12"…), or a throw. */
function picture(id: string) {
  const a = assets().art[id];
  if (!a) throw new Error(`Unknown picture "${id}"`);
  return a;
}

/** Whether the client has that picture: for the few the game picks among (a faction's end cap). */
export const hasArt = (id: string): boolean => !!assets().art[id];

/** A free-standing picture ("banner:alliance", "playerFrame"…), with its size, slots and areas. */
export function art(id: string): Art {
  const a = picture(id);
  const [width, height] = pictureSize(a);
  return {
    url: cached(`art:${id}`, () => twinUrl(NATIVE_KEY.art(id), a) ?? scaledUrl(artCanvas(id), up(width, height))),
    width,
    height,
    slots: a.slots ?? [],
    areas: a.areas ?? {},
    scale: scaleOf(NATIVE_KEY.art(id), a),
  };
}

/** A picture with every color multiplied by `hex`, as the game tints a texture (a quest's row highlight in its color). */
export function artTinted(id: string, hex: string): string {
  const a = picture(id);
  const t = parseInt(hex.slice(1), 16);
  const k = [t >> 16, (t >> 8) & 255, t & 255];
  return cached(`tint:${id}:${hex}`, () => {
    const t = twinOf(NATIVE_KEY.art(id), pictureSize(a));
    if (t) return tintCanvas(t.c, k).toDataURL();
    const { bitmap, palette } = pixels(a, `art:${id}`);
    const pal = Object.fromEntries(
      Object.entries(palette).map(([ch, v]) => {
        const n = parseInt(v.slice(1), 16);
        const c = [n >> 16, (n >> 8) & 255, n & 255].map((x, i) => Math.round((x * k[i]) / 255));
        return [ch, `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`];
      }),
    );
    return bake(bitmap, pal);
  });
}

/** A picture's twin as a canvas (the cursor takes it), or null for a picture without one (a map, the arrow). */
export function artTwinCanvas(id: string): HTMLCanvasElement | null {
  return twinOf(NATIVE_KEY.art(id), pictureSize(picture(id)))?.c ?? null;
}

/** A picture ("worldMap", "zoneMap:12", "mapArrow") as a canvas, to draw on canvases. */
export function artCanvas(id: string): HTMLCanvasElement {
  let c = canvases.get(id);
  if (!c) {
    const a = picture(id);
    if (hasPixels(a)) c = paint(a.bitmap, a.palette);
    else {
      c = twinOf(NATIVE_KEY.art(id), pictureSize(a))?.c;
      if (!c) throw new Error(`No twin for "art:${id}": run npm run client:pixelize`);
    }
    canvases.set(id, c);
  }
  return c;
}

/** A side's crest (alliance, horde), or null: the zones' reputation factions have none (ui/kit.ts draws the tabard). */
export function crest(faction: string): string | null {
  const c = assets().crests[faction];
  return c ? cached(`crest:${faction}`, () => twinUrl(NATIVE_KEY.crest(faction), c) ?? (({ bitmap, palette }) => bake(bitmap, palette))(pixels(c, NATIVE_KEY.crest(faction)))) : null;
}

/** The medallion over a side's race column at creation. */
export function factionIcon(faction: string): string {
  const m = assets().factionIcons[faction];
  if (!m) throw new Error(`No medallion for the faction "${faction}"`);
  return cached(`faction:${faction}`, () => twinUrl(NATIVE_KEY.faction(faction), m) ?? (({ bitmap, palette }) => bake(bitmap, palette))(pixels(m, NATIVE_KEY.faction(faction))));
}

const FALLBACK_LOOK: HeroLook = { skin: '#e8c39e', hair: '#5a3a2a', eye: '#1a1410', feature: 'none' };

/** A heroine's lips, on the sprites. */
export const LIPS = '#c0606a';

/** The look of a race id; an unknown race (an NPC without one) gets a plain human look. */
export const heroLook = (race: string): HeroLook => DRAWN.heroes[race] ?? FALLBACK_LOOK;

/** "#rrggbb" darkened (k < 1) or lightened (k > 1). */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1))));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

/** A race's face for a gender, the client's, as a native UI icon (the creation screen's race buttons). A character's own portrait is cut from their sprite: render/monsters.ts `heroFace`. */
export function raceFace(race: string, gender: Gender = 'm'): string {
  const a = assets();
  const face = (gender === 'f' ? a.raceIconsF : a.raceIcons)[race];
  if (!face) throw new Error(`No face for the race "${race}" (${gender})`);
  return cached(`race:${race}:${gender}`, () => twinUrl(NATIVE_KEY.race(race, gender === 'f' ? 'f' : 'm'), face) ?? (({ bitmap, palette }) => bake(bitmap, palette))(pixels(face, NATIVE_KEY.race(race, gender === 'f' ? 'f' : 'm'))));
}

/** A dungeon theme by id; an unknown one gets the first (the asset tests check every dungeon's and raid's). */
export function theme(id: string): DungeonTheme {
  return DRAWN.themes[id] ?? Object.values(DRAWN.themes)[0];
}

/** How a zone looks behind the group (painted by render/scene.ts): its client scene, else the forest (the asset tests check every zone has one). */
export function sceneOf(zoneId: string): ZoneScene {
  return assets().scenes[zoneId] ?? DEFAULT_SCENE;
}

/** The client's water texture of a kind (render/water.ts). */
export const liquidOf = (kind: LiquidKind): Liquid => assets().liquids[kind];

/** A zone's water colours, its light's (the asset tests check every zone with an extent has them). */
export function waterOf(zoneId: string): ZoneWater {
  const w = assets().waters[zoneId];
  if (!w) throw new Error(`No water colours for ${zoneId}: run npm run client:pixelize after the import`);
  return w;
}
