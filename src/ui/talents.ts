import { tr } from '../i18n/index.ts';
import { type Art } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import { talentTipHTML, TIP_GREEN, TIP_RED, treeHTML } from './talent-tree.ts';
import type { TalentTab } from '../content/types.ts';
import { heroUnitOf } from '../sim/combat-party.ts';
import { canLearn, classTabs, freePoints, learnTalentsBlock, pointsAt, specTab, spentIn } from '../sim/talents.ts';
import { frameClose, frameTitle, footButtons, ringImg } from './frame.ts';
import { $, at, esc, frameImg } from './kit.ts';
import { addPoint, pendingOf, removePoint, replays, withPending } from './talent-pending.ts';
import { hideTip, placeTip } from './tooltip.ts';
import type { App } from './types.ts';
import { lifeSignal } from './life.ts';

/*
 * The talent window (N), on the client's talent frame as the client uses it: a tree at a time on its background (three tabs under the frame),
 * its talents on a grid of seven tiers and four columns, each an icon with its count on the client's rank plate; hovering one says what it
 * does (the shared tooltip), a left click puts a point in it, a right click takes the last one back, and « Apprendre » at the bottom validates
 * the points chosen. The points waiting (`UiState.talentPending`, an ordered list of talent ids) are the window's alone: the sim sees them
 * once, in one `learnTalents` command. The frame is the client's, lengthened (tools/lib/ui-spec.ts) so the whole tree shows without a scroll bar.
 */

/** The tree shown: the one picked, else the hero's spec, else the class's first. */
export function shownTab(app: App): TalentTab | null {
  const g = app.game;
  const tabs = classTabs(g.content, g.player.cls);
  return tabs.find((t) => t.id === app.ui.talentTab) ?? specTab(g.content, g.player.cls, g.player.talents) ?? tabs[0] ?? null;
}

/** What the window holds of the hero's points: the talents with the pending ones on top, and the points still free after them. */
function state(app: App): { have: Record<number, number>; free: number } {
  const g = app.game;
  const p = g.player;
  // A list that no longer replays (the talents changed under it) is dropped.
  if (!replays(g.content, p.cls, p.level, p.talents, app.ui.talentPending)) app.ui.talentPending = [];
  return { have: withPending(p.talents, app.ui.talentPending), free: Math.max(0, freePoints(g.content, p.level, p.talents) - app.ui.talentPending.length) };
}

/** The window: ring, title, close, the tree on its background with its talents and lines, the points and the buttons, the tabs under the frame. */
export function talentsFramed(app: App, f: Art): string {
  const g = app.game;
  const p = g.player;
  const A = f.areas;
  const tab = shownTab(app);
  const tabs = classTabs(g.content, p.cls);
  const { have, free } = state(app);
  const pending = app.ui.talentPending.length;
  const tree = tab ? treeHTML(g.content, p.cls, p.level, tab, have, 'learn', A.tree, app.ui.talentPending) : '';
  const first = Math.max(1, g.content.talentPoints.findIndex((n) => n > 0));
  const points = pointsAt(g.content, p.level) === 0
    ? tr`Les talents s’ouvrent au niveau ${first}.`
    : `${tr`Points à dépenser :`} <b>${free}</b>${pending ? ` <span class="tpend">${tr`(${pending} en attente)`}</span>` : ''}`;
  const block = pending ? learnTalentsBlock(g, app.ui.talentPending) : null;
  const buttons = footButtons(A.buttons, [
    [tr('Apprendre'), 'data-tact="learn"', pending ? block ?? '' : tr('Clique sur les talents pour y placer des points, puis valide ici.')],
    [tr('Annuler'), 'data-tact="cancel"', pending ? '' : tr('Aucun point en attente.')],
  ]);
  const tabBtn = (t: TalentTab): string =>
    `<button class="cat ftab${tab?.id === t.id ? ' on' : ''}" data-ttab="${t.id}" role="tab" aria-selected="${tab?.id === t.id}">${esc(t.name)} ${spentIn(g.content, p.talents, t.id) + app.ui.talentPending.filter((id) => g.content.talents[id]?.tab === t.id).length}</button>`;
  return (
    ringImg(heroFace(g.content, p), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, tr('Talents')) +
    frameClose('wTalent', A.close) +
    tree +
    `<div class="tpts" style="${at(A.points)}">${points}</div>` +
    buttons +
    `<div class="ftabs" role="tablist" style="top:${f.height * 3 - 9}px">${tabs.map(tabBtn).join('')}</div>`
  );
}

/* ---------- the tooltip ---------- */

const RED = TIP_RED;
const GREEN = TIP_GREEN;

