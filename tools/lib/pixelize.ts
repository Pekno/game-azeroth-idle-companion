import type { PixelIcon } from '../../src/assets/types.ts';

/*
 * Pixelizer: turns a painted icon into a small pixel bitmap in the game's picture format
 * (ASCII rows + palette, src/assets/types.ts), so it bakes like the art drawn in code. Pure, no I/O, deterministic.
 *
 * crop the frame baked into the icon → area-average downscale → brightness and saturation boost
 * → median-cut palette → optional 2×2 ordered dither → one char per palette entry.
 */

/** 4 bytes per pixel, row by row (what pngjs and canvas ImageData give). */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface PixelizeOptions {
  /** Output width, in pixels. */
  size: number;
  /** Output height; 0 keeps the source's aspect ratio (after the crop). */
  height: number;
  /** Most palette entries per icon. */
  colors: number;
  /** Fraction trimmed from each edge, to drop the bevel baked into the source icon. */
  crop: number;
  dither: 'none' | 'bayer2';
  /** 1 keeps the colors; above 1 makes them punchier, like the rest of the pixel art. */
  saturation: number;
  /** 1 keeps the colors; above 1 lightens them (a texture's thin light lines average out dark when pixelized). */
  brightness: number;
  /**
   * Keep transparency: a pixel at least half covered stays opaque, the others become '.'.
   * Otherwise translucent pixels are blended over the bag slot background.
   */
  transparent: boolean;
  /**
   * With `transparent`, how covered a pixel must be to stay (0.5: half). Lower keeps a faint texture's shape (the quest
   * frame's divider, drawn at half alpha by the game: the page shows it translucent).
   */
  opaque: number;
}

export const PIXELIZE_DEFAULTS: PixelizeOptions = {
  size: 16,
  height: 0,
  colors: 10,
  crop: 0.08,
  dither: 'none',
  saturation: 1.1,
  brightness: 1,
  transparent: false,
  opaque: 0.5,
};

/** Palette chars, darkest color first. Never '.', which is transparent in a bitmap. */
export const PALETTE_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

const MATTE: Rgb = [5, 7, 11];
const BAYER2 = [
  [0, 2],
  [3, 1],
];
const DITHER_SPREAD = 40;
// A baked sheet is up to 15 rows of a 96-px cell (a tauren hero, ×1.35 in the client).
const MAX_SIDE = 2048;

type Rgb = [number, number, number];
/** A downscaled pixel: its color and how much of it is covered (0 to 1). */
type Px = { c: Rgb; a: number };

export function optionErrors(o: PixelizeOptions): string[] {
  const errors: string[] = [];
  const side = (v: number) => Number.isInteger(v) && v >= 1 && v <= MAX_SIDE;
  if (!side(o.size)) errors.push(`size must be an integer from 1 to ${MAX_SIDE}, got ${o.size}`);
  if (o.height !== 0 && !side(o.height)) errors.push(`height must be 0 (keep the aspect) or an integer from 1 to ${MAX_SIDE}, got ${o.height}`);
  if (!(Number.isInteger(o.colors) && o.colors >= 1 && o.colors <= PALETTE_CHARS.length)) {
    errors.push(`colors must be an integer from 1 to ${PALETTE_CHARS.length}, got ${o.colors}`);
  }
  if (!(o.crop >= 0 && o.crop < 0.5)) errors.push(`crop must be in [0, 0.5), got ${o.crop}`);
  if (!(o.saturation >= 0 && o.saturation <= 4)) errors.push(`saturation must be in [0, 4], got ${o.saturation}`);
  if (!(o.brightness >= 0 && o.brightness <= 4)) errors.push(`brightness must be in [0, 4], got ${o.brightness}`);
  if (!(o.opaque > 0 && o.opaque <= 1)) errors.push(`opaque must be in (0, 1], got ${o.opaque}`);
  if (o.dither !== 'none' && o.dither !== 'bayer2') errors.push(`dither must be "none" or "bayer2", got "${o.dither}"`);
  return errors;
}

/**
 * Where a picture is sampled and how big its bitmap is: the source rectangle (cx, cy, sw, sh: the crop taken off each edge,
 * fractional) and the bitmap's size (w, h). The one place both `pixelize` and the native twin (`nativeTwin`) read it, so
 * the two can't drift.
 */
export interface Geometry {
  cx: number;
  cy: number;
  sw: number;
  sh: number;
  w: number;
  h: number;
}

