import { tr } from '../i18n/index.ts';
import { matchView } from '../sim/bg/engine.ts';
import { bgScoreHeads, bgScoreRows, bgScoreTexts, type BgScoreTab } from './bg-model.ts';
import { bindBars, frameArt, frameTitle, frameX, scrollPart, scrollWidth, syncBars } from './frame.ts';
import { $, at, esc, FRAME_K, frameImg } from './kit.ts';
import { hideTip } from './tooltip.ts';
import type { App } from './types.ts';
import type { MatchView } from '../sim/bg/types.ts';

/*
 * The battleground's score board (#241), on the veil and the score frame like the dungeon's debrief (`showSummary` of overlays.ts):
 * shown by a match's end (from the event's view, the match is already gone) and by the map window's « Scores » during the match.
 */

const cols = (view: MatchView): ReadonlyArray<[string, string]> => {
  return [[tr('Nom'), 'name'], [tr('Coups fatals'), 'kills'], [tr('Morts'), 'deaths'], ...bgScoreHeads(view).map((h, i): [string, string] => [h, `feat${i}`])];
};
const TABS: ReadonlyArray<[BgScoreTab, string]> = [['all', tr('Tous')], ['alliance', tr('Alliance')], ['horde', tr('Horde')]];

let shown: { name: string; final: boolean; view: MatchView | null } | null = null;
let tab: BgScoreTab = 'all';

export const bgScoreOpen = (): boolean => shown !== null;

function currentView(app: App): MatchView | null {
  if (shown?.view) return shown.view;
  return app.game.match ? matchView(app.game.match) : null;
}

function draw(app: App): void {
  if (!shown) return;
  const view = currentView(app);
  if (!view) return hideBgScore();
  const v = $('veil');
  const t = bgScoreTexts(view, shown.name, shown.final);
  const rows = bgScoreRows(view, tab);
  // Six number columns (Alterac Valley's four counters) narrow the name's.
  const six = view.feats.length > 2 ? ' six' : '';
  const body =
    `<div class="bstabs">${TABS.map(([id, label]) => `<button class="btn${id === tab ? ' on' : ''}" data-bgtab="${id}">${label}</button>`).join('')}</div>` +
    `<div class="bsrow bshd${six}">${cols(view).map(([l, k]) => `<span class="${k}">${l}</span>`).join('')}</div>` +
    rows.map((r) =>
      `<div class="bsrow${six}${r.me ? ' me' : ''}"><span class="name ${r.team}" title="${esc(r.full)}">${esc(r.name)}</span><span>${r.kills}</span><span>${r.deaths}</span>${r.feats.map((f) => `<span>${f}</span>`).join('')}</div>`,
    ).join('') +
    `<div class="bsfoot">${esc(t.foot)}</div>` +
    `<div class="bsbtn"><button class="btn red" id="bgsclose">${shown.final ? tr('Quitter le champ de bataille') : tr('Fermer')}</button></div>`;
  const sf = frameArt('scoreFrame');
  const A = sf.areas;
  const w = scrollWidth();
  const [bx, by, bw, bh] = A.body;
  const old = v.querySelector<HTMLElement>('.qscroll')?.scrollTop ?? 0;
  v.innerHTML =
    `<div class="prop fwin sframed bgsb" style="width:${sf.width * FRAME_K}px;height:${sf.height * FRAME_K}px"><div class="sback" style="${at(A.head)}"></div>${frameImg(sf)}` +
    frameTitle(A.title, esc(t.title)) +
    frameX(`id="bgsx" aria-label="${tr('Fermer')}"`, A.close) +
    `<div class="shead" style="${at(A.head)}">${esc(t.head)}</div>` +
    scrollPart('sbody', [bx, by, bw - w - 1, bh], [bx + bw - w - 1, by, w, bh], body) +
    `</div>`;
  v.hidden = false;
  bindBars(v);
  const s = v.querySelector<HTMLElement>('.qscroll');
  if (s) s.scrollTop = old;
  syncBars(v);
  v.querySelectorAll<HTMLElement>('[data-bgtab]').forEach((b) => {
    b.onclick = () => {
      tab = b.dataset.bgtab as BgScoreTab;
      draw(app);
    };
  });
  $('bgsclose').onclick = hideBgScore;
  $('bgsx').onclick = hideBgScore;
}

/** Shows the board: at the end from the event's view, during the match from the live one. */
export function showBgScore(app: App, view: MatchView | null, final: boolean): void {
  const g = app.game;
  const name = g.match?.def.name ?? g.content.pvp?.battlegrounds.find((b) => b.id === view?.bg)?.name ?? '';
  hideTip();
  shown = { name, final, view };
  draw(app);
}

/** Hides the board (the hero is already back on the road at the end). */
export function hideBgScore(): void {
  if (!shown) return;
  shown = null;
  const v = $('veil');
  v.hidden = true;
  v.innerHTML = '';
}

/** The slow tick: a board opened during the match follows it. */
export function refreshBgScore(app: App): void {
  if (shown && !shown.final) draw(app);
}
