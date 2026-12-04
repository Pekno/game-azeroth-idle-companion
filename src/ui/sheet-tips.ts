import { $, esc } from './kit.ts';
import { hideTip, placeTip } from './tooltip.ts';
import { lifeSignal } from './life.ts';

/*
 * The tooltips of the character sheet's cells (the hero's window and the inspect window): a cell is one 103-px column, « label … value », and a
 * text too long for it ends in « … ». Hovering a cell then shows the full text in the game's tooltip (never the browser's `title`), and only then,
 * unless the cell carries an explanation (`data-ctip`, lines split on « \n »): the hero's window keeps its rows' explanations there, the
 * inspect window has none. Delegated on the screen, called once at boot.
 */

/** A cell the tooltip is for: a stat of the sheet, or the role line of the model's area. */
const CELL = '.cstats .cs, .cmodel .csrole, .chonor .cs, .chonor .hname';

const GOLD = '#ffd100';

/** The tooltip of a cell, or null when there is nothing to say (it fits and explains nothing). */
export function cellTip(el: HTMLElement): string | null {
  const parts = el.classList.contains('cs') ? [...el.children] : [el];
  const cut = parts.some((x) => x.scrollWidth > x.clientWidth);
  let h = '';
  if (cut) {
    h += el.classList.contains('cs')
      ? `<div><span style="color:${GOLD}">${esc(parts[0]?.textContent ?? '')}</span> ${esc(parts[1]?.textContent ?? '')}</div>`
      : `<div>${esc((el.textContent ?? '').trim())}</div>`;
  }
  const why = el.dataset.ctip;
  if (why) h += why.split('\n').map((l) => `<div>${esc(l)}</div>`).join('');
  return h || null;
}

export function initSheetTips(): void {
  const root = $('screen');
  const signal = lifeSignal();
  const of = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>(CELL) : null);
  root.addEventListener('pointerover', (e) => {
    const el = of(e.target);
    if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
    const html = cellTip(el);
    if (html) placeTip(html, el);
  }, { signal });
  root.addEventListener('pointerout', (e) => {
    const el = of(e.target);
    if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) hideTip();
  }, { signal });
}
