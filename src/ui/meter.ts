import { decimal, tr } from '../i18n/index.ts';
import { classColor } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { dummyMeter, dummyRunning } from '../sim/dummy.ts';
import { ME } from '../sim/player.ts';
import { othersOf } from '../sim/raid.ts';
import { runMeters, type Run } from '../sim/run.ts';
import { thousands } from '../sim/text.ts';
import { $, esc } from './kit.ts';
import { rel } from './screen.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';

/*
 * The DPS meter (« Dégâts » / « Soins »): a panel under the run's tracker, shown in a dungeon and a raid. One row a member,
 * a bar in the class's colour scaled to the best, the name (the hero is « Toi »), the total and the rate over the time the
 * member stood in the fights (the run's meters, sim/run.ts runMeters: what the fights played added up, and the one under
 * way as far as it has gone). A raid lists every seat, the hero's group of five and the others alike; past what the panel's
 * height holds, its rows scroll. The Town's training dummy (sim/dummy.ts, the Mannequin tab) shows the same panel with one row, the hero's
 * (their pet or demon folded in), left of the Town window, and a « Réinit. » button on its title bar.
 */

export type MeterTab = 'dmg' | 'heal';

/** A member's line: what they dealt and healed over the run, and the time they stood in the fights. */
export interface Standing {
  name: string;
  /** The class's colour. */
  color: string;
  me: boolean;
  role: string | null;
  dealt: number;
  healed: number;
  activeMs: number;
}

export interface MeterRow {
  name: string;
  color: string;
  me: boolean;
  total: number;
  /** Per second over the member's active time. */
  rate: number;
}

const TABS: ReadonlyArray<readonly [MeterTab, string]> = [['dmg', tr('Dégâts')], ['heal', tr('Soins')]];

/** « 12 345 » and « 208 » (a rate under 10 keeps a decimal). */
export const rateText = (v: number): string => (v < 10 ? v.toFixed(1).replace('.', decimal()) : thousands(v));

/** The run's members with their meters (a raid's every seat: the hero's five, then the others), in the group's order. */
export function standings(g: Game, r: Run): Standing[] {
  const meters = runMeters(r);
  const out: Standing[] = [];
  for (const m of [...r.mates, ...othersOf(r)]) {
    if (m.gone && !meters.has(m.name)) continue;
    const t = meters.get(m.name);
    out.push({ name: m.me ? ME : m.name, color: classColor(g.content, m.cls), me: !!m.me, role: m.role, dealt: t?.dealt ?? 0, healed: t?.healed ?? 0, activeMs: t?.activeMs ?? 0 });
  }
  return out;
}

/** The scoreboard's order: what they dealt, then what they healed, then the name (a stable order, whatever the group's). */
export function rankStandings(rows: Standing[]): Standing[] {
  return [...rows].sort((a, b) => b.dealt - a.dealt || b.healed - a.healed || a.name.localeCompare(b.name, 'fr'));
}

/** The training dummy's try as a standing: one row, the hero's, with their pet or demon folded in (sim/dummy.ts dummyMeter). */
export function dummyStandings(g: Game): Standing[] {
  const m = dummyMeter(g);
  return [{ name: ME, color: classColor(g.content, g.player.cls), me: true, role: g.hero.role, dealt: m.dealt, healed: m.healed, activeMs: m.activeMs }];
}

/** The rows of a run's meters (or of the dummy's try: `r` null), best first. */
export function meterRows(g: Game, r: Run | null, tab: MeterTab): MeterRow[] {
  const rows = (r ? standings(g, r) : dummyStandings(g)).map((s) => {
    const total = tab === 'dmg' ? s.dealt : s.healed;
    return { name: s.name, color: s.color, me: s.me, total, rate: s.activeMs > 0 ? (total * 1000) / s.activeMs : 0 };
  });
  rows.sort((a, b) => b.total - a.total || Number(b.me) - Number(a.me));
  return rows;
}

