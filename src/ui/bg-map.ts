import { tr } from '../i18n/index.ts';
import { art } from '../assets/index.ts';
import { zoneMapNative } from '../assets/zone-maps.ts';
import { matchView } from '../sim/bg/engine.ts';
import { CONFIG } from '../sim/config.ts';
import { fmtT } from '../sim/text.ts';
import { classColor } from '../content/index.ts';
import { BG_AV_BOX, BG_MAP_BOX, BG_MAP_CROP, BG_MAP_MARK, bgAvModel, bgMapModel, type BgAvIcon, type BgAvRow, type BgMapBase, type BgMapDot, type BgMapFlag } from './bg-model.ts';
import { askConfirm } from './confirm.ts';
import { xButton } from './frame.ts';
import { $, artImg, esc, pvpIcon } from './kit.ts';
import { onScreenResize, screenW } from './screen.ts';
import { showBgScore } from './bg-score.ts';
import type { App } from './types.ts';

/*
 * The battleground's map window (#241): a top view of the match, on the zone's own picture cropped to the bases: each living player a dot
 * in its side's colour, each base its holder's emblem with who stands there. It is its own element, in the tooltip's dialog border (not a `WinId` of
 * `ui.win`), so the bag or the character sheet open beside it. It opens by itself at the match's start and closes at its end or by its ×.
 * Clicking a base orders the hero there (and clicking the ordered base again cancels): that gesture is this game's own invention, the
 * client's battlefield map has none. The sim decides whether the order is to attack or to defend, and may drop it; the mark follows `view.order`.
 */

/** The window's width: Alterac's tall window is 400; the others' follows from their box (its padding and border, 16). */
const winW = (tall: boolean): number => (tall ? 400 : BG_MAP_BOX.w + 16);
/** Distance kept from the screen's right edge. */
const MARGIN = 4;

/** The dots by name, kept between renders so a CSS transition smooths each move. */
const dotEls = new Map<string, HTMLElement>();
/** The flags by side, kept for the same reason. */
const flagEls = new Map<string, HTMLElement>();
let baseHtml = '';
let built = false;

export const bgMapOpen = (app: App): boolean => app.ui.bgMap;

/** Where the window goes: `screenW() / 2 - 36`, pulled left when the screen is too narrow for it; its width comes from the box. */
function place(el: HTMLElement): void {
  const w = winW(el.classList.contains('av'));
  const left = Math.max(0, Math.min(Math.round(screenW() / 2 - 36), screenW() - w - MARGIN));
  el.style.width = `${w}px`;
  el.style.left = `${left}px`;
}

const shell = (): string =>
  `<div class="bmh"><span class="bmt"></span>${xButton(`data-bgmap-close aria-label="${tr('Fermer')}"`, '', 'bmx', 2)}</div>` +
  `<div class="bmbox" style="width:${BG_MAP_BOX.w}px;height:${BG_MAP_BOX.h}px"><div class="bmpic"></div><div class="bmdots"></div><svg class="bmord" width="${BG_MAP_BOX.w}" height="${BG_MAP_BOX.h}"></svg><div class="bmbases"></div><div class="bmflags"></div></div>` +
  `<div class="bml1"></div><div class="bml2"></div>` +
  `<div class="bmfoot"><button class="btn red" data-bgmap-cancel>${tr`Annuler l'ordre`}</button><button class="btn red" data-bgmap-scores>${tr`Scores`}</button><button class="btn red" data-bgmap-quit>${tr`Quitter…`}</button></div>`;

/** Alterac Valley's tall window: the strip (150 × 440) on the left, on the right the order's two lines and the list of the road's places. */
const avShell = (): string =>
  `<div class="bmh"><span class="bmt"></span>${xButton(`data-bgmap-close aria-label="${tr('Fermer')}"`, '', 'bmx', 2)}</div>` +
  `<div class="bmav"><div class="bmbox" style="width:${BG_AV_BOX.w}px;height:${BG_AV_BOX.h}px"><div class="bmpic"></div><div class="bmdots"></div><svg class="bmord" width="${BG_AV_BOX.w}" height="${BG_AV_BOX.h}"></svg><div class="bmbases"></div><div class="bmflags"></div></div>` +
  `<div class="bmside"><div class="bml1"></div><div class="bml2"></div><div class="bmlist"></div></div></div>` +
  `<div class="bmfoot"><button class="btn red" data-bgmap-cancel>${tr`Annuler l'ordre`}</button><button class="btn red" data-bgmap-scores>${tr`Scores`}</button><button class="btn red" data-bgmap-quit>${tr`Quitter…`}</button></div>`;

