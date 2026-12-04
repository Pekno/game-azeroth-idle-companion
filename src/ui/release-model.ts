import { CONFIG } from '../sim/config.ts';
import type { mourning } from '../sim/zone.ts';

/*
 * The « Libérer l'esprit » popup's content as plain data (ui/release.ts draws it): the title, the line under it, the bar's fill
 * and whether « Récapitulatif » can open. Pure, so a unit test reads it.
 */

export interface ReleaseView {
  title: string;
  line: string;
  /** The bar's fill, 0 to 100. */
  pct: number;
  /** « Récapitulatif » is enabled. */
  canRecap: boolean;
  /** What the popup is about: the buttons and the key follow it. */
  kind: 'release' | 'rez';
}

/** The view for what the hero mourns, null while the popup stays shut (nobody mourns, or the hero still lies before the countdown). */
export function releaseView(m: ReturnType<typeof mourning>, recap: boolean): ReleaseView | null {
  if (!m) return null;
  const D = CONFIG.zone.death;
  if (m.kind === 'rez') {
    const left = Math.max(0, D.rezCastMs - m.t);
    return {
      title: 'Tu es mort',
      line: `${m.who} te ressuscite… ${Math.ceil(left / 1000)} s`,
      pct: Math.min(100, Math.max(0, (m.t / D.rezCastMs) * 100)),
      canRecap: recap,
      kind: 'rez',
    };
  }
  if (m.t < D.lieMs) return null;
  return {
    title: 'Tu es mort',
    line: `Libération automatique dans ${Math.ceil(m.leftMs / 1000)} s`,
    pct: Math.min(100, Math.max(0, (m.leftMs / D.releaseMs) * 100)),
    canRecap: recap,
    kind: 'release',
  };
}
