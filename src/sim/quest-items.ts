import { pl, tr } from '../i18n/index.ts';
import type { QuestDef, QuestGoal, ZoneDef } from '../content/types.ts';
import type { Game } from './game.ts';
import { instantiate } from './loot-table.ts';
import { atUniqueLimit, UNIQUE_WHY } from './loot-conditions.ts';
import { bagPut, countOf, itemCount, removeItems } from './player.ts';
import { bagRoom } from './road.ts';
import { questBack } from './quests.ts';
import { skullBlock } from './zone.ts';
import { money, msg } from './text.ts';
import type { Item } from './types.ts';

/*
 * Quest items in the bag (v121, Classic's rule). A class-12 item of the world (`kind: 'quest'`) is an ordinary bag item with its
 * own stack, with four differences:
 * - a quest line that asks for it (loot, gather, bring) reads its count from what the bag holds, so what a given-up attempt kept
 *   counts when the quest is taken again;
 * - taking a quest needs room (questNeeds, takeBlock): its given item, the vendor's, and a cell for each item line that has no
 *   stack to fill. Without room or gold the offer can't be accepted, and when it runs out the quest is put off
 *   (Player.questsLater), to come back once the hero can take it. An active player makes room with the `destroyItem` command;
 *   the pilot (headless, offline) never destroys anything;
 * - a monster's quest row drops it only while the hero holds a quest that still needs it (wantsQuestItem, loot-table.ts);
 * - the copies its quests still ask are never junk (player.ts isJunk: the inn doesn't buy them, a full bag doesn't throw them away), and
 *   the group never rolls for one the quest in hand still needs; past the count, a copy is an ordinary item (keptForQuest, #164).
 *   The turn-in takes the items away (turnInItems); a quest given up keeps what was collected but loses its given item (giveUpItems).
 */

/** The goals that count an item of the bag. */
export type ItemGoal = Extract<QuestGoal, { kind: 'loot' | 'gather' | 'bring' }>;

export const isQuestItem = (it: Item): boolean => it.kind === 'quest';

/** A goal that reads the bag (loot, gather, bring). */
export const isItemGoal = (goal: QuestGoal): goal is ItemGoal => goal.kind === 'loot' || goal.kind === 'gather' || goal.kind === 'bring';

/** The item lines of a list of goals. */
export const itemGoals = (goals: readonly QuestGoal[]): ItemGoal[] => goals.filter(isItemGoal);

/** Free cells in the bag. */
export const freeCells = (g: Game): number => bagRoom(g) - g.player.bag.length;

const stackOf = (g: Game, id: string): number => Math.max(1, g.content.items[id]?.stack ?? 1);

/** The cells that `n` more of an item take: what the stacks it already fills in the bag can't hold. */
function cellsFor(g: Game, id: string, n: number): number {
  if (n <= 0) return 0;
  const max = stackOf(g, id);
  const room = g.player.bag.reduce((s, it) => s + (it.id === id ? Math.max(0, max - countOf(it)) : 0), 0);
  return Math.ceil(Math.max(0, n - room) / max);
}

/** What taking a quest asks of the hero: bag cells and copper (the vendor's items; its `cost` is paid at the turn-in, but must be in the purse). */
export function questNeeds(g: Game, def: QuestDef): { cells: number; gold: number } {
  const p = g.player;
  let cells = 0;
  let gold = def.cost ?? 0;
  if (def.give) cells += cellsFor(g, def.give.item, def.give.count - itemCount(p, def.give.item));
  for (const goal of def.goals ?? []) {
    if (goal.kind === 'bring' && goal.via === 'vendor') {
      const need = Math.max(0, goal.count - itemCount(p, goal.item));
      cells += cellsFor(g, goal.item, need);
      gold += need * (goal.price ?? 0);
    } else if ((goal.kind === 'loot' || goal.kind === 'gather') && itemCount(p, goal.item) < goal.count) {
      // One cell, unless a stack of it has room (Classic asks a free slot for a quest item to land in).
      if (cellsFor(g, goal.item, 1) > 0) cells += 1;
    }
  }
  return { cells, gold };
}

