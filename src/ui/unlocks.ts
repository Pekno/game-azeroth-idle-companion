import { tr } from '../i18n/index.ts';
import { talentStart, type TipId } from '../save/sanitize/tips.ts';
import type { Game } from '../sim/game.ts';
import type { TownTab, WinId } from './types.ts';

/*
 * The screen grows with the hero (the owner, 2026-12-20): a micro-menu button or a Town tab that is not unlocked yet is hidden,
 * not greyed, and appears at its level, one at a time and named (ui/menubar.ts revealNext). The UI's alone: the sim opens and
 * plays everything as before. A window the player already had a lesson on stays, whatever the hero's level: the second hero of
 * a roster keeps what the first one opened. A player who switched the lessons off (Aide's box) is held nothing back: they asked
 * not to be taught, so the whole screen is theirs from the start (and every automated test, whose lessons are off, plays it whole).
 */

/** The player's lessons as these rules read them (ui/tips-model.ts TipState fits). */
export interface Taught {
  seen: ReadonlySet<TipId>;
  off: boolean;
}

/** The level the group finder and the guild appear at: the first dungeon and the first battleground open then. */
export const GROUP_LEVEL = 10;

/** The Town tabs held back and the level each appears at (the others are there from the start). */
export const TOWN_LEVEL: Partial<Record<TownTab, number>> = { merchant: 5, professions: 5, guild: GROUP_LEVEL, quartermaster: GROUP_LEVEL, dummy: GROUP_LEVEL, emissary: 20, stables: 40 };

/** The level a window's micro button appears at (0: from the start; the achievements' has none: it comes with the first one earned). */
export function winLevel(g: Game, id: WinId): number {
  if (id === 'wTalent') return talentStart(g.content);
  return id === 'wLfg' || id === 'wGuild' ? GROUP_LEVEL : 0;
}

/** Is the window unlocked? `tips` are the player's lessons: a window they were shown once is theirs for good, and with the lessons off all are. */
export function winShown(g: Game, id: WinId, tips?: Taught): boolean {
  const p = g.player;
  // The talents follow the sim's own lock: no point to place below their level, on any hero.
  if (id === 'wTalent') return p.level >= winLevel(g, id);
  if (tips?.off || tips?.seen.has(id as TipId)) return true;
  if (id === 'wAch') return Object.keys(p.achievements).length > 0;
  if (id === 'wGuild' && p.guild.founded) return true;
  return p.level >= winLevel(g, id);
}

/**
 * Was the window unlocked by a level the hero reached while the player was away (`left`: the level they left at, null with no
 * absence)? Its button is not simply there at the return: it appears named, like one unlocked in play.
 */
export const gainedAway = (g: Game, id: WinId, left: number | null): boolean => left !== null && winLevel(g, id) > left && g.player.level >= winLevel(g, id);

/** Why a window is still shut, as the chat says it. */
export function winWhy(g: Game, id: WinId): string {
  if (id === 'wAch') return tr('Au premier haut fait');
  return tr`Au niveau ${winLevel(g, id)}`;
}

/** The level a Town tab appears at (0: from the start). A hunter's stables keep the pets: they come with the pet's level. */
export const townTabLevel = (g: Game, tab: TownTab): number => (tab === 'stables' && g.player.cls === 'Chasseur' ? GROUP_LEVEL : (TOWN_LEVEL[tab] ?? 0));

/** Is the Town tab there yet? */
export const townTabShown = (g: Game, tab: TownTab, tips?: Taught): boolean => !!tips?.off || g.player.level >= townTabLevel(g, tab);

/** The level the tracker's lesson comes at, and its foot with it (the zone's count, its faction, the distance, the stone, the supplies, the pace): before it the tracker holds the quests alone. */
export const TRACKER_LEVEL = 3;

/** The tracker's lesson is on screen or was: its foot is shown from then on (this page's life; the lesson seen keeps it after). */
let footShown = false;
export const showTrackerFoot = (): void => {
  footShown = true;
};

/** Does the tracker show its foot yet? Once its lesson played (it brings the lines it explains), or with the lessons off. */
export const trackerFull = (_g: Game, tips?: Taught): boolean => !!tips?.off || footShown || !!tips?.seen.has('tracker');
