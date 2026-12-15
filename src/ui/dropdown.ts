import { ddKey, ddOptions, ddPlace, ddScrollTop, ddSig, dropdownHTML, DD_ROWS, DD_ROW_H, pickedOption, type DdOption, type DdState } from './dropdown-model.ts';
import { bindBars, barHTML, scrollArt, scrollWidth, syncBars } from './frame.ts';
import { $, esc } from './kit.ts';
import { lifeSignal, onLifeEnd } from './life.ts';
import { onScreenResize, rel, screenH, screenW } from './screen.ts';
import { hideTip } from './tooltip.ts';

/*
 * The game's dropdown (issue #418): the client's UIDropDownMenu in place of the browser's native select. The closed box is a button
 * (`dropdown(spec)`), its list one `#ddList` outside the windows (as `#unitMenu`), so a window's re-render does not touch it: each
 * frame `syncDropdown()` checks the open list against its box (same id, same options, same value: it stays and follows the box;
 * otherwise it closes without picking). A pick calls what `onPick` set on the box.
 */

export { dropdownHTML as dropdown };
export type { DdOption, DdSpec } from './dropdown-model.ts';

type PickFn = (value: string) => void;
const picks = new WeakMap<HTMLElement, PickFn>();
/** The list's own padding and border, added to its rows' height (the CSS's: 4 + 4 px); the `--tip-in` border is left out, and `syncDropdown` re-places the list from its real `offsetHeight` on the next frame, so the error lasts one frame. */
const PAD = 8;

/** The value a box holds now. */
export const ddValue = (el: Element | null): string => el?.getAttribute('data-value') ?? '';

/** What a pick of this box does, in place of an `onchange` (a box that is not on screen is ignored). */
export function onPick(el: HTMLElement | null, fn: PickFn): void {
  if (el) picks.set(el, fn);
}

let shown: { id: string; sig: string; opts: DdOption[]; state: DdState; box: HTMLElement } | null = null;

