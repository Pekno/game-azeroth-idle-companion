import { describe, expect, it } from 'vitest';
import { CONTENT, dj } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { dungeonById } from '../../src/content/index.ts';
import type { PackDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { createRun, packCount, startFight, type Run } from '../../src/sim/run.ts';
import { statOf } from '../../src/sim/stats.ts';

/*
 * A dungeon node is cleared pull after pull (issue #44): the run fights, and loots, the monsters it counts. Between two pulls the
 * group takes a break, the hero eating from their bag; a hero with nothing to eat loses reputation, once a run (issue #29).
 */

const D = CONFIG.dungeon;
const MIN = 60_000;

/** A level-18 paladin in a Deadmines run with four clean strangers; the first pack of the route holds `n` monsters of one kind. */
function runWith(n: number, over: Partial<Game['player']> = {}): { g: Game; r: Run; node: Run['map']['route'][number] } {
  const save = { ...defaultSave(CONTENT), level: 18, zone: 'zone:40', cls: 'Paladin' as const, role: 'dps' as const, equipment: dollOf(CONTENT, 'Paladin', 18, 'green', 'dps'), ...over };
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
  return { g, r, node };
}

/** Plays until the node is cleared (loot windows taken, rolls passed). */
function clear(g: Game, r: Run, node: Run['map']['route'][number]): number {
  let pulls = 0;
  let last: unknown = null;
  for (let t = 0; t < 40 * MIN && !node.cleared && !r.gaveUp; t += CONFIG.tickMs) {
    g.step();
    if (r.fight && r.fight !== last && r.mode === 'fight') {
      last = r.fight;
      pulls++;
    }
    if (g.loot) g.dispatch({ type: 'lootAll' });
    for (const roll of g.rolls) if (!roll.choices.Toi) g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
  }
  return pulls;
}

describe('a dungeon node cleared pull after pull', () => {
  it('fights every monster it counts: the kills are the node’s, in more than one pull', () => {
    const { g, r, node } = runWith(8);
    startFight(g, node);
    const pulls = clear(g, r, node);
    expect(node.cleared).toBe(true);
    expect(packCount(node)).toBe(0);
    expect(pulls).toBeGreaterThanOrEqual(Math.ceil(8 / D.pull.max));
    expect(statOf(g, 'kills')).toBe(8);
  });
});

describe('the break between two pulls', () => {
  it('has the hero eat from their bag, and spares the reputation of one who has food', () => {
    const { g, r, node } = runWith(8, { supplies: { food: 20, drink: 20, potion: 0, mana: 0 } });
    const rep = g.player.rep;
    startFight(g, node);
    clear(g, r, node);
    // (The paladin's bag: food for the life, drink for the mana. Since the strangers hold their builds the healer keeps the hero whole, and
    // it is the mana the break gives back.)
    expect(g.player.supplies.food + g.player.supplies.drink).toBeLessThan(40);
    expect(r.unprepared).toBe(false);
    expect(g.player.rep).toBe(rep);
  });

  it('costs a hero with nothing to eat reputation, once a run', () => {
    const { g, r, node } = runWith(12, { supplies: { food: 0, drink: 0, potion: 0, mana: 0 } });
    const rep = g.player.rep;
    startFight(g, node);
    clear(g, r, node);
    expect(r.unprepared).toBe(true);
    // (The reputation drifts back toward its rest at a few points an hour: a fraction here.)
    expect(g.player.rep).toBeCloseTo(rep + D.unprepared.rep, 0);
  });
});
