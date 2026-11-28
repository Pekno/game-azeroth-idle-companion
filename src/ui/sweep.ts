import { hearthLeftMs } from '../sim/zone.ts';
import { carriedTier } from '../sim/road.ts';
import type { App } from './types.ts';

/*
 * The client's cooldown sweep: a dark pie that empties clockwise over an icon (`<i class="cd">`, its `--cd` the share still to run),
 * with the time left in numbers where a slot shows one. The action bar's slots (ui/menubar.ts barFrame) and the bag's potion and
 * hearthstone cells (bagCooldowns) draw it through the same two functions, every frame, by writing the element's style and text
 * only: the markup around is never rebuilt, so a click in between is not lost.
 */

/** The sweep `frac` (0..1, the share of the cooldown left) on `e`: no transition, the caller sets it each frame. */
export function sweepEl(e: HTMLElement | null, frac: number): void {
  if (!e) return;
  e.style.transition = 'none';
  const v = `${(Math.min(1, Math.max(0, frac)) * 100).toFixed(1)}%`;
  if (e.style.getPropertyValue('--cd') !== v) e.style.setProperty('--cd', v);
}

/** The client's short time left: seconds under a minute, minutes under an hour (rounded up), else hours. */
export function cdLabel(ms: number): string {
  if (ms <= 0) return '';
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s}`;
  if (Math.ceil(s / 60) < 60) return `${Math.ceil(s / 60)} m`;
  return `${Math.ceil(s / 3600)} h`;
}

/** Writes the time left on `t` when it changes. */
export function sweepText(t: HTMLElement | null, ms: number): void {
  if (!t) return;
  const text = cdLabel(ms);
  if (t.textContent !== text) t.textContent = text;
}

/** The cooldown still to run of a bag cell and the one it started with, game ms: the potions' (the shared one, healing and mana) and the stone's. */
function cooldownOf(app: App, cell: string): [left: number, total: number] {
  const g = app.game;
  if (cell === 'hearth') return [hearthLeftMs(g), g.content.hearthstone.cooldownMs];
  if (cell === 'potion' || cell === 'mana') return [g.player.potionCd, carriedTier(g, cell).cooldownMs ?? 0];
  return [0, 0];
}

/** The bag's cells with a cooldown (the potion's, the hearthstone's): their sweep and time, read each frame from the sim. */
export function bagCooldowns(app: App): void {
  if (!app.ui.bag) return;
  document.querySelectorAll<HTMLElement>('#wBag .rcell[data-road]').forEach((cell) => {
    const cd = cell.querySelector<HTMLElement>('.cd');
    if (!cd) return;
    const [left, total] = cooldownOf(app, cell.dataset.road!);
    sweepEl(cd, total > 0 ? left / total : 0);
    sweepText(cell.querySelector<HTMLElement>('.cdt'), left);
  });
}