const list = (): HTMLElement => $('ddList');
const boxOf = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-dd="${CSS.escape(id)}"]`);
const sigOf = (box: HTMLElement): string => ddSig({ opts: box.getAttribute('data-opts'), value: box.getAttribute('data-value') });

/** Closes the list: true when it was open. */
export function closeDropdown(): boolean {
  if (!shown) return false;
  shown.box.setAttribute('aria-expanded', 'false');
  boxOf(shown.id)?.setAttribute('aria-expanded', 'false');
  shown = null;
  const l = list();
  l.hidden = true;
  l.innerHTML = '';
  return true;
}

function rows(s: NonNullable<typeof shown>): string {
  const value = ddValue(s.box);
  return s.opts.map((o, i) =>
    `<div class="ddi${o.value === value ? ' on' : ''}${o.disabled ? ' off' : ''}${i === s.state.lit ? ' lit' : ''}" role="option" aria-selected="${o.value === value}" data-v="${esc(o.value)}" data-i="${i}"><span>${esc(o.label)}</span></div>`,
  ).join('');
}

/** Fills the list for the open state and puts it by its box. */
function place(): void {
  if (!shown) return;
  const s = shown;
  const l = list();
  const scroll = l.querySelector<HTMLElement>('.ddrows');
  const keep = scroll?.scrollTop ?? 0;
  const long = s.opts.length > DD_ROWS;
  const art = scrollArt();
  l.innerHTML = long
    ? `<div class="qscroll ddrows">${rows(s)}</div>${barHTML('ddrows', [0, 0, scrollWidth(art), (DD_ROWS * DD_ROW_H) / 3], art)}`
    : rows(s);
  l.classList.toggle('long', long);
  l.style.setProperty('--ddbar', `${scrollWidth(art) * 3}px`);
  l.hidden = false;
  l.style.width = 'max-content';
  // The list widens to its widest row (rows don't wrap), at least as wide as the box, never past the screen.
  const b = rel(s.box);
  l.style.visibility = 'hidden';
  const natural = l.offsetWidth;
  const p = ddPlace({ boxTop: b.y, boxBottom: b.b, boxLeft: b.x, boxWidth: b.r - b.x, listWidth: natural, rows: s.opts.length, screenW: screenW(), screenH: screenH(), pad: PAD });
  l.style.left = `${p.left}px`;
  l.style.top = `${p.top}px`;
  l.style.width = `${p.width}px`;
  l.classList.toggle('up', p.up);
  l.style.visibility = '';
  l.querySelectorAll<HTMLElement>('.ddi').forEach((r) => {
    const t = r.firstElementChild as HTMLElement | null;
    if (t && t.scrollWidth > t.clientWidth) r.title = s.opts[Number(r.dataset.i)].label;
  });
  const sc = l.querySelector<HTMLElement>('.ddrows');
  if (sc) {
    bindBars(l);
    sc.scrollTop = ddScrollTop(s.state.lit, keep);
    syncBars(l);
  }
}

function open(box: HTMLElement): void {
  closeDropdown();
  hideTip();
  const opts = ddOptions(box.getAttribute('data-opts'));
  if (!opts.length) return;
  const value = ddValue(box);
  const picked = Math.max(0, opts.findIndex((o) => o.value === value));
  shown = { id: box.dataset.dd ?? '', sig: sigOf(box), opts, state: { open: true, lit: pickedOption(opts, value) ? picked : 0 }, box };
  box.setAttribute('aria-expanded', 'true');
  place();
}

/** Picks row `i` of the open list: the box's value and label, the list closed, the box's `onPick` called with the row's own value. */
function pick(i: number): void {
  if (!shown) return;
  const o = shown.opts[i];
  const box = boxOf(shown.id) ?? shown.box;
  closeDropdown();
  if (!o || o.disabled) return;
  box.setAttribute('data-value', o.value);
  const v = box.querySelector('.ddv');
  if (v) v.textContent = o.label;
  picks.get(box)?.(o.value);
}

/** One frame: the open list follows its box, or closes when the box is gone, hidden, or holds other options or another value. */
export function syncDropdown(): void {
  if (!shown) return;
  const box = boxOf(shown.id);
  if (!box || !box.isConnected || box.offsetParent === null || sigOf(box) !== shown.sig) {
    closeDropdown();
    return;
  }
  shown.box = box;
  const b = rel(box);
  const l = list();
  const h = l.offsetHeight;
  const up = l.classList.contains('up');
  const top = up ? b.y - h : b.b;
  if (Math.abs(parseFloat(l.style.top) - top) > 0.5 || Math.abs(parseFloat(l.style.left) - Math.max(0, Math.min(b.x, screenW() - l.offsetWidth))) > 0.5) {
    l.style.top = `${Math.max(0, Math.min(top, screenH() - h))}px`;
    l.style.left = `${Math.max(0, Math.min(b.x, screenW() - l.offsetWidth))}px`;
  }
}

/** Marks the lit row and keeps it in view. */
function light(): void {
  if (!shown) return;
  const l = list();
  l.querySelectorAll('.ddi').forEach((r, i) => r.classList.toggle('lit', i === shown!.state.lit));
  const sc = l.querySelector<HTMLElement>('.ddrows');
  if (sc) {
    sc.scrollTop = ddScrollTop(shown.state.lit, sc.scrollTop);
    syncBars(l);
  }
}

/** A key for the open list (`box` null) or for a focused closed box; true when it was used. */
function key(e: KeyboardEvent, box: HTMLElement | null): boolean {
  if (shown) {
    const idx = shown.opts.findIndex((o) => o.value === ddValue(boxOf(shown!.id) ?? shown!.box));
    const r = ddKey(shown.state, e.key, shown.opts, idx);
    if (r.act === 'none' && r.state === shown.state) return false;
    if (r.act === 'leave') {
      closeDropdown();
      return false;
    }
    if (r.act === 'close') closeDropdown();
    else if (r.act === 'pick') pick(shown.state.lit);
    else {
      shown.state = r.state;
      light();
    }
    return true;
  }
  if (!box) return false;
  const opts = ddOptions(box.getAttribute('data-opts'));
  const r = ddKey({ open: false, lit: -1 }, e.key, opts, opts.findIndex((o) => o.value === ddValue(box)));
  if (!r.state.open) return false;
  open(box);
  return true;
}

/** The clicks and keys of the game's dropdowns. */
export function bindDropdowns(): void {
  const signal = lifeSignal();
  $('screen').addEventListener('click', (e) => {
    const t = e.target as Element;
    const row = t.closest<HTMLElement>('#ddList .ddi');
    if (row) {
      e.stopPropagation();
      if (!row.classList.contains('off')) pick(Number(row.dataset.i));
      return;
    }
    // The list's own scroll bar keeps its click (arrows, track), the list stays open.
    if (t.closest('#ddList .qbar')) return;
    if (t.closest('#ddList')) {
      e.stopPropagation();
      return;
    }
    const box = t.closest<HTMLElement>('[data-dd]');
    if (box) {
      e.stopPropagation();
      if (shown && shown.id === box.dataset.dd) closeDropdown();
      else open(box);
      return;
    }
    closeDropdown();
  }, { capture: true, signal });
  document.addEventListener('keydown', (e) => {
    if (shown) {
      if (key(e, null)) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    const box = (e.target as Element | null)?.closest<HTMLElement>('[data-dd]') ?? null;
    if (box && key(e, box)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, { capture: true, signal });
  onScreenResize(() => void closeDropdown());
}

onLifeEnd(() => {
  shown = null;
});
