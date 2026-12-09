import type { Quality } from '../../sim/types.ts';
import type { Base } from './base.ts';
import type { HeroDefaults, HeroStart } from './races.ts';
import type { WorldRacials } from './racials.ts';
import type { ClassSpellLine } from './spells.ts';
import type { WalkGrids } from './walk.ts';
import type { World } from './world.ts';

/** What the game plays: the base and the world (content/index.ts buildContent), validated once (assertContent). */
export type Content = Omit<Base, 'hero'> & Omit<World, 'hero' | 'racials'> & {
  hero: HeroDefaults & HeroStart;
  /** Every base race's racials (`[]` while the world has none), filled by buildContent. */
  racials: WorldRacials;
  /** The racial actives as spell lines, class then line name (the spell's name), one rank: what `lineOf` falls back to. Filled by buildContent. */
  racialLines: Record<string, Record<string, ClassSpellLine>>;
  /** The zones' walkable grids (`types/walk.ts`), handed to buildContent beside the world: the walks follow their paths. Missing: every walk is a straight line (the synthetic test dump). */
  walkGrids?: WalkGrids;
};

export const QUALITIES: readonly Quality[] = ['gray', 'white', 'green', 'blue', 'purple'];