/** Why the quest's reward can't be handed over: a Unique fixed item held, or every choice a Unique one held (#181: Classic's client refuses the turn-in). */
export function rewardBlock(g: Game, def: QuestDef): string | null {
  const R = def.reward;
  if (!R) return null;
  if (R.items?.some((id) => atUniqueLimit(g, id)) || (R.choices?.length && R.choices.every((id) => atUniqueLimit(g, id)))) return UNIQUE_WHY;
  return null;
}

/** Why the hero can't take a quest now (the frame says it; « Accepter » is refused), or null. */
export function takeBlock(g: Game, def: QuestDef, zd: ZoneDef = g.zoneDef()): string | null {
  const { cells, gold } = questNeeds(g, def);
  if (cells > freeCells(g)) return tr`Ton sac est plein : il faut ${cells} place${pl(cells)} pour cette quête.`;
  if (g.player.gold < gold) return tr`Il te faut ${money(gold)} pour cette quête.`;
  // Every monster it hunts is beyond what the hero can fight: put off like a quest without room (zone.ts skullBlock).
  return rewardBlock(g, def) ?? skullBlock(g, def, zd);
}

/** The quest is taken: its given item goes into the bag, the vendor's item is bought (takeBlock said yes). */
export function takeItems(g: Game, def: QuestDef): void {
  const p = g.player;
  const add = (id: string, n: number, why: string): void => {
    const it = instantiate(g.content, id);
    if (!it || n <= 0) return;
    bagPut(g, it, n, true);
    g.say(msg`${why}${it}${n > 1 ? ` ×${n}` : ''}.`, 'dim', 'loot');
  };
  if (def.give) add(def.give.item, def.give.count - itemCount(p, def.give.item), tr('Tu reçois '));
  for (const goal of def.goals ?? []) {
    if (goal.kind !== 'bring' || goal.via !== 'vendor') continue;
    const need = Math.max(0, goal.count - itemCount(p, goal.item));
    if (!need) continue;
    const price = need * (goal.price ?? 0);
    p.gold -= price;
    add(goal.item, need, tr`Tu achètes (${money(price)}) `);
  }
  g.touch('inventory', 'hud', 'save');
}

/** The quest is handed in: the items it counted and the one it gave go from the bag, its `cost` from the purse. */
export function turnInItems(g: Game, def: QuestDef): void {
  const p = g.player;
  if (def.cost) p.gold -= Math.min(p.gold, def.cost);
  for (const goal of def.goals ?? []) if (isItemGoal(goal)) removeItems(p, goal.item, goal.count);
  if (def.give) removeItems(p, def.give.item, def.give.count);
  g.touch('inventory', 'hud', 'save');
}

/** A quest given up: what was collected stays in the bag, its given item goes (Classic). */
export function giveUpItems(g: Game, def: QuestDef): void {
  if (def.give) removeItems(g.player, def.give.item, def.give.count);
  g.touch('inventory', 'save');
}

/**
 * A quest row of a monster's or an object's loot table drops while the quest in hand still needs the item: the bag (and what
 * `pending` already counts, this fight's drops not in the bag yet) holds fewer than the line asks.
 */
export function wantsQuestItem(g: Game, item: string, pending: number = 0): boolean {
  // Every quest of the log counts: a drop serves them all (the bag's count is what each reads).
  return g.zone.log.some((t) => !t.done && t.plan.goals.some((goal) => (goal.kind === 'loot' || goal.kind === 'gather') && goal.item === item && itemCount(g.player, item) + pending < goal.count));
}

/**
 * An item the group never rolls for: a class-12 quest item, or one the quest in hand still needs (its loot and gather lines, the bag
 * and what `pending` already counts, this fight's drops not in the bag yet, short of their count): it is the hero's alone. Past the
 * count it is an ordinary drop, rolled or handed out as any (#164).
 */
export const isForQuest = (g: Game, it: Item, pending: number = 0): boolean => it.kind === 'quest' || (!!it.id && wantsQuestItem(g, it.id, pending));

