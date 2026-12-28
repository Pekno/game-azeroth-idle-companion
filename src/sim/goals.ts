import { tr } from '../i18n/index.ts';
import { foughtBosses } from './draws.ts';
import { attuneNeed, attunePrice, doorOf, doorSteps } from './attunement.ts';
import { bagsNews, merchantBags } from './bags.ts';
import { craftDef, craftLearnNeed, craftName, craftNextRank, learnableCrafts } from './crafting.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { charterPrice, nextTier, placePrice, registrarNews } from './guild.ts';
import { recipesWaiting } from './goods.ts';
import { quartermasterTown } from './emissary.ts';
import { mountName, mountPrice, stablesNews } from './mount.ts';
import { learnNeed, nextRank, professionOf, profName } from './professions.ts';
import { lockFor, nextRaid, raidBlock } from './raid.ts';
import { markAsk, rankOffers, turnInOffers } from './quartermaster.ts';
import { factionOfZone, ofName, tabardWaiting } from './reputation.ts';
import { gameWish, showsSet, wishCount } from './sets.ts';
import { money } from './text.ts';
import { learnable } from './trainer.ts';
import { turnInAsk, turnInNeed, turnInsOf } from './turnin.ts';
import type { TownPage } from './zone.ts';
import type { ProfessionId } from '../content/types.ts';

/*
 * What the hero can do now that they are back (the absence summary's « À faire maintenant », ui/offline.ts): the facts the game's
 * own checks already know, each with where to act on it. Read-only: the Town's « news » are read here without being marked as shown,
 * so the night's window still opens for them.
 */

/** Where a goal's button leads: a tab of the Town (the group goes home for it: zone.ts goTown), of the guild window, or the character window. */
export type GoalTarget = { kind: 'town'; tab: TownPage; /** The town (an outpost too) that holds the page, when home does not: the button gives the player's order to it (#516). */ town?: string } | { kind: 'guild'; tab: 'roster' | 'calendar' } | { kind: 'character' } | { kind: 'finder' };

export interface Goal {
  id: 'raid' | 'door' | 'mount' | 'spells' | 'registrar' | 'trial' | 'rank' | 'emissary' | 'quartermaster' | 'bag' | 'set';
  /** The fact, in full: nothing is left to a tooltip. */
  text: string;
  /** The button's words. */
  label: string;
  to: GoalTarget;
}

/** The lines a summary shows at most. */
const MAX_GOALS = 4;

const town = (id: Goal['id'], text: string, label: string, tab: TownPage, at?: string): Goal => ({ id, text, label, to: { kind: 'town', tab, ...(at ? { town: at } : {}) } });

/** A raid the guild can start now: this week's lock is free, or a started attempt can go on. */
function raidGoal(g: Game, weekId: string): Goal | null {
  const raid = nextRaid(g, weekId);
  if (!raid || raidBlock(g, raid, weekId)) return null;
  const down = lockFor(g, raid, weekId)?.down.length ?? 0;
  const text = down ? tr`Raid : ${raid.name}, ${down}/${foughtBosses(raid)} boss vaincus cette semaine, la suite t’attend.` : tr`Raid : ${raid.name} est libre cette semaine.`;
  return { id: 'raid', text, label: tr('Ouvrir le calendrier'), to: { kind: 'guild', tab: 'calendar' } };
}

/** The raid door closest to open (at 60, the guild founded): the bosses still to kill, and the finder to go and kill them. */
function doorGoal(g: Game): Goal | null {
  if (g.player.level < CONFIG.levels.max || !g.player.guild.founded) return null;
  let best: { name: string; left: Array<{ name: string; dungeon: string }> } | null = null;
  for (const raid of g.content.raids) {
    const left = doorSteps(g, raid.id).filter((x) => !x.done);
    if (left.length && (!best || left.length < best.left.length)) best = { name: raid.name, left };
  }
  if (!best) return null;
  const what = best.left.map((x) => tr`${x.name} à ${x.dungeon}`).join(', ');
  return { id: 'door', text: tr`Harmonisation : ${best.name}, il te reste ${what}.`, label: tr('Ouvrir la recherche'), to: { kind: 'finder' } };
}

function mountGoal(g: Game): Goal | null {
  const news = stablesNews(g);
  if (!news) return null;
  const tier = news === 'mount:2' ? 2 : 1;
  return town('mount', tr`Monture : ${mountName(g, tier)} coûte ${money(mountPrice(g, tier))}, tu as ${money(g.player.gold)}.`, tr('Aller aux écuries'), 'stables');
}

/** Ranks the night won't buy by itself: with « apprendre automatiquement » on, the next inn teaches them. */
function spellsGoal(g: Game): Goal | null {
  if (g.settings.autoTrain) return null;
  const all = learnable(g);
  if (!all.length || all[0].price > g.player.gold) return null;
  const n = all.length;
  return town('spells', tr`Sorts : ${n} ${n > 1 ? tr('rangs') : tr('rang')} à apprendre, le prochain coûte ${money(all[0].price)}.`, tr('Aller au maître'), 'trainer');
}

function registrarGoal(g: Game): Goal | null {
  const news = registrarNews(g);
  if (!news) return null;
  let text = tr`Guilde : la charte est signée par tes recrues, elle coûte ${money(charterPrice(g))}.`;
  if (news.startsWith('place:')) text = tr`Guilde : une place de groupe de plus coûte ${money(placePrice(g) ?? 0)}.`;
  if (news.startsWith('tier:')) {
    const t = nextTier(g);
    if (t) text = tr`Guilde : ton effectif est plein, passer à ${t.size} membres coûte ${money(t.price)}.`;
  }
  return town('registrar', text, tr('Aller au registre'), 'guild');
}

