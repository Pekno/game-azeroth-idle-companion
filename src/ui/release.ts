import { tr } from '../i18n/index.ts';
import { $ } from './kit.ts';
import { closeConfirm } from './confirm.ts';
import { recapRows, releaseView } from './release-model.ts';
import type { DeathRecap } from '../sim/death-recap.ts';
import { mourning } from '../sim/zone.ts';
import type { App } from './types.ts';

/*
 * The « Libérer l'esprit » popup (the client's StaticPopup for the death): « Tu es mort », the countdown line and bar, and two
 * buttons, « Libérer l'esprit » (the releaseSpirit command) and « Récapitulatif » (the recap pane, opened through `recapState`
 * below). Drawn every frame from the sim's `mourning`: the text is rebuilt only when it changes, the bar every frame.
 * No veil, nothing blocks the HUD: the scene is dimmed instead.
 */

/** The recap pane is asked open (the popup's button toggles it). */
export const recapState = { open: false };

let key = '';
let shownRecap: DeathRecap | null = null;
let paneKey = '';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The recap pane (#recapPop): stacked under the popup, opaque; open until closed or until the recap changes. */
function syncRecapPane(app: App): void {
  const g = app.game;
  const el = $('recapPop');
  if (g.deathRecap !== shownRecap) {
    shownRecap = g.deathRecap;
    recapState.open = false;
  }
  const r = g.deathRecap;
  if (!recapState.open || !r) {
    if (!el.hidden) {
      el.hidden = true;
      el.innerHTML = '';
      paneKey = '';
    }
    return;
  }
  if (el.hidden || paneKey !== 'on') {
    paneKey = 'on';
    const cell = (t: string) => `<td title="${esc(t)}">${esc(t)}</td>`;
    el.innerHTML =
      `<div class="h">${tr`Récapitulatif de mort`}<button class="rcx" id="recapX" aria-label="${tr`Fermer`}">×</button></div>` +
      `<table class="rct"><thead><tr><th>${tr`Il y a`}</th><th>${tr`Source`}</th><th>${tr`Sort`}</th><th>${tr`Dégâts`}</th><th>${tr`Vie`}</th></tr></thead><tbody>` +
      recapRows(r).map((w) => `<tr${w.last ? ' class="last"' : ''}>${cell(w.ago)}${cell(w.source)}${cell(w.spell)}${cell(w.damage)}${cell(w.life)}</tr>`).join('') +
      `</tbody></table>`;
    $('recapX').onclick = () => {
      recapState.open = false;
    };
  }
  const rel = $('releasePop');
  const top = rel.hidden ? 74 : rel.offsetTop + rel.offsetHeight + 6;
  el.style.top = `${top}px`;
  el.hidden = false;
}

/** Called every frame: shows, updates or hides the popup. */
export function syncReleasePop(app: App): void {
  const g = app.game;
  const el = $('releasePop');
  const v = releaseView(mourning(g), !!g.deathRecap);
  const sc = document.getElementById('sc');
  if (!v) {
    if (!el.hidden) {
      el.hidden = true;
      el.innerHTML = '';
      key = '';
    }
    sc?.classList.remove('dim');
    syncRecapPane(app);
    return;
  }
  const k = `${v.kind}|${v.line}|${v.canRecap}`;
  if (el.hidden) closeConfirm();
  if (k !== key || el.hidden) {
    key = k;
    el.innerHTML =
      `<div class="h">${v.title}</div><div class="rl">${v.line}</div><div class="bar"><i id="relbar" style="width:${v.pct}%"></i></div>` +
      `<div class="row" style="justify-content:center"><button class="btn red" id="relGo">${tr`Libérer l’esprit`}</button>` +
      `<button class="btn" id="relRecap"${v.canRecap ? '' : ' disabled'}>${tr`Récapitulatif`}</button></div>`;
    el.hidden = false;
    $('relGo').onclick = () => app.send({ type: 'releaseSpirit' });
    $('relRecap').onclick = () => {
      recapState.open = !recapState.open;
    };
  }
  const bar = document.getElementById('relbar');
  if (bar) bar.style.width = `${v.pct}%`;
  sc?.classList.add('dim');
  syncRecapPane(app);
}