export function geometry(img: { width: number; height: number }, o: Pick<PixelizeOptions, 'size' | 'height' | 'crop'>): Geometry {
  const cx = img.width * o.crop;
  const cy = img.height * o.crop;
  const sw = img.width - 2 * cx;
  const sh = img.height - 2 * cy;
  const w = o.size;
  const h = o.height || Math.max(1, Math.min(MAX_SIDE, Math.round((w * sh) / sw)));
  return { cx, cy, sw, sh, w, h };
}

/** How many native pixels a bitmap pixel becomes: the source's texels per bitmap pixel, rounded, at least 1 (3 for a UI piece, 3 or 4 for an icon). */
export const nativeScale = (g: Geometry): number => Math.max(1, Math.round(g.sw / g.w));

/**
 * The native twin of `pixelize(img, o)`: the same region of the source (same crop, same stretch to `height`), in the source's own
 * colors and alpha, resampled (area average) only to an exact whole multiple N of the bitmap's size: N × w by N × h.
 * Neither the palette, the brightness nor the saturation of the pixel look is applied; `brightness` below 1 (a deliberate
 * darkening, not the compensation for thin lines averaging out dark) is kept.
 */
export function nativeTwin(img: Rgba, o: Pick<PixelizeOptions, 'size' | 'height' | 'crop' | 'brightness'>): Rgba {
  const g = geometry(img, o);
  const n = nativeScale(g);
  const w = g.w * n;
  const h = g.h * n;
  const k = o.brightness < 1 ? o.brightness : 1;
  const data = new Uint8Array(w * h * 4);
  downscale(img, g.cx, g.cy, g.sw, g.sh, w, h, true).forEach((p, i) => {
    data[i * 4] = Math.round(clamp(p.c[0] * k));
    data[i * 4 + 1] = Math.round(clamp(p.c[1] * k));
    data[i * 4 + 2] = Math.round(clamp(p.c[2] * k));
    data[i * 4 + 3] = Math.round(p.a * 255);
  });
  return { width: w, height: h, data };
}

export function pixelize(img: Rgba, opts: Partial<PixelizeOptions> = {}): PixelIcon {
  const o = { ...PIXELIZE_DEFAULTS, ...opts };
  const bad = optionErrors(o);
  if (bad.length) throw new Error(bad.join('; '));

  const { cx, cy, sw, sh, w, h } = geometry(img, o);
  const px = downscale(img, cx, cy, sw, sh, w, h, o.transparent).map((p) => ({ c: saturate(lighten(p.c, o.brightness), o.saturation), a: p.a }));
  const solid = (p: Px) => !o.transparent || p.a >= o.opaque;
  const pal = medianCut(px.filter(solid).map((p) => p.c), o.colors);

  const idx = px.map((p, k) => {
    if (!solid(p)) return -1;
    if (o.dither === 'none') return nearest(pal, p.c);
    const t = (BAYER2[Math.floor(k / w) % 2][(k % w) % 2] / 4 - 0.375) * DITHER_SPREAD;
    return nearest(pal, [p.c[0] + t, p.c[1] + t, p.c[2] + t]);
  });

  // Keep the entries in use, merge the ones that round to the same color, darkest first.
  const hexOf = pal.map(hex);
  const used = [...new Set(idx.filter((i) => i >= 0).map((i) => hexOf[i]))].sort((a, b) => luma(a) - luma(b) || (a < b ? -1 : 1));
  const charOf = new Map(used.map((c, i) => [c, PALETTE_CHARS[i]]));
  const palette: Record<string, string> = {};
  for (const [c, ch] of charOf) palette[ch] = c;
  const bitmap: string[] = [];
  for (let j = 0; j < h; j++) {
    let row = '';
    for (let i = 0; i < w; i++) {
      const k = idx[j * w + i];
      row += k < 0 ? '.' : charOf.get(hexOf[k]);
    }
    bitmap.push(row);
  }
  return { palette, bitmap };
}

/** The whole image area-averaged to w×h pixels, translucent pixels blended over the matte (for measuring, not for the game). */
export function shrink(img: Rgba, w: number, h: number): Rgba {
  const data = new Uint8Array(w * h * 4);
  downscale(img, 0, 0, img.width, img.height, w, h, false).forEach((p, k) => {
    data.set([Math.round(p.c[0]), Math.round(p.c[1]), Math.round(p.c[2]), 255], k * 4);
  });
  return { width: w, height: h, data };
}

