import type { TipId } from '../../save/sanitize/tips.ts';
import { $ } from '../kit.ts';
import { playTour } from '../tour.ts';
import type { App, WinId } from '../types.ts';
import { closeWin, mapOpts, toggleWin } from '../windows.ts';
import { LESSONS, type Stage } from './index.ts';

/**
 * Plays a lesson over the screen and calls `onEnd(skipped)` once it is over. What its steps opened or changed is put back then.
 * False, and nothing played, while another is up or when none of its steps has anything to show.
 */
export function playLesson(app: App, id: TipId, replay: boolean, onEnd: (skipped: boolean) => void): boolean {
  const lesson = LESSONS[id];
  const undo: Array<() => void> = [];
  const isOpen = (win: WinId): boolean => (win === 'wBag' ? app.ui.bag : app.ui.win === win);
  const stage: Stage = {
    replay,
    open(win) {
      if (isOpen(win)) return;
      toggleWin(app, win, undefined, mapOpts(app, win));
      if (isOpen(win)) undo.push(() => closeWin(app, win));
    },
    change(set, back) {
      set();
      undo.push(back);
    },
  };
  const tour = lesson.tour(app, stage);
  const ok = playTour(
    $('screen'),
    {
      title: lesson.title,
      steps: tour.steps,
      live: tour.live,
      done: () => {
        tour.done?.();
        for (const back of undo.reverse()) back();
      },
    },
    onEnd,
  );
  // Nothing played: what the first step opened for it is closed again.
  if (!ok) for (const back of undo.reverse()) back();
  return ok;
}
