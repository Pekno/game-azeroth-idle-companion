import type { Content } from '../../content/types.ts';
import { CONFIG } from '../../sim/config.ts';
import type { Obj } from './shared.ts';

/*
 * The tutorial tips' ids and the roster's two fields (`tipsSeen`, `tipsOff`). Pure, and free of any ui/ import: the save
 * layer reads it, the UI's texts (ui/tip-text.ts) and scheduler (ui/tips-model.ts) build on it.
 */

/** The tips that stop the game until read (a modal). */
export const MODAL_TIPS = ['combat', 'death', 'talents'] as const;
/** The tips printed as one gold chat line. */
export const LINE_TIPS = ['quests', 'town', 'group', 'bagFull', 'profession', 'dungeon', 'cap'] as const;
/** The tips a window shows the first time it opens (a bubble beside it): `hint.<window>`, then the window's further ones, `hint.<window>.<name>`, each once the one before is read. */
export const HINT_TIPS = ['hint.wSpell', 'hint.wGuild', 'hint.wTalent', 'hint.wLfg', 'hint.wAdv', 'hint.wQuest', 'hint.wMap', 'hint.wMap.auto', 'hint.wTrade', 'hint.wPet'] as const;
/** Every tip, in the order the roster keeps them. */
export const TIP_IDS = [...MODAL_TIPS, ...LINE_TIPS, ...HINT_TIPS] as const;
export type TipId = (typeof TIP_IDS)[number];

/** The first level that gives a talent point (read from the world's table). */
export const talentStart = (c: Content): number => Math.max(0, c.talentPoints.findIndex((n) => n > 0));

/** True below the first talent level: the Talents window stays shut. A world with no point gives 0, so it is never locked. */
export const talentsLocked = (c: Content, level: number): boolean => level < talentStart(c);

/** What a hero's record shows of their past: a `Player` or a `CharSave` fits. */
export interface TipFacts {
  level: number;
  stats: Record<string, number>;
  professions: object;
  questsDone: readonly number[];
  runs: number;
}

/** The tips a hero's record proves they met (an old roster is seeded from it: no flood after the update). */
export function provenTips(f: TipFacts, c: Content): TipId[] {
  const s = (k: string): number => f.stats[k] ?? 0;
  const out: TipId[] = [];
  const add = (id: TipId, ok: boolean): void => { if (ok) out.push(id); };
  add('combat', f.level >= 2 || s('kills') >= 1);
  add('quests', f.questsDone.length >= 1 || f.level >= 2);
  add('town', s('outings') >= 2 || f.level >= 2);
  add('group', s('groups') >= 1);
  add('profession', Object.keys(f.professions).length > 0);
  add('bagFull', s('goldSold') >= 1);
  add('death', s('deaths') >= 1);
  add('talents', f.level >= talentStart(c));
  add('dungeon', s('dungeonsDone') >= 1 || f.runs >= 1);
  add('cap', f.level >= CONFIG.levels.max);
  // No save proves a window was opened: past level 1, every hint counts as seen.
  for (const h of HINT_TIPS) add(h, f.level >= 2);
  return out;
}

/** The roster's tips: the known ids once each in TIP_IDS order; a roster without the field is seeded from its heroes. */
export function sanitizeTips(o: Obj, chars: readonly TipFacts[], c: Content): { tipsSeen: TipId[]; tipsOff: boolean } {
  const known = new Set<string>(TIP_IDS);
  let ids: Set<string>;
  if (Array.isArray(o.tipsSeen)) ids = new Set(o.tipsSeen.filter((x): x is string => typeof x === 'string' && known.has(x)));
  else ids = new Set(chars.flatMap((h) => provenTips(h, c)));
  return { tipsSeen: TIP_IDS.filter((id) => ids.has(id)), tipsOff: o.tipsOff === true };
}
