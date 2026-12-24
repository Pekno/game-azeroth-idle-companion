import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { hurt, noRetreat } from './helpers/fight.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { deathRecap } from '../../src/sim/death-recap.ts';
import { mourning } from '../../src/sim/zone.ts';
import type { CombatRecord, Fight } from '../../src/sim/combat/types.ts';

/** A fight reduced to what the recap reads: units, records, spells. */
function fake(log: Partial<CombatRecord>[], spells: Record<number, { name: string }> = {}): Fight {
  const units = new Map<string, unknown>([
    ['hero', { id: 'hero', name: 'Toi', stats: { hpMax: 1000 } }],
    ['foe0', { id: 'foe0', name: 'Defias Thug', stats: { hpMax: 100 } }],
  ]);
  return { units, log, content: { spells } } as unknown as Fight;
}

const rec = (t: number, kind: CombatRecord['kind'], amount: number, over?: number, spell = 0): Partial<CombatRecord> =>
  ({ t, kind, by: 'foe0', to: 'hero', spell, amount, ...(over ? { over } : {}) });

describe('the death recap', () => {
  it('keeps the last recapMax hits, rebuilds the life backwards and counts a heal between hits', () => {
    const log: Partial<CombatRecord>[] = [];
    for (let i = 0; i < 12; i++) log.push(rec(i * 1000, 'hit', 100, 0, i === 3 ? 7 : 0));
    // A heal of 50 between the 10th and the 11th hit.
    log.splice(10, 0, { t: 9500, kind: 'heal', by: 'foe0', to: 'hero', spell: 0, amount: 50, over: 0 });
    log[log.length - 1] = rec(11000, 'crit', 150, 50);
    const r = deathRecap(fake(log, { 7: { name: 'Fireball' } }), 'hero')!;
    expect(r.max).toBe(1000);
    expect(r.hits).toHaveLength(CONFIG.zone.death.recapMax);
    const last = r.hits[r.hits.length - 1];
    expect(last.left).toBe(0);
    expect(last.over).toBe(50);
    expect(last.ago).toBe(0);
    // The blow before the killing one left 100 (the killing blow took 150 − 50); the heal of 50 sits before it, so the one
    // earlier left 150, and the next 250: life rises going back, the heal counted.
    expect(r.hits[r.hits.length - 2].left).toBe(100);
    expect(r.hits[r.hits.length - 3].left).toBe(150);
    expect(r.hits[r.hits.length - 4].left).toBe(250);
    expect(r.hits[0].by).toBe('Defias Thug');
    for (let i = 1; i < r.hits.length; i++) expect(r.hits[i - 1].ago).toBeGreaterThan(r.hits[i].ago);
  });

  it('names a spell, leaves a white blow empty, and is null with no blow on the hero', () => {
    const r = deathRecap(fake([rec(0, 'hit', 10, 0, 7), rec(100, 'hit', 990, 5)], { 7: { name: 'Fireball' } }), 'hero')!;
    expect(r.hits.map((h) => h.spell)).toEqual(['Fireball', '']);
    expect(deathRecap(fake([]), 'hero')).toBeNull();
    expect(deathRecap(fake([{ t: 0, kind: 'hit', by: 'hero', to: 'foe0', spell: 0, amount: 5 }]), 'hero')).toBeNull();
  });

  it('a real wipe with the log on keeps a recap whose names resolve, cleared by the next fight', () => {
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' });
    const g = new Game({ seed: 5, content: CONTENT, combatLog: true, save: { ...save, zone: 'zone:40', level: 18, equipment: dollOf(CONTENT, 'Mage', 18, 'blue') } });
    g.settings.invitePolicy = 'none';
    for (let i = 0; g.zone.phase !== 'fight'; i++) {
      if (i > 20000) throw new Error('no fight');
      g.step();
    }
    expect(g.deathRecap).toBeNull();
    // (Staging: a mage a hair from death would break off the pull with Frost Nova, #573; this test is about the recap of a death.)
    noRetreat();
    hurt(g, g.group[0], 0.001);
    for (let i = 0; !mourning(g); i++) {
      if (i > 5000) throw new Error('no mourn');
      g.step();
    }
    const r = g.deathRecap!;
    expect(r).not.toBeNull();
    expect(r.hits.length).toBeGreaterThan(0);
    expect(r.hits[r.hits.length - 1].left).toBe(0);
    expect(r.hits.every((h) => h.by.length > 0)).toBe(true);
  });
});
