/*
 * The zones' maps at the client's resolution, one PNG a zone in src/assets/zone-maps/ (written by `npm run client:pixelize`,
 * each a whole multiple of its `art` picture's size). They are too many and too big for the UI atlas's one page, so they load
 * on demand, like a sheet: the minimap and the zoomed world map draw them once loaded and skip the frames before.
 * The pixel picture stays in client.json (the flight's scene draws it on its canvas).
 */

const urls = new Map<string, string>();
const images = new Map<string, HTMLImageElement>();
const waiting = new Map<string, Array<() => void>>();

/** Registers the files (path → URL, as the glob of sheet-urls.ts gives them): `<id>.png` is the picture `zoneMap:<id>`. */
export function initZoneMaps(files: Record<string, string>): void {
  urls.clear();
  images.clear();
  waiting.clear();
  for (const [path, url] of Object.entries(files)) {
    const id = /^(?:.*\/)?(\d+)\.png$/.exec(path)?.[1];
    if (!id) throw new Error(`zone map ${path}: the name is not <id>.png`);
    urls.set(`zoneMap:${id}`, url);
  }
}

/** Whether the native picture of the map `artId` (a zone's `map`) exists. */
export const hasZoneMapNative = (artId: string): boolean => urls.has(artId);

/**
 * The native picture of the map `artId`, or null while it loads (it starts loading at the first ask; `then` runs once it is in).
 * A map with no file is an error, never a stand-in.
 */
export function zoneMapNative(artId: string, then?: () => void): HTMLImageElement | null {
  const url = urls.get(artId);
  if (!url) throw new Error(`No native map for "${artId}": run npm run client:pixelize`);
  let img = images.get(artId);
  if (!img) {
    if (typeof Image === 'undefined') return null;
    img = new Image();
    images.set(artId, img);
    const mine = img;
    mine.onload = () => {
      for (const f of waiting.get(artId) ?? []) f();
      waiting.delete(artId);
    };
    mine.onerror = () => {
      images.delete(artId);
      throw new Error(`The native map "${artId}" (${url}) did not load`);
    };
    mine.src = url;
  }
  if (img.complete && img.naturalWidth > 0) return img;
  if (then) waiting.set(artId, [...(waiting.get(artId) ?? []), then]);
  return null;
}
