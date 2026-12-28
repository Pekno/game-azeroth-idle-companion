import { tr } from '../i18n/index.ts';
import type { ZoneArea, ZoneDef } from '../content/types.ts';
import { checkAch } from './achievements.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { stat } from './stats.ts';

/*
 * Exploration: the subzones of a zone's map (ZoneDef.areas), found on the road. A step done (zone.ts markStep) may
 * discover one: the first step of each outing, then every CONFIG.explore.every steps. The area is drawn on the game's
 * own stream (`game.rng.explore`, forked after the others), so no other draw moves; nothing is paid or earned but the
 * discovery itself (a chat line, the `discover` event, the statistics, the achievements).
 */

/** The areas of a zone the hero has discovered (ids), in the order they were found. */
export const exploredIn = (g: Game, zone: ZoneDef): string[] => g.player.explored[zone.id] ?? [];

/** The areas of a zone not discovered yet, in the zone's order. */
export const undiscovered = (g: Game, zone: ZoneDef): ZoneArea[] => zone.areas.filter((a) => !exploredIn(g, zone).includes(a.id));

/** The share of a zone's areas discovered, 0..1 (1 for a zone without any). */
export const exploredShare = (g: Game, zone: ZoneDef): number => (zone.areas.length ? exploredIn(g, zone).length / zone.areas.length : 1);

/** A step was just counted (`z.outing` steps done in the outing): the discovery's turn, when it is one. */
export function exploreStep(g: Game): void {
  if ((g.zone.outing - 1) % CONFIG.explore.every !== 0) return;
  const zone = g.zoneDef();
  const left = undiscovered(g, zone);
  if (!left.length) return;
  const area = g.rng.explore.pick(left);
  (g.player.explored[zone.id] ??= []).push(area.id);
  g.say(tr`Découverte : ${area.name}.`, 'gold');
  g.emit({ type: 'discover', zone: zone.id, area: area.id });
  stat(g, 'discovered');
  g.touch('achievements', 'save');
  checkAch(g, 'explore', zone.id);
}
