import { pl, tr } from '../i18n/index.ts';
import type { OfflineReport } from '../sim/offline.ts';
import { money, durationText } from '../sim/text.ts';

/*
 * The travel made while the player was away (issue #339), worded for the offline summary. The sim counts it (OfflineReport.travel, from the 	ravel, are and 	axiLearned events of the catch-up): the zone
 * changes the hero made, the flights and crossings in them, the time they took, the fares paid and the flight masters he learned on the way. This file only says it, in French.
 */

/** What the catch-up added to the travel (the report's own). */
export type TravelMade = OfflineReport['travel'];
/** The travel of an absence, in lines for the summary (plain text, French): the zone changes with their flights, crossings and time, the fares, the masters learned. Empty when he did not travel. */
export function travelLines(t: TravelMade | null | undefined): string[] {
  if (!t || (t.n <= 0 && !t.learned.length && !t.fights)) return [];
  const out: string[] = [];
  if (t.n > 0) {
    const parts = [tr`${t.n} changement${pl(t.n)} de zone`];
    if (t.flights) parts.push(tr`${t.flights} vol${pl(t.flights)}`);
    if (t.boats) parts.push(tr`${t.boats} traversée${pl(t.boats)}`);
    parts.push(tr`${durationText(t.ms)} de route`);
    out.push(tr`Voyages : ${parts.join(' · ')}`);
    out.push(t.fare > 0 ? tr`Tarifs payés aux maîtres de vol : ${money(t.fare)}${t.broke ? tr` · ${t.broke} voyage${pl(t.broke)} fait${pl(t.broke)} à pied faute d’or` : ''}` : t.broke ? tr`${t.broke} voyage${pl(t.broke)} fait${pl(t.broke)} à pied faute d’or` : tr('Aucun tarif à payer.'));
  }
  if (t.fights > 0) {
    const parts = [tr`${t.fights} combat${pl(t.fights)}`];
    if (t.fightDeaths) parts.push(tr`${t.fightDeaths} mort${pl(t.fightDeaths)}`);
    if (t.gaveUp) parts.push(tr`${t.gaveUp} voyage${pl(t.gaveUp)} abandonné${pl(t.gaveUp)}`);
    out.push(tr`Sur la route : ${parts.join(' · ')}`);
  }
  if (t.learned.length) out.push(tr`Nouveaux trajets aériens : ${t.learned.join(', ')}`);
  return out;
}
