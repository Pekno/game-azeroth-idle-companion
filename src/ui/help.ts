import { art, artTinted, type Art } from '../assets/index.ts';
import { frameClose, frameTitle, ringImg, scrollPart, syncBars, wellButton } from './frame.ts';
import { at, cbx, CON_COLOR, esc, frameImg } from './kit.ts';
import { helpSections, type HelpSection } from './help-text.ts';
import { HINT_TIPS, LINE_TIPS, MODAL_TIPS, TIP_IDS, type TipId } from '../save/sanitize/tips.ts';
import { setTips } from '../save/storage.ts';
import { hideHint } from './tip-hints.ts';
import { tipTexts, type TipText } from './tip-text.ts';
import type { App } from './types.ts';

/*
 * The « Aide » window (the micro menu's last button, no key): the game's how-to in thirteen sections, on the client's quest log frame as
 * the quest log is: the client's « ? » in the ring, « Rubriques » on the sort tab and « Rubrique n/13 » beside it, the sections as the
 * list's rows (the game's highlight on the picked one, like a quest's), the picked section's page on the parchment (its title and sub-titles in
 * the quest log's lettering, its « Exemple : … » paragraphs), « Précédente » / « Suivante » / « Fermer » in the three wells. The text is
 * ui/help-text.ts; the picked section is kept in the UI state (`helpSel`, not saved) and the window reopens on it. Escape and the × close
 * it like the other windows.
 */

/** The rows' color: the quest log's yellow (an even match), lit white on the picked one as the quest log does. */
const ROW_COLOR = CON_COLOR.yellow;

/** The section picked (the UI state's, kept inside the list). */
function picked(app: App, n: number): number {
  return Math.min(Math.max(app.ui.helpSel ?? 0, 0), n - 1);
}

/** A section's page: its title, then each part under its sub-title; « Exemple : » is lit in the parchment's red. */
function pageHTML(s: HelpSection, tips?: string): string {
  if (s.kind === 'tips' && tips !== undefined) return `<div class="qt">${esc(s.title)}</div>` + tips;
  const paras = (text: string): string =>
    text
      .split('\n')
      .map((line) => (line.startsWith('Exemple : ') ? `<p class="hex"><b class="hexb">Exemple :</b> ${esc(line.slice('Exemple : '.length))}</p>` : `<p>${esc(line)}</p>`))
      .join('');
  return `<div class="qt">${esc(s.title)}</div>` + s.parts.map((p) => (p.head ? `<div class="qhd">${esc(p.head)}</div>` : '') + paras(p.body)).join('');
}

/** The « Conseils » page: the switch and the reset, then every tip by kind, the unseen ones dimmed. */
export function tipsPage(texts: Record<TipId, TipText>, seen: ReadonlySet<string>, off: boolean): string {
  const group = (head: string, ids: readonly TipId[]): string =>
    `<div class="qhd">${esc(head)}</div>` +
    ids
      .map((id) => {
        const t = texts[id];
        const un = !seen.has(id);
        return `<div class="tipi${un ? ' tipun' : ''}"><p><b>${esc(t.title)}</b>${un ? ' (pas encore vu)' : ''}</p>` +
          t.body.split('\n').map((l) => `<p>${esc(l)}</p>`).join('') + '</div>';
      })
      .join('');
  return (
    `<div class="rline dr tipsw" id="tipsOn" role="checkbox" aria-checked="${!off}">${cbx(!off)}<span>Afficher les conseils</span></div>` +
    `<button class="btn tiprs" data-tipreset>Réinitialiser les conseils</button>` +
    group('Au moment clé', MODAL_TIPS) +
    group('Dans le fil de discussion', LINE_TIPS) +
    group('Dans les fenêtres', HINT_TIPS)
  );
}

