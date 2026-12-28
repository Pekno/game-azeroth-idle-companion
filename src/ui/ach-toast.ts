import { tr } from '../i18n/index.ts';
import { achievementIcon, art } from '../assets/index.ts';
import { reduced } from '../fx/anim.ts';
import { achIndex } from '../sim/achievements.ts';
import { showAch } from './achievements.ts';
import { $, esc } from './kit.ts';
import type { App } from './types.ts';
import { renderWin, toggleWin } from './windows.ts';
import { onLifeEnd } from './life.ts';

/*
 * The achievement toast: the client's alert frame at the bottom of the screen, above the main menu bar. The icon in its
 * frame at the left, « Haut fait accompli » and the title, the points on a shield at the right; it slides in, its glow
 * flashes and the glint sweeps across, it holds a few seconds and fades. Two at most on screen (the new one above), the rest
 * wait their turn. A click opens the achievements window on that achievement. Real time, like the other windows' animations;
 * the offline catch-up plays a game of its own and raises none.
 */

const MAX_UP = 2;
const HOLD_MS = 5000;
const IN_MS = 320;
const OUT_MS = 500;
/** The toast's width in screen pixels (the alert frame ×3), for the glint's sweep. */
const W = 309;

const queue: string[] = [];
let up = 0;
let cur: App | null = null;

const pic = (id: string, cls: string, style = '', k = 3): string => {
  const a = art(id);
  return `<img class="${cls}" src="${a.url}" alt="" style="width:${a.width * k}px;height:${a.height * k}px;${style}">`;
};

/** One toast: its frame, icon, texts, shield; the glow and the glint over them. */
function make(app: App, id: string): HTMLElement | null {
  const a = achIndex(app.game.content).byId.get(id);
  if (!a) return null;
  const el = document.createElement('div');
  el.className = 'achtoast';
  el.setAttribute('role', 'status');
  el.innerHTML =
    pic('achf:alert', 'tbg', 'left:0;top:0') +
    `<span class="tic"><img class="t16" src="${achievementIcon(id)}" alt="" style="left:12px;top:12px;width:48px;height:48px">${pic('achf:iconFrame', 'tfr', 'left:0;top:0')}</span>` +
    `<div class="tt"><small>${tr`Haut fait accompli`}</small><b>${esc(a.title)}</b></div>` +
    `<span class="tp" style="width:64px;height:54px">${pic('achf:shield', 'tsh', 'left:0;top:0', 2)}<b>${a.points}</b></span>` +
    pic('achf:alertGlow', 'glow', 'left:50%;top:50%;margin:-76px 0 0 -192px') +
    `<div class="tclip">${pic('achf:shine', 'shine')}</div>`;
  el.addEventListener('click', () => {
    showAch(app, id);
    if (app.ui.win === 'wAch') renderWin(app, 'wAch');
    else toggleWin(app, 'wAch');
    done(el, true);
  });
  return el;
}

/** Takes a toast off the screen (at once when it is clicked) and lets the next one in. */
function done(el: HTMLElement, now = false): void {
  if (!el.isConnected) return;
  const finish = () => {
    if (!el.isConnected) return;
    el.remove();
    up--;
    if (cur) pump(cur);
  };
  if (now || reduced()) finish();
  else el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).onfinish = finish;
}

function show(app: App, id: string): void {
  const host = $('achToast');
  const el = make(app, id);
  if (!el) return;
  host.appendChild(el);
  up++;
  if (reduced()) {
    setTimeout(() => done(el), HOLD_MS);
    return;
  }
  // Slides up and in; the glow flashes (plus-lighter), the glint crosses the frame; then it holds, and fades.
  el.animate([{ opacity: 0, transform: 'translateY(30px)' }, { opacity: 1, transform: 'none' }], { duration: IN_MS, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
  el.querySelector('.glow')?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: 420, delay: 120 });
  el.querySelector('.shine')?.animate([{ opacity: 0, transform: 'translateX(0)' }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0, transform: `translateX(${W + 80}px)` }], { duration: 760, delay: 380, easing: 'ease-in-out' });
  const life = el.animate([{ opacity: 1 }, { opacity: 1, offset: (HOLD_MS) / (HOLD_MS + OUT_MS) }, { opacity: 0 }], { duration: HOLD_MS + OUT_MS, delay: IN_MS });
  life.onfinish = () => done(el, true);
}

function pump(app: App): void {
  while (up < MAX_UP && queue.length) show(app, queue.shift()!);
}

/** An achievement was earned: its toast, now or when one is free. */
export function toastAch(app: App, id: string): void {
  cur = app;
  queue.push(id);
  pump(app);
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  queue.length = 0;
  up = 0;
  cur = null;
});
