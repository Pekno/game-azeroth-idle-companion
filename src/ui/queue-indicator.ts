import { tr } from '../i18n/index.ts';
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
import { queueMenuEntries, finderTabFor } from './queue-model.ts';
import { closeUnitMenu, openMenu } from './unit-menu.ts';
import { hideTip, placeTip } from './tooltip.ts';
import { renderWin, toggleWin } from './windows.ts';

/* The discreet queue indicator (eye + role counters) and the proposal popup. */

const EST: Record<string, string> = { tank: '~0:03', heal: '~0:08', dps: '~0:14' };

function pips(app: App): string {
  const sl = app.game.queue?.slots ?? [];
  return ROLES.map((r) => {
    const a = sl.filter((s) => s.role === r && s.who).length;
    const b = sl.filter((s) => s.role === r).length;
    return `<span style="color:${a === b ? RL[r].c : '#7a8099'};white-space:nowrap">${im(a === b ? RL[r].ic : RL[r].off, 11)} ${a}/${b}</span>`;
  }).join(' ');
}

/** The tooltip's element while it shows (the eye or the pill): the wait keeps counting, so each frame places it again. */
let tipOn: Element | null = null;

/** The eye's tooltip: each queue's name, status and wait, then the gesture's hint. */
function queueTipHTML(app: App): string {
  const q = app.game.queue;
  const dj = inQueue(app.game) && !!q;
  const bg = bgQueueLines(app.game);
  const djHtml = dj
    ? `<div class="h">${esc(q.label)}</div><div style="color:var(--muted);margin:2px 0 4px">${q.phase === 'queue' ? tr`En file depuis ${fmtT(q.t)} · attente moyenne ${EST[q.myRole]}` : tr('Proposition en cours…')}</div><div style="display:flex;gap:10px;margin-bottom:6px">${pips(app)}</div>`
    : '';
  const bgHtml = bg ? `<div class="h">${esc(bg.title)}</div><div style="color:var(--muted);margin:2px 0 6px">${esc(bg.status)}</div>` : '';
  return `${djHtml}${bgHtml}<div style="color:var(--muted)">${tr`Clic droit : quitter la file`}</div>`;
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
    closeUnitMenu('queue');
    if (tipOn) {
      tipOn = null;
      hideTip();
    }
    return;
  }
  if (!eye.innerHTML) eye.innerHTML = im('lfgEye', 16);
  const bgPill = bg ? `<span class="qpbgn">${esc(bg.pill)}</span>` : '';
  // Both queues running: each says which it is (the pips alone read as the dungeon's, the name as the battleground's).
  const both = dj && bg;
  pill.innerHTML = (both ? '<span class="qpbgn">' + tr('Donjon') + '</span> ' : '') + (dj ? pips(app) : '') + (both ? ' <span class="qpbgn">' + tr('· CB') + '</span> ' : '') + bgPill;
  if (tipOn) placeTip(queueTipHTML(app), tipOn);
}

/** The client's eye: hover for the queue's tooltip, right click for the menu that leaves it, left click for the finder. */
export function bindQueueIndicator(app: App): void {
  for (const el of [$('qbtn'), $('qpill')]) {
    el.addEventListener('pointerenter', () => {
      tipOn = el;
      placeTip(queueTipHTML(app), el);
    });
    el.addEventListener('pointerleave', () => {
      tipOn = null;
      hideTip();
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      tipOn = null;
      openMenu({
        kind: 'queue',
        head: tr("File d'attente"),
        color: '#ffd100',
        entries: queueMenuEntries(app.game),
        clientX: e.clientX,
        clientY: e.clientY,
        anchor: '#qbtn,#qpill',
        pick: (act) => {
          if (act === 'leaveDj' && inQueue(app.game)) app.send({ type: 'leaveQueue' });
          else if (act === 'leaveBg' && app.game.bgQueue) app.send({ type: 'bgLeave' });
          else return;
          renderQueueIndicator(app);
        },
      });
    });
    el.addEventListener('click', () => {
      app.ui.cat = finderTabFor(app.game);
      if (app.ui.win === 'wLfg') renderWin(app, 'wLfg');
      else toggleWin(app, 'wLfg');
    });
  }
}

/* ---------- proposal ---------- */

