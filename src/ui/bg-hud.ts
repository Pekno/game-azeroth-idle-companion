import { bgScoreLines } from './bg-model.ts';
import { matchView } from '../sim/bg/engine.ts';
import { $, esc, pvpIcon } from './kit.ts';
import type { App } from './types.ts';

/* The battleground's score lines at the top of the screen (#241): hidden out of a match. */

let last = '';

export function renderBgScore(app: App): void {
  const el = $('bgScore');
  const g = app.game;
  if (g.mode !== 'bg' || !g.match) {
    if (!el.hidden) el.hidden = true;
    last = '';
    return;
  }
  const { lines, prep, long } = bgScoreLines(matchView(g.match));
  const html =
    lines.map((l) => `<div class="bgsl ${l.side}">${pvpIcon(l.side, 12)} ${esc(l.text)}</div>`).join('') +
    (prep ? `<div class="bgsl prep">${esc(prep)}</div>` : '') +
    (long ? `<div class="bgsl prep">${esc(long)}</div>` : '');
  if (html !== last) {
    el.innerHTML = html;
    last = html;
  }
  el.hidden = false;
}
