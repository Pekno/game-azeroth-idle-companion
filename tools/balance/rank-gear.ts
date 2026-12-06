/*
 * The hero in PvP rank gear, for the balance report's level-60 hero (`--rank <0..14>`, the `set` and `raid` blocks): the hero's honor is set so that his
 * rank is `rank`, then every piece the quartermaster sells at that rank or below goes on, free of charge, when it is an upgrade by the game's own rule
 * (player.ts `isUp`, which asks the rank: honor.ts `rankAllows`). Tooling only: the game's hero buys them one by one (`buyRank`).
 */
import { CONFIG } from '../../src/sim/config.ts';
import type { Game } from '../../src/sim/game.ts';
import { heroRank } from '../../src/sim/honor.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { equip, isUp } from '../../src/sim/player.ts';
import { rankShop } from '../../src/sim/quartermaster.ts';
import type { SlotKey } from '../../src/sim/types.ts';

/** A piece put on: its id and the slot it went to. */
export interface WornRankPiece {
  id: string;
  name: string;
  rank: number;
  slot: SlotKey;
}

/** The rank points that make `rank` (1 to 14) the hero's rank: the lowest of that rank. */
const rpOf = (rank: number): number => CONFIG.honor.ranks[rank - 1]!.min;

/**
 * Sets the hero's rank points to rank `rank` and wears the rank shop's pieces of that rank or below that are an upgrade, the dearest and highest first, a few
 * passes (a piece's worth depends on what is already on). Rank 0 (or less) does nothing at all. Returns what went on, with the slot.
 */
export function wearRankGear(g: Game, rank: number): WornRankPiece[] {
  const r = Math.min(CONFIG.honor.ranks.length, Math.floor(rank));
  if (!(r > 0)) return [];
  g.player.honor.rp = rpOf(r);
  if (heroRank(g.player) !== r) throw new Error(`rank gear: the hero is rank ${heroRank(g.player)}, not ${r}`);
  const rows = rankShop(g)
    .filter((row) => row.rank <= r)
    .sort((a, b) => b.rank - a.rank || b.price - a.price || (a.item.id! < b.item.id! ? -1 : 1));
  const worn = new Map<string, WornRankPiece>();
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const row of rows) {
      const it = instantiate(g.content, row.good.item);
      if (!it || !isUp(g, it)) continue;
      if (!equip(g, it, true)) continue;
      const slot = (Object.keys(g.player.equipment) as SlotKey[]).find((k) => g.player.equipment[k] === it);
      if (!slot) continue;
      worn.set(row.good.item, { id: row.good.item, name: it.name, rank: row.rank, slot });
      changed = true;
    }
    if (!changed) break;
  }
  // (A piece worn then pushed out by a better one is not worn any more.)
  const out: WornRankPiece[] = [];
  for (const [slot, it] of Object.entries(g.player.equipment) as Array<[SlotKey, { id?: string } | undefined]>) {
    const w = it?.id ? worn.get(it.id) : undefined;
    if (w) out.push({ ...w, slot });
  }
  return out;
}
