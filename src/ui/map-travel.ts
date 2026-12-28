import { tr } from '../i18n/index.ts';
import type { ZoneDef } from '../content/types.ts';
import { metresText } from '../render/zone-marks.ts';
import { CONFIG } from '../sim/config.ts';
import { money } from '../sim/text.ts';
import { travelLegOf } from '../sim/zone.ts';
import { zoneFlights } from './map-marks.ts';
import { glue, routeState, stageTime, tripSummary, wayText } from './route-text.ts';
import type { App } from './types.ts';
import type { Game } from '../sim/game.ts';

/*
 * The world map's travel, the client's taxi gesture (issue #413): a click on a learned flight master's icon sends the hero to its zone.
 * These are the rules of that click and of the zone panel's action row, pure on the app, so the icon, the panel and the tests say the same thing.
 */

/** The zone a trip is headed for (asked, or under way), until the flight lands there: then the hero is there. */
export const roadOf = (app: App): string | undefined => {
  const z = app.game.zone;
  return z.travel && z.travel.to !== app.game.player.zone ? z.travel.to : undefined;
};

/** The trip's state on the picked destination: asked (« En route… »), else the flight's leg (sim zone.ts travelLegOf). */
export function roadText(app: App): string {
  const g = app.game;
  if (g.zone.phase !== 'travel') return tr('En route…');
  const leg = travelLegOf(g).leg;
  return leg === 'hearth' ? tr('Pierre de foyer…') : leg === 'walk' ? tr('Retour à pied…') : leg === 'town' ? tr('Au maître de vol…') : leg === 'fly' ? (routeState(g) ?? tr('En vol…')) : tr('En route…');
}

/** The trip as the sim prices it from where the hero stands (« Trajet : 9 min · foyer → vol → bateau · 18 pa »). */
export function tripLine(g: Game, zd: ZoneDef): string {
  const t = tripSummary(g, zd);
  return t ? tr`Trajet : ${stageTime(t.ms)} · ${wayText(t)}${t.fare > 0 ? ` · ${glue(money(t.fare))}` : ''}${t.broke ? tr(' · faute d’or') : ''}` : tr('Trajet : aucun chemin connu');
}

export const UNKNOWN_MASTER = tr`Maître de vol pas encore découvert : le groupe l’apprend en passant à moins de ${metresText(CONFIG.zone.flight.discoverYd)} de lui.`;

/** What a click on a flight master of `zd` does: `go` is the zone it sends with `travel` (null: inert), `lines` the tooltip under the master's name. */
export function flightAction(app: App, zd: ZoneDef, known: boolean): { go: string | null; lines: string[] } {
  const g = app.game;
  const own = zd.id === g.player.zone;
  const asked = !!g.zone.travel && g.zone.travel.to !== g.player.zone;
  if (own && !asked) return { go: null, lines: [tr('Tu es ici.')] };
  if (own && g.zone.phase === 'travel') return { go: null, lines: [tr('Tu en pars…')] };
  if (own) return { go: zd.id, lines: [tr('Annuler le départ')] };
  if (roadOf(app) === zd.id) return { go: null, lines: [roadText(app)] };
  if (g.mode !== 'zone') return { go: null, lines: [tr('Termine d’abord ton donjon.')] };
  if (!known) return { go: null, lines: [UNKNOWN_MASTER, tr('Non découvert.')] };
  return { go: zd.id, lines: [zd.name, tripLine(g, zd), tr('Clic : y aller')] };
}

/** The zone panel's action row: a text, a hint, or a button where no master's icon can do the job. */
export function panelAction(app: App, sel: ZoneDef): { kind: 'text' | 'hint' | 'button'; text: string; go?: string } {
  const g = app.game;
  const road = roadOf(app);
  const own = sel.id === g.player.zone;
  if (own && !road) return { kind: 'text', text: tr('Tu es ici.') };
  if (own && g.zone.phase === 'travel') return { kind: 'text', text: tr('Tu en pars…') };
  if (sel.id === road) return { kind: 'text', text: roadText(app) };
  if (g.mode !== 'zone') return { kind: 'text', text: tr('Termine d’abord ton donjon.') };
  if (own) {
    return zoneFlights(app, sel).length
      ? { kind: 'hint', text: tr('Clique un maître de vol d’ici pour annuler.') }
      : { kind: 'button', text: tr('Rester ici'), go: sel.id };
  }
  return zoneFlights(app, sel).some((n) => n.known)
    ? { kind: 'hint', text: tr('Clique un maître de vol sur la carte pour y aller.') }
    : { kind: 'button', text: tr('Y aller'), go: sel.id };
}
