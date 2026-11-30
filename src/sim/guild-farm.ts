import { bossShare } from './draws.ts';
import type { Content, DungeonDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { bestSlot, isCosmetic, isUpgrade, type Dressed } from './items.ts';
import { expectedDrops } from './loot-table.ts';
import { dressed, memberGear } from './mate-gear.ts';
import type { Game } from './game.ts';
import type { Rng } from './rng.ts';
import type { GuildMember, Item } from './types.ts';

/*
 * The guild's farming runs at the level cap (the owner, 2026-11-13 and 2026-11-30; issue #4): pure helpers, no stream of their
 * own (the randomness is the Rng passed in). A group picks the 5-player dungeon whose bosses' tables hold the most upgrades for
 * it (farmDungeon), and a drop goes by a Need roll among the members it upgrades (needWinner), Classic's rule. The epics are the
 * raid's (the game's choice, not Classic's): a purple is never farmed.
 */

/** A dungeon a member of that level would run: the hero's unlock rule and the random queue's top (CONFIG.queue). */
export const fitsOwn = (d: DungeonDef, level: number): boolean => level >= d.minLevel - CONFIG.queue.lockMargin && level <= d.maxLevel + CONFIG.queue.randomMaxMargin;

/** A piece an own run hands out: gear, not cosmetic, not purple (guild.ts ownLoot). */
export const farmable = (t: Item | undefined): t is Item => !!t?.slot && !isCosmetic(t) && t.quality !== 'purple';

const memo = new WeakMap<Content, WeakMap<DungeonDef, Map<string, number>>>();

/** What one own run's bosses drop on average (gear only, bosses only, as ownLoot rolls): item → expected count. Memoized per content and dungeon. */
export function farmDrops(content: Content, dj: DungeonDef): Map<string, number> {
  let byDj = memo.get(content);
  if (!byDj) memo.set(content, (byDj = new WeakMap()));
  const known = byDj.get(dj);
  if (known) return known;
  const out = new Map<string, number>();
  dj.bosses.forEach((boss, i) => {
    const share = bossShare(dj, i);
    for (const [id, n] of expectedDrops(content, boss.loot)) {
      if (farmable(content.items[id])) out.set(id, (out.get(id) ?? 0) + n * share);
    }
  });
  byDj.set(dj, out);
  return out;
}

/** What a group stands to gain from a run of the dungeon: for each member, the sum of chance × gain over the drops that upgrade them. */
export function farmGain(content: Content, group: readonly GuildMember[], dj: DungeonDef, persons: readonly Dressed[] = group.map((m) => dressed(content, m, memberGear(content, m)))): number {
  const drops = farmDrops(content, dj);
  let total = 0;
  for (const person of persons) {
    for (const [id, chance] of drops) {
      const it = { ...content.items[id], id } as Item;
      if (!isUpgrade(person, it, content)) continue;
      total += chance * (bestSlot(person, it, content)?.gain ?? 0);
    }
  }
  return total;
}

/** The 5-player dungeon of the leader's level with the most to gain for the group (ties by the Rng); null when there is nothing left to gain. */
export function farmDungeon(g: Game, r: Rng, group: readonly GuildMember[]): DungeonDef | null {
  const level = group[0]?.level ?? 0;
  const persons = group.map((m) => dressed(g.content, m, memberGear(g.content, m)));
  const cands = g.content.dungeons.filter((d) => (d.size ?? 5) <= 5 && fitsOwn(d, level));
  let best = 0;
  let top: DungeonDef[] = [];
  for (const d of cands) {
    const gain = farmGain(g.content, group, d, persons);
    if (gain > best) {
      best = gain;
      top = [d];
    } else if (gain === best && gain > 0) top.push(d);
  }
  return best > 0 ? r.pick(top) : null;
}

/** The member who wins a drop by Need: a uniform draw among those it upgrades (a 1-100 roll's odds); null when none needs it. */
export function needWinner(content: Content, group: readonly GuildMember[], it: Item, r: Rng): GuildMember | null {
  const needers = group.filter((m) => isUpgrade(dressed(content, m, memberGear(content, m)), it, content));
  return needers.length ? r.pick(needers) : null;
}
