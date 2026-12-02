import type { Game } from '../game.ts';

/**
 * TEMPORARY (the split of zone.ts, removed by step 11): the helpers of the parts not moved yet that a moved part calls. They stay
 * private in zone.ts (the index's surface is pinned), which fills this in at load; each later step replaces its entry with a direct import.
 */
export const late = {} as {
  startGather: (g: Game) => void;
  restOrWait: (g: Game, stood?: number, chain?: number) => void;
  afterStep: (g: Game, stood?: number) => void;
  markStep: (g: Game) => void;
};
