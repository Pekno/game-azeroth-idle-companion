import { barViewOf } from '../sim/bar-cells.ts';
import { lifeSignal, onLifeEnd } from './life.ts';
import { $ } from './kit.ts';
import { screenPoint } from './screen.ts';
import { renderBar } from './menubar.ts';
import { dropAction, type DropFrom, type DropTo } from './spellbook-model.ts';
import { hideTip } from './tooltip.ts';
import type { App } from './types.ts';
import { renderWin } from './windows.ts';

/*
 * Dragging a spell onto the action bar, as in the game: press on a rotation cell of the spellbook, or on a spell of the bar,
 * move, and its icon follows the pointer. Where it is released says what happens (ui/spellbook-model.ts `dropAction`):
 *
 *   a book cell    onto a slot of the bar   `placeSpell` there
 *                  elsewhere on the bar     `placeSpell` on the first free slot
 *   a bar slot     onto another slot        `swapSlots`
 *                  off the bar              `removeSlot`
 *
 * Released anywhere else for a book cell, or on Escape, nothing changes. A press that never moves `DRAG_START_PX` is a click:
 * the click flow (pick a cell, then a slot) stays as it is, so a tap picks too. The drag holds a line's name or a slot's
 * index, never an element: the HUD may redraw mid-drag.
 */

/** How far the pointer moves, in page pixels, before a press becomes a drag. */
export const DRAG_START_PX = 5;

interface Drag {
  from: DropFrom;
  x0: number;
  y0: number;
  pointer: number;
  src: string;
  side: number;
  ghost: HTMLImageElement | null;
}

let drag: Drag | null = null;
/** The click that ends a drag is not a click on what it ended on. */
let swallow = false;

const CELL = '#wSpell [data-pick]';
const SLOT = '#abar .slot[data-slot]';

/** What a press on `el` would carry: a rotation cell of the book, or a bar slot holding a spell. */
function sourceAt(el: Element): { from: DropFrom; img: HTMLImageElement } | null {
  const cell = el.closest<HTMLElement>(CELL);
  const cimg = cell?.querySelector<HTMLImageElement>('img.px');
  if (cell && cimg) return { from: { line: cell.dataset.pick! }, img: cimg };
  const slot = el.closest<HTMLElement>(SLOT);
  const simg = slot?.querySelector<HTMLImageElement>('img.px');
  if (slot && simg) return { from: { slot: Number(slot.dataset.slot) }, img: simg };
  return null;
}

/** A slot of the bar is that slot, elsewhere on the bar is the bar, anywhere else is off. */
function targetAt(x: number, y: number): { to: DropTo; el: HTMLElement | null } {
  const el = document.elementFromPoint(x, y);
  const slot = el?.closest<HTMLElement>('#abar [data-slot]');
  if (slot) return { to: { slot: Number(slot.dataset.slot) }, el: slot };
  if (el?.closest('#abar')) return { to: 'bar', el: null };
  return { to: 'off', el: null };
}

function mark(over: HTMLElement | null): void {
  for (const el of document.querySelectorAll('#abar .drop')) if (el !== over) el.classList.remove('drop');
  over?.classList.add('drop');
}

function finish(): void {
  drag?.ghost?.remove();
  drag = null;
  mark(null);
  const scr = $('screen');
  scr.classList.remove('dragging-spell');
  for (const el of document.querySelectorAll('#abar .armed')) el.classList.remove('armed');
}

function begin(d: Drag): void {
  const ghost = document.createElement('img');
  ghost.className = 'sdrag';
  ghost.src = d.src;
  ghost.alt = '';
  ghost.draggable = false;
  ghost.style.width = ghost.style.height = `${d.side}px`;
  $('screen').append(ghost);
  d.ghost = ghost;
  $('screen').classList.add('dragging-spell');
  for (const el of document.querySelectorAll('#abar .slot')) el.classList.add('armed');
  hideTip();
}

export function bindSpellDrag(app: App): void {
  const scr = $('screen');
  const signal = lifeSignal();
  scr.addEventListener('pointerdown', (e) => {
    if (drag || e.button !== 0) return;
    const s = sourceAt(e.target as Element);
    if (s) drag = { from: s.from, x0: e.clientX, y0: e.clientY, pointer: e.pointerId, src: s.img.src, side: s.img.offsetWidth || 32, ghost: null };
  }, { signal });
  window.addEventListener('pointermove', (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.pointer) return;
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < DRAG_START_PX) return;
      begin(d);
    }
    const p = screenPoint(e.clientX, e.clientY);
    d.ghost!.style.left = `${Math.round(p.x - d.side / 2)}px`;
    d.ghost!.style.top = `${Math.round(p.y - d.side / 2)}px`;
    mark(targetAt(e.clientX, e.clientY).el);
    // A bar redrawn mid-drag loses its marks.
    if (!document.querySelector('#abar .slot.armed')) for (const el of document.querySelectorAll('#abar .slot')) el.classList.add('armed');
  }, { signal });
  window.addEventListener('pointerup', (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.pointer) return;
    if (!d.ghost) {
      drag = null;
      return;
    }
    swallow = true;
    setTimeout(() => (swallow = false), 0);
    const cmd = dropAction(d.from, targetAt(e.clientX, e.clientY).to, barViewOf(app.game).free);
    finish();
    app.ui.pick = null;
    if (cmd) app.send(cmd);
    renderBar(app);
    if (app.ui.win === 'wSpell') renderWin(app, 'wSpell');
  }, { signal });
  window.addEventListener('pointercancel', (e) => {
    if (drag && e.pointerId === drag.pointer) finish();
  }, { signal });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !drag?.ghost) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    finish();
  }, { capture: true, signal });
  scr.addEventListener('click', (e) => {
    if (!swallow) return;
    swallow = false;
    e.stopPropagation();
    e.preventDefault();
  }, { capture: true, signal });
  scr.addEventListener('dragstart', (e) => {
    if ((e.target as Element).closest?.('#wSpell, #abar')) e.preventDefault();
  }, { signal });
}

onLifeEnd(() => {
  drag = null;
  swallow = false;
});
