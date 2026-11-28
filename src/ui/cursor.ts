import { artCanvas, artTwinCanvas } from '../assets/index.ts';
import { $, FRAME_K } from './kit.ts';

/*
 * The mouse cursor over the game: the client's gauntlet (`cursor`, WoW's default one), at FRAME_K screen pixels per
 * pixel like the rest of the pixel art, everywhere but in the text fields (main.css, `.wrap.cur`). A CSS cursor isn't
 * scaled with the screen, so its picture is painted again, a whole number of device pixels per pixel, whenever the
 * screen's scale or the device's pixel ratio changes; until it is painted, the browser's.
 */

/** The fingertip, at the picture's top left. */
const HOTSPOT = '0 0';
/** `image-set()` gives the browser a picture at the device's resolution; without it, one at 1x (blurred on hi-DPI). */
const IMAGE_SET = typeof CSS !== 'undefined' && CSS.supports('cursor', `image-set(url("c.png") 1x) ${HOTSPOT}, auto`);

let scale = 1;
let painted = '';
let watching = false;

/** Paints the cursor for the screen's scale `k` (screen.ts calls it on every resize). */
export function fitCursor(k: number): void {
  scale = k;
  // Its bitmap sets the size; the atlas's picture (assets/native.ts) is drawn at it, smoothed.
  const bmp = artCanvas('cursor');
  const twin = artTwinCanvas('cursor');
  const src = twin ?? bmp;
  const res = IMAGE_SET ? window.devicePixelRatio || 1 : 1;
  const px = Math.max(1, Math.round(FRAME_K * k * res));
  const key = `${px}@${res}`;
  if (key === painted) return;
  painted = key;
  const c = document.createElement('canvas');
  c.width = bmp.width * px;
  c.height = bmp.height * px;
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = !!twin;
  x.drawImage(src, 0, 0, c.width, c.height);
  const url = `url("${c.toDataURL()}")`;
  const wrap = $('wrap');
  wrap.style.setProperty('--cur', `${IMAGE_SET ? `image-set(${url} ${res}x)` : url} ${HOTSPOT}, auto`);
  wrap.classList.add('cur');
  if (IMAGE_SET && !watching) watchRatio();
}

/** Paints it again when the pixel ratio changes (the browser's zoom, another screen). */
function watchRatio(): void {
  watching = true;
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
    'change',
    () => {
      fitCursor(scale);
      watchRatio();
    },
    { once: true },
  );
}
