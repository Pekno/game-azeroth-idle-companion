import { tr } from '../i18n/index.ts';
import { countOf } from '../sim/player.ts';
import type { SlotKey } from '../sim/types.ts';
import { askConfirm } from './confirm.ts';
import { $, link } from './kit.ts';
import { screenPoint } from './screen.ts';
import { hideTip } from './tooltip.ts';
import type { App } from './types.ts';
import { renderWin } from './windows.ts';
import { onLifeEnd } from './life.ts';
import { lifeSignal } from './life.ts';

/*
 * Dragging an item, as in the game: press on an item of the bag window or on a piece worn in the character window, move, and
 * its icon follows the pointer. Where it is released says what happens (the sim decides: sim/player.ts):
 *
 *   from a bag cell    onto a bag cell             `moveBagItem`: it moves, tops up a stack of the same item, or swaps
 *                      onto a slot of the doll     `equip` with that slot: it is put on there, if it goes there
 *                      elsewhere on the character  `equip`: in the slot that suits the hero best
 *                      onto the world (the scene)  the client's « Détruire [objet] ? », then `destroyItem` on « Oui »
 *   from a worn piece  onto a bag cell             `unequip` with that cell: taken off there (onto an item that goes in its slot, a swap)
 *                      elsewhere on the bags       `unequip`: into the first free cell
 *                      onto another slot           `moveWorn`: the two slots swap (a ring to the other finger)
 *
 * Released anywhere else (another window, the HUD), or on Escape, the item stays where it was. A press without a move does
 * nothing: a bag item has no box (#102, as the client), a right click acts.
 * Pointer events, so a finger drags too. The bag's cells say where they are with `data-cell` (ui/windows.ts itemCell), the
 * doll's slots with `data-slot` (ui/character.ts dollSlot; the inspected person's doll is another window, and is not dragged).
 */

/** How far the pointer moves, in page pixels, before a press becomes a drag. */
export const DRAG_START_PX = 5;

/** What is carried: an item of the bag by its cell, or a worn piece by its slot. */
type Source = { cell: number } | { slot: SlotKey };

/** Where it is released: a bag cell, a slot of the doll, the character window, the bags, the world, or nowhere of use. */
type Target = { cell: number } | { slot: SlotKey } | { on: 'char' | 'bags' | 'world' } | null;

interface Drag {
  from: Source;
  /** Where the press was, in page pixels. */
  x0: number;
  y0: number;
  pointer: number;
  /** The icon's picture and its side on the screen. */
  src: string;
  side: number;
  /** The icon under the pointer, once the press has become a drag. */
  ghost: HTMLImageElement | null;
}

let drag: Drag | null = null;
/** The click that ends a drag is not a click on what it ended on. */
let swallow = false;

const CELL = '#wBag .bslot[data-cell]';
/** The hero's slots (the two the game doesn't have are `.off`, with no `data-slot`). */
const SLOT = '#wChar .dslot[data-slot]';

const cellEl = (cell: number): HTMLElement | null => document.querySelector<HTMLElement>(`${CELL}[data-cell="${cell}"]`);
const slotEl = (slot: SlotKey): HTMLElement | null => document.querySelector<HTMLElement>(`${SLOT}[data-slot="${slot}"]`);
const sourceEl = (s: Source): HTMLElement | null => ('cell' in s ? cellEl(s.cell) : slotEl(s.slot));

/** What a press on `el` would carry: a bag cell with an item in it, or a slot of the doll with a piece in it. */
function sourceAt(el: Element): { from: Source; img: HTMLImageElement } | null {
  const cell = el.closest<HTMLElement>(CELL);
  const bic = cell?.querySelector<HTMLImageElement>('img.bic');
  if (cell && bic) return { from: { cell: Number(cell.dataset.cell) }, img: bic };
  const slot = el.closest<HTMLElement>(SLOT);
  const dic = slot?.querySelector<HTMLImageElement>('img.dic');
  if (slot && dic) return { from: { slot: slot.dataset.slot as SlotKey }, img: dic };
  return null;
}

/** What lies under a point of the page, and the element to light there (a cell or a slot; null for a window). */
function targetAt(x: number, y: number): { to: Target; el: HTMLElement | null } {
  const el = document.elementFromPoint(x, y);
  const cell = el?.closest<HTMLElement>(CELL);
  if (cell) return { to: { cell: Number(cell.dataset.cell) }, el: cell };
  const slot = el?.closest<HTMLElement>(SLOT);
  if (slot) return { to: { slot: slot.dataset.slot as SlotKey }, el: slot };
  if (el?.closest('#wChar')) return { to: { on: 'char' }, el: null };
  if (el?.closest('#wBag .bframe, #bagbar')) return { to: { on: 'bags' }, el: null };
  // The world: the scene's canvas, or a name over a head on it (the plates lie over the scene).
  if (el?.matches('canvas.world') || el?.closest('#plates')) return { to: { on: 'world' }, el: null };
  return { to: null, el: null };
}

const same = (a: Source, b: Target): boolean => !!b && (('cell' in a && 'cell' in b && a.cell === b.cell) || ('slot' in a && 'slot' in b && a.slot === b.slot));

function mark(over: HTMLElement | null): void {
  for (const el of document.querySelectorAll('.bslot.drop, .dslot.drop')) if (el !== over) el.classList.remove('drop');
  over?.classList.add('drop');
}

