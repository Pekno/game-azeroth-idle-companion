import { frameMates } from '../sim/auras.ts';
import { classColor } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { kickBlock } from '../sim/group-kick.ts';
import { raidGroups } from '../sim/raid.ts';
import { openInspect } from './inspect.ts';
import { openProfile } from './stranger.ts';
import { $, esc } from './kit.ts';
import { lifeSignal, onLifeEnd } from './life.ts';
import { bgRaidGroups, raidSeat } from './raid-frames.ts';
import { screenH, screenPoint, screenW } from './screen.ts';
import { hideTip } from './tooltip.ts';
import type { App } from './types.ts';

/*
 * The unit menu: a right click on a party frame, a raid seat or a guild row opens the client's unit popup (issue #145): the name in
 * its class colour, « Inspecter », « Profil » (a party frame or a raid seat: the guild window on a member, else ui/stranger.ts), « Exclure du groupe » (« Retirer du raid » in a raid) and « Annuler ». The exclusion is greyed with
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
  act: 'inspect' | 'profile' | 'kick' | 'cancel';
  label: string;
  /** Set when the line can't apply now. */
  why?: string;
}

/** The lines of a person's menu (after the header): from a guild row only « Inspecter » and « Annuler » (its pane is already the profile). */
export function menuEntries(g: Game, name: string, fromGuild: boolean): MenuEntry[] {
  const out: MenuEntry[] = [{ act: 'inspect', label: 'Inspecter' }];
  if (!fromGuild) {
    out.push({ act: 'profile', label: 'Profil' });
    const why = kickBlock(g, name);
    out.push({ act: 'kick', label: g.mode === 'dungeon' && g.run?.raid ? 'Retirer du raid' : 'Exclure du groupe', ...(why ? { why } : {}) });
  }
  out.push({ act: 'cancel', label: 'Annuler' });
  return out;
}

/** The class of someone in the frames, the guild (for the header's colour); null when unknown. */
function classOf(g: Game, name: string): string | null {
  const r = g.run;
  const mate = (r ? raidGroups(r).flat() : frameMates(g)).find((m) => m.name === name);
  return mate?.cls ?? g.member(name)?.cls ?? null;
}

let shown: { name: string } | null = null;

/** Closes the menu: true when it was open. */
export function closeUnitMenu(): boolean {
  if (!shown) return false;
  shown = null;
  $('unitMenu').hidden = true;
  return true;
}

function open(app: App, name: string, fromGuild: boolean, clientX: number, clientY: number): void {
  const g = app.game;
  const box = $('unitMenu');
  const cls = classOf(g, name);
  const col = cls ? classColor(g.content, cls) : '#ffd100';
  box.innerHTML =
    `<div class="umh" style="color:${col}">${esc(name)}</div>` +
    menuEntries(g, name, fromGuild)
      .map((e) => `<div class="umi${e.why ? ' off' : ''}" data-um="${e.act}">${e.label}</div>${e.why ? `<div class="umw">${esc(e.why)}</div>` : ''}`)
      .join('');
  shown = { name };
  box.hidden = false;
  const p = screenPoint(clientX, clientY);
  box.style.left = `${Math.max(0, Math.min(p.x, screenW() - box.offsetWidth))}px`;
  box.style.top = `${Math.max(0, Math.min(p.y, screenH() - box.offsetHeight))}px`;
}

/** The right click on a party frame, a raid seat or a guild row. */
export function bindUnitMenu(app: App): void {
  const signal = lifeSignal();
  const screen = $('screen');
  screen.addEventListener('contextmenu', (e) => {
    const target = e.target as Element;
    const name = unitAt(app, target);
    if (name === null) {
      closeUnitMenu();
      return;
    }
    e.preventDefault();
    hideTip();
    open(app, name, !!target.closest('#wGuild'), e.clientX, e.clientY);
  }, { signal });
  // A click anywhere closes the menu first; a click on a live line does its action (a capture: nothing under it sees that click).
  screen.addEventListener('click', (e) => {
    if (!shown) return;
    const line = (e.target as Element).closest<HTMLElement>('#unitMenu .umi');
    const name = shown.name;
    if (line?.classList.contains('off')) {
      e.stopPropagation();
      return;
    }
    closeUnitMenu();
    if (!line) return;
    e.stopPropagation();
    if (line.dataset.um === 'inspect') openInspect(app, name);
    else if (line.dataset.um === 'profile') openProfile(app, name);
    else if (line.dataset.um === 'kick') app.send({ type: 'kickFromGroup', name });
  }, { capture: true, signal });
}

/** A logout tears the screen down (ui/life.ts). */
onLifeEnd(() => {
  shown = null;
});
