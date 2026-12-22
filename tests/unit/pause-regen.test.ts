import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { zoneStep } from '../../src/sim/zone/step.ts';
import type { ZoneState } from '../../src/sim/zone/types.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';

/*
 * The world does not stop while the hero does (issue #571): every timed pause out of combat regenerates life and mana,
 * tick by tick, as the walk does.
 */

const hurtHero = (): Game => {
  const g = new Game({ content: CONTENT, seed: 1, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Paladin' }) });
  g.group[0].hp = 20;
  g.group[0].mana = 20;
  return g;
};

const pile = (): Game['loot'] => ({ rows: [], t: 0, dur: 60_000 }) as unknown as Game['loot'];

/** `ms` of ticks of the zone, the pause set by `hold`; returns the hero. */
const stand = (hold: (z: ZoneState) => void, ms = 1000): Game => {
  const g = hurtHero();
  g.zone.t = 0;
  hold(g.zone);
  // (A loot window stays open while its pile is there.)
  if (g.zone.phase === 'loot') g.loot = pile();
  for (let t = 0; t < ms; t += CONFIG.tickMs) zoneStep(g, CONFIG.tickMs);
  return g;
};

const pauses: Array<[string, (z: ZoneState) => void]> = [
  ['a loot window', (z) => { z.phase = 'loot'; }],
  ['a quest giver', (z) => { z.phase = 'event'; z.event = { kind: 'quest', dur: 60_000, mate: null }; }],
  ['a turn-in', (z) => { z.phase = 'event'; z.event = { kind: 'turnin', dur: 60_000, mate: null }; }],
  ['a gathering', (z) => { z.phase = 'cast'; z.cast = { line: null, spell: 0, ms: 60_000, why: 'skin', from: 0 }; }],
  ['a road moment', (z) => {
    // (The moment holds only while its node is the walk's step under way: moments.ts gone.)
    z.track = [{ kind: 'fight', asked: true }];
    z.outing = 0;
    z.phase = 'wait'; z.moment = { id: 1, step: 0, name: 'Testeur', kind: 'pack', t: 0, dur: 60_000, options: [], defaultPick: 'skip' };
  }],
  ['the night at the inn', (z) => { z.phase = 'inn'; }],
  ['the wait for a resurrection (a mate standing)', (z) => { z.phase = 'fallen'; }],
  ["a Town order's window", (z) => { z.phase = 'wait'; z.shop = { t: 0 } as ZoneState['shop']; }],
];

describe('the timed pauses regenerate (#571)', () => {
  it.each(pauses)('%s', (_name, hold) => {
    const g = stand(hold);
    expect(g.group[0].hp).toBeGreaterThan(20);
    expect(g.group[0].mana).toBeGreaterThan(20);
  });

  it('a hero hurt before a loot window has more health when it closes, counted once', () => {
    const g = hurtHero();
    g.zone.t = 0;
    g.zone.phase = 'loot';
    g.loot = pile();
    for (let t = 0; t < 2000; t += CONFIG.tickMs) zoneStep(g, CONFIG.tickMs);
    const open = g.group[0].hp;
    expect(open).toBeGreaterThan(20);
    // Closed: the tick that goes on pays its own 20 ms, not the 2 s again.
    g.loot = null;
    zoneStep(g, CONFIG.tickMs);
    expect(g.group[0].hp).toBeGreaterThan(open);
    expect(g.group[0].hp - open).toBeLessThan((open - 20) / 10);
  });
});
