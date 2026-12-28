import { percent, tr } from '../i18n/index.ts';
import { im } from '../assets/index.ts';
import { classColor } from '../content/index.ts';
import type { PowerKind } from '../content/types.ts';
import { raidGroups } from '../sim/raid.ts';
import type { Run } from '../sim/run.ts';
import type { Mate } from '../sim/types.ts';
import type { BgPlayer } from '../sim/bg/types.ts';
import type { Game } from '../sim/game.ts';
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
    `<span class="rfp">${m.gone ? tr('Parti') : down ? tr('Mort') : `${Math.round(m.hp)}${percent()}`}</span>` +
    `<i class="rfm"></i></div>`
  );
}

/** The whole grid of a raid's seats (#party's content, `.raid`): one block a group, its name over it. */
export function raidFramesHTML(app: App, r: Run): string {
  let seat = 0;
  const groups = raidGroups(r).map((list, k) => {
    const cells = list.map((m) => cell(app, m, seat++, k === 0 ? r.mates.indexOf(m) : null)).join('');
    return `<div class="rfg"><div class="rft">${tr`Groupe ${k + 1}`}</div>${cells}</div>`;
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

/* ---------- a battleground's raid ---------- */

/**
 * The hero's side of a match as a raid (issue #423): its players by seat, in groups of five as the client's raid does (the hero's group first:
 * `slot` 0 is the hero). Ten in Warsong Gulch, fifteen in Arathi Basin, forty in Alterac Valley. Empty out of a match.
 */
export function bgRaidGroups(g: Game): BgPlayer[][] {
  const match = g.match;
  if (g.mode !== 'bg' || !match) return [];
  const side = match.players.filter((p) => p.team === match.hero).sort((a, b) => a.slot - b.slot);
  const out: BgPlayer[][] = [];
  for (let i = 0; i < side.length; i += 5) out.push(side.slice(i, i + 5));
  return out;
}

/** The raid frames of a match: the same grid and cells as a PvE raid's, the hero's side group by group. */
export function bgRaidFramesHTML(app: App): string {
  const g = app.game;
  let seat = 0;
  const groups = bgRaidGroups(g).map((list, k) => {
    const cells = list.map((p) => {
      const gone = p.state === 'walk';
      const down = !gone && (p.state === 'dead' || p.hp <= 0);
      const col = classColor(g.content, p.cls);
      return (
        `<div class="rfc${p.me ? ' me' : ''}${down ? ' dead' : ''}${gone ? ' gone' : ''}" data-seat="${seat++}">` +
        `<i class="rfh" style="background-color:${col};width:${down ? 0 : p.hp}%"></i>` +
        `<span class="rfn">${im(RL[p.role].ic, 8)}<b>${esc(p.name)}</b></span>` +
        `<span class="rfp">${raidCellText(gone, false, down, p.hp)}</span>` +
        `<i class="rfm"></i></div>`
      );
    }).join('');
    return `<div class="rfg"><div class="rft">${tr`Groupe ${k + 1}`}</div>${cells}</div>`;
  });
  return `<div class="rfgrid" style="grid-template-rows:repeat(2,auto)">${groups.join('')}</div>`;
}

/** Each frame in a match: a player seated in the hero's fight shows the fight's life and power, the others their player's own. */
export function bgRaidBars(app: App, fillPower: (el: HTMLElement, p: { kind: PowerKind; pct: number | null }, mana: number, dead?: boolean) => number): void {
  const g = app.game;
  const scene = g.match && g.mode === 'bg' ? g.match.fights.find((f) => f.scene && f.scene.units.size && [...f.scene.units.values()].some((m) => m.me))?.scene : null;
  const seated = new Map<string, Mate>();
  if (scene) for (const m of scene.units.values()) if (!m.pet) seated.set(m.me ? g.player.name : m.name, m);
  const C = app.view.choreo;
  const P = app.view.power;
  const seats = bgRaidGroups(g).flat();
  document.querySelectorAll<HTMLElement>('#party .rfc').forEach((el) => {
    const p = seats[Number(el.dataset.seat)];
    if (!p) return;
    const m = seated.get(p.name);
    const gone = p.state === 'walk';
    const down = !gone && (p.state === 'dead' || (m ? m.hp <= 0 : p.hp <= 0));
    const hp = down ? 0 : Math.max(0, m ? (C.shownHp(m) ?? m.hp) : p.hp);
    const fill = el.children[0] as HTMLElement;
    const text = el.children[2] as HTMLElement;
    const power = el.children[3] as HTMLElement;
    write(el, 'h', hp.toFixed(1), (v) => (fill.style.width = `${v}%`));
    write(el, 't', raidCellText(gone, false, down, hp), (v) => (text.textContent = v));
    el.classList.toggle('dead', down);
    el.classList.toggle('gone', gone);
    if (m) fillPower(power, P.of(g, m), C.shownMana(m) ?? m.mana, down);
    else write(power, 'w', down ? '0' : p.mana.toFixed(0), (v) => (power.style.width = `${v}%`));
  });
}
