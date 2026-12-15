import type { WorldMap } from '../content/types.ts';
import type { Ctx2D } from './pixel.ts';

/*
 * The world map window's canvas: the client's world map picture with the world's grid of cells over it (one char
 * each, one cell = `cell` pixels, the picture's frame the grid's). Zones are tinted with a color the view picks
 * (their difficulty for the hero), with soft borders between zones, outlines on the hovered zone, the selected one
 * and the hero's (the map arrow is an image over the canvas: `heroPin`).
 */

export interface WorldMapStyle {
  /** Fill of each zone id (the view's difficulty color). */
  fill: (zoneId: string) => string;
  current: string;
  selected: string | null;
  hover: string | null;
  /** The world map picture, matching the grid, drawn under it: zones are translucent tints, the sea is the picture's. */
  under: CanvasImageSource;
}

/**
 * Where the hero's arrow sits over the whole-world canvas, in the canvas's displayed pixels: centred on the middle of their zone, `w` × `h` being the arrow's
 * bitmap size in picture pixels (one cell a picture pixel). The arrow is an image over the canvas, not drawn on it: the screen scales the canvas, and a pin drawn
 * there was resampled twice (issue #411). Null when the zone has no cell.
 */
export function heroPin(m: WorldMap, zone: string, shown: { w: number; h: number }, size: { w: number; h: number }): { left: number; top: number; w: number; h: number } | null {
  const at = zoneCenters(m).get(zone);
  if (!at) return null;
  const kx = shown.w / m.rows[0].length;
  const ky = shown.h / m.rows.length;
  const w = size.w * kx;
  const h = size.h * ky;
  return { left: (at[0] + 0.5) * kx - w / 2, top: (at[1] + 0.5) * ky - h / 2, w, h };
}

/** Tint strength of a zone, and of the hovered one; borders between zones. */
const TINT = 0.24;
const TINT_HOVER = 0.45;
const SOFT_BORDER = 'rgba(20,14,8,0.5)';

/** Zone id of a cell, or null for sea, plain land, or outside. */
export function zoneAt(m: WorldMap, x: number, y: number): string | null {
  const ch = m.rows[y]?.[x];
  return ch && ch !== '.' && ch !== '#' ? (m.legend[ch] ?? null) : null;
}

const centers = new WeakMap<WorldMap, Map<string, [number, number]>>();

/** Mean cell of each zone, for its marker (cached per map). */
export function zoneCenters(m: WorldMap): Map<string, [number, number]> {
  let c = centers.get(m);
  if (c) return c;
  const sum = new Map<string, [number, number, number]>();
  m.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const id = zoneAt(m, x, y);
      if (!id) continue;
      const s = sum.get(id) ?? [0, 0, 0];
      sum.set(id, [s[0] + x, s[1] + y, s[2] + 1]);
    }
  });
  c = new Map([...sum].map(([id, [sx, sy, n]]) => [id, [sx / n, sy / n]]));
  centers.set(m, c);
  return c;
}

export function drawWorldMap(c: Ctx2D, m: WorldMap, cell: number, s: WorldMapStyle): void {
  const rows = m.rows;
  const cols = rows[0].length;
  const ch = (x: number, y: number) => rows[y]?.[x] ?? '.';
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(s.under, 0, 0, cols * cell, rows.length * cell);
  c.imageSmoothingEnabled = false;
  const line = Math.max(1, Math.round(cell / 2));
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < cols; x++) {
      const k = ch(x, y);
      if (k === '.' || k === '#') continue;
      const zone = m.legend[k] ?? '';
      c.globalAlpha = zone === s.hover ? TINT_HOVER : TINT;
      c.fillStyle = s.fill(zone);
      c.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  c.globalAlpha = 1;
  if (cell < 2) return;
  // Edges: soft between zones, then the outlines of the hovered zone, the selected one and the hero's.
  const edges = (pick: (a: string, b: string) => string | null) => {
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < cols; x++) {
        const a = ch(x, y);
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const col = pick(a, ch(x + dx, y + dy));
          if (!col) continue;
          c.fillStyle = col;
          if (dx === 1) c.fillRect((x + 1) * cell - line, y * cell, line, cell);
          else if (dx === -1) c.fillRect(x * cell, y * cell, line, cell);
          else if (dy === 1) c.fillRect(x * cell, (y + 1) * cell - line, cell, line);
          else c.fillRect(x * cell, y * cell, cell, line);
        }
      }
    }
  };
  const id = (k: string) => (k === '.' || k === '#' ? null : (m.legend[k] ?? null));
  edges((a, b) => (a !== b && id(a) && id(b) ? SOFT_BORDER : null));
  const outline = (zone: string | null, col: string) => zone && edges((a, b) => (id(a) === zone && id(b) !== zone ? col : null));
  if (s.hover !== s.selected) outline(s.hover, '#d8dde6');
  outline(s.selected, '#ffffff');
  outline(s.current, '#ffd36b');
}

/** A zone's map picture filling the canvas (the client's own resolution). */
export function drawZoneMap(c: Ctx2D, art: CanvasImageSource, w: number, h: number): void {
  c.imageSmoothingEnabled = false;
  c.drawImage(art, 0, 0, w, h);
}
