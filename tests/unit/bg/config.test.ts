import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT } from '../helpers/content.ts';

describe('CONFIG.bg', () => {
  it('has a tick row for each count of bases held, 1 to 5', () => {
    expect(CONFIG.bg.arathi.tick).toHaveLength(5);
  });
  it('has six brackets from level 10 and the Warsong Gulch row', () => {
    expect(CONFIG.bg.brackets).toHaveLength(6);
    expect(CONFIG.bg.brackets[0]).toEqual([10, 19]);
    expect(CONFIG.bg.twink.share).toEqual([0.15, 0.15, 0.1, 0.05, 0, 0]);
    expect(CONFIG.bg.warsong).toEqual({ win: 3, nearWin: 2, dropMs: 10_000, respawnMs: 23_000, capMs: 7_200_000, longMs: 1_800_000, captureKills: 2, winKills: 1, escorts: 2, defenders: 3 });
  });
  it('has a twink share for each bracket', () => {
    expect(CONFIG.bg.twink.share).toHaveLength(CONFIG.bg.brackets.length);
  });
});

describe('CONFIG.bg.av (#236)', () => {
  it('has Classic\'s bracket, the core\'s clock, honor and reputation, and the departures', () => {
    expect(CONFIG.bg.av).toEqual({
      bracket: [51, 60], burnMs: 240_000, towerKills: 3, towerRep: 12, captainKills: 3, captainRep: 125, generalKills: 4, generalRep: 350,
      endTowerKills: 2, endTowerRep: 12, endGraveyardRep: 12, endCaptainKills: 2, endCaptainRep: 125,
      bossSeats: 15, crowd: 10, hold: 2, rushMarshals: 2, longMs: 1_800_000,
    });
  });
  it('is the world\'s battleground bg:1, whose levels are the bracket', () => {
    const def = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:1')!;
    expect(def.av).toBeTruthy();
    expect([def.minLevel, def.maxLevel]).toEqual(CONFIG.bg.av.bracket);
  });
});

describe('CONFIG.bg rewards (#243)', () => {
  it('has the marks and the reputation numbers', () => {
    expect(CONFIG.bg.marks).toEqual({ win: 3, loss: 1 });
    expect(CONFIG.bg.rep.arathi).toEqual({ everyScore: 200, value: 10 });
    expect(CONFIG.bg.rep.capture).toBe(35);
  });
  it('names the Arathi Highlands for each Arathi Basin faction that has goods', () => {
    const highlands = Object.values(CONTENT.zones).filter((z) => z.name === 'Arathi Highlands').map((z) => z.id);
    expect(highlands).toHaveLength(1);
    for (const id of ['faction:509', 'faction:510']) {
      expect(CONTENT.pvp!.factions[id].goods.length).toBeGreaterThan(0);
      expect(CONFIG.bg.officers[id]).toBe(highlands[0]);
    }
  });
  it('names the Alterac Mountains for the two Alterac Valley factions, and no other faction', () => {
    const mountains = Object.values(CONTENT.zones).filter((z) => z.name === 'Alterac Mountains').map((z) => z.id);
    expect(mountains).toHaveLength(1);
    expect(Object.keys(CONFIG.bg.officers).sort()).toEqual(['faction:509', 'faction:510', 'faction:729', 'faction:730']);
    for (const id of ['faction:729', 'faction:730']) {
      expect(CONTENT.pvp!.factions[id].goods.length).toBeGreaterThan(0);
      expect(CONFIG.bg.officers[id]).toBe(mountains[0]);
    }
  });
});

describe('the bg stream is forked last', () => {
  it('leaves every older stream on the seed it had before bg was forked', () => {
    const names = ['zone', 'queue', 'guild', 'loot', 'explore', 'gather', 'wear', 'pvp', 'rez', 'social', 'craft', 'dummy', 'world', 'rivals'] as const;
    for (const seed of [1, 7, 12345]) {
      const g = new Game({ content: CONTENT, seed });
      const root = new Rng(seed);
      const old = names.map(() => root.fork());
      // A stream's state is its seed until something draws: the constructor may have drawn from some, so compare the ones it left alone
      // and the ones' states by replaying: the old fork, advanced as far as the new one, gives the same next draw.
      for (let i = 0; i < names.length; i++) {
        const mine = g.rng[names[i]];
        const state = (r: Rng) => (r as unknown as { s: number }).s;
        let n = 0;
        while (state(old[i]) !== state(mine) && n++ < 200) old[i].next();
        expect(n, names[i]).toBeLessThan(200);
        expect(mine.next()).toBe(old[i].next());
      }
      expect(g.rng.bg).toBeDefined();
    }
  });
});
