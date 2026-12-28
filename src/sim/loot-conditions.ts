import { tr } from '../i18n/index.ts';
import type { Content, LootCond } from '../content/types.ts';
import type { Game } from './game.ts';
import { raceById } from './hero.ts';
import type { Looter, Wants } from './loot-table.ts';
import { msg } from './text.ts';
import type { Item, Player } from './types.ts';

/*
 * The loot conditions and Unique, as the hero meets them (#168, docs/sim/zone-loot.md « Conditions and Unique »). The world's `conditions` are trees of
 * leaves (loot-table.ts rolls a row's `cond` through a Looter); this file reads the leaves against the hero:
 * - `side`: the hero's faction (their race's);
 * - `skill`: the hero's gathering or crafting skill (Player.professions, Player.crafts) at least `min`;
 * - `holds`: at least `count` of the item in the bag or worn (the sim has no bank), the bags worn included;
 * - `wears`: the item is worn in a slot of the doll (Player.equipment), the bag doesn't count (the Argent Dawn Commission's aura, #34);
 * - `quest`: rewarded (Player.questsDone), taken (the quest in hand, or a progress in Player.questGot: what was taken and neither turned in
 *   nor given up) or neither;
 * - `zone`: the zone the hero quests in, or in a dungeon or a raid the one it is.
 * The partners model no quests, professions or inventory, so the conditions are the hero's in a group too (the owner, 16 Nov 2026).
 * The guild's own dungeon runs (guild.ts ownLoot) have no hero to ask: `sideLooter` meets the side leaves with the guild's faction and no other.
 */

/** A leaf of a condition tree (everything but the all, any and not nodes). */
export type CondLeaf = Exclude<LootCond, { all: LootCond[] } | { any: LootCond[] } | { not: LootCond }>;

/** Whether a condition tree holds, its leaves answered by `leaf`. */
export function evalCond(c: LootCond, leaf: (l: CondLeaf) => boolean): boolean {
  if ('all' in c) return c.all.every((x) => evalCond(x, leaf));
  if ('any' in c) return c.any.some((x) => evalCond(x, leaf));
  if ('not' in c) return !evalCond(c.not, leaf);
  return leaf(c);
}

/** Every item the player carries or wears: the bag, the equipment and the bags worn (an item is never in two places). */
export function carriedItems(p: Pick<Player, 'bag' | 'equipment' | 'bags'>): Item[] {
  return [...p.bag, ...(Object.values(p.equipment).filter(Boolean) as Item[]), ...p.bags.filter((b): b is Item => !!b)];
}

/** How many of a world item (by template id) the player carries or wears, all its stacks together. */
export const heldCount = (p: Pick<Player, 'bag' | 'equipment' | 'bags'>, id: string): number =>
  carriedItems(p).reduce((n, it) => n + (it.id === id ? (it.count ?? 1) : 0), 0);

/** Whether the hero already holds all they can of a Unique world item (bag and worn, its `unique` count): a copy more is refused (#181). False for an item with no count. */
export const atUniqueLimit = (g: Game, id: string, adding = 1): boolean => {
  const limit = g.content.items[id]?.unique;
  return limit !== undefined && heldCount(g.player, id) + adding > limit;
};

/** The refusal of a Unique copy more, the client's words (« You can't carry any more of those items »). */
export const UNIQUE_WHY = tr('Tu ne peux pas porter plus d’exemplaires de cet objet.');

/** The hero's side: their race's faction. */
export const heroSide = (g: Game): 'alliance' | 'horde' => (raceById(g.content, g.player.race)?.faction === 'horde' ? 'horde' : 'alliance');

/** The quest's entry number of a `quest:<entry>` id. */
const entryOf = (id: string): number => Number(id.slice(6));

/** The hero is on the quest: it is the one in hand, or one taken and not over (Player.questGot). */
const questTaken = (g: Game, entry: number): boolean => g.zone.task?.plan.quest === entry || String(entry) in g.player.questGot;

/** The place the hero's loot is rolled in: the dungeon's or the raid's id in a run, else the zone they quest in. */
export const heroPlace = (g: Game): string => (g.mode === 'dungeon' && g.run ? g.run.dungeon.id : g.player.zone);