/**
 * Area-average of the source rectangle (x0, y0, sw, sh) into w×h pixels, fractional edges weighted.
 * Colors are averaged by coverage, so a half-transparent edge keeps its own color.
 */
function downscale(img: Rgba, x0: number, y0: number, sw: number, sh: number, w: number, h: number, keepAlpha: boolean): Px[] {
  const out: Px[] = [];
  const sx = sw / w;
  const sy = sh / h;
  for (let j = 0; j < h; j++) {
    const ay = y0 + j * sy;
    const by = ay + sy;
    for (let i = 0; i < w; i++) {
      const ax = x0 + i * sx;
      const bx = ax + sx;
      const c: Rgb = [0, 0, 0];
      let cover = 0;
      let total = 0;
      for (let y = Math.max(0, Math.floor(ay)); y < Math.min(img.height, Math.ceil(by)); y++) {
        const wy = Math.min(by, y + 1) - Math.max(ay, y);
        if (wy <= 0) continue;
        for (let x = Math.max(0, Math.floor(ax)); x < Math.min(img.width, Math.ceil(bx)); x++) {
          const wx = Math.min(bx, x + 1) - Math.max(ax, x);
          if (wx <= 0) continue;
          const k = (y * img.width + x) * 4;
          const wa = (img.data[k + 3] / 255) * wx * wy;
          for (let ch = 0; ch < 3; ch++) c[ch] += img.data[k + ch] * wa;
          cover += wa;
          total += wx * wy;
        }
      }
      if (!total) out.push({ c: [...MATTE], a: 0 });
      else if (keepAlpha) out.push({ c: cover ? [c[0] / cover, c[1] / cover, c[2] / cover] : [...MATTE], a: cover / total });
      else out.push({ c: [0, 1, 2].map((ch) => (c[ch] + MATTE[ch] * (total - cover)) / total) as Rgb, a: 1 });
    }
  }
  return out;
}

function lighten(c: Rgb, k: number): Rgb {
  return [clamp(c[0] * k), clamp(c[1] * k), clamp(c[2] * k)];
}

function saturate(c: Rgb, s: number): Rgb {
  const l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return [clamp(l + (c[0] - l) * s), clamp(l + (c[1] - l) * s), clamp(l + (c[2] - l) * s)];
}

/** Median cut: split the box with the widest channel range at its median until there are n boxes. */
function medianCut(px: readonly Rgb[], n: number): Rgb[] {
  if (!px.length) return [];
  const boxes: Rgb[][] = [px.slice()];
  while (boxes.length < n) {
    let best = -1;
    let bestRange = 0;
    let bestCh = 0;
    boxes.forEach((box, i) => {
      for (let ch = 0; ch < 3; ch++) {
        let lo = Infinity;
        let hi = -Infinity;
        for (const c of box) {
          lo = Math.min(lo, c[ch]);
          hi = Math.max(hi, c[ch]);
        }
        if (hi - lo > bestRange) {
          bestRange = hi - lo;
          best = i;
          bestCh = ch;
        }
      }
    });
    if (best < 0) break; // every box is a single color
    const box = boxes[best].sort((a, b) => a[bestCh] - b[bestCh] || a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const mid = box.length >> 1;
    boxes.splice(best, 1, box.slice(0, mid), box.slice(mid));
  }
  return boxes.map((box) => {
    const s: Rgb = [0, 0, 0];
    for (const c of box) for (let ch = 0; ch < 3; ch++) s[ch] += c[ch];
    return [Math.round(s[0] / box.length), Math.round(s[1] / box.length), Math.round(s[2] / box.length)];
  });
}

/** Closest palette entry, with the usual perceptual channel weights. */
function nearest(pal: readonly Rgb[], c: Rgb): number {
  let best = 0;
  let bestD = Infinity;
  pal.forEach((p, i) => {
    const d = 3 * (p[0] - c[0]) ** 2 + 4 * (p[1] - c[1]) ** 2 + 2 * (p[2] - c[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

const clamp = (v: number) => Math.max(0, Math.min(255, v));
const hex = (c: Rgb) => `#${c.map((v) => Math.round(clamp(v)).toString(16).padStart(2, '0')).join('')}`;

function luma(h: string): number {
  const n = parseInt(h.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
}
