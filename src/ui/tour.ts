import { tr } from '../i18n/index.ts';
import { artCanvas, artTwinCanvas } from '../assets/index.ts';
import { reduced } from '../fx/anim.ts';
import { esc, FRAME_K } from './kit.ts';
import { rel, screenH, screenW } from './screen.ts';

/*
 * An animated tour (the owner, 2026-12-20). The screen dims, one or two controls stay lit, a fake cursor (the client's gauntlet)
 * shows the gesture and a bubble says it in a sentence; « Passer » (Escape) ends it at any step. It is a demonstration: it
 * sends nothing to the game, which holds while it is up (ui/app.ts). The engine knows no window: a lesson's steps
 * (ui/lessons/) set their own stage.
 */

/** A control of the screen: a selector, or a getter for one that is not addressable by one. */
export type Target = string | (() => Element | null);

/** What the fake cursor plays while a step is read, looped: a visit of some controls with a click on each, or a drag from one to another. */
export type Demo = { point: Target[] } | { drag: Target; to: Target };

export interface TourStep {
  /** The controls left lit (two at most); none: the whole screen dims and the bubble is centred. */
  lit?: Target[];
  /** The bubble's sentence; a `*term*` is lit in gold. */
  text: string;
  /** Sets the stage before the step shows (opens the window it lights). */
  before?: () => void;
  demo?: Demo;
  /** On « Suivant » the cursor clicks this first: the next step's `before` plays what the click does. */
  click?: Target;
  /** A step that has nothing to show now is left out (a bar of one spell has nothing to swap). Read once, after the first step that plays has set the scene. */
  when?: () => boolean;
}

export interface Tour {
  title: string;
  steps: TourStep[];
  /** Puts the screen back as the tour found it (closes the windows it opened). */
  done?: () => void;
  /**
   * The popup the tour is about, when it waits on the player (an invitation, a ready dialog, a roll): a click on one of its
   * buttons ends the tour and presses the button. Three testers reached for « Accepter » or « Entrer » as the lesson came up, and lost the click.
   */
  live?: Target;
}

interface Box { x: number; y: number; r: number; b: number }

const BUBBLE_W = 320;
const GAP = 14;
const PAD = 6;

/** Is a tour up? */
export const tourOpen = (): boolean => !!document.getElementById('tourVeil');

/** Is the element's middle behind something else (a window over it)? The lesson's own veil and bubble do not count. */
function behind(el: HTMLElement): boolean {
  // A piece of the HUD that lets clicks through (the battleground's score) is not hit-tested: no telling, so not behind.
  if (getComputedStyle(el).pointerEvents === 'none') return false;
  const r = el.getBoundingClientRect();
  const top = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((e) => !e.closest('#tourVeil, #tourBubble'));
  return !!top && !el.contains(top) && !top.contains(el);
}

let end: ((skipped: boolean) => void) | null = null;

/** Ends the tour as « Passer » (the hidden tab, an idle player, a logout). */
export function closeTour(): void {
  end?.(true);
}

const resolve = (t: Target | undefined): HTMLElement | null => {
  const el = t === undefined ? null : typeof t === 'string' ? document.querySelector<HTMLElement>(t) : (t() as HTMLElement | null);
  return el && el.getClientRects().length ? el : null;
};

/** A control's box in screen pixels; a window's holds what it draws beyond its frame (the map's panel of zones). */
function boxOf(el: HTMLElement): Box {
  const r = rel(el);
  const win = el.classList.contains('win');
  const b = { x: r.x - PAD, y: r.y - PAD, r: (win ? Math.max(r.r, r.x + el.scrollWidth) : r.r) + PAD, b: (win ? Math.max(r.b, r.y + el.scrollHeight) : r.b) + PAD };
  return { x: Math.max(2, b.x), y: Math.max(2, b.y), r: Math.min(screenW() - 2, b.r), b: Math.min(screenH() - 2, b.b) };
}

const centre = (el: HTMLElement): { x: number; y: number } => {
  const r = rel(el);
  return { x: (r.x + r.r) / 2, y: (r.y + r.b) / 2 };
};