/** « Détruire » on an item of the bag (the `destroyItem` command): it is gone, whatever it was. */
export function destroyItem(g: Game, index: number): boolean {
  const p = g.player;
  if (!Number.isInteger(index) || index < 0 || index >= p.bag.length) return false;
  const [it] = p.bag.splice(index, 1);
  g.say(msg`Tu détruis ${it}${countOf(it) > 1 ? ` ×${countOf(it)}` : ''}.`, 'faint', 'loot');
  g.touch('inventory', 'save', 'hud', 'tracker');
  return true;
}

/** How many of an item a quest asks: its lines' counts, and its given item's. */
function askOf(def: QuestDef, goals: readonly QuestGoal[], id: string): number {
  let n = def.give?.item === id ? def.give.count : 0;
  for (const goal of goals) if (isItemGoal(goal) && goal.item === id) n += goal.count;
  return n;
}

/** Item id → the quests whose lines or given item it is, with how many each asks (once per content). */
const users = new WeakMap<Game['content'], Map<string, Array<{ entry: number; n: number }>>>();

function usersOf(g: Game): Map<string, Array<{ entry: number; n: number }>> {
  let m = users.get(g.content);
  if (m) return m;
  m = new Map();
  for (const z of g.content.zones) {
    for (const q of z.quests) {
      if (!q.id) continue;
      const entry = Number(q.id.slice(6));
      const ids = new Set<string>(q.give ? [q.give.item] : []);
      for (const goal of q.goals ?? []) if (isItemGoal(goal)) ids.add(goal.item);
      for (const id of ids) m.set(id, [...(m.get(id) ?? []), { entry, n: askOf(q, q.goals ?? [], id) }]);
    }
  }
  users.set(g.content, m);
  return m;
}

/**
 * How many of an item the hero's quests still hold back: the sum of what each quest that lists it (as a line or as its given item)
 * asks, for each one taken and not done: the quest in hand, one given up and back (a level gained: quests.ts questBack; what was
 * collected counts) or one put off. 0 when none is taken (a class-12 item no quest in hand asks, as an emissary's material).
 */
export function questKeep(g: Game, id: string): number {
  const p = g.player;
  // The quests of the log, whatever their zone, hold what they ask (a quest of the log not in the dump's list, a hand-made one, counts too).
  const held = new Set<number>();
  let n = 0;
  for (const t of g.zone.log) {
    n += askOf(t.plan.def, t.plan.goals, id);
    held.add(t.plan.quest);
  }
  for (const u of usersOf(g).get(id) ?? []) {
    if (held.has(u.entry)) continue;
    // A quest given up holds what was collected only once it can be taken again (a level gained: questBack): until then its items are
    // ordinary ones, sold at the inn like any (Classic drops an abandoned quest's items), or the bag of a hero stuck at a level fills with them.
    const taken = p.questsGiven.includes(u.entry) ? questBack(g, u.entry) : p.questsLater.includes(u.entry) || String(u.entry) in p.questGot;
    if (taken) n += u.n;
  }
  return n;
}

/**
 * An item the hero still has a use for: one of the copies its quests still ask (questKeep), the bag's first ones in its order
 * (an item not in the bag yet comes after all of them). Such a copy is never junk (player.ts isJunk), whether it is a class-12 quest
 * item or an ordinary one the dump's quest asks for (a Goretusk Liver). A copy past that count is an ordinary item with the genre's
 * rules, as in Classic: the inn buys it, a full bag throws it away (#164: three Razormane weapons kept 40 at a time filled a bag for
 * good). A stack that straddles the count is kept whole: the inn doesn't split it (rare: a quest row stops dropping at the count).
 * Selling from the bag's end (innSale) never changes how the copies before are judged.
 */
export function keptForQuest(g: Game, it: Item): boolean {
  if (!it.id) return false;
  const keep = questKeep(g, it.id);
  if (keep <= 0) return false;
  const bag = g.player.bag;
  const at = bag.indexOf(it);
  let before = 0;
  for (let i = 0; i < (at < 0 ? bag.length : at); i++) if (bag[i].id === it.id) before += countOf(bag[i]);
  return before < keep;
}
