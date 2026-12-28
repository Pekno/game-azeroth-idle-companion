import { tr } from '../i18n/index.ts';
import { art, type Art } from '../assets/index.ts';
import { FRAME_AREAS } from '../assets/frames.ts';
import type { Rect } from '../assets/types.ts';
import { artImg, at, centred, esc, FRAME_K } from './kit.ts';
import type { WinId } from './types.ts';

/*
 * The windows on the client's frames (quest log, character sheet, guild, finder, world map, bag, Town, loot window, quest
 * giver, end-of-run summary): the frame at its size, every part on its area, and the game's controls on them: the close
 * button, the red buttons over the bottom wells, the scroll bars in their wells, a list's column headers and the picked
 * row's highlight. Areas are pixels of the frame, at FRAME_K screen pixels per pixel unless a window says otherwise.
 */

/** A frame of the client's, with every area its window lays something on (assets/frames.ts FRAME_AREAS); else a throw. */
export function frameArt(id: string): Art {
  const f = art(id);
  const need = FRAME_AREAS[id];
  if (!need) throw new Error(`The frame "${id}" has no areas listed in assets/frames.ts FRAME_AREAS`);
  const missing = need.filter((k) => !f.areas[k]);
  if (missing.length) throw new Error(`The frame "${id}" lacks the areas ${missing.join(', ')}`);
  return f;
}

/** Sizes a window to its frame (FRAME_K screen pixels per pixel, or `k`), with `fwin` and its own class (main.css lays its parts out). */
export function setFramed(el: HTMLElement, f: Art, cls: string, k = FRAME_K): void {
  el.classList.add('fwin', cls);
  el.style.cssText = `width:${f.width * k}px;height:${f.height * k}px`;
}

/** A frame's title, on its area. */
export const frameTitle = (r: Rect, text: string): string => `<div class="ftitle" style="${at(r)}">${text}</div>`;

/** What sits in a frame's ring, behind the frame: a portrait, or the window's icon. */
export const ringImg = (url: string, r: Rect): string => `<img class="fring" src="${url}" alt="" style="${at(r)}">`;

/** The game's ×, sunk while pressed: `attrs` say what it does (`data-close`, a `data-act`…), `style` places it, `cls` adds a class. */
export const xButton = (attrs: string, style = '', cls = '', k = FRAME_K): string =>
  `<button class="qx${cls ? ` ${cls}` : ''}" ${attrs}${style ? ` style="${style}"` : ''}>${artImg(art('closeButton'), 'up', '', k)}${artImg(art('closeButtonDown'), 'dn', '', k)}</button>`;

/** A window's close button; `cls` and `style` place it. */
export const closeButton = (id: WinId, cls = '', style = ''): string => xButton(`data-close="${id}" aria-label="${tr('Fermer')}"`, style, cls);

/** The × centred on a frame's close area, for its `attrs` (frameClose: a window's); `k` screen pixels per pixel of the frame. */
export const frameX = (attrs: string, r: Rect, cls = '', k = FRAME_K): string => xButton(attrs, centred(art('closeButton'), r, k), cls, k);

/** A window's close button on its frame's close area. */
export const frameClose = (id: WinId, r: Rect, k = FRAME_K): string => frameX(`data-close="${id}" aria-label="${tr('Fermer')}"`, r, '', k);

/**
 * A red button over a bottom well, a little bigger than it, as the game's are: the panel button's picture 3-sliced.
 * `attrs` are its own (an id, a data-act, `data-close`…); `off` greys it, with its reason as the tooltip.
 */
export function wellButton([x, y, w, h]: Rect, label: string, attrs: string, off = '', tip = ''): string {
  const H = art('panelButton').height * FRAME_K;
  const box = `left:${Math.round(x * FRAME_K - 3)}px;top:${Math.round((y + h / 2) * FRAME_K - H / 2)}px;width:${Math.round(w * FRAME_K + 6)}px;height:${H}px`;
  const a = off ? `aria-disabled="true" title="${esc(off)}"` : tip ? `${attrs} title="${esc(tip)}"` : attrs;
  return `<button class="qpb${off ? ' off' : ''}" ${a} style="${box}">${label}</button>`;
}

