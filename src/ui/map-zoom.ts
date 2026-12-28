// The zone map's zoom arithmetic: pure, no DOM, so Node can test it.
// A view is the factor k and the picture's offset (x, y) in the frame's CSS pixels (always <= 0).

import { decimal } from '../i18n/index.ts';

export type MapView = { k: number; x: number; y: number };

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 3;
export const ZOOM_STEP = 1.25;
export const DRAG_PX = 4;
export const VIEW_1: MapView = { k: 1, x: 0, y: 0 };

const SNAP = 1e-6;

/** Clamps the factor to [1, 3] and the offset so the picture always covers the w × h frame. */
export function clampView(v: MapView, w: number, h: number): MapView {
  let k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.k));
  if (Math.abs(k - ZOOM_MIN) < SNAP) k = ZOOM_MIN;
  if (Math.abs(k - ZOOM_MAX) < SNAP) k = ZOOM_MAX;
  const x = Math.min(0, Math.max(w - w * k, v.x));
  const y = Math.min(0, Math.max(h - h * k, v.y));
  return { k, x: x === 0 ? 0 : x, y: y === 0 ? 0 : y };
}

/** Zooms by `steps` notches keeping the frame point (px, py) over the same picture point. */
export function zoomAt(v: MapView, steps: number, px: number, py: number, w: number, h: number): MapView {
  const k2 = clampView({ k: v.k * ZOOM_STEP ** steps, x: 0, y: 0 }, w, h).k;
  const r = k2 / v.k;
  return clampView({ k: k2, x: px - (px - v.x) * r, y: py - (py - v.y) * r }, w, h);
}

/** Moves the picture by (dx, dy) frame pixels, then clamps. */
export function panBy(v: MapView, dx: number, dy: number, w: number, h: number): MapView {
  return clampView({ k: v.k, x: v.x + dx, y: v.y + dy }, w, h);
}

/** « ×1 », « ×1,6 », « ×3 »: one decimal, a French comma, no trailing « ,0 ». */
export function zoomLabel(k: number): string {
  const s = (Math.round(k * 10) / 10).toFixed(1).replace(/\.0$/, '').replace('.', decimal());
  return `×${s}`;
}
