import { CONFIG } from '../../sim/config.ts';
import { validName } from '../../sim/hero.ts';
import { GENDERS } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { masteryValue, pvpMasteryValue, num, oneOf, str } from './shared.ts';

/* Who the hero is: name, race, class, level, gold, reputation. */



export const sanitizeIdentity = ({ o, d, level }: Ctx): Pick<SaveV4, 'v' | 'name' | 'race' | 'gender' | 'cls' | 'level' | 'mastery' | 'pvpMastery' | 'xp' | 'gold' | 'rep' | 'namesMet' | 'runs' | 'autoEquip' | 'deserterMs'> => ({
  v: 4,
  name: (typeof o.name === 'string' && validName(o.name)) || d.name,
  race: str(o.race, d.race),
  gender: oneOf(o.gender, GENDERS, d.gender),
  cls: str(o.cls, d.cls),
  level,
  mastery: masteryValue(o.mastery, CONFIG.mastery.start),
  pvpMastery: pvpMasteryValue(o.pvpMastery, CONFIG.mastery.start),
  xp: num(o.xp, d.xp, 0, 0.999999),
  gold: Math.round(num(o.gold, d.gold, 0)),
  rep: num(o.rep, d.rep, 0, 100),
  namesMet: Math.round(num(o.namesMet, 0, 0, Number.MAX_SAFE_INTEGER)),
  runs: Math.round(num(o.runs, d.runs, 0)),
  autoEquip: typeof o.autoEquip === 'boolean' ? o.autoEquip : d.autoEquip,
  deserterMs: num(o.deserterMs, 0, 0, CONFIG.queue.deserterMs),
});
