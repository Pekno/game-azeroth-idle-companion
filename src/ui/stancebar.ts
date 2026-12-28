import { tr } from '../i18n/index.ts';
import { art, spellIcon } from '../assets/index.ts';
import { $, artImg, esc, FRAME_K } from './kit.ts';
import { barEdges, setStanceHeight } from './menubar.ts';
import { othersOf } from '../sim/raid.ts';
import { onScreenResize } from './screen.ts';
import { stanceButtons, type StanceButton } from './posture-model.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';

/*
 * The stance bar (Classic's shapeshift bar) over the action bar's left end, for the classes whose posture declares `bar` in
 * base.json (the warrior's stances, the druid's forms, the paladin's auras, the rogue's stealth): the client's stone bar
 * (ends and middle tiles) behind one well per button, each with the line's spell icon, « A » for « Par défaut » and « ∅ » for
 * « Aucune » where the class allows it. A click sends the same `setPosture` command as the spellbook's posture tab, so the
 * change is a real cast (the cast bar, the hero stopped); the checked glow marks what is in effect, a pulse what waits for
 * the end of the fight (or of the run) or is being cast. Drawn again only when a button's state changes (`stanceFrame`).
 */

/** The strip's end caps each cover this much of the well row's ends (screen px): the first well starts inside them. */
const CAP_INSET = 24;
/** The icon's square in a well, as the action bar's slots (screen px). */
const ICON = 36;

/** The bar's height (screen px), and the signature of what it shows. */
let shownH = 0;
let sig = '';

const signature = (bs: StanceButton[]): string => bs.map((b) => `${b.val}:${+b.on}${+b.pending}${+b.casting}:${b.stip}`).join('|');

function buttonHTML(b: StanceButton, x: number, w: number, h: number): string {
  const glow = artImg(art('slotChecked'), 'bck');
  const cls = `stb ${b.kind}${b.on ? ' on' : ''}${b.pending ? ' wait' : ''}${b.casting ? ' cast' : ''}`;
  const tip = b.line && !b.pending ? ` data-spell="${esc(b.line)}"` : ` data-stip="${esc(b.stip)}"`;
  const inner = b.spell ? `<img class="px" src="${spellIcon(b.spell)}" alt="">` : `<span class="stg">${b.kind === 'auto' ? 'A' : '∅'}</span>`;
  const left = x + Math.round((w - ICON) / 2);
  const top = Math.round((h - ICON) / 2);
  const state = b.casting ? tr(', incantation') : b.pending ? tr(', en attente') : b.on ? tr(', actif') : '';
  return `<button class="${cls}" data-val="${esc(b.val)}"${tip} aria-label="${esc(b.label + state)}" style="left:${left}px;top:${top}px;width:${ICON}px;height:${ICON}px">${inner}${glow}</button>`;
}

/** The bar's HTML for its buttons: the stone strip (left end, tiles, right end mirrored) then the wells and the buttons. */
function barHTML(bs: StanceButton[]): { html: string; w: number; h: number } {
  const well = art('stanceWell');
  const ends = art('stanceBarEnds');
  const mid = art('stanceBarMiddle');
  const ww = well.width * FRAME_K;
  const h = well.height * FRAME_K;
  const sh = ends.height * FRAME_K;
  const ew = ends.width * FRAME_K;
  const w = bs.length * ww + 2 * CAP_INSET;
  const top = Math.round((h - sh) / 2);
  const tile = (a: typeof mid, x: number, cls = '') => `<img class="stp${cls}" src="${a.url}" alt="" style="left:${x}px;top:${top}px;width:${a.width * FRAME_K}px;height:${a.height * FRAME_K}px">`;
  let strip = '';
  const mw = mid.width * FRAME_K;
  // The middle tiles fill the span between the ends, the last one clipped by the ends drawn over it.
  for (let x = ew - 4; x < w - ew + 4; x += mw) strip += tile(mid, x);
  strip += tile(ends, 0) + tile(ends, w - ew, ' r');
  let wells = '';
  let btns = '';
  bs.forEach((b, i) => {
    const x = CAP_INSET + i * ww;
    wells += `<img class="stp well" src="${well.url}" alt="" style="left:${x}px;top:0;width:${ww}px;height:${h}px">`;
    btns += buttonHTML(b, x, ww, h);
  });
  return { html: strip + wells + btns, w, h };
}

/** Wires the clicks (the buttons are drawn again whenever they change: the listener sits on the bar). */
export function initStanceBar(app: App): void {
  // It sits over the action bar's left end, which moves with the screen's width.
  onScreenResize(() => {
    const el = document.getElementById('stancebar');
    if (el && !el.hidden) el.style.left = `${barEdges().left}px`;
  });
  $('stancebar').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-val]');
    if (b) app.send({ type: 'setPosture', line: b.dataset.val === '' ? null : b.dataset.val! });
  });
}

/** Every frame: the bar again when a button's state changed, shown or hidden with the class; the chat follows its height. */
export function stanceFrame(app: App): void {
  const el = document.getElementById('stancebar');
  if (!el) return;
  const bs = stanceButtons(app.game);
  const raid = app.game.mode === 'dungeon' && !!app.game.run && othersOf(app.game.run).length > 0;
  const next = `${signature(bs)}|${raid}`;
  if (next === sig && (shownH > 0) === (bs.length > 0)) return;
  sig = next;
  if (!bs.length) {
    el.hidden = true;
    el.innerHTML = '';
    shownH = 0;
    setStanceHeight(0);
    return;
  }
  const { html, w, h } = barHTML(bs);
  const { top, left } = barEdges();
  el.style.cssText = `left:${left}px;top:${top - h - 1}px;width:${w}px;height:${h}px`;
  el.innerHTML = html;
  el.hidden = false;
  shownH = h + 1;
  setStanceHeight(shownH, raid);
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  shownH = 0;
  sig = '';
});
