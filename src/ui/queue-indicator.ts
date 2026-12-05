import { art, im } from '../assets/index.ts';
import { inQueue } from '../sim/queue.ts';
import { fmtT } from '../sim/text.ts';
import { ROLES, type Role } from '../sim/types.ts';
import { holdOver } from './hold.ts';
import { $, artImg, esc, RL } from './kit.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';
import { bgProposalTitle, bgQueueLines } from './bg-model.ts';
import { CONFIG } from '../sim/config.ts';

/* The discreet queue indicator (eye + role counters) and the proposal popup. */

/** The queue popover's place under the eye: its distance from the screen's right edge and top, screen px. */
const QP_RIGHT = 140;
const QP_TOP = 128;

const EST: Record<string, string> = { tank: '~0:03', heal: '~0:08', dps: '~0:14' };

function pips(app: App): string {
  const sl = app.game.queue?.slots ?? [];
  return ROLES.map((r) => {
    const a = sl.filter((s) => s.role === r && s.who).length;
    const b = sl.filter((s) => s.role === r).length;
    return `<span style="color:${a === b ? RL[r].c : '#7a8099'};white-space:nowrap">${im(a === b ? RL[r].ic : RL[r].off, 11)} ${a}/${b}</span>`;
  }).join(' ');
}

export function renderQueueIndicator(app: App): void {
  const q = app.game.queue;
  const dj = inQueue(app.game) && !!q;
  const bg = bgQueueLines(app.game);
  const on = dj || !!bg;
  const eye = $('qbtn');
  const pill = $('qpill');
  eye.hidden = !on;
  pill.hidden = !on;
  if (!on) {
    $('qp').hidden = true;
    app.ui.qpOpen = false;
    return;
  }
  if (!eye.innerHTML) eye.innerHTML = im('lfgEye', 16);
  const bgPill = bg ? `<span class="qpbgn">${esc(bg.pill)}</span>` : '';
  pill.innerHTML = (dj ? pips(app) : '') + (dj && bg ? ' ' : '') + bgPill;
  const pop = $('qp');
  if (!app.ui.qpOpen) {
    pop.hidden = true;
    return;
  }
  pop.hidden = false;
  pop.style.right = `${QP_RIGHT}px`;
  pop.style.top = `${QP_TOP}px`;
  const djHtml = dj
    ? `<div class="h">${esc(q.label)}</div><div style="font-size:13px;color:var(--muted);margin:2px 0 6px">${q.phase === 'queue' ? `En file depuis ${fmtT(q.t)} · attente moyenne ${EST[q.myRole]}` : 'Proposition en cours…'}</div><div style="display:flex;gap:10px;margin-bottom:8px;font-size:13px">${pips(app)}</div><button class="btn red" id="qleave">Quitter la file</button>`
    : '';
  const bgHtml = bg
    ? `<div class="${dj ? 'qpbg' : ''}"><div class="h">${esc(bg.title)}</div><div class="qpbgs">${esc(bg.status)}</div><button class="btn red" id="qbgleave">Quitter la file</button></div>`
    : '';
  pop.innerHTML = djHtml + bgHtml;
  if (dj)
    $('qleave').onclick = () => {
      app.send({ type: 'leaveQueue' });
      renderQueueIndicator(app);
    };
  if (bg)
    $('qbgleave').onclick = () => {
      app.send({ type: 'bgLeave' });
      renderQueueIndicator(app);
    };
}

export function bindQueueIndicator(app: App): void {
  // The prototype drew this popover but never opened it; the eye now toggles it.
  $('qbtn').addEventListener('click', () => {
    app.ui.qpOpen = !app.ui.qpOpen;
    renderQueueIndicator(app);
  });
}

/* ---------- proposal ---------- */

/** The roles as the client's dungeon ready dialog names them (the French client's TANK, HEALER, DAMAGER). */
const ROLE_NAME: Record<Role, string> = { tank: 'Tank', heal: 'Soigneur', dps: 'Dégâts' };

/** The dialog's background: the random dungeon's door, or the dungeon's own picture, by its map id (`dungeon:<map>[:<wing>]`). */
const bgOf = (dungeonId: string, random: boolean): string => `lfgd:bg:${random ? 'random' : dungeonId.split(':')[1]}`;

let footKey = '';

/**
 * Wrath's dungeon ready dialog (LFGDungeonReadyDialog) on the client's dialog border: the dungeon's picture (the random
 * dungeon's door), the title on it, the hero's role and its icon, the rewards in their ring, « Entrer » and « Quitter la
 * file » under it. Once the hero has entered, the buttons give way to the ready status (each seat's role and its ready
 * check). The proposal's countdown runs along the picture's bottom edge.
 */