const avRowHTML = (r: BgAvRow): string =>
  `<div class="avrow${r.ordered ? ' ord' : ''}" data-base="${esc(r.id)}"><div class="avh"><span class="avmk">${esc(r.mark)}</span><span class="avnm" title="${esc(r.full)}">${esc(r.name)}</span><span class="avn">${esc(r.count)}</span></div>` +
  r.subs.map((u) => `<div class="avsub${u.dim ? ' dim' : ''}">${esc(u.text)}${u.bar ? `<span class="bmbar"><i class="${u.bar.side}" style="width:${Math.round(u.bar.share * 100)}%"></i></span>` : ''}</div>`).join('') +
  `</div>`;

const avIconHTML = (i: BgAvIcon): string =>
  `<div class="bmbase avic${i.ordered ? ' ord' : ''}" data-base="${esc(i.place)}" style="left:${i.x}px;top:${i.y}px"><span class="bmem">${artImg(art(i.icon), 'px', '', 1)}</span></div>`;

const baseHTML = (b: BgMapBase, hero: string, mk: number): string => {
  // An Arathi base (a world node) wears the client's own map icon in its state (tools/lib/ui-spec.ts BG_POI), at its 16 pixels;
  // any other place keeps its holder's emblem, a grey ring while neutral.
  const node = b.id.startsWith('node:') ? b.id.slice('node:'.length) : null;
  const ring = node !== null
    ? artImg(art(`bgPoi:${node}:${b.assault ? tr`${b.assault}Assault` : (b.holder ?? 'neutral')}`), b.assault ? 'px bmpulse' : 'px', '', mk)
    : b.emblem ? pvpIcon(b.emblem, Math.round(22 * mk), b.assault ? 'bmpulse' : '') : '<span class="bmneutral"></span>';
  const count = `<span class="bmn"><span class="${hero}">${b.mine}</span> – <span class="${hero === 'alliance' ? 'horde' : 'alliance'}">${b.theirs}</span></span>`;
  const bar = b.bar ? `<span class="bmbar"><i class="${b.bar.side}" style="width:${Math.round(b.bar.share * 100)}%"></i></span><span class="bmtime ${b.bar.side}">${esc(b.bar.text)}</span>` : '';
  return (
    `<div class="bmbase${b.ordered ? ' ord' : ''}${b.kind === 'flag' ? ' room' : ''}"${b.kind === 'flag' ? '' : ` data-base="${esc(b.id)}"`} style="left:${b.x}px;top:${b.y}px">` +
    `<span class="bmem">${ring}</span><span class="bml"><span class="bmname">${esc(b.name)}</span>${count}${bar}` +
    (b.grave ? `<span class="bmgy">${esc(b.grave)}</span>` : '') +
    `</span></div>`
  );
};

const startHTML = (s: { id: string; side: string; x: number; y: number; grave: string | null }, mk: number): string =>
  `<div class="bmstart" data-start="${esc(s.id)}" style="left:${s.x}px;top:${s.y}px"><span class="bmem">${pvpIcon(s.side, Math.round(18 * mk))}</span>` +
  (s.grave ? `<span class="bml"><span class="bmgy">${esc(s.grave)}</span></span>` : '') +
  `</div>`;

function syncFlags(layer: HTMLElement, flags: BgMapFlag[]): void {
  for (const f of flags) {
    let el = flagEls.get(f.side);
    if (!el) {
      el = document.createElement('div');
      el.dataset.flag = f.side;
      layer.appendChild(el);
      flagEls.set(f.side, el);
    }
    el.className = `bmflag ${f.side} ${f.state}${f.ordered ? ' ord' : ''}`;
    el.style.left = `${f.x}px`;
    el.style.top = `${f.y}px`;
    const bar = f.bar === null ? '' : `<span class="bmbar"><i class="${f.side}" style="width:${Math.round(f.bar * 100)}%"></i></span>`;
    const html = `<span class="bmfg">⚑</span>${bar}${f.text && f.state !== 'carried' ? `<span class="bmtime ${f.side}">${esc(f.text)}</span>` : ''}`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.title = f.state === 'carried' ? tr`Drapeau ${f.side === 'alliance' ? tr("de l'Alliance") : tr('de la Horde')} · ${f.text}` : tr`Drapeau ${f.side === 'alliance' ? tr("de l'Alliance") : tr('de la Horde')}`;
  }
  for (const [side, el] of flagEls) {
    if (flags.some((f) => f.side === side)) continue;
    el.remove();
    flagEls.delete(side);
  }
}