function trialGoal(g: Game): Goal | null {
  const n = g.members.filter((m) => m.trial).length;
  if (!n) return null;
  return { id: 'trial', text: tr`Recrues : ${n} à l’essai, à titulariser ou rejeter.`, label: tr('Ouvrir la guilde'), to: { kind: 'guild', tab: 'roster' } };
}

/** The first profession, then craft, the hero practices whose next rank is within reach. Learning a new one is no goal of the game's to push. */
function rankGoal(g: Game): Goal | null {
  const p = g.player;
  const label = tr('Aller à l’entraîneur');
  const text = (name: string, cost: number) => tr`Métier : ${name} peut passer au rang suivant (${money(cost)}).`;
  for (const prof of Object.keys(p.professions) as ProfessionId[]) {
    if (learnNeed(g, prof)) continue;
    return town('rank', text(profName(g.content, prof), professionOf(g.content, prof).ranks[nextRank(g, prof)!].cost), label, 'professions');
  }
  for (const craft of learnableCrafts(g)) {
    if (!p.crafts[craft] || craftLearnNeed(g, craft)) continue;
    return town('rank', text(craftName(craft), craftDef(g.content, craft).ranks[craftNextRank(g, craft)!].cost), label, 'professions');
  }
  return null;
}

/**
 * One line for the zone faction's emissary: an attunement first, then a turn-in the bags can pay, then its goods. The button leads to the quartermaster who really holds it (#516): the player's order to his
 * town or outpost, the nearest one; no line when none stands in a town (Lokhtos stands in a dungeon).
 */
function emissaryGoal(g: Game): Goal | null {
  const f = factionOfZone(g);
  if (!f) return null;
  const line = (text: string, what: 'sells' | 'takes' | 'any'): Goal | null => {
    const at = quartermasterTown(g, f.id, what);
    return at ? town('emissary', text, tr('Aller à l’émissaire'), 'emissary', at.id) : null;
  };
  for (const raid of g.content.raids) {
    if (doorOf(raid.id)?.faction !== f.id || attuneNeed(g, raid.id)) continue;
    const price = attunePrice(g, raid.id) ?? 0;
    return line(tr`Émissaire : l’harmonisation de ${raid.name} est à ta portée (${price > 0 ? money(price) : tr('gratuite')}).`, 'any');
  }
  // Materials only: a turn-in of food or drink (Refreshing Spring Water, Thunder Ale) is met by what the hero carries to eat, and is no goal.
  const turnIn = turnInsOf(g, f.id).find((t) => !turnInNeed(g, t) && t.items.every((i) => g.content.items[i.item]?.kind !== 'potion'));
  if (turnIn) return line(tr`Faveur : tu as de quoi remettre ${turnInAsk(g, turnIn)} à ${f.name}.`, 'takes');
  if (tabardWaiting(g, f.id)) return line(tr`Émissaire : le tabard ${ofName(f.name)} est à ta portée.`, 'any');
  if (recipesWaiting(g, f.id).length) return line(tr`Émissaire : de nouvelles recettes ${ofName(f.name)} sont à ta portée.`, 'sells');
  return null;
}

/** One line for the PvP quartermaster: a rank good in reach, then a Marks' quest the bags can pay. */
function quartermasterGoal(g: Game): Goal | null {
  const line = (text: string): Goal => town('quartermaster', text, tr('Aller à l’intendant'), 'quartermaster');
  const buy = rankOffers(g)[0];
  if (buy) return line(tr`Intendant : ${buy.item.name} est à ta portée (grade ${buy.rank}).`);
  const turn = turnInOffers(g)[0];
  if (turn) return line(tr`Intendant : tu as de quoi remettre ${markAsk(g, turn)}.`);
  return null;
}

function bagGoal(g: Game): Goal | null {
  const news = bagsNews(g);
  if (!news) return null;
  const bag = merchantBags(g).find((b) => `bag:${b.id}` === news);
  if (!bag) return null;
  return town('bag', tr`Sac : ${bag.item.name} (${bag.item.slots} cases) coûte ${money(bag.price)}.`, tr('Aller au marchand'), 'merchant');
}

function setGoal(g: Game): Goal | null {
  const w = gameWish(g);
  if (!showsSet(g)) return null;
  const c = wishCount(g.player, w);
  const left = c.set[1] - c.set[0] + c.extras[1] - c.extras[0];
  if (left <= 0) return null;
  const extras = c.extras[1] ? tr`, compléments ${c.extras[0]} sur ${c.extras[1]}` : '';
  return { id: 'set', text: tr`Tenue de donjon : ${c.set[0]} sur ${c.set[1]}${extras} : ${left} ${left > 1 ? tr('pièces') : tr('pièce')} à viser.`, label: tr('Voir la Tenue'), to: { kind: 'character' } };
}

/** What the hero can do now, most pressing first, at most MAX_GOALS. `weekId` is the UI's this week (the raids' lockouts: the sim has no clock). */
export function nextGoals(g: Game, weekId: string): Goal[] {
  return [raidGoal(g, weekId), doorGoal(g), mountGoal(g), spellsGoal(g), registrarGoal(g), trialGoal(g), rankGoal(g), emissaryGoal(g), quartermasterGoal(g), bagGoal(g), setGoal(g)]
    .filter((x): x is Goal => !!x)
    .slice(0, MAX_GOALS);
}
