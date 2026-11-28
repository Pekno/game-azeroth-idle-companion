import type { Settings } from '../../sim/types.ts';
import { INVITE_POLICIES, LOOT_POLICIES, RECRUIT_POLICIES, ROLL_POLICIES } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { type Obj, isObj, oneOf } from './shared.ts';

/* The player's options. */

/** The player's options, each checked on its own (a missing or bad one takes the default). */
export function options(raw: unknown, d: Settings): Settings {
  const o: Obj = isObj(raw) ? raw : {};
  const flag = (k: 'autoAccept' | 'innShop' | 'autoTravel' | 'wishFirst') => (typeof o[k] === 'boolean' ? (o[k] as boolean) : (d[k] ?? false));
  // The roll policy replaced the `autoRoll` flag (2026-10-23, no version bump): an old `true` was the fair auto roll.
  const legacy = typeof o.autoRoll === 'boolean' ? (o.autoRoll ? 'fair' : 'manual') : d.rollPolicy;
  return {
    autoAccept: flag('autoAccept'),
    rollPolicy: oneOf(o.rollPolicy, ROLL_POLICIES, legacy),
    invitePolicy: oneOf(o.invitePolicy, INVITE_POLICIES, d.invitePolicy),
    // « Recrutement » (2026-10-25, no version bump): « Je décide » when missing or bad.
    recruitPolicy: oneOf(o.recruitPolicy, RECRUIT_POLICIES, d.recruitPolicy ?? 'manual'),
    innShop: flag('innShop'),
    autoTravel: flag('autoTravel'),
    wishFirst: flag('wishFirst'),
    // « Ramassage » came with the loot window (2026-10-24, no version bump): « Tout ramasser » when missing or bad.
    lootPolicy: oneOf(o.lootPolicy, LOOT_POLICIES, d.lootPolicy ?? 'all'),
    // « Apprendre automatiquement » (2026-10-31, no version bump): on when missing.
    autoTrain: typeof o.autoTrain === 'boolean' ? o.autoTrain : (d.autoTrain ?? true),
    // « Donjons en mon absence » (R4, 2026-11-09, no version bump): on when missing.
    awayDungeons: typeof o.awayDungeons === 'boolean' ? o.awayDungeons : (d.awayDungeons ?? true),
    // « Masquer hors ligne » (2026-11-15, no version bump): on only when it is `true`.
    hideOffline: o.hideOffline === true,
  };
}

export const sanitizeSettings = ({ o, d }: Ctx): Pick<SaveV4, 'settings'> => ({ settings: options(o.settings, d.settings) });
