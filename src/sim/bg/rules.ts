import type { BgRules } from './types.ts';
import { alterac } from './alterac.ts';
import { arathi } from './arathi.ts';
import { warsong } from './warsong.ts';

/** The rules of each battleground by its id; a battleground with no entry cannot be queued for. */
export const RULES: Record<string, BgRules> = { 'bg:1': alterac, 'bg:2': warsong, 'bg:3': arathi };
