import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { cannibalizeHp, ghostSpeedK, racialSkill, restK } from '../../src/sim/racial-world.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';

/* The non-combat racials (sim/racial-world.ts) on fixture racials: the real world holds none until its import. */

const racials = {
  ...CONTENT.racials,
  troll: [{ id: 1, name: 'Regeneration', icon: 'x', kind: 'passive' as const, world: { what: 'rest' as const, v: 10 } }],
  'mort-vivant': [
    { id: 2, name: 'Cannibalize', icon: 'x', kind: 'passive' as const, world: { what: 'rest' as const, v: 7 } },
    { id: 3, name: 'Wisp', icon: 'x', kind: 'passive' as const, world: { what: 'ghostSpeed' as const, v: 75 } },
  ],
  tauren: [{ id: 4, name: 'Cultivation', icon: 'x', kind: 'passive' as const, world: { what: 'skill' as const, misc: 182, v: 15 } }],
};
const content = { ...CONTENT, racials };
const game = (race: string): Game => new Game({ seed: 3, content, save: trainedSave(content, { name: 'Testeur', race, cls: 'Mage' }) });

describe('racial-world', () => {
  it('Regeneration speeds the rest, Wisp Spirit the ghost; the others get 1', () => {
    expect(restK(game('troll'))).toBeCloseTo(1 + CONFIG.racials.regeneration.restPct / 100, 9);
    expect(restK(game('humain'))).toBe(1);
    expect(restK(game('mort-vivant'))).toBe(1);
    expect(ghostSpeedK(game('mort-vivant'))).toBeCloseTo(1 + CONFIG.racials.wispSpirit.ghostSpeedPct / 100, 9);
    expect(ghostSpeedK(game('troll'))).toBe(1);
  });

  it('Cannibalize heals on its ticks for its length, then waits for its cooldown', () => {
    const C = CONFIG.racials.cannibalize;
    const g = game('mort-vivant');
    expect(cannibalizeHp(g, C.tickMs, 50)).toBe(C.hpPctPerTick);
    expect(cannibalizeHp(g, C.tickMs, 99.9)).toBe(C.hpPctPerTick);
    // Past its length (no game time passed here, so end it by moving the clock).
    g.tick += Math.ceil(C.ms / CONFIG.tickMs) + 1;
    expect(cannibalizeHp(g, C.tickMs, 50)).toBe(0);
    g.tick += Math.ceil(C.cdMs / CONFIG.tickMs);
    expect(cannibalizeHp(g, C.tickMs, 50)).toBe(C.hpPctPerTick);
    expect(cannibalizeHp(game('humain'), C.tickMs, 50)).toBe(0);
  });

  it('Cultivation adds to Herbalism only', () => {
    const g = game('tauren');
    expect(racialSkill(g, 'herbalism')).toBe(15);
    expect(racialSkill(g, 'mining')).toBe(0);
    expect(racialSkill(game('humain'), 'herbalism')).toBe(0);
  });
});
