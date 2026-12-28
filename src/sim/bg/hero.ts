import { tr } from '../../i18n/index.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { changeRenown, renownEvent } from '../guild.ts';
import { stat } from '../stats.ts';
import { zoneReset } from '../zone.ts';
import { orderTo, matchStep, matchView } from './engine.ts';
import { nightResult } from './night.ts';
import { marksPaid } from './rewards.ts';
import type { Match } from './types.ts';

/*
 * The hero in a match (mode 'bg'): the road is suspended while the match runs, as a dungeon suspends it. The match moves with the game's time; the fight
 * the living hero is seated in every tick, the others every second (engine.ts). Its end, or the hero leaving it, sends him back to the road.
 */

/** One tick of a match: the map, the honor of the score, the standing order, the end. */
export function bgStep(g: Game, dt: number): void {
  const match = g.match;
  if (!match) return;
  matchStep(g, match, dt);
  match.rules.paid(g, match);
  if (match.order && match.rules.orderDone(match, match.order)) match.order = null;
  if (match.winner) bgEnd(g, match, false);
}

/** The match is over, won, left (`quit`: the deserter) or given up by the absence's overrun (`forfeit`: lost, no deserter, no renown cost): the statistics, the event, the deserter's wait, and the hero is back on the road. */
export function bgEnd(g: Game, match: Match, quit: boolean, forfeit = false): void {
  stat(g, 'bgMatches');
  const won = !quit && !forfeit && match.winner === match.hero;
  if (won) stat(g, 'bgWins');
  if (won) match.rules.won?.(g, match);
  if (!quit && !forfeit) match.rules.ended?.(g, match);
  const other = match.hero === 'alliance' ? 'horde' : 'alliance';
  g.emit({ type: 'bgEnd', bg: match.def.id, ...(match.night !== undefined ? { night: match.night } : {}), won, quit, score: [match.score[match.hero], match.score[other]], view: matchView(match) });
  if (!quit) g.player.bg.deserterMs = 0;
  // The guild's Renommée: a win or a desertion counts only with enough titularised members on the hero's team (a loss pays nothing).
  const seats = match.players.filter((p) => p.guild && p.team === match.hero && g.member(p.name) && !g.member(p.name)!.trial).length;
  let renown = 0;
  if (seats >= CONFIG.guild.renown.bgSeats) {
    if (quit) renown = changeRenown(g, CONFIG.guild.renown.gaveUp, tr('champ de bataille abandonné'));
    else if (won) renown = renownEvent(g, CONFIG.guild.renown.bgWinPer, seats + 1, tr('champ de bataille gagné'), 'pvp');
  }
  g.match = null;
  g.mode = 'zone';
  zoneReset(g);
  const marks = quit ? 0 : marksPaid(g, match, won);
  const ev = match.night === undefined ? undefined : g.player.calendar.events.find((e) => e.id === match.night);
  if (ev) nightResult(g, ev, match, { won, marks, renown });
  g.touch('save', 'bg', 'hud', 'tracker');
}

/**
 * The hero's order: an own base is to defend, another is to attack; it replaces his own pick until the base is taken (an attack), a new order or
 * `null`. Refused (false) with no match or for an aim the rules do not take (for Arathi Basin, a place that is no base). The hero walks at once when he is free to.
 */
export function bgOrder(g: Game, place: string | null): boolean {
  const match = g.match;
  if (!match || g.mode !== 'bg') return false;
  if (place === null) {
    match.order = null;
    return true;
  }
  const can = match.rules.canOrder(match, place);
  if (!can) return false;
  match.order = { place, attack: can.attack };
  const me = match.players.find((p) => p.me);
  if (me && (me.state === 'idle' || me.state === 'walk')) orderTo(match, me, place);
  g.touch('bg');
  return true;
}
