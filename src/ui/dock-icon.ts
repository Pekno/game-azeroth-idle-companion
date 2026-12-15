import { transportDisplay, transportSheet } from '../assets/sheets.ts';

/**
 * The docks' icons on the zoomed zone map and in its legend (issues #416, #460): the Classic client has no ship icon for a map, so a dock wears the game's own
 * side-on transport sheet (the boat, the zeppelin: the client's models baked for the crossing scene), its opaque part fitted into a 16 px square with a 1 px
 * dark outline, as the client's map icons have. Made once per kind from the sheet loaded at boot (`transportSheet` throws when it is not).
 */
export type DockKind = 'ship' | 'zeppelin';

/** The thumbnail's side, in its own pixels (the client's map icons' 16); the art fits in 2 less, inside its outline. */
export const DOCK_SIDE = 16;
/** A thumbnail pixel shows when the sheet's pixels it averages are at least this opaque (0-255): the thin rigging fades rather than blurs. */
const SOLID = 100;
const OUTLINE: [number, number, number, number] = [12, 10, 8, 235];

const urls = new Map<DockKind, string>();

/** The opaque box of an RGBA picture: [x, y, w, h]. Throws when nothing is opaque. */
export function opaqueBox(data: Uint8ClampedArray, w: number, h: number): [number, number, number, number] {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw new Error('the transport sheet has no opaque pixel');
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

/**
 * The `side`×`side` RGBA thumbnail of a picture's box: the box fitted in `side - 2` (its aspect kept, centred), each pixel the alpha-weighted mean of the
 * pixels it covers, shown only when that mean is at least `SOLID` opaque (then fully opaque, as the client's icons are), and a 1 px outline round the art.
 */
export function thumbnail(data: Uint8ClampedArray, w: number, box: [number, number, number, number], side = DOCK_SIDE): Uint8ClampedArray<ArrayBuffer> {
  const [bx, by, bw, bh] = box;
  const art = side - 2;
  const s = Math.max(bw, bh) / art;
  const ow = Math.max(1, Math.round(bw / s)), oh = Math.max(1, Math.round(bh / s));
  const ox = Math.floor((side - ow) / 2), oy = Math.floor((side - oh) / 2);
  const out = new Uint8ClampedArray(new ArrayBuffer(side * side * 4));
  for (let y = 0; y < oh; y++)
    for (let x = 0; x < ow; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      const sy1 = Math.min(by + bh, Math.max(Math.floor(by + (y + 1) * s), Math.floor(by + y * s) + 1));
      const sx1 = Math.min(bx + bw, Math.max(Math.floor(bx + (x + 1) * s), Math.floor(bx + x * s) + 1));
      for (let sy = Math.floor(by + y * s); sy < sy1; sy++)
        for (let sx = Math.floor(bx + x * s); sx < sx1; sx++) {
          const i = (sy * w + sx) * 4, al = data[i + 3];
          r += data[i] * al;
          g += data[i + 1] * al;
          b += data[i + 2] * al;
          a += al;
          n++;
        }
      if (!n || a / n < SOLID) continue;
      const o = ((oy + y) * side + ox + x) * 4;
      out[o] = r / a;
      out[o + 1] = g / a;
      out[o + 2] = b / a;
      out[o + 3] = 255;
    }
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < side && y < side && out[(y * side + x) * 4 + 3] === 255;
  const ring: number[] = [];
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) ring.push((y * side + x) * 4);
  for (const o of ring) out.set(OUTLINE, o);
  return out;
}

/** The dock icon of a kind of transport, as a data URL (made once). */
export function dockIconUrl(kind: DockKind): string {
  const had = urls.get(kind);
  if (had) return had;
  const img = transportSheet(transportDisplay(kind));
  const src = document.createElement('canvas');
  src.width = img.naturalWidth;
  src.height = img.naturalHeight;
  const sc = src.getContext('2d')!;
  sc.drawImage(img, 0, 0);
  const { data } = sc.getImageData(0, 0, src.width, src.height);
  const px = thumbnail(data, src.width, opaqueBox(data, src.width, src.height));
  const dst = document.createElement('canvas');
  dst.width = dst.height = DOCK_SIDE;
  dst.getContext('2d')!.putImageData(new ImageData(px, DOCK_SIDE, DOCK_SIDE), 0, 0);
  const url = dst.toDataURL();
  urls.set(kind, url);
  return url;
}

/** The dock icon as an `<img>` `px` screen pixels square. */
export const dockIcon = (kind: DockKind, px: number): string => `<img class="px" src="${dockIconUrl(kind)}" width="${px}" height="${px}" alt="">`;
