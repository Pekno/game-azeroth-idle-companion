import { tr } from '../i18n/index.ts';
import type { LootPileSave, LootRowSave } from '../save/schema.ts';
import { CONFIG } from './config.ts';
import { checkAch } from './achievements.ts';
import { stat } from './stats.ts';
import type { Game } from './game.ts';
import { ME, addBag, addLoot, bagPut, isJunk, worldItem } from './player.ts';
import { listSegs, money } from './text.ts';
import { LOOT_POLICIES, type Item, type LootPolicy } from './types.ts';

/*
 * The loot window (« Butin », the owner 2026-10-24: WoW's looting moment). After a fight won or a road chest (and the
 * hero's pick-ups of a dungeon's pack or boss), the coins and the hero's drops wait on the corpse for at most
 * CONFIG.loot.window.ms of game time: the player takes a row by clicking it, or everything with « Tout ramasser »; when
 * the time is up, the player's rule (settings.lootPolicy) takes what is left, or leaves it. The zone stands still
 * meanwhile (zone.ts phase `loot`), and a dungeon's `loot` mode waits for it (run.ts).
 */

export type { LootPolicy } from './types.ts';

/** A row of the window: the coins, or an item and how many (`won`: the hero's share of usable gear; `full`: the bag couldn't take it). */
export type LootRow = { kind: 'coins'; copper: number } | { kind: 'item'; it: Item; count: number; won?: boolean; full?: boolean };

/** Where a pile lies: a monster's body, a road chest, a dungeon's pack or boss, a resource node, a skinned corpse. */
export type LootSrc = 'kill' | 'chest' | 'run' | 'node' | 'skin';

/** The loot window's pile: its name (the monster's, « Coffre »), its rows, and how long it has been open (game ms) out of `dur`. */
export interface LootPile {
  id: number;
  name: string;
  src: LootSrc;
  rows: LootRow[];
  t: number;
  dur: number;
  /** Opened at a corpse while a member lies dead (zone phase 'fallen'): it doesn't tick and can't be taken until the rez. */
  held?: boolean;
}

/** What a pile is opened with, besides its coins. */
export interface LootDrop {
  it: Item;
  count: number;
  won?: boolean;
}

/**
 * Opens a pile (the coins' row first, as the genre lists it); a pile still open is settled first. False when there is
 * nothing to loot: nothing pauses.
 */
export function openLoot(g: Game, name: string, src: LootSrc, coins: number, items: readonly LootDrop[]): boolean {
  const rows: LootRow[] = [];
  if (coins > 0) rows.push({ kind: 'coins', copper: coins });
  for (const d of items) {
    if (d.won) {
      rows.push({ kind: 'item', it: d.it, count: 1, won: true });
      continue;
    }
    // The same item twice (two wolves' pelts, a pack's cloth) is one row; the bag splits the count over its stacks.
    const same = rows.find((r) => r.kind === 'item' && !r.won && r.it.id === d.it.id);
    if (same?.kind === 'item') same.count += d.count;
    else rows.push({ kind: 'item', it: d.it, count: d.count });
  }
  if (!rows.length) return false;
  if (g.loot) settleLoot(g);
  g.loot = { id: g.nextId(), name, src, rows, t: 0, dur: CONFIG.loot.window.ms };
  g.touch('loot', 'hud', 'save');
  return true;
}

/**
 * A row into the bag (or the purse), quietly: the caller says it. Returns how many stayed out for a full bag (0: all of
 * it taken). The hero's share of usable gear is theirs at once (auto-equip, the wishlist, the loot log's « Ramassé », a
 * run's items won); the rest goes onto its stacks.
 */
function take(g: Game, pile: LootPile, row: LootRow): number {
  if (row.kind === 'coins') {
    g.player.gold += row.copper;
    stat(g, 'goldLooted', row.copper);
    checkAch(g, 'gold');
    g.touch('hud', 'save');
    return 0;
  }
  if (row.won) {
    if (!addBag(g, row.it, true)) return 1;
    addLoot(g, row.it, ME, tr('Ramassé'));
    if (pile.src === 'run' && g.run) g.run.won.push(row.it);
    return 0;
  }
  return bagPut(g, row.it, row.count, true);
}

/** « Tu reçois X. » */
function sayWon(g: Game, row: Extract<LootRow, { kind: 'item' }>): void {
  g.say([tr('Tu reçois '), { item: row.it }, '.'], 'dim', 'loot');
}

/** What a row holds, for a line: its item and count, or its coins. */
const itemsOf = (rows: readonly LootRow[]) => rows.flatMap((r) => (r.kind === 'item' ? [{ it: r.it, n: r.count }] : []));
const coinsOf = (rows: readonly LootRow[]) => rows.reduce((s, r) => s + (r.kind === 'coins' ? r.copper : 0), 0);

/**
 * Takes `rows` in order and leaves `left` on the corpse, in as few lines as today's: each item won (« Tu reçois X. »), then
 * « Tu ramasses A, B et 3 pc. », what a full bag left (« Sac plein : tu laisses … »), and what the rule left.
 */