/** The roles as the client's dungeon ready dialog names them (the French client's TANK, HEALER, DAMAGER). */
const ROLE_NAME: Record<Role, string> = { tank: tr('Tank'), heal: tr('Soigneur'), dps: tr('Dégâts') };

/** The dialog's background: the random dungeon's door, or the dungeon's own picture, by its map id (`dungeon:<map>[:<wing>]`). */
const bgOf = (dungeonId: string, random: boolean): string => `lfgd:bg:${random ? 'random' : dungeonId.split(':')[1]}`;

let footKey = '';

/** The proposal's countdown, from the sim's own timer: the bar empties and the seconds left count down. */
function countdown(pt: number, total: number): void {
  const bar = document.getElementById('ptbar');
  if (bar) bar.style.width = `${Math.max(0, 100 - (pt / total) * 100)}%`;
  const n = document.getElementById('pcount');
  if (n) n.textContent = `${Math.max(0, Math.ceil((total - pt) / 1000))} s`;
}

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
  const title = random ? '' + tr('Ton groupe de donjon aléatoire') + '<br>' + tr('est prêt !') + '' : `${tr`Ton groupe est prêt !`}<br><span class="lfgdn">${esc(d.name)}</span>`;
  const v = $('veil');
  v.innerHTML = `<div class="prop pready lfgd"><div class="lfgdart">${artImg(art(bgOf(d.id, random)), 'lfgdbg')}
<div class="lfgdt">${title}</div>
<div class="lfgdrow"><div class="lfgdrole"><span>${tr`Ton rôle`}</span><b>${ROLE_NAME[q.myRole]}</b></div>${artImg(art(`lfgd:role:${q.myRole}`), 'lfgdic')}<div class="lfgdrew"><span class="lfgdring">${artImg(art('lfgd:coin'), 'lfgdcoin')}${artImg(art('lfgd:ring'))}</span><b>${tr`Récompenses`}</b></div></div>
<span class="lfgdsecs" id="pcount"></span><i class="lfgdtime" id="ptbar"></i></div><div class="lfgdfoot" id="pfoot"></div></div>`;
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
  countdown(q.pt, CONFIG.queue.proposalMs);
  const foot = document.getElementById('pfoot');
  if (!foot) return;
  const ready = q.slots.map((s) => (s.who?.me ? q.meReady : !!q.plan.find((p) => p.slot === s)?.ok));
  const key = q.meReady ? ready.join() : 'ask';
  if (key === footKey) return;
  footKey = key;
  if (!q.meReady) {
    foot.innerHTML = '<button class="btn red" id="pin">' + tr('Entrer') + '</button><button class="btn red" id="pout">' + tr('Quitter la file') + '</button>';
    $('pin').onclick = () => app.send({ type: 'acceptProposal' });
    $('pout').onclick = () => app.send({ type: 'leaveQueue' });
    return;
  }
  // The ready status: each seat's role, the ready check's mark on it.
  foot.innerHTML = q.slots
    .map((s, i) => tr`<span class="lfgdmate" title="${ROLE_NAME[s.role]} : ${ready[i] ? tr('prêt') : tr('en attente')}">${artImg(art(`lfgd:mark:${s.role}`))}${artImg(art(ready[i] ? 'readyYes' : 'readyWait'), 'lfgdok')}</span>`)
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
<span class="lfgdsecs" id="pcount"></span><i class="lfgdtime" id="ptbar"></i></div><div class="lfgdfoot" id="pfoot"><button class="btn red" id="pin">${tr`Entrer`}</button><button class="btn red" id="pout">${tr`Quitter la file`}</button></div></div>`;
  v.hidden = false;
  $('pin').onclick = () => app.send({ type: 'bgAccept' });
  $('pout').onclick = () => app.send({ type: 'bgLeave' });
  updateBgProposal(app);
  holdOver(v.querySelector<HTMLElement>('.pready')!, () => !!app.game.bgQueue && app.game.bgQueue.phase === 'prop' && !app.game.bgQueue.accepted);
}

/** Per frame: the countdown along the picture's edge. */
export function updateBgProposal(app: App): void {
  const q = app.game.bgQueue;
  if (q) countdown(q.pt, CONFIG.bg.queue.proposalMs);
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  footKey = '';
});
