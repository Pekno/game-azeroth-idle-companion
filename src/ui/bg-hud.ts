import { tr } from '../i18n/index.ts';
import { bgNightLine, bgScoreLines } from './bg-model.ts';
import { matchView } from '../sim/bg/engine.ts';
import { $, esc, pvpIcon } from './kit.ts';
import type { App } from './types.ts';

/* The battleground's score lines at the top of the screen (#241), and during a calendar night (#245) its line and « Arrêter la soirée ». Hidden otherwise. */

let last = '';

export function renderBgScore(app: App): void {
  const el = $('bgScore');
  const g = app.game;
  const night = bgNightLine(g);
  const inMatch = g.mode === 'bg' && !!g.match;
  if (!inMatch && !night) {
    if (!el.hidden) el.hidden = true;
    last = '';
    return;
  }
  let html = '';
  if (night) html += `<div class="bgsl night"><span>${esc(night)}</span> <button class="btn" id="nightstop">${tr`Arrêter la soirée`}</button></div>`;
  if (inMatch) {
    const { lines, prep, long } = bgScoreLines(matchView(g.match!));
    html +=
      lines.map((l) => `<div class="bgsl ${l.side}">${pvpIcon(l.side, 12)} ${esc(l.text)}</div>`).join('') +
      (prep ? `<div class="bgsl prep">${esc(prep)}</div>` : '') +
      (long ? `<div class="bgsl prep">${esc(long)}</div>` : '');
  }
  if (html !== last) {
    el.innerHTML = html;
    last = html;
  }
  el.onclick = (e) => {
    if (!(e.target as HTMLElement).closest('#nightstop')) return;
    app.send({ type: 'nightStop' });
    renderBgScore(app);
  };
  el.hidden = false;
}
