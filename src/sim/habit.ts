import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import type { DungeonHabit, Player } from './types.ts';

/*
 * The player's habit of random dungeons (the owner on #11: « track a player habit on how many dungeon it tags, and keep the
 * same pace as he does online as offline »). While the player plays, the game counts the time the hero spends in the
 * zone and in a dungeon (Game.step, trackHabit): a raid counts in neither, the offline catch-up never plays one and is
 * not play (offline.ts restores the habit it started with). The share of an absence spent in random dungeons is the
 * habit's: the dungeon time over the time played, a player with no history getting the old fixed share (CONFIG.offline.dungeons.share).
 */

const H = CONFIG.offline.habit;

/** A hero with nothing played yet. */
export const newHabit = (): DungeonHabit => ({ playMs: 0, dungeonMs: 0 });

/** Counts `dt` of online play: the zone (the Town and the finder's wait too) or a dungeon; a raid is left out. */
export function trackHabit(g: Game, dt: number): void {
  const h = g.player.awayHabit;
  if (g.mode === 'zone') h.playMs += dt;
  else if (g.mode === 'dungeon' && g.run && !g.run.raid) {
    h.playMs += dt;
    h.dungeonMs += dt;
  } else return;
  // Forgetting: past the window the oldest play fades (both counts scaled), so the habit follows what the player does now.
  if (h.playMs > H.windowMs) {
    const k = H.windowMs / h.playMs;
    h.playMs *= k;
    h.dungeonMs *= k;
  }
}

/**
 * The share of an absence to spend in random dungeons: the habit's dungeon time over its play time, blended with the
 * default share as if `H.priorMs` of play at that share had been seen first (so a player with no history gets the default, and
 * the habit takes over as they play, with no cliff at a threshold).
 */
export function habitShare(p: Pick<Player, 'awayHabit'>): number {
  const prior = CONFIG.offline.dungeons.share;
  return (p.awayHabit.dungeonMs + prior * H.priorMs) / (p.awayHabit.playMs + H.priorMs);
}
