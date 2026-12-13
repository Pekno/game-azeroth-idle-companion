import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { gainReputation } from '../reputation.ts';
import { instantiate } from '../loot-table.ts';
import { bagPut, times } from '../player.ts';
import { diplomacyK } from '../racial-world.ts';
import { msg } from '../text.ts';
import type { Match } from './types.ts';

/*
 * What a match pays besides honor (issue #243): the battleground's reputation as its resources are scored (Arathi Basin), a flag's
 * (Warsong Gulch, called by its rules), and the Marks of Honor at the end. The numbers are CONFIG.bg's (recalled from CMaNGOS, said there).
 */

const R = CONFIG.bg.rep;

/** The hero's side's faction of the match gains `n` (before Diplomacy). */
function pay(g: Game, match: Match, n: number): void {
  gainReputation(g, match.def.factions[match.hero], n * diplomacyK(g));
}

/** The reputation owed to the hero's side for the resources scored (Arathi Basin's rules only), paid. */
export function repPaid(g: Game, match: Match): void {
  while (match.score[match.hero] >= (match.repTicks + 1) * R.arathi.everyScore) {
    match.repTicks++;
    pay(g, match, R.arathi.value);
  }
}

/** The hero's side's faction of the match gains `n`, Diplomacy applied (Alterac Valley's events pay it). */
export const repGain = pay;

/** A flag captured by the hero's side: the capture's reputation (Warsong Gulch's rules call it). */
export function captureRep(g: Game, match: Match): void {
  pay(g, match, R.capture);
}

/** The Marks of a match that ended (not quit): `win` of them for the winners, `loss` for the losers, into the bag, said. Returns the number that reached the bag. */
export function marksPaid(g: Game, match: Match, won: boolean): number {
  const count = won ? CONFIG.bg.marks.win : CONFIG.bg.marks.loss;
  const it = instantiate(g.content, match.def.mark);
  if (!it) return 0;
  it.count = count;
  const left = bagPut(g, it, count);
  const got = count - left;
  if (got > 0) g.say(msg`Tu reçois : ${it}${times(it, got)}.`, 'gold', 'loot');
  return got;
}
