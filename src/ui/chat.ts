import { tr } from '../i18n/index.ts';
import { art } from '../assets/index.ts';
import type { ChatCat, Seg, Tone } from '../sim/text.ts';
import { $, artImg, esc, segsHtml, TONE } from './kit.ts';
import type { CombatLine, CombatTone } from './combat-log.ts';

/*
 * Tabbed chat (Général / Groupe / Butin / Combat), as the game's chat frame: its tabs (ui/skin.ts), a translucent log that
 * scrolls back, and its up, down and bottom buttons on its left, the bottom one flashing while new lines arrive out of
 * sight. The tab filter is pure CSS on data-cat; the Combat tab has a list of its own (the fight's lines are many and
 * short: they never fill the others), which the scroll buttons follow when it shows.
 */

/** Enough to scroll back over a long outing to the last night's trades at the Town. */
const MAX_LINES = 300;
/** The combat tab keeps fewer: a fight says a line a blow. */
export const MAX_COMBAT_LINES = 200;
/** Lines a click on an arrow scrolls. */
const STEP_LINES = 3;

const atBottom = (list: HTMLElement): boolean => list.scrollHeight - list.scrollTop - list.clientHeight < 4;

/** The list the tab shows: the Combat tab's own, or the shared one. */
const shown = (): HTMLElement => ($('chatc').hidden ? $('chat') : $('chatc'));

export function initChat(): void {
  const list = $('chat');
  const combat = $('chatc');
  const tabs = document.querySelectorAll<HTMLButtonElement>('.ctab');
  tabs.forEach((b) =>
    b.addEventListener('click', () => {
      tabs.forEach((x) => x.classList.toggle('on', x === b));
      const onCombat = b.dataset.t === 'combat';
      list.hidden = onCombat;
      combat.hidden = !onCombat;
      if (!onCombat) list.dataset.tab = b.dataset.t;
      toBottom(onCombat ? combat : list);
    }),
  );
  initScroll(list, combat);
}

const LABEL = { up: tr('Remonter'), down: tr('Descendre'), end: tr('Aller en bas') } as const;

/**
 * The scroll buttons: the game's scroll bar arrows (the chat's own arrows lose their point when pixelized), the bottom
 * one underlined as the game's.
 */
function initScroll(list: HTMLElement, combat: HTMLElement): void {
  const box = $('chatbox');
  const up = art('scrollUp');
  const down = art('scrollDown');
  const btns = document.createElement('div');
  btns.className = 'cbtns';
  btns.innerHTML = (['up', 'down', 'end'] as const)
    .map((d) => `<button class="cbtn ${d}" data-d="${d}" aria-label="${LABEL[d]}" title="${LABEL[d]}">${artImg(d === 'up' ? up : down)}</button>`)
    .join('');
  box.appendChild(btns);
  const line = () => parseFloat(getComputedStyle(shown()).lineHeight) || 16;
  btns.addEventListener('click', (e) => {
    const d = (e.target as Element).closest<HTMLElement>('[data-d]')?.dataset.d;
    if (d === 'end') toBottom(shown());
    else if (d) shown().scrollBy({ top: (d === 'up' ? -1 : 1) * STEP_LINES * line() });
  });
  for (const l of [list, combat]) {
    l.addEventListener('scroll', () => {
      if (l === shown() && atBottom(l)) btns.classList.remove('news');
    });
  }
  toBottom(list);
}

function toBottom(list: HTMLElement): void {
  list.scrollTop = list.scrollHeight;
  document.querySelector('.cbtns')?.classList.remove('news');
}

export function appendChat(segs: readonly Seg[], tone?: Tone, cat: ChatCat = 'sys'): void {
  const list = $('chat');
  // New lines only follow while the log is at the bottom.
  const stick = atBottom(list);
  const d = document.createElement('div');
  d.innerHTML = segsHtml(segs);
  if (tone) d.style.color = TONE[tone];
  d.dataset.cat = cat;
  list.appendChild(d);
  while (list.children.length > MAX_LINES) list.firstChild!.remove();
  if (stick) list.scrollTop = list.scrollHeight;
  else document.querySelector('.cbtns')?.classList.add('news');
}

/** A line written by the UI itself (input errors), not by the simulation. */
export const uiSay = (text: string, tone: Tone = 'red'): void => appendChat([text], tone, 'sys');

/** The tones of the combat lines. */
const COMBAT_TONE: Record<CombatTone, string> = { hero: '#ffffff', mate: '#b8bcc8', taken: '#ff7a6e', heal: '#4cc75a', kill: '#858ca3', aura: '#a8b0c8' };

/** A line of the Combat tab: its text in its tone, the critical hit's word in gold. */
export function appendCombat(line: CombatLine): void {
  const list = $('chatc');
  const stick = atBottom(list);
  const d = document.createElement('div');
  const g = line.gold ? line.text.indexOf(line.gold) : -1;
  d.innerHTML = g < 0 ? esc(line.text) : `${esc(line.text.slice(0, g))}<span style="color:${TONE.gold}">${esc(line.gold!)}</span>${esc(line.text.slice(g + line.gold!.length))}`;
  d.style.color = COMBAT_TONE[line.tone];
  list.appendChild(d);
  while (list.children.length > MAX_COMBAT_LINES) list.firstChild!.remove();
  if (stick) list.scrollTop = list.scrollHeight;
  else if (!list.hidden) document.querySelector('.cbtns')?.classList.add('news');
}