/** The tooltip of one talent: its name and rank, why it is locked, this rank's effect and the next, the line for what the game does not play, the click hints. */
function tipHTML(app: App, id: number): string | null {
  const g = app.game;
  const def = g.content.talents[id];
  if (!def) return null;
  const p = g.player;
  const { have } = state(app);
  const r = have[id] ?? 0;
  const m = def.ranks.length;
  const pend = pendingOf(app.ui.talentPending, id);
  const why = r < m ? canLearn(g.content, p.cls, p.level, have, id) : null;
  let before = '';
  if (why) before += `<div style="color:${RED}">${esc(why)}</div>`;
  if (pend && !removePoint(g.content, p.cls, p.level, p.talents, app.ui.talentPending, id)) before += `<div style="color:${RED}">${tr`D’autres points en attente en dépendent.`}</div>`;
  let after = '';
  if (r < m && !why) after += `<div style="color:${GREEN}">${tr`Clic pour apprendre`}</div>`;
  if (pend) after += `<div style="color:${GREEN}">${tr`Clic droit pour retirer`}</div>`;
  // An active talent says what its spell does at the hero's own stats.
  return talentTipHTML(g.content, def, r, def.line ? heroUnitOf(g) : null, before, after);
}

/** The talent under the pointer (its tooltip is up), so a redraw puts the tooltip back on the new button. */
let hovered: number | null = null;

function retip(app: App): void {
  if (hovered === null) return;
  const el = document.querySelector<HTMLElement>(`#wTalent [data-talent="${hovered}"]`);
  const html = el ? tipHTML(app, hovered) : null;
  if (el && html) placeTip(html, el);
  else {
    hovered = null;
    hideTip();
  }
}

/** The hover and focus tooltips of the talents, and the right click that takes a point back (delegated: the window is drawn again at every click). Called once at boot. */
export function initTalentTips(app: App, redraw: () => void): void {
  const root = $('screen');
  const signal = lifeSignal();
  const of = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>('#wTalent [data-talent]') : null);
  const show = (el: HTMLElement): void => {
    hovered = Number(el.dataset.talent);
    retip(app);
  };
  const hide = (): void => {
    if (hovered === null) return;
    hovered = null;
    hideTip();
  };
  root.addEventListener('pointerover', (e) => {
    const el = of(e.target);
    if (el) show(el);
  }, { signal });
  root.addEventListener('pointerout', (e) => {
    const el = of(e.target);
    if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) hide();
  }, { signal });
  root.addEventListener('focusin', (e) => {
    const el = of(e.target);
    if (el) show(el);
  }, { signal });
  root.addEventListener('focusout', (e) => {
    if (of(e.target)) hide();
  }, { signal });
  root.addEventListener('contextmenu', (e) => {
    const el = of(e.target);
    if (!el) return;
    e.preventDefault();
    const p = app.game.player;
    const next = removePoint(app.game.content, p.cls, p.level, p.talents, app.ui.talentPending, Number(el.dataset.talent));
    // A point something pending depends on stays: the tooltip says so.
    if (!next) return;
    app.ui.talentPending = next;
    redraw();
    retip(app);
  }, { signal });
}

/** The window's clicks (delegated on the screen): a talent takes a point, a tab shows its tree, « Apprendre » validates, « Annuler » drops the points; true when the click was one of them. */
export function talentClick(app: App, target: Element, redraw: () => void): boolean {
  const g = app.game;
  const p = g.player;
  const ui = app.ui;
  const done = (): true => {
    redraw();
    retip(app);
    return true;
  };
  const node = target.closest<HTMLElement>('[data-talent]');
  if (node) {
    const next = addPoint(g.content, p.cls, p.level, p.talents, ui.talentPending, Number(node.dataset.talent));
    // Not learnable now: nothing happens, the tooltip already says why.
    if (next) ui.talentPending = next;
    return done();
  }
  const tab = target.closest<HTMLElement>('[data-ttab]');
  if (tab) {
    ui.talentTab = Number(tab.dataset.ttab);
    hovered = null;
    hideTip();
    return done();
  }
  const act = target.closest<HTMLElement>('[data-tact]');
  if (!act) return false;
  if (act.dataset.tact === 'learn') {
    // The sim refuses in a fight (and says why in the chat): the points wait.
    if (ui.talentPending.length && app.send({ type: 'learnTalents', picks: [...ui.talentPending] })) ui.talentPending = [];
  } else ui.talentPending = [];
  return done();
}

/** The window closes (or the hero changes): the points waiting are dropped. */
export function dropPending(app: App): void {
  app.ui.talentPending = [];
  hovered = null;
}
