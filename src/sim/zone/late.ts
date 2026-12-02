import type { Game } from '../game.ts';
import type { LootRound } from '../loot-conditions.ts';
import type { Item, Mate, Trait } from '../types.ts';
import type { MobDef } from '../../content/types.ts';

/**
 * TEMPORARY (the split of zone.ts, removed by step 11): the helpers of the parts not moved yet that a moved part calls. They stay
 * private in zone.ts (the index's surface is pinned), which fills this in at load; each later step replaces its entry with a direct import.
 */
export const late = {} as {
  learn: (g: Game, m: Mate, tag: Trait, say?: boolean) => void;
  lootDone: (g: Game) => void;
  markStep: (g: Game) => void;
  mobDrops: (g: Game, f: { mob: MobDef }, round?: LootRound) => Array<{ it: Item; count: number }>;
};
