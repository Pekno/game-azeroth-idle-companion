import { tr } from '../i18n/index.ts';
import type { ClientAtlas } from './client.ts';

/*
 * The UI's resolution: the pictures of the UI (frames, bar, controls, icons) are cut from one atlas page of the client's own
 * textures at source resolution (src/assets/ui-atlas.png, written by `npm run client:pixelize`, its rects in client.json's
 * `atlas`), while the scenes and sprites stay pixelized. index.ts asks this module for a picture's twin by key
 * (native-index.ts NATIVE_KEY). A client.json without an `atlas` is an error.
 */

let atlas: ClientAtlas | null = null;
let page: HTMLImageElement | null = null;

const REMEDY = tr('src/assets/ui-atlas.png is missing or does not match client.json: run npm run client:pixelize');

/**
 * Decodes the atlas page (before the first screen is skinned). Without an `atlas` it throws; a page
 * that is missing, does not decode or has another size than `atlas.width × atlas.height` is an error.
 */
export async function loadAtlas(a: ClientAtlas | undefined, url: string | undefined): Promise<void> {
  atlas = null;
  page = null;
  if (!a) throw new Error(`client.json has no atlas: ${REMEDY}`);
  if (!url) throw new Error(`The UI atlas has no page: ${REMEDY}`);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch (e) {
    throw new Error(`The UI atlas page does not decode (${(e as Error).message}): ${REMEDY}`);
  }
  if (img.naturalWidth !== a.width || img.naturalHeight !== a.height) {
    throw new Error(`The UI atlas page is ${img.naturalWidth}×${img.naturalHeight}, client.json says ${a.width}×${a.height}: ${REMEDY}`);
  }
  atlas = a;
  page = img;
}

/** A twin's size in pixels, or null (no atlas, no such picture). */
export function nativeSize(key: string): readonly [width: number, height: number] | null {
  const r = atlas?.rects[key];
  return r ? [r[2], r[3]] : null;
}

/** A fresh canvas holding a picture's twin, or null. */
export function nativeCanvas(key: string): HTMLCanvasElement | null {
  const r = atlas?.rects[key];
  if (!r || !page) return null;
  const c = document.createElement('canvas');
  c.width = r[2];
  c.height = r[3];
  c.getContext('2d')!.drawImage(page, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
  return c;
}