const sleep = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));
const gold = (s: string): string => esc(s).replace(/\*(.+?)\*/g, '<span class="tgold">$1</span>');

/** A lit control under the fold of a scrolling pane is scrolled into it: its hole showed an empty patch of the window (a pane's « Annuler », a playtest). */
function scrollIn(el: HTMLElement): void {
  for (let p = el.parentElement; p && p.id !== 'screen'; p = p.parentElement) {
    if (p.scrollHeight <= p.clientHeight || !/auto|scroll/.test(getComputedStyle(p).overflowY)) continue;
    const a = el.getBoundingClientRect();
    const b = p.getBoundingClientRect();
    // (The screen is scaled: the rects are in real pixels, the scroll in the screen's.)
    const k = b.height / p.offsetHeight || 1;
    if (a.top < b.top || a.height > b.height) p.scrollTop += (a.top - b.top) / k - 4;
    else if (a.bottom > b.bottom) p.scrollTop += (a.bottom - b.bottom) / k + 4;
    return;
  }
}

/** Plays `tour` over `host` (the screen) and calls `onEnd(skipped)` once it is over. False, and nothing played, while one is up, when no step has anything to show, or while what the first step lights is behind a window. */
export function playTour(host: HTMLElement, tour: Tour, onEnd: (skipped: boolean) => void): boolean {
  // The first step that plays sets the scene (its `before` opens the lesson's window): the others say whether they have
  // something to show once it is set, so a replay from Aide, the window closed, plays the same steps as the first time.
  const head = tour.steps.findIndex((s) => !s.when || s.when());
  if (tourOpen() || head < 0) return false;
  tour.steps[head]!.before?.();
  // What it lights first sits under another window (a quest giver's, over the journal just opened): not now, the lesson waits.
  // (Under the fold of a scrolling pane is not behind: it is scrolled in first.)
  if ((tour.steps[head]!.lit ?? []).some((t) => { const el = resolve(t); if (el) scrollIn(el); return !!el && behind(el); })) return false;
  const steps = tour.steps.filter((s, k) => k === head || (k > head && (!s.when || s.when())));
  const veil = document.createElement('div');
  veil.className = 'tourveil';
  veil.id = 'tourVeil';
  veil.innerHTML =
    `<svg class="tourdim" width="100%" height="100%"><defs><mask id="tourMask"><rect width="100%" height="100%" fill="#fff"/><rect class="tourhole" rx="5"/><rect class="tourhole" rx="5"/></mask></defs><rect width="100%" height="100%" mask="url(#tourMask)"/></svg>` +
    `<i class="tourring"></i><i class="tourring"></i>` +
    `<div class="pop tourbub" id="tourBubble" role="dialog" aria-modal="true" aria-label="${esc(tour.title)}"><div class="tourhd"><span class="tourtitle">${esc(tour.title)}</span><span class="tourdots"></span></div><p class="tourtxt"></p><div class="tourft"><button class="tourskip" id="tourSkip">${tr`Passer`}</button><button class="btn" id="tourNext"></button></div></div>` +
    `<div class="tourcur" hidden><img class="tourghost" alt="" hidden><img class="tourhand" alt=""></div>`;
  host.appendChild(veil);
  const holes = [...veil.querySelectorAll<SVGRectElement>('.tourhole')];
  const rings = [...veil.querySelectorAll<HTMLElement>('.tourring')];
  const bub = veil.querySelector<HTMLElement>('.tourbub')!;
  const txt = veil.querySelector<HTMLElement>('.tourtxt')!;
  const dots = veil.querySelector<HTMLElement>('.tourdots')!;
  const next = veil.querySelector<HTMLButtonElement>('#tourNext')!;
  const cur = veil.querySelector<HTMLElement>('.tourcur')!;
  const ghost = veil.querySelector<HTMLImageElement>('.tourghost')!;
  const hand = veil.querySelector<HTMLImageElement>('.tourhand')!;
  const pic = artCanvas('cursor');
  hand.src = (artTwinCanvas('cursor') ?? pic).toDataURL();
  // The size of the player's own pointer (ui/cursor.ts), the client's: half as large again, it read as stretched (the owner, 2026-12-21).
  hand.style.width = `${pic.width * FRAME_K}px`;
  hand.style.height = `${pic.height * FRAME_K}px`;
  veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });

  let i = -1;
  /** The step's turn: the cursor's loop stops when it changes. */
  let turn = 0;
  let busy = false;
  let at = { x: screenW() / 2, y: screenH() / 2 };
  const still = reduced();

  /** The holes, the rings and the bubble, for the step's controls as they sit now. */
  function place(): void {
    const s = steps[i];
    if (!s) return;
    const lit = (s.lit ?? []).map(resolve).filter((e): e is HTMLElement => !!e).slice(0, 2);
    lit.forEach(scrollIn);
    const boxes = lit.map(boxOf);
    // What the step meant to light and what it found (tests/e2e/lessons.spec.ts: a selector that matches nothing is a broken lesson,
    // and so is a control that sits behind a window: its hole would show the window).
    veil.dataset.want = String(Math.min(2, s.lit?.length ?? 0));
    veil.dataset.got = String(boxes.length);
    veil.dataset.hid = String(lit.filter(behind).length);
    holes.forEach((h, k) => {
      // A hole not used closes on the middle of the one before (or of the screen).
      const b = boxes[k] ?? (boxes[0] ? { x: (boxes[0].x + boxes[0].r) / 2, y: (boxes[0].y + boxes[0].b) / 2, r: (boxes[0].x + boxes[0].r) / 2, b: (boxes[0].y + boxes[0].b) / 2 } : { x: screenW() / 2, y: screenH() / 2, r: screenW() / 2, b: screenH() / 2 });
      const geo = { x: `${b.x}px`, y: `${b.y}px`, width: `${Math.max(0, b.r - b.x)}px`, height: `${Math.max(0, b.b - b.y)}px` };
      for (const [prop, v] of Object.entries(geo)) h.style.setProperty(prop, v);
      Object.assign(rings[k].style, { left: geo.x, top: geo.y, width: geo.width, height: geo.height, opacity: boxes[k] ? '1' : '0' });
    });
    // The window the first control sits in: the bubble goes beside it when there is room, never over what the window says.
    const frame = lit[0]?.closest<HTMLElement>('.win, .pop, .lootw');
    placeBubble(boxes, s, frame && frame !== lit[0] ? boxOf(frame) : null);
  }

  /** The bubble beside the lit controls' window (`frame`), else beside the controls, on the side with room; over their corner farthest from the gesture when no side has it (the map). */
  function placeBubble(boxes: Box[], s: TourStep, frame: Box | null): void {
    const sw = screenW();
    const sh = screenH();
    const h = bub.offsetHeight;
    const fit = (x: number, y: number): boolean => x >= 8 && y >= 8 && x + BUBBLE_W <= sw - 8 && y + h <= sh - 8;
    let side = 'in';
    let x = (sw - BUBBLE_W) / 2;
    let y = (sh - h) / 2;
    if (boxes.length) {
      const u = { x: Math.min(...boxes.map((b) => b.x)), y: Math.min(...boxes.map((b) => b.y)), r: Math.max(...boxes.map((b) => b.r)), b: Math.max(...boxes.map((b) => b.b)) };
      const f = boxes[0];
      const midY = Math.max(8, Math.min(sh - h - 8, (f.y + f.b) / 2 - h / 2));
      const midX = Math.max(8, Math.min(sw - BUBBLE_W - 8, (f.x + f.r) / 2 - BUBBLE_W / 2));
      const sides: Array<[string, number, number]> = [['above', midX, u.y - GAP - h], ['right', u.r + GAP, midY], ['left', u.x - GAP - BUBBLE_W, midY], ['below', midX, u.b + GAP]];
      const beside: Array<[string, number, number]> = frame ? [['right', frame.r + GAP, midY], ['left', frame.x - GAP - BUBBLE_W, midY], ['above', midX, frame.y - GAP - h], ['below', midX, frame.b + GAP]] : [];
      const ok = [...beside, ...sides].find(([, cx, cy]) => fit(cx, cy));
      if (ok) [side, x, y] = ok;
      else {
        // Inside the lit box, in the corner farthest from where the cursor works.
        const focus = resolve(s.demo ? ('point' in s.demo ? s.demo.point[0] : s.demo.drag) : undefined);
        const fc = focus ? centre(focus) : { x: u.r, y: u.y };
        const corners: Array<[number, number]> = [[u.x + 16, u.y + 16], [u.r - 16 - BUBBLE_W, u.y + 16], [u.x + 16, u.b - 16 - h], [u.r - 16 - BUBBLE_W, u.b - 16 - h]];
        [x, y] = corners.reduce((best, c) => (Math.hypot(c[0] + BUBBLE_W / 2 - fc.x, c[1] + h / 2 - fc.y) > Math.hypot(best[0] + BUBBLE_W / 2 - fc.x, best[1] + h / 2 - fc.y) ? c : best));
        x = Math.max(8, Math.min(sw - BUBBLE_W - 8, x));
        y = Math.max(8, Math.min(sh - h - 8, y));
      }
      // The tail points at the first control's middle, along the bubble's facing edge.
      const along = side === 'above' || side === 'below' ? (f.x + f.r) / 2 - x : (f.y + f.b) / 2 - y;
      bub.style.setProperty('--tail', `${Math.round(Math.max(18, Math.min((side === 'above' || side === 'below' ? BUBBLE_W : h) - 18, along)))}px`);
    }
    bub.dataset.side = side;
    bub.style.left = `${Math.round(x)}px`;
    bub.style.top = `${Math.round(y)}px`;
  }

  const shift = (p: { x: number; y: number }): string => `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;

  /** The cursor glides to a control's middle along a slight arc. */
  async function moveTo(t: Target, mine: number): Promise<boolean> {
    const el = resolve(t);
    if (!el && mine === turn) veil.dataset.miss = '1';
    if (!el || mine !== turn) return false;
    delete veil.dataset.miss;
    const to = centre(el);
    const d = Math.hypot(to.x - at.x, to.y - at.y);
    if (still || d < 2) {
      at = to;
      cur.style.transform = shift(at);
      return true;
    }
    const mid = { x: (at.x + to.x) / 2 - ((to.y - at.y) / d) * d * 0.12, y: (at.y + to.y) / 2 + ((to.x - at.x) / d) * d * 0.12 };
    const a = cur.animate([{ transform: shift(at) }, { transform: shift(mid) }, { transform: shift(to) }], { duration: Math.max(450, Math.min(1100, 350 + d * 0.9)), easing: 'cubic-bezier(.45,.05,.2,1)' });
    at = to;
    cur.style.transform = shift(to);
    await a.finished.catch(() => undefined);
    return mine === turn;
  }

  /** A click: the hand dips, a gold ring opens under the fingertip. */
  async function click(): Promise<void> {
    const ring = document.createElement('i');
    ring.className = 'tourpulse';
    ring.style.left = `${at.x}px`;
    ring.style.top = `${at.y}px`;
    veil.appendChild(ring);
    if (still) {
      await sleep(300);
      ring.remove();
      return;
    }
    hand.animate([{ transform: 'scale(1)' }, { transform: 'scale(.84)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    await ring.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 0.95 }, { transform: 'translate(-50%,-50%) scale(1.9)', opacity: 0 }], { duration: 520, easing: 'ease-out' }).finished.catch(() => undefined);
    ring.remove();
  }

  /** The step's gesture, again and again while it is read. */
  async function loop(demo: Demo, mine: number): Promise<void> {
    cur.hidden = false;
    cur.style.transform = shift(at);
    await sleep(200);
    // A control that is not there yet (a map still laying out its marks) is tried again at the next round.
    while (mine === turn) {
      if ('point' in demo) {
        for (const t of demo.point) {
          if (!(await moveTo(t, mine))) continue;
          await click();
          await sleep(500);
        }
      } else if (await moveTo(demo.drag, mine)) {
        const icon = resolve(demo.drag)?.querySelector<HTMLImageElement>('img.px, img');
        if (icon) {
          ghost.src = icon.src;
          ghost.style.width = ghost.style.height = `${icon.offsetWidth || 32}px`;
        }
        hand.animate([{ transform: 'scale(1)' }, { transform: 'scale(.84)' }], { duration: 140, fill: 'forwards' });
        await sleep(200);
        ghost.hidden = !icon;
        const drop = resolve(demo.to);
        drop?.classList.add('tourdrop');
        const landed = await moveTo(demo.to, mine);
        await sleep(160);
        hand.getAnimations().forEach((a) => a.cancel());
        ghost.hidden = true;
        if (landed) await click();
        drop?.classList.remove('tourdrop');
      }
      await sleep(1300);
    }
  }

  async function show(n: number): Promise<void> {
    const mine = ++turn;
    busy = true;
    ghost.hidden = true;
    if (i >= 0 && !still) await bub.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 80, fill: 'forwards' }).finished.catch(() => undefined);
    i = n;
    const s = steps[i];
    delete veil.dataset.miss;
    // (The first step's ran before the steps were chosen.)
    if (i) s.before?.();
    txt.innerHTML = gold(s.text);
    dots.innerHTML = steps.length > 1 ? steps.map((_, k) => `<i${k === i ? ' class="on"' : ''}></i>`).join('') : '';
    next.textContent = i === steps.length - 1 ? tr('Compris') : tr('Suivant');
    // A window the step opened lays itself out first.
    await new Promise<void>((ok) => requestAnimationFrame(() => ok()));
    if (!tourOpen()) return;
    place();
    bub.getAnimations().forEach((a) => a.cancel());
    if (!still) bub.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
    busy = false;
    next.focus();
    if (s.demo) void loop(s.demo, mine);
    else cur.hidden = true;
  }

  async function forward(): Promise<void> {
    if (busy) return;
    const s = steps[i];
    if (s.click) {
      busy = true;
      const mine = ++turn;
      cur.hidden = false;
      if (await moveTo(s.click, mine)) await click();
      if (mine !== turn) return;
      busy = false;
    }
    if (i === steps.length - 1) finish(false);
    else void show(i + 1);
  }

  function finish(skipped: boolean): void {
    if (!end) return;
    end = null;
    turn++;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    veil.remove();
    tour.done?.();
    onEnd(skipped);
  }
  // The keys are the tour's while it is up, ahead of every other listener (as the tips' dialog): Escape skips, Enter, Space and → go on.
  function onKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault();
      void forward();
    }
  }
  const onResize = (): void => void requestAnimationFrame(place);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);
  end = finish;
  next.onclick = () => void forward();
  // A click on the dimmed screen goes nowhere (a lesson shows, the player acts after it): the bubble's button answers it, so they see where to go on.
  veil.addEventListener('click', (e) => {
    if (bub.contains(e.target as Node)) return;
    const pop = resolve(tour.live);
    if (pop) {
      // What the click would have hit without the veil.
      veil.style.pointerEvents = 'none';
      const btn = document.elementFromPoint(e.clientX, e.clientY)?.closest('button');
      veil.style.pointerEvents = '';
      if (btn && pop.contains(btn)) {
        finish(true);
        btn.click();
        return;
      }
    }
    next.animate([{ filter: 'brightness(2.2)', boxShadow: '0 0 0 0 #ffd85a' }, { filter: 'none', boxShadow: '0 0 0 10px rgba(255,216,90,0)' }], { duration: 450, easing: 'ease-out' });
  });
  const skip = veil.querySelector<HTMLElement>('#tourSkip')!;
  skip.onclick = () => finish(true);
  // One step: « Compris » alone (nothing to skip to).
  if (steps.length < 2) skip.style.visibility = 'hidden';
  void show(0);
  return true;
}
