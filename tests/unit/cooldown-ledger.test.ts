import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { createRun, startFight } from '../../src/sim/run.ts';
import { cooldownLeft } from '../../src/sim/battle-rez.ts';
import type { Mate } from '../../src/sim/types.ts';
import { dungeonById } from '../../src/content/index.ts';
import { CONTENT, dj } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';

/* Every spell's cooldown outlives the fight (sim/battle-rez.ts): by unit id, on the game's clock. */

function run(cls = 'Guerrier', role: 'tank' | 'dps' = 'tank') {
  const save = { ...defaultSave(CONTENT), level: 30, zone: 'zone:40', cls, role, equipment: dollOf(CONTENT, cls, 30, 'green', role) };
  const g = new Game({ content: CONTENT, seed: 1, save: save as never });
  const mates: Mate[] = [meMate(g, role), newMember(g, g.rng.queue, 'heal', true), newMember(g, g.rng.queue, 'dps', true), newMember(g, g.rng.queue, 'dps', true), newMember(g, g.rng.queue, 'dps', true)];
  for (const m of mates) {
    m.traits = [];
    m.level = 30;
  }
  g.run = createRun(g, dungeonById(CONTENT, dj('dungeon:36').id), 778, mates, false);
  g.run.incidents = [];
  g.mode = 'dungeon';
  return { g, mates };
}
function pull(g: Game) {
  const r = g.run!;
  const node = r.map.route.find((n) => n.t === 'boss')!;
  r.i = r.map.route.indexOf(node);
  startFight(g, node);
  for (const id of r.fight!.foeIds) {
    const foe = r.fight!.combat.units.get(id)!;
    foe.base.hpMax = foe.stats.hpMax = foe.hp = 1e7;
  }
  return r.fight!.combat;
}

describe('cooldowns carried from a fight to the next', () => {
  it('a spell and a category on cooldown at the end of a fight are still so at the next pull, and over after their time', () => {
    const { g, mates } = run();
    const first = pull(g);
    const ids = ['hero', `m:${mates[1].name}`, `m:${mates[2].name}`];
    const spell = Object.values(CONTENT.spells).find((s) => s.cooldownMs >= 120_000)!;
    for (const id of ids) {
      const u = first.units.get(id)!;
      u.cds.set(spell.id, 100_000);
      u.catCds.set(9999, 100_000);
    }
    const began = g.time;
    g.step();
    // The next pull comes 40 s of game time after the first: 60 s remain (the fight's own clock began with the pull).
    g.time = began + 40_000;
    const next = pull(g);
    for (const id of ids) {
      const u = next.units.get(id)!;
      expect(u.cds.get(spell.id)).toBe(100_000 - 40_000);
      expect(u.catCds.get(9999)).toBe(100_000 - 40_000);
    }
    // Past it, the third pull finds them ready.
    g.time = began + 101_000;
    const third = pull(g);
    for (const id of ids) expect(third.units.get(id)!.cds.get(spell.id)).toBeUndefined();
  });

  it('a break reads the same ledger: a cooldown left by a fight is not over for the hero’s utility', () => {
    const { g } = run();
    const f = pull(g);
    const spell = Object.values(CONTENT.spells).find((s) => s.cooldownMs >= 120_000)!;
    f.units.get('hero')!.cds.set(spell.id, 100_000);
    expect(cooldownLeft(g, 'hero', spell)).toBe(100_000);
    g.time += CONFIG.tickMs * 10;
    expect(cooldownLeft(g, 'hero', spell)).toBe(100_000 - CONFIG.tickMs * 10);
  });

  it('a pet’s cooldown follows its owner, and a fight left unfinished writes its cooldowns back too', () => {
    const { g } = run('Chasseur', 'dps');
    const first = pull(g);
    const pet = [...first.units.values()].find((u) => u.kind === 'pet' && u.owner === 'hero');
    expect(pet).toBeDefined();
    const spell = Object.values(CONTENT.spells).find((s) => s.cooldownMs >= 120_000)!;
    pet!.cds.set(spell.id, 100_000);
    const began = g.time;
    // The fight is dropped (the run is abandoned): nothing tells the ledger, the next pull's build settles it.
    g.run!.fight = null;
    g.time = began + 30_000;
    const next = pull(g);
    const again = [...next.units.values()].find((u) => u.kind === 'pet' && u.owner === 'hero')!;
    expect(again.cds.get(spell.id)).toBe(70_000);
  });
});
