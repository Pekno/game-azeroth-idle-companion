import type { Game } from '../game.ts';
import type { RoadPick } from './types.ts';

/** The player's answer to the open « Sur la route » frame (issue #482). Behaviour comes in a later step: for now nothing happens. */
export function roadChoice(_g: Game, _id: number, _pick: RoadPick): void {
  return;
}
