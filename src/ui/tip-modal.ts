import type { TipId } from '../save/sanitize/tips.ts';
import { cbx, esc } from './kit.ts';
import { tipTexts, type TipText } from './tip-text.ts';
import type { App } from './types.ts';

/*
 * The tutorial tips' modal (issue #161): the client's dialog, centred over a dimmed scene, for the three key moments (the first
 * fight, the first death, the first talent point). Several tips due together are one dialog, a section each. The game holds while
 * it is up (ui/app.ts: the time is dropped, never caught up, as the reading hold does). No close ×, and a click on the veil does
 * nothing: « Compris » (or Escape, or Enter) closes it, with the box « Ne plus afficher les conseils » read at that moment.
 * It takes every key while it is up, as the release notes do (ui/notes.ts). Its own veil, not the game's `#veil`.
 */

/** Is the modal up? */
export const tipModalOpen = (): boolean => !!document.getElementById('tipVeil');

/** The body's lines, the one gold term lit (`gold` occurs in the body: tests/unit/tips.test.ts). */
function bodyHtml(t: TipText): string {
  const lit = (s: string): string => {
    const html = esc(s);
    return t.gold ? html.split(esc(t.gold)).join(`<span class="tgold">${esc(t.gold)}</span>`) : html;
  };
  return t.body.split('\n').map((l) => `<p>${lit(l)}</p>`).join('');
}

/** The dialog's inside: a header, one section per tip (its icon, its title, its body), then the foot. `icons` gives each tip's picture URL. */
export function tipModalHTML(texts: Record<TipId, TipText>, ids: readonly TipId[], icons: Partial<Record<TipId, string>> = {}): string {
  const head = ids.length > 1 ? 'Conseils' : 'Conseil';
  const sections = ids
    .map((id) => {
      const t = texts[id];
      const icon = icons[id];
      return `<section class="tsec"><span class="tico">${icon ? `<img src="${esc(icon)}" alt="">` : ''}</span><div class="ttxt"><div class="ttitle">${esc(t.title)}</div>${bodyHtml(t)}</div></section>`;
    })
    .join('');
  return `<div class="wt"><span class="wtt">${head}</span></div><div class="tbody">${sections}</div><div class="tfoot"><div class="dr" id="tipOff">${cbx(false)}<span>Ne plus afficher les conseils</span></div><span class="tmuted">Retrouve-le dans l’Aide</span><button class="btn" id="tipOk">Compris</button></div>`;
}

let close: ((off?: boolean) => void) | null = null;

/** Closes the modal as « Compris » (the hidden tab, the idle close); the box keeps what it was ticked as. */
export function closeTipModal(): void {
  close?.();
}

/**
 * Shows the tips `ids` on `host` and calls `onClose(off)` once closed (`off`: « Ne plus afficher » was ticked). A no-op
 * when one is already up.
 */
export function showTipModal(host: HTMLElement, app: App, ids: readonly TipId[], onClose: (off: boolean) => void): void {
  if (tipModalOpen() || !ids.length) return;
  const texts = tipTexts(app.game.content);
  const icons: Partial<Record<TipId, string>> = {};
  for (const id of ids) {
    const icon = texts[id].icon;
    if (icon) icons[id] = icon(app);
  }
  const veil = document.createElement('div');
  veil.className = 'tveil';
  veil.id = 'tipVeil';
  veil.innerHTML = `<div class="pop tdlg" id="tipDialog" role="dialog" aria-modal="true" aria-label="Conseil">${tipModalHTML(texts, ids, icons)}</div>`;
  host.appendChild(veil);
  veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
  const box = veil.querySelector<HTMLElement>('#tipOff')!;
  const cb = box.querySelector<HTMLElement>('.cbx')!;
  let off = false;
  box.onclick = () => {
    off = !off;
    cb.classList.toggle('on', off);
  };
  const ok = veil.querySelector<HTMLButtonElement>('#tipOk')!;
  const done = (): void => {
    window.removeEventListener('keydown', onKey, true);
    veil.remove();
    close = null;
    onClose(off);
  };
  // Capture on the window, ahead of every other listener (the Game Menu's Escape included): the keys are the dialog's while it is up.
  function onKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault();
      done();
    }
  }
  window.addEventListener('keydown', onKey, true);
  close = done;
  ok.onclick = done;
  ok.focus();
}
