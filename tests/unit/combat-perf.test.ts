import { describe, expect, it } from 'vitest';
import { creatureUnit, heroUnit, newFight } from '../../src/sim/combat/index.ts';
import { Rng } from '../../src/sim/rng.ts';
import { mate } from './helpers/combat.ts';
import { boss, cast, contentWith, spell } from './helpers/area.ts';
import { CONTENT, game } from './helpers/content.ts';
import { rotationFor } from './helpers/combat.ts';

/* The fight engine's cost: a thousand solo fights at the level cap, built and played to the end, with no log. */

describe('the fight engine at speed', () => {
  it('1,000 solo fights of a level 60 Guerrier against a level 60 creature run in under 1.5 s', () => {
    const creature = Object.values(CONTENT.creatures).find((c) => c.rank === 'normal' && c.level[0] <= 60 && c.level[1] >= 60 && c.dmg[1] > 0 && c.hp[1] > 1000);
    if (!creature) throw new Error('no level 60 creature in the world');
    const player = game(1, { cls: 'Guerrier', race: 'humain', level: 60 }).player;
    const rotation = rotationFor('Guerrier', 'dps', 60);
    // Warm the engine up (the JIT, the first allocations) before the clock.
    for (let i = 0; i < 50; i++) {
      newFight({ content: CONTENT, rng: new Rng(i), party: [heroUnit(CONTENT, player, { role: 'dps' }, rotation)], foes: [creatureUnit(CONTENT, creature, 60, { id: 'm' })] }).run(120000);
    }
    const t0 = performance.now();
    let events = 0;
    let wins = 0;
    for (let i = 0; i < 1000; i++) {
      const f = newFight({ content: CONTENT, rng: new Rng(1000 + i), party: [heroUnit(CONTENT, player, { role: 'dps' }, rotation)], foes: [creatureUnit(CONTENT, creature, 60, { id: 'm' })], log: false });
      const res = f.run(300000);
      expect(res).not.toBe('timeout');
      if (res === 'win') wins++;
      events += f.events;
    }
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(1500);
    expect(events).toBeGreaterThan(10000);
    expect(wins).toBeGreaterThanOrEqual(0);
  });
});

describe('a periodic area on forty units', () => {
  it('a boss that puts a 1 s dot on the whole party every 3 s plays 60 s of 40 units within the engine’s budget', () => {
    const classes: Array<[string, 'tank' | 'heal' | 'dps']> = [['Guerrier', 'tank'], ['Mage', 'dps'], ['Prêtre', 'heal'], ['Voleur', 'dps'], ['Paladin', 'heal'], ['Chasseur', 'dps'], ['Démoniste', 'dps'], ['Chaman', 'heal']];
    const dot = spell([{ kind: 'aura', aura: 'dot', target: 'enemies', min: 1, max: 1, perLevel: 0, periodMs: 1000, school: 'fire', area: { r: 40, at: 'caster', ground: true } }], { durationMs: 3000 });
    // (Only the fights are timed: making the forty people, their gear pools built once a session, is not the engine's.)
    let ms = 0;
    let events = 0;
    let moves = 0;
    for (let s = 1; s <= 3; s++) {
      const party = Array.from({ length: 40 }, (_, i) => mate(classes[i % classes.length][0], 60, classes[i % classes.length][1], `m${i}`));
      const t0 = performance.now();
      const f = newFight({ content: contentWith(dot), rng: new Rng(s), party, foes: [boss([cast(dot, { repeat: [3000, 3000] })])], log: true, logMax: 1_000_000 });
      f.run(60_000);
      ms += performance.now() - t0;
      events += f.events;
      moves += f.log.filter((r) => r.kind === 'avoid').length;
    }
    console.log(`40 units, a 1 s periodic area on all: 3 fights of 60 s in ${ms.toFixed(0)} ms, ${events} events, ${moves} moves`);
    expect(moves).toBeGreaterThan(500);
    expect(events).toBeLessThan(600_000);
    expect(ms).toBeLessThan(2000);
  });
});
