import { tr } from '../i18n/index.ts';
import { bossShare } from './draws.ts';
import type { Content, DungeonDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { expectedDrops } from './loot-table.ts';
import { msg } from './text.ts';
import type { Item } from './types.ts';

/*
 * The wishlist (« Liste de souhaits », the endgame's first pillar): the hero marks items, the finder stars the dungeons
 * that drop them with the chance per run, the random queue may prefer those (settings.wishFirst), the roll policies Need
 * them, and one leaves the list when the hero gets it. The chances are exact expectations from the loot tables
 * (expectedDrops), memoized per content and dungeon: no randomness, no sim stream.
 */

/**
 * The chance a run meets each of the dungeon's patrols (by index in `patrols`): the run's one incident slot (CONFIG.dungeon.incidentPerRun)
 * lands on a fight of the route that has a kind to play (a boss always has one, the disconnection; a pack only with a patrol near it), uniformly,
 * takes the patrol kind among that fight's kinds (the patrol, plus the disconnection on a boss), and draws the patroller among those near
 * the fight, as planIncidents does. The group's traits (leeroy x3, AFK, gear), which add kinds on a pack and a boss, are not known here and
 * left out: the odds are slightly over-counted when the group has them.
 * Only a patrol with a non-empty `near` can be met; the extra slots of a bad rank or a raid are not counted.
 */
function patrolOdds(dj: DungeonDef): number[] {
  const patrols = dj.patrols ?? [];
  const reach = CONFIG.dungeon.incidents.patrol.reach;
  const fights = dj.layout.route.filter((n) => (n.t === 'pack' || n.t === 'boss') && n.ref != null);
  const near = (n: (typeof fights)[number]) => patrols.flatMap((p, k) => (p.near.some((x) => x.t === n.t && x.ref === n.ref && x.yd <= reach) ? [k] : []));
  const nears = fights.map(near);
  const open = fights.filter((n, j) => n.t === 'boss' || nears[j].length > 0).length;
  const odds = patrols.map(() => 0);
  if (!open) return odds;
  fights.forEach((n, j) => {
    const ks = nears[j];
    if (!ks.length) return;
    const kinds = n.t === 'boss' ? 2 : 1; // the patrol, plus a boss's disconnection
    for (const k of ks) odds[k] += (CONFIG.dungeon.incidentPerRun / open / kinds) / ks.length;
  });
  return odds;
}

/**
 * The tables a run of the dungeon rolls, and how many times: on its stored map, each pack's kinds n times (one roll
 * per monster), each boss's once (the route meets each once), and each patrol's kinds n times weighted by the chance
 * the run meets it (at most one joins a fight, each once per run).
 */
export function runTables(dj: DungeonDef): Array<{ loot: string; rolls: number }> {
  const odds = patrolOdds(dj);
  return [
    ...dj.packs.flatMap((p) => p.mobs.map((m) => ({ loot: m.loot, rolls: m.n }))),
    ...dj.bosses.map((b, i) => ({ loot: b.loot, rolls: bossShare(dj, i) })),
    ...(dj.patrols ?? []).flatMap((p, k) => (odds[k] > 0 ? p.mobs.map((m) => ({ loot: m.loot, rolls: m.n * odds[k] })) : [])),
  ];
}

const memo = new WeakMap<Content, WeakMap<DungeonDef, Map<string, number>>>();

/** What one run of the dungeon drops on average, item by item: the sum over its route of each table's expected drops × its rolls. */
export function runDrops(content: Content, dj: DungeonDef): Map<string, number> {
  let byDj = memo.get(content);
  if (!byDj) memo.set(content, (byDj = new WeakMap()));
  const known = byDj.get(dj);
  if (known) return known;
  const out = new Map<string, number>();
  // Each drop counts once, whatever its stack: what the hero wishes for is the item.
  for (const t of runTables(dj)) for (const [id, n] of expectedDrops(content, t.loot, () => true)) out.set(id, (out.get(id) ?? 0) + n * t.rolls);
  byDj.set(dj, out);
  return out;
}

/** The chance per run (the expected drops) of an item in a dungeon. */
export const runChance = (content: Content, dj: DungeonDef, id: string): number => runDrops(content, dj).get(id) ?? 0;

const index = new WeakMap<Content, Map<string, Array<{ dungeon: DungeonDef; chance: number }>>>();

/** Every dungeon that drops the item, with its chance per run, the likeliest first (empty: it drops in none). */
export function dropsOf(content: Content, id: string): Array<{ dungeon: DungeonDef; chance: number }> {
  let all = index.get(content);
  if (!all) {
    all = new Map();
    for (const d of content.dungeons) {
      for (const [it, chance] of runDrops(content, d)) {
        const list = all.get(it) ?? [];
        list.push({ dungeon: d, chance });
        all.set(it, list);
      }
    }
    for (const list of all.values()) list.sort((a, b) => b.chance - a.chance);
    index.set(content, all);
  }
  return all.get(id) ?? [];
}

/** The item is on the hero's wishlist. */
export const isWished = (g: Game, it: Pick<Item, 'id'>): boolean => !!it.id && g.player.wishlist.includes(it.id);

/** The wished items a dungeon drops, with their chance per run, the likeliest first. */
export function wishedIn(g: Game, dj: DungeonDef): Array<{ id: string; chance: number }> {
  return g.player.wishlist
    .map((id) => ({ id, chance: runChance(g.content, dj, id) }))
    .filter((x) => x.chance > 0)
    .sort((a, b) => b.chance - a.chance);
}

/** The template of an item of the world, as an item the chat can link. */
const itemOf = (g: Game, id: string): Item | null => {
  const t = g.content.items[id];
  return t ? { ...t, id } : null;
};

const touched = (g: Game) => g.touch('save', 'inventory', 'queue', 'pops');

/** « ★ Souhaiter »: puts an item of the world on the list (at most CONFIG.wishlist.max). False when it can't. */
export function wish(g: Game, id: string): boolean {
  const p = g.player;
  const it = itemOf(g, id);
  if (!it || p.wishlist.includes(id)) return false;
  if (p.wishlist.length >= CONFIG.wishlist.max) {
    g.say(tr`Ta liste de souhaits est pleine (${CONFIG.wishlist.max} objets) : retires-en un d’abord.`, 'red');
    return false;
  }
  p.wishlist.push(id);
  g.say(msg`Ta liste de souhaits : ${it} ajouté.`, 'dim', 'loot');
  touched(g);
  return true;
}

/** « Retirer de la liste ». */
export function unwish(g: Game, id: string): boolean {
  const p = g.player;
  const k = p.wishlist.indexOf(id);
  if (k < 0) return false;
  p.wishlist.splice(k, 1);
  touched(g);
  return true;
}

/** « Préférer ma liste de souhaits » (the random queue). */
export function setWishFirst(g: Game, on: boolean): void {
  g.settings.wishFirst = on;
  g.touch('save', 'queue');
}

/** The hero got an item (won, picked up, given): a wished one leaves the list, in a gold line. */
export function gotItem(g: Game, it: Item): void {
  const p = g.player;
  const k = it.id ? p.wishlist.indexOf(it.id) : -1;
  if (k < 0) return;
  p.wishlist.splice(k, 1);
  g.say(msg`Ta liste de souhaits : ${it} obtenu !`, 'gold', 'loot', 'wish');
  touched(g);
}
