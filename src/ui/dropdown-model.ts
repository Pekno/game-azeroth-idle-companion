/*
 * The dropdown's model (pure, no DOM, like calendar-model.ts): the closed box's HTML, the options it carries, the keys' state machine,
 * where the list opens and how it scrolls. The DOM side is `ui/dropdown.ts`.
 */

import { tr } from '../i18n/index.ts';
export interface DdOption { value: string; label: string; disabled?: boolean }

export interface DdSpec {
  id: string;
  options: DdOption[];
  value: string;
  ariaLabel: string;
  title?: string;
  /** Extra classes, with a leading space (` advpick`). */
  cls?: string;
  /** `data-<key>` attributes of the box. */
  data?: Record<string, string>;
}

/** Rows the open list shows at most; a longer list scrolls. */
export const DD_ROWS = 10;
/** One row's height, in screen pixels. */
export const DD_ROW_H = 20;

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]);

/** The option the box shows: the one of `value`, else the first enabled one (as a native select does), else the first. */
export function pickedOption(options: readonly DdOption[], value: string): DdOption | undefined {
  return options.find((o) => o.value === value) ?? options.find((o) => !o.disabled) ?? options[0];
}

/** The closed box. A value not in the options shows (and carries) the first enabled one. */
export function dropdownHTML(spec: DdSpec): string {
  const picked = pickedOption(spec.options, spec.value);
  const label = picked?.label ?? '';
  const data = Object.entries(spec.data ?? {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<button type="button" class="sel dd${spec.cls ?? ''}" id="${esc(spec.id)}" data-dd="${esc(spec.id)}" data-value="${esc(picked?.value ?? '')}" `
    + `data-opts="${esc(JSON.stringify(spec.options))}" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(spec.ariaLabel)}" `
    + `${tr`title="${esc(spec.title ?? label)}"${data}>`}<span class="ddv">${esc(label)}</span></button>`;
}

/** The options a box carries in its `data-opts`; anything unreadable is no options. */
export function ddOptions(json: string | null | undefined): DdOption[] {
  try {
    const v: unknown = JSON.parse(json ?? '[]');
    if (!Array.isArray(v)) return [];
    return v.flatMap((o): DdOption[] => {
      if (!o || typeof o !== 'object') return [];
      const r = o as Record<string, unknown>;
      if (typeof r.value !== 'string' || typeof r.label !== 'string') return [];
      return [r.disabled ? { value: r.value, label: r.label, disabled: true } : { value: r.value, label: r.label }];
    });
  } catch {
    return [];
  }
}

/** What the frame check compares: the box's options and value. */
export function ddSig(attrs: { opts: string | null | undefined; value: string | null | undefined }): string {
  return `${attrs.opts ?? ''}|${attrs.value ?? ''}`;
}

export interface DdState { open: boolean; lit: number }
export type DdAct = 'none' | 'pick' | 'close' | 'leave';

/** The next enabled row from `from` going `dir`, or -1 when there is none (the ends stop, no wrap). */
function step(opts: readonly DdOption[], from: number, dir: 1 | -1): number {
  for (let i = from + dir; i >= 0 && i < opts.length; i += dir) if (!opts[i].disabled) return i;
  return -1;
}

/** A key, in a closed or an open dropdown: the new state and what the DOM side does (pick the lit row, close, let Tab go). */
export function ddKey(state: DdState, key: string, opts: readonly DdOption[], picked: number): { state: DdState; act: DdAct } {
  if (!state.open) {
    if (key === 'Enter' || key === ' ' || key === 'ArrowDown') return { state: { open: true, lit: picked }, act: 'none' };
    return { state, act: 'none' };
  }
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const dir = key === 'ArrowDown' ? 1 : -1;
    const from = state.lit < 0 && dir < 0 ? opts.length : state.lit;
    const next = step(opts, from, dir);
    return { state: next < 0 ? state : { open: true, lit: next }, act: 'none' };
  }
  if (key === 'Enter' || key === ' ') {
    const ok = state.lit >= 0 && state.lit < opts.length && !opts[state.lit].disabled;
    return ok ? { state: { open: false, lit: state.lit }, act: 'pick' } : { state, act: 'none' };
  }
  if (key === 'Escape') return { state: { open: false, lit: state.lit }, act: 'close' };
  if (key === 'Tab') return { state: { open: false, lit: state.lit }, act: 'leave' };
  return { state, act: 'none' };
}

export interface DdPlaceIn {
  boxTop: number; boxBottom: number; boxLeft: number; boxWidth: number;
  listWidth: number; rows: number; screenW: number; screenH: number;
  /** The list's own vertical padding and border, added to its rows' height. */
  pad: number;
}
export interface DdPlaced { left: number; top: number; width: number; up: boolean; shown: number; height: number }

/** Where the list opens: under the box when it fits, else above, else the side with more room; as wide as the box or its widest row, kept on screen. */
export function ddPlace(i: DdPlaceIn): DdPlaced {
  const shown = Math.min(i.rows, DD_ROWS);
  const height = shown * DD_ROW_H + i.pad;
  const below = i.screenH - i.boxBottom;
  const above = i.boxTop;
  const up = height <= below ? false : height <= above ? true : above > below;
  const width = Math.min(Math.max(i.boxWidth, i.listWidth), i.screenW);
  const left = Math.max(0, Math.min(i.boxLeft, i.screenW - width));
  const rawTop = up ? i.boxTop - height : i.boxBottom;
  const top = Math.max(0, Math.min(rawTop, i.screenH - height));
  return { left, top, width, up, shown, height };
}

/** The scroll (px) that keeps row `lit` inside the window of `DD_ROWS` rows. */
export function ddScrollTop(lit: number, scrollTop: number): number {
  if (lit < 0) return scrollTop;
  const top = lit * DD_ROW_H;
  const view = DD_ROWS * DD_ROW_H;
  if (top < scrollTop) return top;
  if (top + DD_ROW_H > scrollTop + view) return top + DD_ROW_H - view;
  return scrollTop;
}