/** A button of the foot: its label, attributes, the reason it is greyed and (when it is not) a tooltip. */
export type FootButton = readonly [label: string, attrs: string, off?: string, tip?: string];

/** The foot band's buttons, `n` slots of equal width with 6-px gaps (2 units); the buttons take the slots from the right when fewer. */
export function footButtons(foot: Rect, buttons: readonly FootButton[], slots = buttons.length, weights?: readonly number[]): string {
  const gap = 6 / FRAME_K;
  const first = slots - buttons.length;
  // `weights`: the share of each button (a long label's), the slots it takes from the right counted as 1 each.
  const wt = (i: number): number => weights?.[i] ?? 1;
  const total = buttons.reduce((s, _, i) => s + wt(i), first);
  const unit = (foot[2] - gap * (slots - 1)) / total;
  let x = foot[0] + first * (unit + gap);
  return buttons
    .map(([label, attrs, off, tip], i) => {
      const w = unit * wt(i);
      const b = wellButton([x, foot[1], w, foot[3]], label, attrs, off ?? '', tip ?? '');
      x += w + gap;
      return b;
    })
    .join('');
}

/** A list's columns: [label, share of the width, tooltip?, sort?]: a sortable one carries its key (`data-gsort`) and, once sorted by, its direction (▾ best first, ▴ the other way). */
export type Columns = ReadonlyArray<readonly [label: string, share: number, tip?: string, sort?: { key: string; dir?: 'asc' | 'desc' }]>;

/** The column headers, the game's tab (3-sliced) behind each, for a `.fcols` box. */
export function columnTabs(cols: Columns): string {
  let x = 0;
  return cols
    .map(([label, share, tip, sort]) => {
      const left = x;
      x += share;
      const mark = sort?.dir ? (sort.dir === 'desc' ? ' ▾' : ' ▴') : '';
      return `<span class="fcol${sort?.dir ? ' sort' : ''}" style="left:${(left * 100).toFixed(2)}%;width:${(share * 100).toFixed(2)}%"${sort ? ` data-gsort="${sort.key}"` : ''}${tip ? ` title="${esc(tip)}"` : ''}>${label}${mark}</span>`;
    })
    .join('');
}

/** A list's column headers over their area. */
export const columnHeads = (r: Rect, cols: Columns): string => `<div class="fcols" style="${at(r)}">${columnTabs(cols)}</div>`;

/** The picked row's highlight: the game's gold bar, added over the row (CSS shows it on .on and under the mouse). */
export const rowGlow = (): string => `<img class="fhl" src="${art('rowHighlight').url}" alt="">`;

/* ---------- the game's scroll bars ---------- */

interface ScrollArt {
  up: Art;
  upOff: Art;
  down: Art;
  downOff: Art;
  knob: Art;
}

/** The game's scroll bar pictures. */
export function scrollArt(): ScrollArt {
  const [up, upOff, down, downOff, knob] = ['scrollUp', 'scrollUpOff', 'scrollDown', 'scrollDownOff', 'scrollKnob'].map(art);
  return { up, upOff, down, downOff, knob };
}

/** The scroll bar's width, in pixels: as wide as its arrows and its knob. */
export const scrollWidth = (s: ScrollArt = scrollArt()): number => Math.max(s.up.width, s.down.width, s.knob.width);

/**
 * A scroll bar `w` pixels wide, for the `.qscroll` whose other class is `part`: an arrow at each end (greyed when
 * there is nothing more that way), the knob between. `style` places it.
 */
function scrollBar(part: string, style: string, w: number, s: ScrollArt): string {
  const x = (a: Art) => `left:${Math.round(((w - a.width) / 2) * FRAME_K)}px`;
  const arrow = (dir: number, on: Art, off: Art, label: string) =>
    `<button class="qsb ${dir < 0 ? 'up' : 'down'}" data-dir="${dir}" aria-label="${label}" style="${x(on)}">${artImg(on, 'on')}${artImg(off, 'off')}</button>`;
  return (
    `<div class="qbar" data-bar="${part}" style="${style}">` +
    arrow(-1, s.up, s.upOff, tr('Défiler vers le haut')) +
    `<i class="qtrack" style="top:${s.up.height * FRAME_K}px;bottom:${s.down.height * FRAME_K}px">${artImg(s.knob, 'qknob', x(s.knob))}</i>` +
    arrow(1, s.down, s.downOff, tr('Défiler vers le bas')) +
    `</div>`
  );
}