function syncDots(layer: HTMLElement, dots: BgMapDot[], app: App): void {
  const names = new Set(dots.map((d) => d.name));
  for (const [name, el] of dotEls) {
    if (names.has(name)) continue;
    el.remove();
    dotEls.delete(name);
  }
  for (const d of dots) {
    let el = dotEls.get(d.name);
    if (!el) {
      el = document.createElement('i');
      layer.appendChild(el);
      dotEls.set(d.name, el);
    }
    el.className = `bmdot ${d.team}${d.me ? ' me' : ''}${d.guild ? ' gld' : ''}`;
    el.style.left = `${d.x}px`;
    el.style.top = `${d.y}px`;
    el.title = d.me ? d.name : `${d.name} · ${tr(d.cls)}`;
    el.style.setProperty('--cc', classColor(app.game.content, d.cls));
  }
}

/** Draws the window from the match: the shell once, then the title, the picture, the dots and the bases when they change. */
export function renderBgMap(app: App): void {
  const el = $('wBg');
  const g = app.game;
  if (!app.ui.bgMap || g.mode !== 'bg' || !g.match) {
    if (!el.hidden) closeBgMap(app);
    return;
  }
  const view = matchView(g.match);
  const tall = !!view.av;
  if (built && el.classList.contains('av') !== tall) built = false;
  if (!built) {
    el.classList.toggle('av', tall);
    el.innerHTML = tall ? avShell() : shell();
    built = true;
    dotEls.clear();
    flagEls.clear();
    baseHtml = '';
  }
  el.hidden = false;
  place(el);
  el.querySelector<HTMLElement>('.bmt')!.textContent = `${g.match.def.name} · ${fmtT(view.time)}`;
  const box = el.querySelector<HTMLElement>('.bmbox')!;
  const crop = BG_MAP_CROP[view.bg];
  if (!crop) throw new Error(`No map crop for the battleground "${view.bg}"`);
  const size = tall ? BG_AV_BOX : BG_MAP_BOX;
  const pic = el.querySelector<HTMLElement>('.bmpic')!;
  const img = zoneMapNative(`zoneMap:${g.match.def.area}`, () => renderBgMap(app));
  if (img && !pic.dataset.src) {
    const [l, t, r, b] = crop;
    const w = size.w / (r - l);
    const h = size.h / (b - t);
    pic.dataset.src = img.src;
    pic.style.backgroundImage = `url("${img.src}")`;
    pic.style.backgroundSize = `${w}px ${h}px`;
    pic.style.backgroundPosition = `${-l * w}px ${-t * h}px`;
  }
  if (tall) return renderAv(app, el, box, view);
  const model = bgMapModel(view);
  syncDots(box.querySelector<HTMLElement>('.bmdots')!, model.dots, app);
  syncFlags(box.querySelector<HTMLElement>('.bmflags')!, model.flags);
  const svg = box.querySelector<SVGElement>('.bmord')!;
  const o = model.order;
  svg.innerHTML = o ? `<line x1="${o.from[0]}" y1="${o.from[1]}" x2="${o.to[0]}" y2="${o.to[1]}" stroke="#ffd100" stroke-width="${2 * BG_MAP_MARK}" stroke-dasharray="${6 * BG_MAP_MARK} ${4 * BG_MAP_MARK}"/>` : '';
  // While the hero carries, his way home leads and the order's line is dimmed under it.
  const lines = model.carryLine ? [['.bml1', model.carryLine], ['.bml2', model.orderLine]] as const : [['.bml1', model.orderLine], ['.bml2', model.heroLine]] as const;
  el.classList.toggle('carry', !!model.carryLine);
  for (const [sel, text] of lines) {
    const line = el.querySelector<HTMLElement>(sel)!;
    if (line.textContent !== text) line.textContent = text;
    line.title = text;
  }
  el.querySelector<HTMLButtonElement>('[data-bgmap-cancel]')!.disabled = !view.order;
  const html = model.bases.map((b) => baseHTML(b, view.hero, BG_MAP_MARK)).join('') + model.starts.map((st) => startHTML(st, BG_MAP_MARK)).join('');
  if (html !== baseHtml) {
    box.querySelector<HTMLElement>('.bmbases')!.innerHTML = html;
    baseHtml = html;
  }
}