/** One leaf against the hero. */
function heroLeaf(g: Game, l: CondLeaf): boolean {
  const p = g.player;
  if ('side' in l) return l.side === heroSide(g);
  if ('skill' in l) return ((p.professions as Record<string, { skill: number } | undefined>)[l.skill]?.skill ?? (p.crafts as Record<string, { skill: number } | undefined>)[l.skill]?.skill ?? 0) >= l.min;
  if ('holds' in l) return heldCount(p, l.holds) >= l.count;
  if ('wears' in l) return Object.values(p.equipment).some((it) => it?.id === l.wears);
  if ('quest' in l) {
    const entry = entryOf(l.quest);
    const done = p.questsDone.includes(entry);
    if (l.state === 'rewarded') return done;
    const taken = questTaken(g, entry);
    return l.state === 'taken' ? taken : !taken && !done;
  }
  return l.zone === heroPlace(g);
}

/** Whether the hero meets a condition of the world (a key of `conditions`). A key the world doesn't have (a world imported before them) is never met. */
export function meets(g: Game, cond: string): boolean {
  const c = g.content.conditions?.[cond];
  return !!c && evalCond(c, (l) => heroLeaf(g, l));
}

/**
 * What a fight or a roll has already dropped for the hero and not put in the bag yet (`rolled`: the quest items and the Unique ones, by
 * template id), and the items whose « Tu ne peux pas porter plus de … » line is said (`said`): one per item and round.
 */
export interface LootRound {
  rolled: Map<string, number>;
  said: Set<string>;
}

export const lootRound = (): LootRound => ({ rolled: new Map(), said: new Set() });

/** A drop the round remembers: what the next roll of the same fight counts as held. */
export function noteDrop(round: LootRound, id: string, count: number): void {
  round.rolled.set(id, (round.rolled.get(id) ?? 0) + count);
}

/**
 * The hero as a looter: the conditions they meet, what they hold (bag, worn, and what the round already dropped) for Unique, and one dim
 * line a round and item when a copy is cut. `wants` is the quest rows' rule (zone.ts passes sim/quest-items.ts wantsQuestItem; a dungeon's
 * and a craft's rolls pass none: their quest rows drop nothing, as before).
 */
export function heroLooter(g: Game, round: LootRound = lootRound(), wants?: Wants): Looter {
  return {
    ...(wants ? { wants } : {}),
    meets: (cond) => meets(g, cond),
    holds: (id) => heldCount(g.player, id) + (round.rolled.get(id) ?? 0),
    onFull: (id) => {
      const it = g.content.items[id];
      if (!it || round.said.has(id)) return;
      round.said.add(id);
      g.say(msg`Tu ne peux pas porter plus de ${it}.`, 'dim', 'loot');
    },
  };
}

/**
 * A looter that knows only a side (the guild's own dungeon runs: members of a faction, no quests or skills modelled): the `side` leaves
 * answer with it, every other leaf (`wears` included) is false (a `not` of one is true). It counts no Unique item and says nothing.
 */
export function sideLooter(content: Content, side: 'alliance' | 'horde'): Looter {
  return {
    meets: (cond) => {
      const c = content.conditions?.[cond];
      return !!c && evalCond(c, (l) => 'side' in l && l.side === side);
    },
  };
}

const wanted = new WeakMap<Content, { held: ReadonlySet<string>; worn: ReadonlySet<string> }>();

/** The items the world's conditions ask for, positive leaves only (not under a `not`): `held` has the `holds` and the `wears` items, `worn` the `wears` ones. Once per content. */
function asked(content: Content): { held: ReadonlySet<string>; worn: ReadonlySet<string> } {
  let out = wanted.get(content);
  if (out) return out;
  const held = new Set<string>();
  const worn = new Set<string>();
  const walk = (c: LootCond, positive: boolean): void => {
    if ('all' in c) c.all.forEach((x) => walk(x, positive));
    else if ('any' in c) c.any.forEach((x) => walk(x, positive));
    else if ('not' in c) walk(c.not, !positive);
    else if (positive && 'holds' in c) held.add(c.holds);
    else if (positive && 'wears' in c) {
      held.add(c.wears);
      worn.add(c.wears);
    }
  };
  for (const c of Object.values(content.conditions ?? {})) walk(c, true);
  wanted.set(content, (out = { held, worn }));
  return out;
}

/**
 * The items a condition of the world asks the hero to hold or wear (a `holds` or `wears` leaf that isn't under a `not`: the Argent Dawn
 * Commission): they are never junk, never sold (player.ts isJunk), since losing one closes the drops that ask for it. A leaf under a `not`
 * (« has none of the quest's item ») asks the opposite and keeps nothing. Once per content.
 */
export const heldByConditions = (content: Content): ReadonlySet<string> => asked(content).held;

/** The items a condition of the world asks the hero to wear (a positive `wears` leaf). Once per content. */
export const wornByConditions = (content: Content): ReadonlySet<string> => asked(content).worn;
