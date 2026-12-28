import { tr } from '../../i18n/index.ts';
import { GROUP_TIPS, GUILD_TIPS, HERO_TIPS, MAP_TIPS, ROAD_TIPS, type TipId } from '../../save/sanitize/tips.ts';
import { GROUPS } from './groups.ts';
import { GUILD } from './guild.ts';
import { HERO } from './hero.ts';
import type { Lesson } from './kit.ts';
import { MAP } from './map.ts';
import { ROAD } from './road.ts';

/* Every lesson by id, and the themes Aide lists them under (ui/help.ts), in the roster's order. */

export const LESSONS: Record<TipId, Lesson> = { ...ROAD, ...HERO, ...MAP, ...GROUPS, ...GUILD };

export const THEMES: ReadonlyArray<readonly [title: string, ids: readonly TipId[]]> = [
  [tr('La route'), ROAD_TIPS],
  [tr('Le héros'), HERO_TIPS],
  [tr('La carte et la ville'), MAP_TIPS],
  [tr('À plusieurs'), GROUP_TIPS],
  [tr('La guilde'), GUILD_TIPS],
];

export type { Lesson, Stage } from './kit.ts';
