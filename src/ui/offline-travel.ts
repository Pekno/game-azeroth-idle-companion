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
    const parts = [`${t.n} changement${t.n > 1 ? 's' : ''} de zone`];
    if (t.flights) parts.push(`${t.flights} vol${t.flights > 1 ? 's' : ''}`);
    if (t.boats) parts.push(`${t.boats} traversée${t.boats > 1 ? 's' : ''}`);
    parts.push(`${durationText(t.ms)} de route`);
    out.push(`Voyages : ${parts.join(' · ')}`);
    out.push(t.fare > 0 ? `Tarifs payés aux maîtres de vol : ${money(t.fare)}${t.broke ? ` · ${t.broke} voyage${t.broke > 1 ? 's' : ''} fait${t.broke > 1 ? 's' : ''} à pied faute d’or` : ''}` : t.broke ? `${t.broke} voyage${t.broke > 1 ? 's' : ''} fait${t.broke > 1 ? 's' : ''} à pied faute d’or` : 'Aucun tarif à payer.');
  }
  if (t.fights > 0) {
    const parts = [`${t.fights} combat${t.fights > 1 ? 's' : ''}`];
    if (t.fightDeaths) parts.push(`${t.fightDeaths} mort${t.fightDeaths > 1 ? 's' : ''}`);
    if (t.gaveUp) parts.push(`${t.gaveUp} voyage${t.gaveUp > 1 ? 's' : ''} abandonné${t.gaveUp > 1 ? 's' : ''}`);
    out.push(`Sur la route : ${parts.join(' · ')}`);
  }
  if (t.learned.length) out.push(`Nouveaux trajets aériens : ${t.learned.join(', ')}`);
  return out;
}
