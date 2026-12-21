import type { TipId } from '../save/sanitize/tips.ts';

/*
 * The lessons' scheduler: pure, no DOM, no Game. It keeps what the player has seen and says when a lesson that waits for a
 * calm moment may open (ui/app.ts gives it the facts and plays the lesson). It never touches the sim.
 * Its timings are the UI's, not balance: they stay here and never go in sim/config.
 */

/** Played ms between two lessons that open by themselves at a calm moment: the next one is never right behind the last. */
export const TOUR_GAP_MS = 60_000;
/** Calm ms in a row before such a lesson opens. Calm leaves out the approach, the kill and the loot: between two fights of a chain there is about a second. */
export const TOUR_SETTLE_MS = 600;
/** The player's last input must be this recent for a lesson to open by itself: a forgotten tab never freezes the hero. */
export const TIP_PRESENT_MS = 60_000;
/** A lesson that waited for a calm moment never opens under a click: the last one must be this old. */
export const TIP_QUIET_MS = 700;
/** No lesson opens under a pointer that moved or pressed this recently: a player reaching for a popup's button gets their click, not a lesson over it. */
export const TIP_STILL_MS = 350;
/** No input this long while a lesson is open closes it as « Passer ». */
export const TIP_IDLE_CLOSE_MS = 180_000;
/** Played ms between two controls that appear on the screen (ui/menubar.ts revealNext), and after a lesson before one does. */
export const REVEAL_GAP_MS = 45_000;
export const REVEAL_AFTER_TOUR_MS = 8_000;

export interface TipState {
  seen: Set<TipId>;
  /** The lessons no longer play by themselves (Aide's box, or the session's switch); Aide still replays them. */
  off: boolean;
  /** The lesson on screen, null when none. */
  open: TipId | null;
  /** Calm ms in a row. */
  calmFor: number;
  /** Played ms since the last lesson closed. */
  sinceTour: number;
  /** Played ms since a control last appeared on the screen. */
  sinceReveal: number;
}

export function newTipState(seen: readonly TipId[] = [], off = false): TipState {
  return { seen: new Set(seen), off, open: null, calmFor: 0, sinceTour: TOUR_GAP_MS, sinceReveal: REVEAL_GAP_MS };
}

/**
 * One step of `ms` played ms. `calm` is false while anything holds the screen, `present` is a recent input with the tab
 * visible, `due` says a lesson is still unseen. True when a lesson that waits for a calm moment may open now.
 */
export function stepTips(s: TipState, ms: number, w: { calm: boolean; present: boolean; due: boolean }): boolean {
  s.sinceTour += ms;
  s.sinceReveal += ms;
  if (!w.calm) {
    s.calmFor = 0;
    return false;
  }
  s.calmFor += ms;
  return !s.off && !s.open && w.due && w.present && s.calmFor >= TOUR_SETTLE_MS && s.sinceTour >= TOUR_GAP_MS && s.sinceReveal >= REVEAL_AFTER_TOUR_MS;
}

/** May a control appear on the screen now (its button, glowing and named)? One at a time, away from a lesson. */
export function revealDue(s: TipState, w: { calm: boolean; present: boolean }): boolean {
  return w.calm && w.present && !s.open && s.calmFor >= TOUR_SETTLE_MS && s.sinceReveal >= REVEAL_GAP_MS && s.sinceTour >= REVEAL_AFTER_TOUR_MS;
}

/** The lesson on screen is over (read or skipped): it is seen, and the gap starts again. Returns it, to save. */
export function closeLesson(s: TipState): TipId | null {
  const id = s.open;
  if (id) s.seen.add(id);
  s.open = null;
  s.sinceTour = 0;
  s.calmFor = 0;
  return id;
}
