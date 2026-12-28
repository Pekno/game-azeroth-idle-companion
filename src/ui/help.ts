import { tr } from '../i18n/index.ts';
import { art, artTinted, type Art } from '../assets/index.ts';
import { frameClose, frameTitle, ringImg, scrollPart, syncBars, wellButton } from './frame.ts';
import { at, cbx, CON_COLOR, esc, frameImg } from './kit.ts';
import { TIP_IDS, type TipId } from '../save/sanitize/tips.ts';
import { setTips } from '../save/storage.ts';
import { LESSONS, THEMES } from './lessons/index.ts';
import type { App } from './types.ts';

/*
 * The « Aide » window (the micro menu's last button, no key): the lessons again (the owner, 2026-12-20: « opening Aide should
 * replay the onboarding rather than a wall of text »). On the client's quest log frame as the quest log is: the client's « ? »
 * in the ring, « Leçons » on the sort tab and « Leçon n/N » beside it, the lessons as the list's rows under their theme (yellow:
 * not seen yet; green: seen; grey: not open to this hero yet), the picked one's page on the parchment (what it teaches, in a
 * sentence or two, and where it stands), « Rejouer » / « Tout revoir » / « Fermer » in the three wells. « Rejouer » closes the
 * window, plays the lesson on the real controls (ui/lessons/play.ts) and opens the window again. The picked lesson is kept in
 * the UI state (`helpSel`, not saved). Escape and the × close it like the other windows.
 */

/** The lesson picked (the UI state's, kept inside the list). */
function picked(app: App): number {
  return Math.min(Math.max(app.ui.helpSel ?? 0, 0), TIP_IDS.length - 1);
}

/** Why the lesson cannot be replayed for this hero now, '' when it can. */
const lockOf = (app: App, id: TipId): string => LESSONS[id].locked?.(app) ?? '';

/** The picked lesson's page: its title, what it teaches, where it stands, then the box that plays the lessons at their moment. */
export function pageHTML(app: App, id: TipId): string {
  const l = LESSONS[id];
  const lock = lockOf(app, id);
  const state = lock ? tr`Pas encore ouverte à ton héros : ${lock.charAt(0).toLowerCase()}${lock.slice(1)}.` : app.tips.seen.has(id) ? tr('Déjà vue. « Rejouer » la montre à nouveau.') : tr('Pas encore vue : elle se jouera à son moment, ou tout de suite avec « Rejouer ».');
  return (
    `<div class="qt">${esc(l.title)}</div>` +
    l.about.split('\n').map((p) => `<p>${esc(p)}</p>`).join('') +
    `<p class="hst">${esc(state)}</p>` +
    `<div class="rline dr tipsw" id="tipsOn" role="checkbox" aria-checked="${!app.tips.off}" title="${tr`Décoché : plus aucune leçon ne se joue seule, et tout l’écran est là dès le début (les boutons et les onglets ne viennent plus un à un).`}">${cbx(!app.tips.off)}<span>${tr`Jouer les leçons à leur moment`}</span></div>`
  );
}

/** The list's rows: a header a theme, then one button a lesson, lit by the game's highlight when picked or under the mouse (the quest log's `.qr`). */
function listHTML(app: App, sel: number): string {
  const row = (id: TipId): string => {
    const i = TIP_IDS.indexOf(id);
    const color = lockOf(app, id) ? CON_COLOR.gray : app.tips.seen.has(id) ? CON_COLOR.green : CON_COLOR.yellow;
    const name = LESSONS[id].title;
    return (
      `<button class="qr hr${i === sel ? ' on' : ''}" data-hsel="${i}" style="--c:${color}" title="${esc(name)}"${i === sel ? ' aria-current="true"' : ''}>` +
      `<img class="qhl" src="${artTinted('questHighlight', color)}" alt=""><span class="qn">${esc(name)}</span></button>`
    );
  };
  return THEMES.map(([title, ids]) => `<div class="qh hth">${esc(title)}</div>` + ids.map(row).join('')).join('');
}

/** The window's HTML for its frame (ui/windows.ts renderWin). */
export function helpFramed(app: App, f: Art): string {
  const A = f.areas;
  const sel = picked(app);
  const id = TIP_IDS[sel];
  const tab = art('questTab');
  return (
    ringImg(art('questReward').url, A.portrait) +
    frameImg(f) +
    frameTitle(A.title, tr('Aide')) +
    frameClose('wHelp', A.close) +
    `<img class="qtabi" src="${tab.url}" alt="" style="${at([A.tab[0], A.tab[1], tab.width, tab.height])}">` +
    `<div class="htab" style="${at(A.tab)}">${tr`Leçons`}</div>` +
    `<div class="qcount" style="${at(A.count)}">${tr`Leçon ${sel + 1}/${TIP_IDS.length}`}</div>` +
    scrollPart('hlist', A.list, A.listBar, listHTML(app, sel)) +
    scrollPart('hdet', A.detail, A.detailBar, pageHTML(app, id)) +
    wellButton(A.button1, tr('Rejouer'), 'data-hplay', lockOf(app, id), tr('Joue cette leçon maintenant, sur les vrais boutons.')) +
    wellButton(A.button2, tr('Tout revoir'), 'data-tipreset', '', tr('Oublie les leçons vues : chacune se rejoue à son moment.')) +
    wellButton(A.button3, tr('Fermer'), 'data-close="wHelp"')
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
 * The window's clicks (ui/windows.ts renderWin, after each draw): a row picks its lesson, a double click or « Rejouer » plays
 * it (`replay`: the window closes for it and comes back), « Tout revoir » forgets what was seen, the box switches the lessons'
 * own moments off. `redraw` draws the window again.
 */
export function bindHelp(app: App, el: HTMLElement, redraw: () => void, replay: (id: TipId) => void): void {
  const pick = (i: number): void => {
    app.ui.helpSel = Math.min(Math.max(i, 0), TIP_IDS.length - 1);
    redraw();
    const page = el.querySelector<HTMLElement>('.qscroll.hdet');
    if (page) page.scrollTop = 0;
    showRow(el);
    syncBars(el);
  };
  const play = (i: number): void => {
    const id = TIP_IDS[i];
    if (id && !lockOf(app, id)) replay(id);
  };
  el.querySelectorAll<HTMLElement>('[data-hsel]').forEach((b) => {
    b.addEventListener('click', () => pick(Number(b.dataset.hsel)));
    b.addEventListener('dblclick', () => play(Number(b.dataset.hsel)));
  });
  el.querySelector<HTMLElement>('[data-hplay]')?.addEventListener('click', () => play(picked(app)));
  el.querySelector<HTMLElement>('#tipsOn')?.addEventListener('click', () => {
    app.tips.off = el.querySelector('#tipsOn')?.getAttribute('aria-checked') === 'true';
    setTips([...app.tips.seen], app.tips.off, app.game.content);
    redraw();
  });
  el.querySelector<HTMLElement>('[data-tipreset]')?.addEventListener('click', () => {
    app.tips.seen.clear();
    setTips([], app.tips.off, app.game.content);
    redraw();
  });
  showRow(el);
}