/** The tall window's strip, list and lines. */
function renderAv(app: App, el: HTMLElement, box: HTMLElement, view: ReturnType<typeof matchView>): void {
  const model = bgAvModel(view);
  syncDots(box.querySelector<HTMLElement>('.bmdots')!, model.dots, app);
  const o = model.order;
  box.querySelector<SVGElement>('.bmord')!.innerHTML = o ? `<line x1="${o.from[0]}" y1="${o.from[1]}" x2="${o.to[0]}" y2="${o.to[1]}" stroke="#ffd100" stroke-width="2" stroke-dasharray="6 4"/>` : '';
  for (const [sel, text] of [['.bml1', model.orderLine], ['.bml2', model.heroLine]] as const) {
    const line = el.querySelector<HTMLElement>(sel)!;
    if (line.textContent !== text) line.textContent = text;
    line.title = text;
  }
  el.querySelector<HTMLButtonElement>('[data-bgmap-cancel]')!.disabled = !view.order;
  const html = model.icons.map(avIconHTML).join('') + model.starts.map((st) => startHTML(st, 1)).join('');
  if (html !== baseHtml) {
    box.querySelector<HTMLElement>('.bmbases')!.innerHTML = html;
    baseHtml = html;
  }
  const list = el.querySelector<HTMLElement>('.bmlist')!;
  const rows = model.rows.map(avRowHTML).join('');
  if (rows !== list.dataset.html) {
    const top = list.scrollTop;
    list.innerHTML = rows;
    list.dataset.html = rows;
    list.scrollTop = top;
  }
}

/** Opens the window (at a match's start, or from the map's key). */
export function openBgMap(app: App): void {
  if (app.game.mode !== 'bg' || !app.game.match) return;
  app.ui.bgMap = true;
  renderBgMap(app);
}

/** Closes the window. */
export function closeBgMap(app: App): void {
  app.ui.bgMap = false;
  const el = $('wBg');
  el.hidden = true;
  el.innerHTML = '';
  built = false;
  baseHtml = '';
  dotEls.clear();
  flagEls.clear();
}

/** The map's key, the micro-button and the minimap's click toggle the window in a match. */
export function toggleBgMap(app: App): void {
  if (app.ui.bgMap) closeBgMap(app);
  else openBgMap(app);
}

/** The × closes the window; it stays inside the screen when the screen resizes. */
export function bindBgMap(app: App): void {
  $('wBg').addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('[data-bgmap-close]')) return closeBgMap(app);
    if (t.closest('[data-bgmap-cancel]')) {
      app.game.dispatch({ type: 'bgOrder', place: null });
      return renderBgMap(app);
    }
    if (t.closest('[data-bgmap-scores]')) return showBgScore(app, null, false);
    if (t.closest('[data-bgmap-quit]')) {
      const min = Math.round(CONFIG.bg.deserterMs / 60_000);
      return askConfirm(tr`Quitter le champ de bataille ? Tu seras déserteur pendant ${min} min.`, () => app.game.dispatch({ type: 'bgQuit' }));
    }
    const flag = t.closest<HTMLElement>('[data-flag]');
    if (flag) {
      // A click on the ordered flag again cancels the order.
      app.game.dispatch(flag.classList.contains('ord') ? { type: 'bgOrder', place: null } : { type: 'bgOrder', place: null, flag: flag.dataset.flag as 'alliance' | 'horde' });
      return renderBgMap(app);
    }
    const base = t.closest<HTMLElement>('[data-base]');
    if (base) {
      // A row of the list and an icon of the strip share a place: the ordered place is the one whose row wears `ord`.
      // A click on the ordered base again cancels the order.
      app.game.dispatch({ type: 'bgOrder', place: base.classList.contains('ord') ? null : base.dataset.base! });
      renderBgMap(app);
    }
  });
  onScreenResize(() => {
    if (app.ui.bgMap) place($('wBg'));
  });
}
