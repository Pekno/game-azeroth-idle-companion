import type { Sprite } from '../render/actor.ts';
import { flyerShadow } from '../render/flight.ts';
import { groundColors } from './labels.ts';
import type { Ws } from './shell.ts';

/*
 * The one builder of the workshop's "a canvas with a label" cells, strips and grids. A cell is a box of sprite pixels
 * (the caller's size, so a grid is uniform) painted at the global zoom on the picked ground, the sprite's feet on the
 * bottom-centre line. A cell off screen, or in a hidden panel, is not painted (IntersectionObserver); a still cell is
 * painted once per zoom, ground and sheet reload.
 */

/** A size in sprite pixels: fixed, or read at each paint (a sheet may still be loading when the cell is built). */
export type Dim = number | (() => number);

export interface CellSpec {
  /** Under the canvas. */
  label?: string;
  labelColor?: string;
  /** The box, in sprite pixels; `h` defaults to `w`. Not read by a thumbnail (`fit`). */
  w?: Dim;
  h?: Dim;
  /**
   * A thumbnail: the box is this many CSS pixels square whatever the zoom, and the sprite is scaled to fit in it (by a
   * whole factor up to the zoom when it is small, down when it is larger than the box), centred, its feet on the ground line.
   */
  fit?: number;
  /** The sprite at `now`; null (a sheet still loading) paints just the ground. */
  draw: (now: number) => Sprite | null | undefined;
  /** The sprite floats this many sprite pixels above the ground line, with a flyer's shadow on it. */
  air?: number;
  /** The drawing never changes (a single frame): painted once per zoom, ground and reload. */
  still?: boolean;
  selected?: boolean;
  onClick?: () => void;
  title?: string;
  /** Free data attributes on the cell's box (`data-<k>`). */
  data?: Record<string, string>;
}

export interface CellHost {
  /** Appends a cell (box, canvas, label) to `parent` and returns its box. */
  cell(parent: HTMLElement, spec: CellSpec): HTMLElement;
  /** Appends a wrapping row of cells to `parent`. */
  strip(parent: HTMLElement): HTMLElement;
  /** Appends a heading, the optional tools (bake buttons) and a strip; returns the strip. */
  titled(parent: HTMLElement, title: string, tools?: HTMLElement): HTMLElement;
  /** Paints what is visible and due. Call it from the owning panel's `frame`. */
  paint(now: number): void;
  /** Makes every still cell paint again (a sheet was reloaded). */
  invalidate(): void;
  /** Forgets every cell (the owner emptied its DOM). */
  clear(): void;
}

interface Cell {
  cv: HTMLCanvasElement;
  spec: CellSpec;
  visible: boolean;
  /** What the last complete paint was made for; null: paint again. */
  stamp: string | null;
}

const dim = (d: Dim): number => (typeof d === 'function' ? d() : d);

/** A box that fits a sprite with room around: its larger side plus `pad`, at least `min`. */
export const boxOf = (sp: Sprite | null | undefined, pad = 16, min = 72): number => (sp ? Math.max(min, Math.max(sp.c.width, sp.c.height) + pad) : min);

