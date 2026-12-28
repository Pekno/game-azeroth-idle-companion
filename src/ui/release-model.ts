import { tr } from '../i18n/index.ts';
import { CONFIG } from '../sim/config.ts';
import type { mourning } from '../sim/zone.ts';
import type { DeathRecap } from '../sim/death-recap.ts';
import { thousands } from '../sim/text.ts';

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
    // While the rezzer drinks, the cast has not started: an empty bar and no countdown.
    const left = Math.max(0, m.castMs - m.t);
    return {
      title: tr('Tu es mort'),
      line: m.drinking ? tr`${m.who} boit avant de te ressusciter…` : tr`${m.who} te ressuscite… ${Math.ceil(left / 1000)} s`,
      pct: m.drinking ? 0 : Math.min(100, Math.max(0, (m.t / m.castMs) * 100)),
      canRecap: recap,
      kind: 'rez',
    };
  }
  if (m.t < D.lieMs) return null;
  return {
    title: tr('Tu es mort'),
    line: tr`Libération automatique dans ${Math.ceil(m.leftMs / 1000)} s`,
    pct: Math.min(100, Math.max(0, (m.leftMs / D.releaseMs) * 100)),
    canRecap: recap,
    kind: 'release',
  };
}

export interface RecapRow {
  /** « Il y a » : seconds before the death. */
  ago: string;
  source: string;
  spell: string;
  damage: string;
  life: string;
  /** The killing blow. */
  last: boolean;
}

/** The recap's rows, newest first (the sim keeps them oldest first); the killing blow is marked. */
export function recapRows(r: DeathRecap): RecapRow[] {
  const n = r.hits.length;
  return r.hits
    .map((h, i) => ({
      ago: `${Math.round(h.ago / 1000)} s`,
      source: h.by,
      spell: h.spell || tr('Mêlée'),
      damage: `-${thousands(h.amount)}${h.over > 0 ? ` (+${thousands(h.over)})` : ''}`,
      life: `${thousands(h.left)} / ${thousands(r.max)}`,
      last: i === n - 1,
    }))
    .reverse();
}
