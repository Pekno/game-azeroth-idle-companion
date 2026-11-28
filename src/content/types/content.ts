import type { Quality } from '../../sim/types.ts';
import type { Base } from './base.ts';
import type { HeroDefaults, HeroStart } from './races.ts';
import type { World } from './world.ts';

/** What the game plays: the base and the world (content/index.ts buildContent), validated once (assertContent). */
export type Content = Omit<Base, 'hero'> & Omit<World, 'hero'> & { hero: HeroDefaults & HeroStart };

export const QUALITIES: readonly Quality[] = ['gray', 'white', 'green', 'blue', 'purple'];
