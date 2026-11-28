import { describe, expect, it } from 'vitest';
import { CONTENT, dj } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { dungeonById } from '../../src/content/index.ts';
import type { PackDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { createRun, packCount, pullMax, startFight } from '../../src/sim/run.ts';
import { statOf } from '../../src/sim/stats.ts';

/*
 * A pack of the game's real pulls (`PackDef.whole`, issue #231) is pulled all at once, never cut by the fight estimate
 * (the owner, 2026-11-24: « real packs pulled whole »); any other pack, `pull.max` of its monsters at a time, which the cost
 * cut (`pull.cost`) still lowers.
 */

const MIN = 60_000;

function runWith(n: number, whole: boolean) {
  const save = { ...defaultSave(CONTENT), level: 18, zone: 'zone:40', cls: 'Paladin' as const, role: 'dps' as const, equipment: dollOf(CONTENT, 'Paladin', 18, 'green', 'dps') };
  const g = new Game({ content: CONTENT, seed: 5, save });
  const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
  for (const m of mates) {
    m.traits = [];
    m.level = 18;
  }
  g.run = createRun(g, dungeonById(CONTENT, dj('dungeon:36').id), 778, mates, false);
  g.run.incidents = [];
  g.mode = 'dungeon';
  const node = g.run.map.route.find((x) => x.t === 'pack')!;
  const pack = node.def as PackDef;
  // The route's packs are all `whole` now: the other kind of pack is built by taking the mark off.
  const { whole: _whole, ...partial } = pack;
  node.def = { ...partial, mobs: [{ ...pack.mobs[0], n }], ...(whole ? { whole: true as const } : {}) };
  return { g, r: g.run, node };
}

describe('a pack pulled whole', () => {
  it('takes all that is left of it, where another pack takes pull.max', () => {
    expect(pullMax(runWith(5, true).node)).toBe(5);
    expect(pullMax(runWith(5, false).node)).toBe(CONFIG.dungeon.pull.max);
    expect(pullMax(runWith(1, true).node)).toBe(1);
  });

  it('pulls the pack at once, never cut by the cost estimate, and the node is cleared with every monster killed', () => {
    // Twelve at once is more than the estimate lets a group hold: a real pack comes whole all the same.
    const big = runWith(12, true);
    startFight(big.g, big.node);
    expect(big.r.fight!.pulled).toBe(12);
    const w = runWith(5, true);
    startFight(w.g, w.node);
    expect(w.r.fight!.pulled).toBe(5);
    const n = runWith(12, false);
    startFight(n.g, n.node);
    expect(n.r.fight!.pulled).toBeLessThanOrEqual(CONFIG.dungeon.pull.max);
    for (let t = 0; t < 40 * MIN && !w.node.cleared && !w.r.gaveUp; t += CONFIG.tickMs) {
      w.g.step();
      if (w.g.loot) w.g.dispatch({ type: 'lootAll' });
      for (const roll of w.g.rolls) if (!roll.choices.Toi) w.g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
    }
    expect(w.node.cleared).toBe(true);
    expect(packCount(w.node)).toBe(0);
    expect(statOf(w.g, 'kills')).toBe(5);
  });
});
