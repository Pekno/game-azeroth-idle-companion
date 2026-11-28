/*
 * Small WAAPI animations. This is where the combat "juice" kit (hitstop, shake,
 * flash, squash, budget(power)) will live; see the Poke'Catch note's backlog.
 */

/** The player asked for less motion: no shake, no hitstop, no pops. */
export const reduced = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/**
 * How hard a blow lands, by power: 0 a blow, 1 a critical hit, 2 a monster's death, 3 an elite's
 * or a boss's. Shake in canvas px (decaying ×0.86 a frame), hitstop in real ms,
 * and the size of the number.
 */
export const BUDGET = [
  { shake: 0, hold: 0, scale: 1 },
  { shake: 2, hold: 45, scale: 2 },
  { shake: 2, hold: 55, scale: 1 },
  { shake: 4, hold: 70, scale: 2 },
] as const;

/** Quick pop, e.g. when the queue counter changes. */
export function pulse(el: Element, scale = 1.1, ms = 220): void {
  if (reduced()) return;
  el.animate([{ transform: `scale(${scale})` }, { transform: 'none' }], { duration: ms });
}

/** A party frame sliding in from the left. */
export function slideIn(el: Element): void {
  if (reduced()) return;
  el.animate(
    [{ transform: 'translateX(-24px)', opacity: 0 }, { transform: 'translateX(3px)', opacity: 1, offset: 0.7 }, { transform: 'none' }],
    { duration: 380, easing: 'ease-out' },
  );
}

/** The big zone / dungeon title that rises, holds and fades. */
export function titleCard(el: Element): Animation {
  return el.animate(
    [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none', offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }],
    { duration: 3400, fill: 'forwards' },
  );
}

/** Grows an element out of a point of it (fractions of its box), like a map zooming in on a place. */
export function zoomFrom(el: HTMLElement, fx: number, fy: number, ms = 260): void {
  if (reduced()) return;
  el.style.transformOrigin = `${(fx * 100).toFixed(1)}% ${(fy * 100).toFixed(1)}%`;
  el.animate([{ transform: 'scale(0.18)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: ms, easing: 'cubic-bezier(.2,.75,.3,1)' });
}
