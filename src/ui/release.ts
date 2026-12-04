import { $ } from './kit.ts';
import { closeConfirm } from './confirm.ts';
import { releaseView } from './release-model.ts';
import { mourning } from '../sim/zone.ts';
import type { App } from './types.ts';

/*
 * The « Libérer l'esprit » popup (the client's StaticPopup for the death): « Tu es mort », the countdown line and bar, and two
 * buttons, « Libérer l'esprit » (the releaseSpirit command) and « Récapitulatif » (the recap pane, ui/recap.ts opens it through
 * `recapOpen`). Drawn every frame from the sim's `mourning`: the text is rebuilt only when it changes, the bar every frame.
 * No veil, nothing blocks the HUD: the scene is dimmed instead.
 */

/** The recap pane is asked open (the popup's button toggles it). */
export const recapState = { open: false };

let key = '';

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
    return;
  }
  const k = `${v.kind}|${v.line}|${v.canRecap}`;
  if (el.hidden) closeConfirm();
  if (k !== key || el.hidden) {
    key = k;
    el.innerHTML =
      `<div class="h">${v.title}</div><div class="rl">${v.line}</div><div class="bar"><i id="relbar" style="width:${v.pct}%"></i></div>` +
      `<div class="row" style="justify-content:center"><button class="btn red" id="relGo">Libérer l’esprit</button>` +
      `<button class="btn" id="relRecap"${v.canRecap ? '' : ' disabled'}>Récapitulatif</button></div>`;
    el.hidden = false;
    $('relGo').onclick = () => app.send({ type: 'releaseSpirit' });
    $('relRecap').onclick = () => {
      recapState.open = !recapState.open;
    };
  }
  const bar = document.getElementById('relbar');
  if (bar) bar.style.width = `${v.pct}%`;
  sc?.classList.add('dim');
}
