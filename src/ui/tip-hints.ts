import { markTipsSeen } from '../save/storage.ts';
import type { TipId } from '../save/sanitize/tips.ts';
import { $, esc } from './kit.ts';
import { onScreenResize, rel, screenH, screenW } from './screen.ts';
import { hintDue } from './tips-model.ts';
import { tipTexts } from './tip-text.ts';
import { tipModalOpen } from './tip-modal.ts';
import type { App, WinId } from './types.ts';

/*
 * The tutorial tips' window hints (issue #161): the first time one of 9 windows opens, a small bubble sits beside it, outside its frame,
 * and points at one control. It never pauses anything, stays until « Compris », a click on it or the window closing, and each of those
 * marks it seen. The text is in ui/tip-text.ts. A missing anchor skips the hint, with no error. A window can have a further hint (the map's, for its auto-travel box):
 * it takes the place of the one before once that one is read.
 */

export type HintWin = 'wSpell' | 'wGuild' | 'wTalent' | 'wLfg' | 'wAdv' | 'wQuest' | 'wMap' | 'wTrade' | 'wPet';

/** A hint's key, its id less `hint.`: its window, or `<window>.<name>` for a window's further hint. */
type HintKey = HintWin | 'wMap.auto';

/** The control each hint points at (a CSS selector inside its window). */
export const HINTS: Record<HintKey, { anchor: string }> = {
  wSpell: { anchor: '.bcell.rotation' },
  wGuild: { anchor: '[data-eval]' },
  wTalent: { anchor: '[data-tact="learn"]' },
  wLfg: { anchor: '#find' },
  wAdv: { anchor: '#advLoot' },
  wQuest: { anchor: '.qr' },
  wMap: { anchor: '.mz' },
  'wMap.auto': { anchor: '.mzauto' },
  wTrade: { anchor: '.trow[data-tsel]' },
  wPet: { anchor: '.trow[data-psel]' },
};

/** The bubble's width and its gap to the window's frame, in screen pixels. */
export const HINT_W = 220;
export const HINT_GAP = 10;
/** The bubble's height, as a placement estimate (the real one is read once it is drawn). */
const HINT_H = 120;

interface Box { x: number; y: number; r: number; b: number }
export type HintSide = 'right' | 'left' | 'below';

/** Which side of the window the bubble takes: the one with more room to the screen's edge (and at least its width), else under the window's foot. */
export function hintSide(win: Box, _anchor: Box, sw: number, w = HINT_W): HintSide {
  const right = sw - win.r - HINT_GAP;
  const left = win.x - HINT_GAP;
  const need = w;
  if (right >= need && right >= left) return 'right';
  if (left >= need) return 'left';
  if (right >= need) return 'right';
  return 'below';
}

const isHintWin = (w: WinId): w is HintWin => w in HINTS;
const anchorOf = (id: TipId): string => HINTS[id.slice('hint.'.length) as HintKey].anchor;

let shown: { win: HintWin; id: TipId; el: HTMLElement; app: App } | null = null;

/** The hint's window, when one is up. */
export const hintShown = (): HintWin | null => shown?.win ?? null;

function seen(): void {
  if (!shown) return;
  const { id, app } = shown;
  app.tips.seen.add(id);
  markTipsSeen([id], app.game.content);
}

/** Takes the bubble down; `mark` records it as seen (« Compris », a click, the window closing). */
function end(mark: boolean): void {
  if (!shown) return;
  if (mark) seen();
  shown.el.remove();
  shown = null;
}

/** Hides the hint without marking it seen (a modal opening, the tips switched off); a closed window marks it (`hideHint(true)`). */
export function hideHint(mark = false): void {
  end(mark);
}

/** Puts the bubble beside its window, at the control's height, its arrow toward the control. */
export function placeHint(): void {
  if (!shown) return;
  const { win, id, el } = shown;
  const w = $(win);
  const a = w.querySelector<HTMLElement>(anchorOf(id));
  if (w.hidden || !a) return;
  const ar = rel(a);
  const sw = screenW();
  // The window's box holds what it draws beyond its frame (the map's panel of zones hangs beside its picture): the bubble goes outside all of it.
  const fr = rel(w);
  let wr = { ...fr, r: Math.max(fr.r, fr.x + w.scrollWidth), b: Math.max(fr.b, fr.y + w.scrollHeight) };
  let side = hintSide(wr, ar, sw);
  // No room beside the whole of it (the map at 1152) and the control is in such a panel: beside that panel, over the frame, never over the control.
  if (side === 'below' && ar.x >= fr.r) {
    let part = a;
    while (part.parentElement && part.parentElement !== w) part = part.parentElement;
    const pr = rel(part);
    const s = hintSide(pr, ar, sw);
    if (s !== 'below') [wr, side] = [pr, s];
  }
  const h = el.offsetHeight || HINT_H;
  // The bubble stays above the bars along the screen's foot (the action bar, the outing bar), whatever the control's height,
  // except a bar the control itself lies over (the map's box at 1152 is drawn on the outing bar): the window covers it there, so it holds the bubble up for nothing.
  const floor = Math.min(screenH() - 4, ...['bbar', 'trip'].map((id) => {
    const b = document.getElementById(id);
    if (!b || b.hidden) return Infinity;
    const br = rel(b);
    return ar.x < br.r && br.x < ar.r && ar.y < br.b && br.y < ar.b ? Infinity : br.y - 4;
  }));
  let x: number;
  let y: number;
  if (side === 'below') {
    x = Math.max(4, Math.min(sw - HINT_W - 4, wr.x));
    y = Math.min(floor - h, wr.b + HINT_GAP);
  } else {
    x = side === 'right' ? wr.r + HINT_GAP : wr.x - HINT_GAP - HINT_W;
    y = Math.max(4, Math.min(floor - h, (ar.y + ar.b) / 2 - 24));
  }
  el.dataset.side = side;
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
  // The arrow points at the control's middle, along the bubble's inner edge.
  const along = side === 'below' ? (ar.x + ar.r) / 2 - x : (ar.y + ar.b) / 2 - y;
  el.style.setProperty('--arrow', `${Math.round(Math.max(12, Math.min((side === 'below' ? HINT_W : h) - 12, along)))}px`);
}

/** Shows the window's hint when it is due and its anchor exists (called after a window opens). */
export function showHint(app: App, win: WinId): void {
  hideHint(false);
  if (!isHintWin(win) || tipModalOpen()) return;
  const id = hintDue(app.tips, win);
  if (!id) return;
  const w = $(win);
  if (!w.querySelector(anchorOf(id))) return;
  const t = tipTexts(app.game.content)[id];
  const el = document.createElement('div');
  el.className = 'pop thint';
  el.id = 'tipHint';
  el.setAttribute('role', 'note');
  el.innerHTML = `<div class="thtitle">${esc(t.title)}</div><p>${esc(t.body)}</p><button class="btn" id="tipHintOk">Compris</button>`;
  $('screen').appendChild(el);
  shown = { win, id, el, app };
  // Read: the window's next hint, if it has one, takes its place.
  el.onclick = () => {
    end(true);
    showHint(app, win);
  };
  placeHint();
  el.animate([{ borderColor: '#ffd85a' }, { borderColor: '#6b5320' }, { borderColor: '#ffd85a' }, { borderColor: '#6b5320' }], { duration: 1200, easing: 'ease-in-out' });
}

/** A window re-rendered: its anchor may have moved. */
export function refreshHint(): void {
  if (!shown) return;
  if (!$(shown.win).querySelector(anchorOf(shown.id))) return;
  placeHint();
}

onScreenResize(placeHint);
