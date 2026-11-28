/*
 * The key and the factor of the UI's atlas (src/assets/ui-atlas.png, described by `client.atlas`): `npm run client:pixelize`
 * writes it and src/assets/native.ts reads it. Pure, no DOM: the tool and the game share it.
 *
 * Every picture of the UI has a twin (the same region of the client's texture at source resolution, a whole multiple N
 * of the picture's size), cut from the page by its key.
 */

/** The key of each kind of picture (what client.json calls it). */
export const NATIVE_KEY = {
  /** A free-standing picture: `art[id]` ("playerFrame", "micro:wChar"…). */
  art: (id: string): string => `art:${id}`,
  /** An item, achievement or profession icon, by the client's icon name. */
  item: (name: string): string => `item:${name}`,
  /** A spell icon, by the client's icon name. */
  spell: (name: string): string => `spell:${name}`,
  /** One of the client's UI icons (`ui[id]`). */
  ui: (id: string): string => `ui:${id}`,
  class: (id: string): string => `class:${id}`,
  /** A race's face for a gender. */
  race: (id: string, gender: 'm' | 'f'): string => `race:${id}:${gender}`,
  crest: (id: string): string => `crest:${id}`,
  faction: (id: string): string => `faction:${id}`,
} as const;

/** The whole factor N between a picture's twin and its bitmap (the twin's width over the bitmap's); null when it isn't a whole one. */
export function nativeFactor(rectWidth: number, rectHeight: number, bitmapWidth: number, bitmapHeight: number): number | null {
  const n = rectWidth / bitmapWidth;
  return Number.isInteger(n) && n >= 1 && rectHeight === n * bitmapHeight ? n : null;
}
