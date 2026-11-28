import { describe, expect, it } from 'vitest';
import { CONTENT, dj } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { dungeonById } from '../../src/content/index.ts';
import type { PackDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { createRun, startFight, type Run } from '../../src/sim/run.ts';

/*
 * A dungeon's XP pays the creatures the group fought (the pull: CONFIG.dungeon.pull.max of a pack's creatures), not the whole spawn of the
 * node it stands for (v121). Loot, skins and reputation still count the node.
 */

const D = CONFIG.dungeon;

/** A level-18 paladin in a Deadmines run with four clean strangers; the first pack of the route holds `n` of one kind. */
function runWith(n: number): { g: Game; r: Run; fight: () => void } {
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
  const r = g.run;
  const node = r.map.route.find((x) => x.t === 'pack')!;
  const pack = node.def as PackDef;
  // Not `whole`: these tests are about the partial pull (`pull.max` at a time), which the authored packs (issue #231) no longer take.
  const { whole: _whole, ...partial } = pack;
  node.def = { ...partial, mobs: [{ ...pack.mobs[0], n }] };
  return { g, r, fight: () => startFight(g, node) };
}

/** The XP the run paid for its one pack fight. */
function xpOf(n: number): { xp: number; counts: number[]; spawn: number } {
  const { g, r, fight } = runWith(n);
  fight();
  const counts = [...r.fight!.counts!];
  for (let t = 0; t < 10 * 60_000 && r.fight && r.xp === 0; t += CONFIG.tickMs) g.step();
  return { xp: r.xp, counts, spawn: n };
}

describe('the XP of a dungeon pack', () => {
  it('pays the creatures pulled, a creature as much as any other of its kind: a pack of 6 pulls at most the pull', () => {
    expect(D.pull.max).toBe(3);
    const six = xpOf(6);
    const pulled = six.counts[0];
    expect(pulled).toBeGreaterThan(0);
    expect(pulled).toBeLessThanOrEqual(D.pull.max);
    expect(pulled).toBeLessThan(six.spawn);
    // One creature's XP, from a pack of one: the six pay the pulled ones only, not six.
    const one = xpOf(1);
    expect(one.counts).toEqual([1]);
    expect(one.xp).toBeGreaterThan(0);
    expect(Math.abs(six.xp - pulled * one.xp)).toBeLessThanOrEqual(pulled);
    expect(six.xp).toBeLessThan(six.spawn * one.xp - one.xp);
  });

  it('a pack smaller than the pull pays all its creatures', () => {
    const two = xpOf(2);
    const one = xpOf(1);
    // (A pull the estimate keeps whole: two of them.)
    if (two.counts[0] === 2) expect(Math.abs(two.xp - 2 * one.xp)).toBeLessThanOrEqual(2);
    else expect(two.counts).toEqual([1]);
  });
});