function gather(g: Game, pile: LootPile, rows: readonly LootRow[], left: readonly LootRow[]): void {
  const got: Array<{ it: Item; n: number }> = [];
  const full: Array<{ it: Item; n: number }> = [];
  let copper = 0;
  for (const row of rows) {
    const out = take(g, pile, row);
    if (row.kind === 'coins') {
      copper += row.copper;
      continue;
    }
    if (row.won) {
      if (out) full.push({ it: row.it, n: 1 });
      else sayWon(g, row);
      continue;
    }
    if (row.count - out > 0) got.push({ it: row.it, n: row.count - out });
    if (out) full.push({ it: row.it, n: out });
  }
  if (got.length || copper) g.say([tr('Tu ramasses '), ...listSegs(got, copper), '.'], 'faint', 'loot');
  if (full.length) g.say([tr('Sac plein : tu laisses '), ...listSegs(full, 0), '.'], 'orange', 'loot');
  if (left.length) g.say([tr('Tu laisses '), ...listSegs(itemsOf(left), coinsOf(left)), '.'], 'faint', 'loot');
}

/** The pile is done with: the zone walks on, the run moves on. */
function closeLoot(g: Game): void {
  g.loot = null;
  g.touch('loot', 'hud', 'inventory', 'save');
}

/**
 * A click on a row (the `loot` command): the coins into the purse, an item into the bag (« Tu ramasses X ×2. »,
 * « Tu reçois X. »). What a full bag can't take stays on the corpse, marked « Sac plein ». The last row taken closes the
 * pile.
 */
export function lootRow(g: Game, i: number): boolean {
  const pile = g.loot;
  const row = pile?.rows[i];
  if (!pile || !row || pile.held) return false;
  const out = take(g, pile, row);
  if (row.kind === 'coins') g.say([tr('Tu ramasses '), money(row.copper), '.'], 'faint', 'loot');
  else if (row.won && !out) sayWon(g, row);
  else if (!row.won && row.count - out > 0) g.say([tr('Tu ramasses '), ...listSegs([{ it: row.it, n: row.count - out }], 0), '.'], 'faint', 'loot');
  if (out && row.kind === 'item') {
    if (out === row.count) g.say(tr('Ton sac est plein.'), 'red', 'loot');
    row.count = out;
    row.full = true;
  } else pile.rows.splice(i, 1);
  g.touch('loot', 'inventory', 'hud', 'save');
  if (!pile.rows.length) closeLoot(g);
  return true;
}

/** « Tout ramasser » (the `lootAll` command): every row in order, one line, and the pile closes. */
export function lootAll(g: Game): boolean {
  const pile = g.loot;
  if (!pile || pile.held) return false;
  gather(g, pile, pile.rows, []);
  closeLoot(g);
  return true;
}

/**
 * The time is up, or the group must leave (a dungeon, a run's end): the player's rule takes what is left. « Tout
 * ramasser » takes everything, « Seulement l'utile » the coins and what isn't junk (player.ts isJunk: upgrades, items for
 * a later level, a piece of the Dungeon Set; a node's or a skinned corpse's pile whole: the materials are what the hero came for), « Je décide » nothing; what is left stays on the corpse.
 */
export function settleLoot(g: Game): void {
  const pile = g.loot;
  if (!pile) return;
  const rule = g.settings.lootPolicy;
  const keep = rule === 'all' ? pile.rows : rule === 'keep' ? pile.rows.filter((r) => r.kind === 'coins' || pile.src === 'node' || pile.src === 'skin' || !isJunk(g, r.it)) : [];
  gather(g, pile, keep, pile.rows.filter((r) => !keep.includes(r)));
  closeLoot(g);
}

/** Each tick (Game.step): the window's time runs, and the rule settles it once it is up. */
export function lootStep(g: Game, dt: number): void {
  const pile = g.loot;
  if (!pile || pile.held) return;
  pile.t += dt;
  if (pile.t >= pile.dur) settleLoot(g);
}

/** « Ramassage » (the `setLootPolicy` command), in the Butin window: saved with the other options. */
export function setLootPolicy(g: Game, policy: LootPolicy): void {
  g.settings.lootPolicy = LOOT_POLICIES.includes(policy) ? policy : 'all';
  g.touch('save', 'lootLog');
}

/* ---------- the save (sim/resume.ts): a pile open on the road ---------- */

/** A pile as the save keeps it (not a dungeon's: the run isn't saved). A full row is tried again on load. */
export function lootSave(pile: LootPile): LootPileSave {
  const rows = pile.rows.map((r): LootRowSave => {
    if (r.kind === 'coins') return { kind: 'coins', copper: r.copper };
    const s: LootRowSave = { kind: 'item', it: r.it, count: r.count };
    if (r.won) s.won = true;
    return s;
  });
  return { name: pile.name, src: pile.src === 'chest' || pile.src === 'node' || pile.src === 'skin' ? pile.src : 'kill', rows };
}

/** A saved pile open again, `t` game ms into its window; null without a row. Its items lose the ids the world doesn't know (player.ts worldItem). */
export function lootFromSave(g: Game, s: LootPileSave, t: number): LootPile | null {
  const rows = s.rows.map((r): LootRow => (r.kind === 'coins' ? { kind: 'coins', copper: r.copper } : { kind: 'item', it: worldItem(g.content, r.it), count: r.count, ...(r.won ? { won: true } : {}) }));
  if (!rows.length) return null;
  const dur = CONFIG.loot.window.ms;
  return { id: g.nextId(), name: s.name, src: s.src, rows, t: Math.min(Math.max(0, t), dur), dur };
}
