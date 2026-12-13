import { nodeById } from '../sim/flights.ts';
import type { Game } from '../sim/game.ts';
import { money, durationText } from '../sim/text.ts';
import { walkTally } from '../sim/zone.ts';

/*
 * The travel made while the player was away (issue #339, step 4), for the offline summary: the zone changes the hero made (each a route of the sim, counted when the group set off), the flights
 * and crossings in them, the time they took, the fares paid and the flight masters he learned on the way. The sim's report holds only the zone he started in and the one he ended in; the walk tally
 * every game keeps (`walkTally`) and the masters he knows (`Player.taxi`) say the rest: this is the difference between the two ends of the catch-up, read from the game that played it.
 */

/** What a game's travel counts to now, and the masters known. */
export interface TravelMark {
  n: number;
  ms: number;
  flights: number;
  boats: number;
  fare: number;
  broke: number;
  taxi: string[];
}

/** The travel the game has made so far (every level's tally added), and the masters its hero knows. */
export function travelMark(g: Game): TravelMark {
  const m: TravelMark = { n: 0, ms: 0, flights: 0, boats: 0, fare: 0, broke: 0, taxi: [...g.player.taxi] };
  for (const t of walkTally(g).values()) {
    m.n += t.travel.n;
    m.ms += t.travel.ms;
    m.flights += t.travel.flights;
    m.boats += t.travel.boats;
    m.fare += t.travel.fare;
    m.broke += t.travel.broke;
  }
  return m;
}

/** What the catch-up added to the travel: the zone changes, their legs and time, the fares, the masters learned (their names). */
export interface TravelMade {
  n: number;
  ms: number;
  flights: number;
  boats: number;
  fare: number;
  broke: number;
  learned: string[];
}

export function travelMade(g: Game, before: TravelMark): TravelMade {
  const now = travelMark(g);
  return {
    n: now.n - before.n,
    ms: now.ms - before.ms,
    flights: now.flights - before.flights,
    boats: now.boats - before.boats,
    fare: now.fare - before.fare,
    broke: now.broke - before.broke,
    learned: now.taxi.filter((id) => !before.taxi.includes(id)).map((id) => nodeById(g.content, id)?.name ?? id),
  };
}

/** The travel of an absence, in lines for the summary (plain text, French): the zone changes with their flights, crossings and time, the fares, the masters learned. Empty when he did not travel. */
export function travelLines(t: TravelMade | null): string[] {
  if (!t || (t.n <= 0 && !t.learned.length)) return [];
  const out: string[] = [];
  if (t.n > 0) {
    const parts = [`${t.n} changement${t.n > 1 ? 's' : ''} de zone`];
    if (t.flights) parts.push(`${t.flights} vol${t.flights > 1 ? 's' : ''}`);
    if (t.boats) parts.push(`${t.boats} traversée${t.boats > 1 ? 's' : ''}`);
    parts.push(`${durationText(t.ms)} de route`);
    out.push(`Voyages : ${parts.join(' · ')}`);
    out.push(t.fare > 0 ? `Tarifs payés aux maîtres de vol : ${money(t.fare)}${t.broke ? ` · ${t.broke} voyage${t.broke > 1 ? 's' : ''} fait${t.broke > 1 ? 's' : ''} à pied faute d’or` : ''}` : t.broke ? `${t.broke} voyage${t.broke > 1 ? 's' : ''} fait${t.broke > 1 ? 's' : ''} à pied faute d’or` : 'Aucun tarif à payer.');
  }
  if (t.learned.length) out.push(`Nouveaux trajets aériens : ${t.learned.join(', ')}`);
  return out;
}
