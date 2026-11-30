import { im } from '../assets/index.ts';
import { classColor } from '../content/index.ts';
import type { PowerKind } from '../content/types.ts';
import { raidGroups } from '../sim/raid.ts';
import type { Run } from '../sim/run.ts';
import type { Mate } from '../sim/types.ts';
import { isSpirit } from '../sim/auras.ts';
import { raidCellText } from './frame-text.ts';
import { esc, RL } from './kit.ts';
import type { App } from './types.ts';

/*
 * The raid's frames: the client's raid frames in place of the party column (the owner, 2026-11-03), every seat of the raid,
 * group by group, in four columns of two groups (1 3 5 7 / 2 4 6 8). A seat is a small cell: their role, their name, the
 * class's color as the life bar, the life in percent, the power as a thin bar under it. Compact enough to end above the
 * chat at any size. The bars follow the fight on screen each frame (`raidFrameBars`); the cells are written again when the
 * party changes (ui/hud.ts renderParty). The cells of the hero's group keep the party frames' `pf<i>` ids, which the
 * names over the scene and the arrivals light.
 */

/** A cell's mate, by its number in the raid (the cells' `data-seat`). */
export function raidSeat(r: Run, seat: number): Mate | undefined {
  return raidGroups(r).flat()[seat];
}

/** One seat's cell; `id` the party frame's index for the hero's group. */
function cell(app: App, m: Mate, seat: number, id: number | null): string {
  const g = app.game;
  const col = classColor(g.content, m.cls);
  const down = m.hp <= 0;
  return (
    `<div class="rfc${m.me ? ' me' : ''}${down ? ' dead' : ''}${m.gone ? ' gone' : ''}" data-seat="${seat}"${id !== null ? ` id="pf${id}"` : ''}>` +
    `<i class="rfh" style="background-color:${col};width:${down ? 0 : m.hp}%"></i>` +
    `<span class="rfn">${im(RL[m.role].ic, 8)}<b>${esc(m.me ? g.player.name : m.name)}</b></span>` +
    `<span class="rfp">${m.gone ? 'Parti' : down ? 'Mort' : `${Math.round(m.hp)} %`}</span>` +
    `<i class="rfm"></i></div>`
  );
}

/** The whole grid of a raid's seats (#party's content, `.raid`): one block a group, its name over it. */
export function raidFramesHTML(app: App, r: Run): string {
  let seat = 0;
  const groups = raidGroups(r).map((list, k) => {
    const cells = list.map((m) => cell(app, m, seat++, k === 0 ? r.mates.indexOf(m) : null)).join('');
    return `<div class="rfg"><div class="rft">Groupe ${k + 1}</div>${cells}</div>`;
  });
  return `<div class="rfgrid" style="grid-template-rows:repeat(2,auto)">${groups.join('')}</div>`;
}

/** Writes an element's text or a width only when it changes: forty cells, every frame. */
function write(el: HTMLElement, key: string, value: string, set: (v: string) => void): void {
  if (el.dataset[key] === value) return;
  el.dataset[key] = value;
  set(value);
}

/**
 * Each frame: the life and the power of every seat as the fight shows them (the blows land on the bars). `fillPower` is
 * the party frames' (ui/hud.ts). A wipe's ghosts run with empty bars.
 */
export function raidFrameBars(app: App, r: Run, fillPower: (el: HTMLElement, p: { kind: PowerKind; pct: number | null }, mana: number, dead?: boolean) => number): void {
  const g = app.game;
  const C = app.view.choreo;
  const P = app.view.power;
  const wiped = r.mode === 'ghost' || r.mode === 'dead';
  const cells = document.querySelectorAll<HTMLElement>('#party .rfc');
  const seats = raidGroups(r).flat();
  cells.forEach((el) => {
    const m = seats[Number(el.dataset.seat)];
    if (!m) return;
    const sp = !wiped && isSpirit(g, m);
    const down = !sp && (wiped || m.hp <= 0);
    const hp = sp ? 100 : down ? 0 : Math.max(0, C.shownHp(m) ?? m.hp);
    const fill = el.children[0] as HTMLElement;
    const text = el.children[2] as HTMLElement;
    const power = el.children[3] as HTMLElement;
    write(el, 'h', hp.toFixed(1), (v) => (fill.style.width = `${v}%`));
    write(el, 't', raidCellText(!!m.gone, sp, down, hp), (v) => (text.textContent = v));
    el.classList.toggle('dead', down);
    el.classList.toggle('spirit', sp);
    fillPower(power, P.of(g, m), C.shownMana(m) ?? m.mana, down);
  });
}
