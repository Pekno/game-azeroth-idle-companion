import type { Content } from '../../content/types.ts';
import type { Obj } from './shared.ts';

/*
 * The lessons' ids and the roster's two fields (`tipsSeen`, `tipsOff`). Pure, and free of any ui/ import: the save layer reads
 * it, the UI's lessons (ui/lessons/) and scheduler (ui/tips-model.ts) build on it.
 * A lesson is an animated tour played once per player (ui/tour.ts). Its id is the moment it teaches (`combat`), the window it
 * shows the first time that one opens (`wSpell`, a `WinId`), or a tab of one (`wGuild.calendar`, `town.forge`).
 * One list per theme, in the order Aide shows them (ui/help.ts): a theme's lessons are written in ui/lessons/<theme>.ts.
 */

/** « La route » : the fight, the quests, the outing and what the HUD says of them. */
export const ROAD_TIPS = ['combat', 'loot', 'quests', 'outing', 'outing.end', 'tracker', 'wGoal', 'wQuest', 'moment', 'wAdv', 'death', 'bagFull', 'cap'] as const;
/** « Le héros » : the spells, the character, the bag, the talents. */
export const HERO_TIPS = ['spellOrder', 'wSpell', 'stance', 'wChar', 'wBag', 'wTalent', 'wAch', 'wPet'] as const;
/** « La carte et la ville » : the orders, the travel, the Town's doors, the professions. */
export const MAP_TIPS = ['orders', 'wMap', 'town', 'town.forge', 'town.trainer', 'town.merchant', 'town.professions', 'profession', 'wTrade', 'town.stables', 'town.emissary', 'town.quartermaster', 'town.dummy'] as const;
/** « À plusieurs » : the invitations, the finder, the dungeons, the battlegrounds. */
export const GROUP_TIPS = ['group', 'wLfg', 'ready', 'dungeon', 'rolls', 'wLfg.bg', 'bg', 'wLfg.raid'] as const;
/** « La guilde » : founding one, its members, the recruits, the calendar. */
export const GUILD_TIPS = ['town.guild', 'recruitOffer', 'wGuild', 'wGuild.member', 'wGuild.renown', 'wGuild.recruit', 'wInspect.profile', 'wGuild.calendar', 'wGuild.plan', 'wGuild.event', 'wGuild.rank', 'raidNight', 'guildOrders'] as const;

/** Every lesson, in the order the roster keeps them and Aide lists them. */
export const TIP_IDS = [...ROAD_TIPS, ...HERO_TIPS, ...MAP_TIPS, ...GROUP_TIPS, ...GUILD_TIPS] as const;
export type TipId = (typeof TIP_IDS)[number];

/** The first level that gives a talent point (read from the world's table). */
export const talentStart = (c: Content): number => Math.max(0, c.talentPoints.findIndex((n) => n > 0));

/** True below the first talent level: the Talents window stays shut. A world with no point gives 0, so it is never locked. */
export const talentsLocked = (c: Content, level: number): boolean => level < talentStart(c);

/** What a hero's record shows of their past: a `Player` or a `CharSave` fits. */
export interface TipFacts {
  level: number;
}

/** The lessons a hero's record proves the player needs no more: past level 1, all of them (Aide replays any). */
export function provenTips(f: TipFacts): TipId[] {
  return f.level >= 2 ? [...TIP_IDS] : [];
}

/**
 * The roster's lessons: the known ids once each in TIP_IDS order. A roster without the field, or one that kept ids of the tips
 * before the lessons (a modal, a window hint, a chat line), is seeded from its heroes: a returning player gets no flood.
 */
export function sanitizeTips(o: Obj, chars: readonly TipFacts[]): { tipsSeen: TipId[]; tipsOff: boolean } {
  const known = new Set<string>(TIP_IDS);
  const saved = Array.isArray(o.tipsSeen) ? o.tipsSeen.filter((x): x is string => typeof x === 'string') : null;
  const ids = new Set<string>(saved?.filter((x) => known.has(x)));
  if (!saved || saved.some((x) => !known.has(x))) for (const h of chars) for (const id of provenTips(h)) ids.add(id);
  return { tipsSeen: TIP_IDS.filter((id) => ids.has(id)), tipsOff: o.tipsOff === true };
}