/** The list's rows: one button a section, lit by the game's highlight when picked or under the mouse (the quest log's `.qr`). */
function listHTML(sections: readonly HelpSection[], sel: number, seen: ReadonlySet<string>): string {
  const hl = artTinted('questHighlight', ROW_COLOR);
  return sections
    .map((s, i) => {
      const name = s.kind === 'tips' ? `${s.title} (${seen.size}/${TIP_IDS.length})` : s.title;
      return (
        `<button class="qr hr${i === sel ? ' on' : ''}" data-hsel="${i}" style="--c:${ROW_COLOR}" title="${esc(name)}"${i === sel ? ' aria-current="true"' : ''}>` +
        `<img class="qhl" src="${hl}" alt=""><span class="qn">${esc(name)}</span></button>`
      );
    })
    .join('');
}

/** The window's HTML for its frame (ui/windows.ts renderWin). */
export function helpFramed(app: App, f: Art): string {
  const A = f.areas;
  const sections = helpSections(app.game.content);
  const sel = picked(app, sections.length);
  const tab = art('questTab');
  const first = sel === 0;
  const last = sel === sections.length - 1;
  return (
    ringImg(art('questReward').url, A.portrait) +
    frameImg(f) +
    frameTitle(A.title, 'Aide') +
    frameClose('wHelp', A.close) +
    `<img class="qtabi" src="${tab.url}" alt="" style="${at([A.tab[0], A.tab[1], tab.width, tab.height])}">` +
    `<div class="htab" style="${at(A.tab)}">Rubriques</div>` +
    `<div class="qcount" style="${at(A.count)}">Rubrique ${sel + 1}/${sections.length}</div>` +
    scrollPart('hlist', A.list, A.listBar, listHTML(sections, sel, app.tips.seen)) +
    scrollPart('hdet', A.detail, A.detailBar, pageHTML(sections[sel], tipsPage(tipTexts(app.game.content), app.tips.seen, app.tips.off))) +
    wellButton(A.button1, 'Précédente', 'data-hstep="-1"', first ? 'C’est la première rubrique.' : '') +
    wellButton(A.button2, 'Suivante', 'data-hstep="1"', last ? 'C’est la dernière rubrique.' : '') +
    wellButton(A.button3, 'Fermer', 'data-close="wHelp"')
  );
}

/** Scrolls the list so the picked row shows whole, as the quest log brings a new pick into view. */
function showRow(el: HTMLElement): void {
  const box = el.querySelector<HTMLElement>('.qscroll.hlist');
  const row = box?.querySelector<HTMLElement>('.hr.on');
  if (!box || !row) return;
  if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
  else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
}

/**
 * The window's clicks (ui/windows.ts renderWin, after each draw): a row picks its section, « Précédente » and « Suivante » step through them;
 * the page then starts from its top and the list brings the row into view. `redraw` draws the window again.
 */
export function bindHelp(app: App, el: HTMLElement, redraw: () => void): void {
  const n = helpSections(app.game.content).length;
  const pick = (i: number): void => {
    app.ui.helpSel = Math.min(Math.max(i, 0), n - 1);
    redraw();
    const page = el.querySelector<HTMLElement>('.qscroll.hdet');
    if (page) page.scrollTop = 0;
    showRow(el);
    syncBars(el);
  };
  el.querySelectorAll<HTMLElement>('[data-hsel]').forEach((b) => b.addEventListener('click', () => pick(Number(b.dataset.hsel))));
  el.querySelectorAll<HTMLElement>('[data-hstep]').forEach((b) => b.addEventListener('click', () => pick(picked(app, n) + Number(b.dataset.hstep))));
  el.querySelector<HTMLElement>('#tipsOn')?.addEventListener('click', () => {
    const on = el.querySelector('#tipsOn')?.getAttribute('aria-checked') !== 'true';
    app.tips.off = !on;
    if (!on) hideHint();
    setTips([...app.tips.seen], app.tips.off, app.game.content);
    redraw();
  });
  el.querySelector<HTMLElement>('[data-tipreset]')?.addEventListener('click', () => {
    app.tips.seen.clear();
    app.tips.due.length = 0;
    setTips([], app.tips.off, app.game.content);
    redraw();
  });
  showRow(el);
}
