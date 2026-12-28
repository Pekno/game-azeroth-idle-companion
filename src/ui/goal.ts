import { tr } from '../i18n/index.ts';
import { goalLines, type GoalLines } from '../sim/zone/goal.ts';
import { closeButton } from './frame.ts';
import { goalDraft, goalModel, type GoalContext, type GoalDraft, type GoalModel, type GoalRow } from './goal-model.ts';
import { dropdown as ddHTML, onPick } from './dropdown.ts';
import { cbx, esc } from './kit.ts';
import { wornMemory } from './town.ts';
import type { App } from './types.ts';

/*
 * The goal window (#481, step 11): « Objectif de la sortie », the outing's goal chosen before leaving (« Repartir », from the Town's
 * innkeeper tab) or changed under way (the outing bar's button). It is a window of its own (`wGoal`, toggled like the others) that never
 * opens by itself. The window holds a draft: nothing is sent until « Partir » / « D'accord » (the goal), while the three « Rentrer quand »
 * boxes send at once, as the Aventure window's do. Its model is `ui/goal-model.ts`; the lines come from the sim's `goalLines`, read at most
 * once a second (they walk the route).
 */

let ctx: GoalContext = 'bar';
let draft: GoalDraft | null = null;
let lines: GoalLines | null = null;
let readAt = 0;

/** What the model says now (for a test or the page: the window's own state). */
export function goalState(): { ctx: GoalContext; draft: GoalDraft | null } {
  return { ctx, draft };
}

function read(app: App, force = false): GoalLines {
  const now = performance.now();
  if (force || !lines || now - readAt > 1000) {
    lines = goalLines(app.game);
    readAt = now;
  }
  return lines;
}

/** Starts a draft from the hero's goal, for the context it was opened from. */
export function openGoal(app: App, from: GoalContext): void {
  ctx = from;
  const l = read(app, true);
  draft = goalDraft(app.game, l);
}

const radio = (on: boolean): string => `<span class="cbx rad${on ? ' on' : ''}"></span>`;

function pickers(r: GoalRow): string {
  if (r.kind === 'quests') return '';
  const dd = ddHTML({ id: `goal-${r.kind}`, options: r.options, value: r.value, ariaLabel: r.name, cls: ' goalpick' });
  const cnt = r.counts ? ddHTML({ id: 'goal-count', options: r.counts, value: r.count ?? '10', ariaLabel: tr('Quantité'), cls: ' goalcount' }) : '';
  return r.off ? '' : dd + cnt;
}

function rowHTML(r: GoalRow, picked: boolean): string {
  return `<div class="goalrow${r.off ? ' off' : ''}${picked ? ' on' : ''}" data-grow="${r.kind}">` +
    `<div class="dr" data-gpick="${r.kind}">${radio(picked)}<span class="gname">${r.name}</span></div>` +
    `<div class="gpick">${pickers(r)}</div><div class="gline">${esc(r.line)}</div>` +
    `${r.sub ? `<div class="gsub">${esc(r.sub)}</div>` : ''}</div>`;
}

function boxHTML(b: GoalModel['boxes'][number]): string {
  // (The box off: the threshold it turns back on, the last one picked, as the Aventure window shows it.)
  const dd = b.options ? ddHTML({ id: 'goal-worn', options: b.options, value: b.on ? b.value ?? '' : String(wornMemory.v), ariaLabel: tr('Seuil d’usure'), cls: ' goalworn' }) : '';
  return `<div class="gbox${b.off ? ' off' : ''}"><div class="dr" data-gbox="${b.act}"${b.off ? ` title="${esc(b.off)}"` : ''}>${cbx(b.on)}<span>${b.label}</span></div>${dd}` +
    `${b.off ? `<div class="gnote">${esc(b.off)}</div>` : ''}</div>`;
}

/** The window's HTML for the open draft. */
export function goalWin(app: App): string {
  if (!draft) openGoal(app, ctx);
  const m = goalModel(app.game, draft!, ctx, read(app));
  return `<div class="wt"><span class="wtt">${m.title}</span>${closeButton('wGoal', 'wx')}</div><div class="wb goalwin">` +
    m.rows.map((r) => rowHTML(r, r.kind === draft!.kind)).join('') +
    `<div class="mdiv advd"></div><div class="gwhen">${tr`Rentrer quand :`}</div>${m.boxes.map(boxHTML).join('')}` +
    `${m.note ? `<div class="gnote gnow">${m.note}</div>` : ''}` +
    `<div class="gbtns"><button class="btn red" data-gok="1"${m.send ? '' : ' disabled'}>${m.buttons.ok}</button><button class="btn" data-gno="1">${m.buttons.cancel}</button></div></div>`;
}

/** Binds the window's clicks and pickers; `rerender` draws it again after a change of the draft. */
export function bindGoal(app: App, el: HTMLElement, rerender: () => void, close: () => void): void {
  const g = app.game;
  const d = draft!;
  el.querySelectorAll<HTMLElement>('[data-gpick]').forEach((x) =>
    x.addEventListener('click', () => {
      const row = x.closest<HTMLElement>('.goalrow');
      if (row?.classList.contains('off')) return;
      d.kind = x.dataset.gpick as GoalDraft['kind'];
      rerender();
    }),
  );
  const on = (id: string, fn: (v: string) => void) =>
    onPick(el.querySelector<HTMLElement>(`#${id}`), (v) => {
      fn(v);
      rerender();
    });
  on('goal-hunt', (v) => {
    d.hunt = Number(v);
    d.kind = 'hunt';
  });
  on('goal-gather', (v) => {
    d.gather = v;
    d.kind = 'gather';
  });
  on('goal-count', (v) => {
    d.count = Number(v);
    d.kind = 'gather';
  });
  on('goal-track', (v) => {
    d.track = v;
    d.kind = 'track';
  });
  on('goal-worn', (v) => {
    wornMemory.v = Number(v);
    app.send({ type: 'setWornBelow', v: Number(v) });
  });
  el.querySelectorAll<HTMLElement>('[data-gbox]').forEach((x) =>
    x.addEventListener('click', () => {
      const p = g.player;
      const act = x.dataset.gbox;
      if (x.closest('.gbox')?.classList.contains('off')) return;
      if (act === 'hearthFull') app.send({ type: 'setHearthWhenFull', on: !p.hearthWhenFull });
      else if (act === 'hearthOut') app.send({ type: 'setHearthWhenOut', on: !p.hearthWhenOut });
      else if (act === 'wornOff') {
        if (p.wornBelow > 0) wornMemory.v = p.wornBelow;
        app.send({ type: 'setWornBelow', v: p.wornBelow > 0 ? 0 : wornMemory.v });
      }
      rerender();
    }),
  );
  el.querySelector('[data-gno]')?.addEventListener('click', close);
  el.querySelector('[data-gok]')?.addEventListener('click', () => {
    const send = goalModel(g, d, ctx, read(app)).send;
    if (!send) return;
    app.send({ type: 'setOutingGoal', goal: send });
    // « Partir »: the Town lets the hero go with the goal set (a mid-outing « D'accord » only keeps it).
    if (ctx === 'town' && g.zone.shop) app.send({ type: 'closeShop' });
    close();
  });
}
