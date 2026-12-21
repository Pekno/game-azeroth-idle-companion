import type { TipId } from '../../../src/save/sanitize/tips.ts';
import { GROUPS_STAGING } from './groups.ts';
import { GUILD_STAGING } from './guild.ts';
import { HERO_STAGING } from './hero.ts';
import type { Staging } from './kit.ts';
import { MAP_STAGING } from './map.ts';
import { ROAD_STAGING } from './road.ts';

/** Every lesson's staging, by id. */
export const STAGING: Record<TipId, Staging> = { ...ROAD_STAGING, ...HERO_STAGING, ...MAP_STAGING, ...GROUPS_STAGING, ...GUILD_STAGING };