/** The panel's markup (`r`: the run's meters; null: the training dummy's). */
function markup(app: App, r: Run | null): string {
  const tab = app.ui.meterTab;
  const rows = meterRows(app.game, r, tab);
  const top = Math.max(1, ...rows.map((x) => x.total));
  const open = app.ui.meterOpen;
  const head =
    `<div class="mh">${TABS.map(([id, label]) => `<button class="cat ftab${id === tab ? ' on' : ''}" data-mt="${id}">${label}</button>`).join('')}` +
    (r ? '' : `<button class="mreset" data-md aria-label="${tr`Réinitialiser le mannequin`}" title="${tr`Range l’essai et remet le compteur à zéro`}">${tr`Réinit.`}</button>`) +
    `<button class="mx${r ? '' : ' mxd'}" data-mx aria-label="${open ? tr('Réduire') : tr('Agrandir')}" title="${open ? tr('Réduire') : tr('Agrandir')}">${open ? '–' : '+'}</button></div>`;
  if (!open) return head;
  const body = rows
    .map(
      (x) =>
        `<div class="mr${x.me ? ' me' : ''}"><i style="width:${Math.round((100 * x.total) / top)}%;background:${x.color}"></i>` +
        `<span class="mn">${esc(x.name)}</span><span class="mv">${thousands(x.total)}${tab === 'dmg' || x.total ? ` · ${rateText(x.rate)}/s` : ''}</span></div>`,
    )
    .join('');
  return `${head}<div class="mb">${body}</div>`;
}

/** Binds the tabs and the collapse button of the panel (once: it listens on the panel). */
export function initMeter(app: App): void {
  const el = $('meter');
  el.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-mt],[data-mx],[data-md]');
    if (!t) return;
    if (t.dataset.md !== undefined) {
      app.send({ type: 'dummy', act: 'reset' });
      return;
    }
    if (t.dataset.mt) app.ui.meterTab = t.dataset.mt as MeterTab;
    else app.ui.meterOpen = !app.ui.meterOpen;
    renderMeter(app);
  });
}

let shown = '';

/**
 * The training dummy's meter shows while the Town window is on the Mannequin tab or its fight runs, once it has anything to say (a try
 * under way, or a blow dealt).
 */
function dummyShown(app: App): boolean {
  const g = app.game;
  if (g.mode !== 'zone' || !g.zone.shop) return false;
  return (app.ui.townTab === 'dummy' || dummyRunning(g)) && (dummyRunning(g) || dummyMeter(g).dealt > 0);
}

/** Writes the panel (a dungeon or a raid under way), under the tracker, or the training dummy's, left of the Town window; hidden anywhere else. An unchanged panel is left alone; a rewrite keeps where its rows were scrolled to. */
export function renderMeter(app: App): void {
  const el = $('meter');
  const r = app.game.mode === 'dungeon' ? app.game.run : null;
  const dummy = !r && dummyShown(app);
  if (!r && !dummy) {
    if (!el.hidden) el.hidden = true;
    shown = '';
    return;
  }
  el.classList.toggle('dm', dummy);
  const html = markup(app, r);
  if (html !== shown) {
    shown = html;
    const at = el.querySelector('.mb')?.scrollTop ?? 0;
    el.innerHTML = html;
    const mb = el.querySelector<HTMLElement>('.mb');
    if (mb && at) mb.scrollTop = at;
  }
  // Right under the tracker (its height changes with the run); a raid's rows end above the speed buttons (its forty scroll). The dummy's has its own place (main.css .meter.dm).
  const tracker = $('tracker');
  const top = dummy ? '' : `${tracker.offsetTop + tracker.offsetHeight + 6}px`;
  if (el.style.top !== top) el.style.top = top;
  if (el.hidden) el.hidden = false;
  const mb = el.querySelector<HTMLElement>('.mb');
  if (mb && r?.raid) {
    const at = rel(mb);
    const room = `${Math.max(60, Math.floor(rel($('speed')).y - at.y - (rel(el).b - at.b) - 6))}px`;
    if (el.style.getPropertyValue('--mbh') !== room) el.style.setProperty('--mbh', room);
  } else if (el.style.getPropertyValue('--mbh')) el.style.removeProperty('--mbh');
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  shown = '';
});