/** A scroll bar in its well (an area of a frame). */
export const barHTML = (part: string, r: Rect, s: ScrollArt): string => scrollBar(part, at(r), r[2], s);

/** Puts each scroll bar in step with its part: greyed arrows at the ends, the knob where the text is. */
export function syncBars(el: HTMLElement): void {
  el.querySelectorAll<HTMLElement>('.qbar').forEach((bar) => {
    const s = el.querySelector<HTMLElement>(`.qscroll.${bar.dataset.bar}`);
    const track = bar.querySelector<HTMLElement>('.qtrack');
    const knob = bar.querySelector<HTMLElement>('.qknob');
    if (!s || !track || !knob) return;
    const max = s.scrollHeight - s.clientHeight;
    bar.classList.toggle('top', s.scrollTop <= 0);
    bar.classList.toggle('end', s.scrollTop >= max - 1);
    bar.classList.toggle('full', max <= 1);
    knob.style.top = `${max > 1 ? Math.round((s.scrollTop / max) * (track.clientHeight - knob.offsetHeight)) : 0}px`;
  });
}

/** The arrows scroll half a page, as the game's do; a click on the track a page towards it; the knob drags. */
export function bindBars(el: HTMLElement): void {
  el.querySelectorAll<HTMLElement>('.qbar').forEach((bar) => {
    const s = el.querySelector<HTMLElement>(`.qscroll.${bar.dataset.bar}`);
    const track = bar.querySelector<HTMLElement>('.qtrack');
    const knob = bar.querySelector<HTMLElement>('.qknob');
    if (!s || !track || !knob) return;
    s.addEventListener('scroll', () => syncBars(el));
    bar.querySelectorAll<HTMLElement>('.qsb').forEach((b) => b.addEventListener('click', () => s.scrollBy({ top: (Number(b.dataset.dir) * s.clientHeight) / 2 })));
    track.addEventListener('click', (e) => {
      if (e.target === track) s.scrollBy({ top: (e.clientY > knob.getBoundingClientRect().top ? 1 : -1) * s.clientHeight });
    });
    knob.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      knob.setPointerCapture(e.pointerId);
      const y0 = e.clientY;
      const t0 = s.scrollTop;
      // The pointer moves in page pixels, over a scaled screen.
      const k = track.getBoundingClientRect().height / track.clientHeight || 1;
      const room = track.clientHeight - knob.offsetHeight;
      const max = s.scrollHeight - s.clientHeight;
      const move = (m: PointerEvent) => {
        if (room > 0) s.scrollTop = t0 + ((m.clientY - y0) / k / room) * max;
      };
      const stop = () => {
        knob.removeEventListener('pointermove', move);
        knob.removeEventListener('pointerup', stop);
        knob.removeEventListener('pointercancel', stop);
      };
      knob.addEventListener('pointermove', move);
      knob.addEventListener('pointerup', stop);
      knob.addEventListener('pointercancel', stop);
    });
  });
}

/** A scrolling part on its area, with the game's scroll bar in its well `bar`. */
export const scrollPart = (part: string, r: Rect, bar: Rect, html: string): string =>
  `<div class="qscroll ${part}" style="${at(r)}">${html}</div>${barHTML(part, bar, scrollArt())}`;

/**
 * A scrolling part laid out in a panel rather than on a frame's areas: a `.qwell` box (the panel sizes it), `head`
 * (column headers) over the part, and the game's scroll bar beside both, as wide as its arrows, as the guild frame's
 * well runs from its headers down.
 */
export function scrollWell(part: string, html: string, head = ''): string {
  const s = scrollArt();
  const w = scrollWidth(s);
  return `<div class="qwell"><div class="qwcol">${head}<div class="qscroll ${part}">${html}</div></div>${scrollBar(part, `width:${w * FRAME_K}px`, w, s)}</div>`;
}