/** Cells whose box and sprite are the same size as the caller's own `Ws` zoom and ground need. */
export function createCells(ws: Ws): CellHost {
  const cells: Cell[] = [];
  const byCanvas = new Map<Element, Cell>();
  let rev = 0;
  let io: IntersectionObserver | null = null;
  const observer = (): IntersectionObserver =>
    (io ??= new IntersectionObserver((entries) => {
      for (const e of entries) {
        const c = byCanvas.get(e.target);
        if (c) c.visible = e.isIntersecting;
      }
    }, { rootMargin: '200px' }));

  /**
   * The canvas at its box's size, whether it is painted or not: a cell off screen keeps its size too, so the page does
   * not jump when it scrolls in. A resize clears the canvas, so the cell is painted again.
   */
  function resize(c: Cell, zoom: number): void {
    const { spec } = c;
    const w = spec.fit ?? dim(spec.w ?? 72) * zoom;
    const h = spec.fit ?? dim(spec.h ?? spec.w ?? 72) * zoom;
    if (c.cv.width !== w || c.cv.height !== h) {
      c.cv.width = w;
      c.cv.height = h;
      c.stamp = null;
    }
  }

  /** A thumbnail (`fit`): a fixed box in CSS pixels, the sprite scaled to fit. */
  function paintThumb(c: Cell, now: number, zoom: number, ground: string, side: number): void {
    const { spec } = c;
    const stamp = `fit${side}|${zoom}|${ground}|${rev}`;
    if (spec.still && c.stamp === stamp) return;
    const cv = c.cv;
    if (cv.width !== side || cv.height !== side) {
      cv.width = side;
      cv.height = side;
    }
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const [sky, floor] = groundColors(ground);
    const feet = side - 10;
    g.fillStyle = sky;
    g.fillRect(0, 0, side, side);
    g.fillStyle = floor;
    g.fillRect(0, feet - 3, side, side);
    const sp = spec.draw(now);
    if (!sp || !sp.c.width || !sp.c.height) {
      c.stamp = null;
      return;
    }
    const room = Math.min((side - 8) / sp.c.width, (side - 14) / sp.c.height);
    const k = room >= 1 ? Math.min(Math.floor(room), zoom) : room;
    const below = sp.c.height - sp.ay;
    g.drawImage(sp.c, Math.round((side - sp.c.width * k) / 2), Math.round(feet + below * k - sp.c.height * k), Math.round(sp.c.width * k), Math.round(sp.c.height * k));
    c.stamp = stamp;
  }

  function paintCell(c: Cell, now: number, zoom: number, ground: string): void {
    const { spec } = c;
    if (spec.fit) return paintThumb(c, now, zoom, ground, spec.fit);
    const w = dim(spec.w ?? 72);
    const h = dim(spec.h ?? spec.w ?? 72);
    const stamp = `${zoom}|${ground}|${rev}|${w}x${h}`;
    if (spec.still && c.stamp === stamp) return;
    const cv = c.cv;
    if (cv.width !== w * zoom || cv.height !== h * zoom) {
      cv.width = w * zoom;
      cv.height = h * zoom;
    }
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const [sky, floor] = groundColors(ground);
    const feet = h - 6;
    g.fillStyle = sky;
    g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = floor;
    g.fillRect(0, (feet - 2) * zoom, cv.width, cv.height);
    const sp = spec.draw(now);
    if (!sp) {
      c.stamp = null;
      return;
    }
    const air = spec.air ?? 0;
    if (air) {
      g.save();
      g.scale(zoom, zoom);
      flyerShadow(g, w / 2, feet, 1, sp.c.width);
      g.restore();
    }
    g.drawImage(sp.c, Math.round((w / 2 - sp.ax) * zoom), Math.round((feet - air - sp.ay) * zoom), sp.c.width * zoom, sp.c.height * zoom);
    c.stamp = stamp;
  }

  return {
    cell(parent, spec) {
      const box = document.createElement('div');
      box.className = 'cell';
      if (spec.selected) box.classList.add('sel');
      for (const [k, v] of Object.entries(spec.data ?? {})) box.dataset[k] = v;
      const cv = document.createElement('canvas');
      if (spec.onClick) {
        box.classList.add('click');
        box.onclick = spec.onClick;
      }
      if (spec.title) box.title = spec.title;
      box.appendChild(cv);
      if (spec.label !== undefined) {
        const lab = document.createElement('span');
        lab.className = 'lab';
        lab.textContent = spec.label;
        if (spec.labelColor) lab.style.color = spec.labelColor;
        box.appendChild(lab);
      }
      parent.appendChild(box);
      const c: Cell = { cv, spec, visible: false, stamp: null };
      resize(c, ws.state.zoom);
      cells.push(c);
      byCanvas.set(cv, c);
      observer().observe(cv);
      return box;
    },
    strip(parent) {
      const row = document.createElement('div');
      row.className = 'strip';
      parent.appendChild(row);
      return row;
    },
    titled(parent, title, tools) {
      const h = document.createElement('h3');
      h.textContent = title;
      parent.appendChild(h);
      if (tools) parent.appendChild(tools);
      const row = document.createElement('div');
      row.className = 'strip';
      parent.appendChild(row);
      return row;
    },
    paint(now) {
      const { zoom, ground } = ws.state;
      for (const c of cells) {
        if (c.visible) paintCell(c, now, zoom, ground);
        else resize(c, zoom);
      }
    },
    invalidate() {
      rev++;
    },
    clear() {
      io?.disconnect();
      io = null;
      cells.length = 0;
      byCanvas.clear();
    },
  };
}