export function showProposal(app: App): void {
  const q = app.game.queue;
  if (!q?.final) return;
  const d = q.final.dungeon;
  const random = q.dest.random;
  // Two lines, broken where the client breaks its own: the random dungeon's, or « ready » over the dungeon's name in gold.
  const title = random ? 'Ton groupe de donjon aléatoire<br>est prêt !' : `Ton groupe est prêt !<br><span class="lfgdn">${esc(d.name)}</span>`;
  const v = $('veil');
  v.innerHTML = `<div class="prop pready lfgd"><div class="lfgdart">${artImg(art(bgOf(d.id, random)), 'lfgdbg')}
<div class="lfgdt">${title}</div>
<div class="lfgdrow"><div class="lfgdrole"><span>Ton rôle</span><b>${ROLE_NAME[q.myRole]}</b></div>${artImg(art(`lfgd:role:${q.myRole}`), 'lfgdic')}<div class="lfgdrew"><span class="lfgdring">${artImg(art('lfgd:coin'), 'lfgdcoin')}${artImg(art('lfgd:ring'))}</span><b>Récompenses</b></div></div>
<i class="lfgdtime" id="ptbar"></i></div><div class="lfgdfoot" id="pfoot"></div></div>`;
  v.hidden = false;
  footKey = '';
  updateProposal(app);
  // Its time holds under the pointer until the hero's « Entrer » (then it only runs for the others).
  holdOver(v.querySelector<HTMLElement>('.pready')!, () => app.game.queue?.phase === 'prop' && !app.game.queue.meReady);
}

/** Per frame: the countdown, and the foot: the buttons, or once the hero has entered, every seat's ready check. */
export function updateProposal(app: App): void {
  const q = app.game.queue;
  if (!q) return;
  const bar = document.getElementById('ptbar');
  if (bar) bar.style.width = `${Math.max(0, 100 - q.pt / 120)}%`;
  const foot = document.getElementById('pfoot');
  if (!foot) return;
  const ready = q.slots.map((s) => (s.who?.me ? q.meReady : !!q.plan.find((p) => p.slot === s)?.ok));
  const key = q.meReady ? ready.join() : 'ask';
  if (key === footKey) return;
  footKey = key;
  if (!q.meReady) {
    foot.innerHTML = '<button class="btn red" id="pin">Entrer</button><button class="btn red" id="pout">Quitter la file</button>';
    $('pin').onclick = () => app.send({ type: 'acceptProposal' });
    $('pout').onclick = () => app.send({ type: 'leaveQueue' });
    return;
  }
  // The ready status: each seat's role, the ready check's mark on it.
  foot.innerHTML = q.slots
    .map((s, i) => `<span class="lfgdmate" title="${ROLE_NAME[s.role]} : ${ready[i] ? 'prêt' : 'en attente'}">${artImg(art(`lfgd:mark:${s.role}`))}${artImg(art(ready[i] ? 'readyYes' : 'readyWait'), 'lfgdok')}</span>`)
    .join('');
}

/** The battleground's ready dialog: the same dialog as the dungeon's, with the battleground's picture and no role row. */
export function showBgProposal(app: App): void {
  const q = app.game.bgQueue;
  const def = app.game.content.pvp?.battlegrounds.find((b) => b.id === q?.bg);
  if (!q || !def) return;
  const v = $('veil');
  v.innerHTML = `<div class="prop pready lfgd"><div class="lfgdart">${artImg(art(`zoneMap:${def.area}`), 'lfgdbg lfgdbgm')}
<div class="lfgdt">${bgProposalTitle(esc(def.name))}</div>
<i class="lfgdtime" id="ptbar"></i></div><div class="lfgdfoot" id="pfoot"><button class="btn red" id="pin">Entrer</button><button class="btn red" id="pout">Quitter la file</button></div></div>`;
  v.hidden = false;
  $('pin').onclick = () => app.send({ type: 'bgAccept' });
  $('pout').onclick = () => app.send({ type: 'bgLeave' });
  updateBgProposal(app);
  holdOver(v.querySelector<HTMLElement>('.pready')!, () => !!app.game.bgQueue && app.game.bgQueue.phase === 'prop' && !app.game.bgQueue.accepted);
}

/** Per frame: the countdown along the picture's edge. */
export function updateBgProposal(app: App): void {
  const q = app.game.bgQueue;
  const bar = document.getElementById('ptbar');
  if (q && bar) bar.style.width = `${Math.max(0, 100 - (q.pt / CONFIG.bg.queue.proposalMs) * 100)}%`;
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  footKey = '';
});
