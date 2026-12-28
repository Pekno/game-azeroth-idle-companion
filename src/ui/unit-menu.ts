import { tr } from '../i18n/index.ts';
import { frameMates } from '../sim/auras.ts';
import { classColor } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { kickBlock } from '../sim/group-kick.ts';
import { raidGroups } from '../sim/raid.ts';
import { openInspect } from './inspect.ts';
import { $, esc } from './kit.ts';
import { lifeSignal, onLifeEnd } from './life.ts';
import { bgRaidGroups, raidSeat } from './raid-frames.ts';
import { rel, screenH, screenPoint, screenW } from './screen.ts';
import { hideTip } from './tooltip.ts';
import type { App } from './types.ts';

/*
 * The unit menu: a right click on a party frame, a raid seat or a guild row opens the client's unit popup (issue #145): the name in
 * its class colour, « Inspecter », « Profil » (a party frame or a raid seat: Inspect's « Profil » tab, for a member too), « Exclure du groupe » (« Retirer du raid » in a raid) and « Annuler ». The exclusion is greyed with
 * its reason under it when the sim says it can't happen now (sim/group-kick.ts kickBlock). A guild row's menu has no exclusion: the
 * guild's own stays in the guild window.
 */

/** Who a right click landed on: a party frame, a raid seat or a guild row, as a name; null elsewhere or for the hero and the pets. */
export function unitAt(app: App, target: Element): string | null {
  const g = app.game;
  const row = target.closest<HTMLElement>('#wGuild .grow[data-gsel],#wGuild .grow[data-rsel]');
  if (row) return row.dataset.gsel ?? row.dataset.rsel ?? null;
  const seat = target.closest<HTMLElement>('#party .rfc');
  if (seat) {
    const i = Number(seat.dataset.seat);
    if (g.mode === 'bg') {
      const p = bgRaidGroups(g).flat()[i];
      return p && !p.me ? p.name : null;
    }
    return (g.run ? raidSeat(g.run, i) : undefined)?.name ?? null;
  }
  const frame = target.closest<HTMLElement>('#party .pf');
  if (!frame || frame.classList.contains('pet')) return null;
  return frameMates(g)[Number(frame.id.slice(2))]?.name ?? null;
}

/** One line of the menu: an action, or a line the sim greyed (`why`: the reason shown under it). */
export interface MenuEntry {
  act: string;
  label: string;
  /** Set when the line can't apply now. */
  why?: string;
}

/** The lines of a person's menu (after the header): from a guild row only « Inspecter » and « Annuler » (its pane is already the profile). */
export function menuEntries(g: Game, name: string, fromGuild: boolean): MenuEntry[] {
  const out: MenuEntry[] = [{ act: 'inspect', label: tr('Inspecter') }];
  if (!fromGuild) {
    out.push({ act: 'profile', label: tr('Profil') });
    const why = kickBlock(g, name);
    out.push({ act: 'kick', label: g.mode === 'dungeon' && g.run?.raid ? tr('Retirer du raid') : tr('Exclure du groupe'), ...(why ? { why } : {}) });
  }
  out.push({ act: 'cancel', label: tr('Annuler') });
  return out;
}

/** The class of someone in the frames, the guild (for the header's colour); null when unknown. */
function classOf(g: Game, name: string): string | null {
  const r = g.run;
  const mate = (r ? raidGroups(r).flat() : frameMates(g)).find((m) => m.name === name);
  return mate?.cls ?? g.member(name)?.cls ?? null;
}

type MenuKind = 'unit' | 'queue';

let shown: { kind: MenuKind; pick: (act: string) => void; anchor?: string } | null = null;

/** Closes the menu: true when it was open (with a kind: only when the open menu is of that kind). */
export function closeUnitMenu(kind?: MenuKind): boolean {
  if (!shown || (kind && shown.kind !== kind)) return false;
  shown = null;
  $('unitMenu').hidden = true;
  return true;
}

/** What openMenu takes: a header, its lines, where the pointer is, what a live line does, and the selector of the element whose click only closes the menu. */
export interface OpenMenu {
  kind: MenuKind;
  head: string;
  color: string;
  entries: { act: string; label: string; why?: string }[];
  clientX: number;
  clientY: number;
  pick: (act: string) => void;
  anchor?: string;
}

/** Opens the menu box at the pointer, clamped to the screen. */
export function openMenu(o: OpenMenu): void {
  const box = $('unitMenu');
  box.innerHTML =
    `<div class="umh" style="color:${o.color}">${esc(o.head)}</div>` +
    o.entries
      .map((e) => `<div class="umi${e.why ? ' off' : ''}" data-um="${e.act}">${e.label}</div>${e.why ? `<div class="umw">${esc(e.why)}</div>` : ''}`)
      .join('');
  shown = { kind: o.kind, pick: o.pick, ...(o.anchor ? { anchor: o.anchor } : {}) };
  hideTip();
  box.hidden = false;
  const p = screenPoint(o.clientX, o.clientY);
  // The box's real size, not offsetWidth's rounded one: a width rounded down left it a fraction of a pixel past the screen's edge.
  const r = rel(box);
  box.style.left = `${Math.max(0, Math.min(p.x, screenW() - Math.ceil(r.r - r.x)))}px`;
  box.style.top = `${Math.max(0, Math.min(p.y, screenH() - Math.ceil(r.b - r.y)))}px`;
}

function open(app: App, name: string, fromGuild: boolean, clientX: number, clientY: number): void {
  const g = app.game;
  const cls = classOf(g, name);
  openMenu({
    kind: 'unit',
    head: name,
    color: cls ? classColor(g.content, cls) : '#ffd100',
    entries: menuEntries(g, name, fromGuild),
    clientX,
    clientY,
    pick: (act) => {
      if (act === 'inspect') openInspect(app, name);
      else if (act === 'profile') openInspect(app, name, 'profile');
      else if (act === 'kick') app.send({ type: 'kickFromGroup', name });
    },
  });
}

/** The right click on a party frame, a raid seat or a guild row. */
export function bindUnitMenu(app: App): void {
  const signal = lifeSignal();
  const screen = $('screen');
  screen.addEventListener('contextmenu', (e) => {
    if (e.defaultPrevented) return;
    const target = e.target as Element;
    const name = unitAt(app, target);
    if (name === null) {
      closeUnitMenu();
      return;
    }
    e.preventDefault();
    open(app, name, !!target.closest('#wGuild'), e.clientX, e.clientY);
  }, { signal });
  // A click anywhere closes the menu first; a click on a live line does its action (a capture: nothing under it sees that click).
  screen.addEventListener('click', (e) => {
    if (!shown) return;
    const line = (e.target as Element).closest<HTMLElement>('#unitMenu .umi');
    const { pick, anchor } = shown;
    if (line?.classList.contains('off')) {
      e.stopPropagation();
      return;
    }
    closeUnitMenu();
    if (!line) {
      if (anchor && (e.target as Element).closest(anchor)) e.stopPropagation();
      return;
    }
    e.stopPropagation();
    pick(line.dataset.um ?? 'cancel');
  }, { capture: true, signal });
}

/** A logout tears the screen down (ui/life.ts). */
onLifeEnd(() => {
  shown = null;
});