/** The carried item's own place stays dimmed, whatever was drawn again meanwhile. */
function dim(from: Source | null): void {
  for (const el of document.querySelectorAll('.bslot.dragging, .dslot.dragging')) el.classList.remove('dragging');
  if (from) sourceEl(from)?.classList.add('dragging');
}

/** Ends the drag without a drop: everything is as it was. */
function end(app: App): void {
  drag?.ghost?.remove();
  drag = null;
  mark(null);
  dim(null);
  $('screen').classList.remove('dragging-item');
  if (app.ui.bagDrag >= 0) {
    app.ui.bagDrag = -1;
    if (app.ui.bag) renderWin(app, 'wBag');
  }
}

/** The pointer has moved far enough: the icon leaves its place (dimmed there) and follows the pointer. */
function begin(app: App, d: Drag): void {
  const ghost = document.createElement('img');
  ghost.className = 'bdrag';
  ghost.src = d.src;
  ghost.alt = '';
  ghost.draggable = false;
  ghost.style.width = ghost.style.height = `${d.side}px`;
  $('screen').append(ghost);
  d.ghost = ghost;
  if ('cell' in d.from) app.ui.bagDrag = d.from.cell;
  dim(d.from);
  $('screen').classList.add('dragging-item');
  hideTip();
}

/** The release: the command the pair (from, to) stands for, if any. */
function drop(app: App, from: Source, to: Target): void {
  if (!to || same(from, to)) return;
  if ('cell' in from) {
    // The item's index in the bag as it is now (loot may have come in since the press).
    const bagIndex = Number(cellEl(from.cell)?.dataset.bi ?? -1);
    if ('cell' in to) app.send({ type: 'moveBagItem', from: from.cell, to: to.cell });
    else if (bagIndex < 0) return;
    else if ('slot' in to) app.send({ type: 'equip', bagIndex, slot: to.slot });
    else if (to.on === 'char') app.send({ type: 'equip', bagIndex });
    else if (to.on === 'world') askDestroy(app, bagIndex);
    return;
  }
  if ('cell' in to) app.send({ type: 'unequip', slot: from.slot, cell: to.cell });
  else if ('slot' in to) app.send({ type: 'moveWorn', from: from.slot, to: to.slot });
  else if (to.on === 'bags') app.send({ type: 'unequip', slot: from.slot });
}

/**
 * The client's question for an item dropped on the world: « Détruire [objet] ? » (with its count), at any time. On « Oui » the
 * item is found again by itself (loot may have moved the bag meanwhile); gone by then, nothing happens.
 */
function askDestroy(app: App, bagIndex: number): void {
  const it = app.game.player.bag[bagIndex];
  if (!it) return;
  const n = countOf(it);
  askConfirm(tr`Détruire ${link(it)}${n > 1 ? ` ×${n}` : ''} ?`, () => {
    const at = app.game.player.bag.indexOf(it);
    if (at >= 0) app.send({ type: 'destroyItem', bagIndex: at });
  });
}

export function bindBagDrag(app: App): void {
  const scr = $('screen');
  const signal = lifeSignal();
  scr.addEventListener('pointerdown', (e) => {
    if (drag || e.button !== 0) return;
    const s = sourceAt(e.target as Element);
    if (s) drag = { from: s.from, x0: e.clientX, y0: e.clientY, pointer: e.pointerId, src: s.img.src, side: s.img.offsetWidth, ghost: null };
  }, { signal });
  window.addEventListener('pointermove', (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.pointer) return;
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < DRAG_START_PX) return;
      begin(app, d);
    }
    const p = screenPoint(e.clientX, e.clientY);
    d.ghost!.style.left = `${Math.round(p.x - d.side / 2)}px`;
    d.ghost!.style.top = `${Math.round(p.y - d.side / 2)}px`;
    const over = targetAt(e.clientX, e.clientY);
    mark(same(d.from, over.to) ? null : over.el);
    if (!sourceEl(d.from)?.classList.contains('dragging')) dim(d.from);
  }, { signal });
  window.addEventListener('pointerup', (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.pointer) return;
    if (!d.ghost) {
      drag = null;
      return;
    }
    // The click the browser sends after this release belongs to the drag.
    swallow = true;
    setTimeout(() => (swallow = false), 0);
    drop(app, d.from, targetAt(e.clientX, e.clientY).to);
    app.ui.bagDrag = -1;
    d.ghost.remove();
    drag = null;
    mark(null);
    dim(null);
    scr.classList.remove('dragging-item');
    if (app.ui.bag) renderWin(app, 'wBag');
  }, { signal });
  window.addEventListener('pointercancel', (e) => {
    if (drag && e.pointerId === drag.pointer) end(app);
  }, { signal });
  // Escape puts the item back, and is not the Game Menu's while an item is carried.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !drag?.ghost) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      end(app);
    },
    { capture: true, signal },
  );
  scr.addEventListener(
    'click',
    (e) => {
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
      e.preventDefault();
    },
    { capture: true, signal },
  );
  // The browser's own picture drag would take the pointer away.
  scr.addEventListener('dragstart', (e) => {
    if ((e.target as Element).closest?.('#wBag, #wChar')) e.preventDefault();
  }, { signal });
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  drag = null;
  swallow = false;
});
