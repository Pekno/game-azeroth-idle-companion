import type { Command } from '../../sim/commands.ts';
import type { Tour } from '../tour.ts';
import type { App, WinId } from '../types.ts';
import { winShown, winWhy } from '../unlocks.ts';

/*
 * What a lesson is made of, and the helpers its steps share (the lessons themselves: ui/lessons/<theme>.ts).
 * A lesson teaches one thing, on the real controls, in two to four steps of a sentence or two each (ui/tour.ts plays them).
 * It plays by itself once per player: the first time its subject is on screen (`on`: a window the player opened, a popup that
 * came up), or at the first calm moment once a fact holds (`due`: the first fight is over). Aide replays any of them.
 * French, no figure typed (a number is read from CONFIG or the world), the windows named as the game writes them.
 */

export interface Lesson {
  /** Its name, in Aide's list and on its bubble. */
  title: string;
  /** What it teaches, in a sentence or two: Aide's page. */
  about: string;
  /** Its subject is on screen now: the lesson plays at once (the game holds meanwhile, so a popup's timer waits). */
  on?: (app: App) => boolean;
  /** Its moment has come and nothing on screen stands for it: the lesson waits for a calm moment. */
  due?: (app: App) => boolean;
  /** The commands that prove the player knows it: one of them sent before the lesson played, and it counts as seen. */
  knownBy?: Array<Command['type']>;
  /** Why Aide cannot replay it now (« Au niveau 10 »); missing or null: it can. */
  locked?: (app: App) => string | null;
  /** Its steps. `stage` sets the scene: what it opens or changes is put back when the lesson ends. */
  tour: (app: App, stage: Stage) => Pick<Tour, 'steps' | 'done' | 'live'>;
}

/** The scene of one play of a lesson. */
export interface Stage {
  /** Aide replays it: its moment may not be on screen (a step whose controls are missing is left out or shown centred). */
  replay: boolean;
  /** Opens a window for a step when it is not open; the lesson's end closes it again (never one the player had open). */
  open(win: WinId): void;
  /** Runs `set` now and `undo` at the lesson's end (a tab switched, a row picked). */
  change(set: () => void, undo: () => void): void;
}

/** Every element a selector matches. */
export const all = (sel: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(sel)];

/** Is something a selector matches on screen (laid out, not hidden)? */
export const shown = (sel: string): boolean => all(sel).some((e) => e.getClientRects().length > 0);

/** `on` for a window's lesson: the window is the one open (the bag is its own). */
export const onWin = (win: WinId) => (app: App): boolean => (win === 'wBag' ? app.ui.bag : app.ui.win === win);

/** `locked` for a lesson that opens a window whose button is not there yet. */
export const lockedWin = (win: WinId) => (app: App): string | null => (winShown(app.game, win, app.tips) ? null : winWhy(app.game, win));

/** A lesson not written yet: it never plays and Aide shows it empty. */
export const todo = (title: string): Lesson => ({ title, about: '', tour: () => ({ steps: [] }) });
