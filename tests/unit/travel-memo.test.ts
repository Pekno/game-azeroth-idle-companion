import { afterEach, describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, simulate } from '../../src/sim/headless.ts';
import { setTravelMemo, travelMemoHits } from '../../src/sim/travel-memo.ts';
import type { Item } from '../../src/sim/types.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';

/*
 * The travel question's memo (travel-memo.ts, issue #307): in 'check' mode every hit asks again and throws on a different answer, so
 * a session that plays hours with auto-travel on proves the key holds every input the question reads; then the memo on and off
 * leave the same game.
 */

const HOURS = 3;
afterEach(() => setTravelMemo('on'));

const start = (seed: number, cls: string, race: string, zone: string, over: Partial<ReturnType<typeof trainedSave>> = {}): Game => {
  const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls }), zone, ...over } });
  g.settings.autoTravel = true;
  g.takeEvents();
  return g;
};

/** A broken level-50 doll: the hero is poor (poor(g)) and the usual rule waits. */
function brokeWarrior(seed: number): Game {
  const equipment = dollOf(CONTENT, 'Guerrier', 50, 'green');
  const chest: Item = { name: 'Plastron d’essai', quality: 'green', kind: 'chest', slot: 'chest', use: ['Guerrier'], level: 50, price: 20_000, armor: 400, stats: [{ stat: 'Endurance', v: 30 }], maxDur: 100, dcost: 23, dur: 0 };
  equipment.chest = chest;
  for (const it of Object.values(equipment)) if (it?.maxDur) it.dur = 0;
  return start(seed, 'Guerrier', 'humain', 'zone:440', { level: 50, gold: 0, equipment });
}

const zd = (id: string) => CONTENT.zones.find((z) => z.id === id)!;
const sessions: Array<[string, () => Game]> = [
  ['a warrior over the band of Durotar', () => start(1, 'Guerrier', 'orc', 'zone:14', { level: zd('zone:14').maxLevel, xp: 0 })],
  ['a hunter with a pet at the top of Elwynn', () => start(2, 'Chasseur', 'humain', 'zone:12', { level: zd('zone:12').maxLevel, xp: 0 })],
  ['a broke warrior in Tanaris', () => brokeWarrior(3)],
];

describe('the travel memo', () => {
  for (const [name, make] of sessions) {
    it(`gives the answer of asking again, in check mode: ${name}`, () => {
      setTravelMemo('check');
      const g = make();
      const z0 = g.player.zone;
      simulate(g, HOURS * 3_600_000, {});
      expect(g.time).toBeGreaterThanOrEqual(HOURS * 3_600_000 - CONFIG.tickMs);
      expect(travelMemoHits()).toBeGreaterThan(1000);
      expect(g.player.zone !== z0 || g.player.level > 1).toBe(true);
    });
  }

  it('leaves the same game on or off', () => {
    const run = (mode: 'on' | 'off'): string => {
      setTravelMemo(mode);
      const g = sessions[0][1]();
      simulate(g, HOURS * 3_600_000, {});
      return fingerprint(g);
    };
    expect(run('on')).toBe(run('off'));
  });
});
