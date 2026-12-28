import { tr } from '../i18n/index.ts';
import { durationText } from '../sim/text.ts';
import type { RoadMoment, RoadOption, RoadPick } from '../sim/zone/types.ts';

/*
 * The « Sur la route » frame's content as plain data (ui/road-moment.ts draws it): the title, the line, each option's label,
 * time added, risk and reward, the bar's fill and the countdown. Pure, so a unit test reads it (issue #482).
 */

export const RISK_WORDS = [tr('aucun'), 'faible', tr('moyen'), tr('élevé')] as const;

export interface RoadOptionView {
  pick: RoadPick;
  label: string;
  /** « +45 s » (« 0 s » for nothing added). */
  time: string;
  /** The pips, ▮ filled and ▯ empty, out of three. */
  pips: string;
  /** « aucun », « faible », « moyen » or « élevé ». */
  risk: string;
  reward: string;
  isDefault: boolean;
}

export interface RoadMomentView {
  title: string;
  line: string;
  options: RoadOptionView[];
  /** The bar's fill, 0 to 100 (the time left). */
  pct: number;
  /** « Continuer dans 6 s », or « Les joueurs attendent… » while waiting. */
  countdown: string;
  /** The label of the default option (what ✕ and Escape take). */
  defaultLabel: string;
  /** A change of this key means the frame must be built again. */
  key: string;
}

const pips = (r: number): string => '▮'.repeat(r) + '▯'.repeat(3 - r);
/** Seconds up to a minute and a half, then minutes (a quest's work, #564). */
const seconds = (ms: number): string => (ms >= 90_000 ? durationText(ms) : `${Math.round(ms / 1000)} s`);

/** The hero's life and mana, in percent, when a `hurt` moment names them. */
export interface HeroShares {
  hp: number;
  mana: number;
}

function lineOf(m: RoadMoment, metres: number | null, hero: HeroShares | null): string {
  if (m.kind === 'help') return tr`Un aventurier se bat contre ${m.name}.`;
  if (m.kind === 'giver') return tr`${m.name} a une quête pour toi.`;
  if (m.kind === 'hurt') {
    const mana = m.name === tr('à court de mana');
    if (!hero) return mana ? tr('Tu arrives à court de mana.') : tr('Tu arrives blessé.');
    return mana ? tr`Tu arrives à court de mana (${Math.round(hero.mana)} %).` : tr`Tu arrives blessé (${Math.round(hero.hp)} % de vie).`;
  }
  if (m.kind === 'camp') return tr('Des joueurs ennemis campent sur ta route.');
  // (A pack's name lists its monsters, « 2 × Bloodsail Raider, Bloodsail Mage »: several bar the way.)
  if (m.kind === 'pack') return tr`${m.name} ${/ × |, /.test(m.name) ? tr('barrent') : tr('barre')} le chemin.`;
  const near = metres !== null ? tr`à ${metres} m de ta route` : tr('près de ta route');
  return tr`${m.name} est ${near}.`;
}

function optionView(o: RoadOption, defaultPick: RoadPick): RoadOptionView {
  return {
    pick: o.pick,
    label: o.label,
    time: o.addMs > 0 ? `+${seconds(o.addMs)}` : '0 s',
    pips: pips(o.risk),
    risk: RISK_WORDS[o.risk],
    reward: o.reward,
    isDefault: o.pick === defaultPick,
  };
}

/** The view of the open moment (`metres`: how far the walk's next stop lies, when known), null for none. */
export function roadMomentView(m: RoadMoment | null, metres: number | null = null, hero: HeroShares | null = null): RoadMomentView | null {
  if (!m) return null;
  const def = m.options.find((o) => o.pick === m.defaultPick) ?? m.options[0];
  // The default sits last, on the right: the other picks come first.
  const ordered = [...m.options.filter((o) => o !== def), def];
  const waiting = m.waitUntil !== undefined;
  const left = Math.max(0, m.dur - m.t);
  return {
    title: tr('Sur la route'),
    line: lineOf(m, metres, hero),
    options: ordered.map((o) => optionView(o, m.defaultPick)),
    pct: waiting ? 0 : Math.min(100, Math.max(0, (left / m.dur) * 100)),
    countdown: waiting ? tr('Les joueurs attendent…') : tr`${def.label} dans ${Math.ceil(left / 1000)} s`,
    defaultLabel: def.label,
    key: `${m.id}|${m.options.map((o) => o.pick).join(',')}|${waiting}`,
  };
}
