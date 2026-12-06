import { describe, expect, it } from 'vitest';
import { makeCtx, raidGame } from '../../tools/balance/lib.ts';
import { DEFAULTS, OPTIONS } from '../../tools/balance/options.ts';
import { wearRankGear } from '../../tools/balance/rank-gear.ts';
import { fingerprint } from '../../src/sim/headless.ts';
import { heroRank, itemRank } from '../../src/sim/honor.ts';
import { CONTENT, game } from './helpers/content.ts';

/* The balance report's rank gear (issue #243, step 9): `--rank` dresses the level-60 hero of the set and raid blocks, and at 0 touches nothing. */

const hero = (cls: string) => game(7, { cls, race: 'humain', level: 60 } as never);
const goods = (g: ReturnType<typeof hero>) => Object.values(g.player.equipment).filter((it) => it && itemRank(CONTENT, it.id) > 0);

describe('wearRankGear', () => {
  it('dresses a level-60 warrior at rank 13 in at least five rank goods, none above 13', () => {
    const g = hero('Guerrier');
    const worn = wearRankGear(g, 13);
    expect(heroRank(g.player)).toBe(13);
    expect(worn.length).toBeGreaterThanOrEqual(5);
    expect(goods(g).length).toBeGreaterThanOrEqual(5);
    // The warrior's own set: plate, not another class's (an unknown class id falls back to the default class).
    expect(g.player.cls).toBe('Guerrier');
    expect(goods(g).some((it) => it!.type === 'Plaques')).toBe(true);
    for (const it of goods(g)) expect(itemRank(CONTENT, it!.id)).toBeLessThanOrEqual(13);
    for (const w of worn) {
      expect(w.rank).toBeLessThanOrEqual(13);
      expect(g.player.equipment[w.slot]?.id).toBe(w.id);
    }
  });

  it('wears nothing above the rank asked', () => {
    const g = hero('Guerrier');
    wearRankGear(g, 10);
    expect(heroRank(g.player)).toBe(10);
    for (const it of goods(g)) expect(itemRank(CONTENT, it!.id)).toBeLessThanOrEqual(10);
    expect(goods(g).length).toBeGreaterThan(0);
  });

  it('at rank 0 leaves the save as it was', () => {
    const g = hero('Guerrier');
    const before = fingerprint(g);
    expect(wearRankGear(g, 0)).toEqual([]);
    expect(fingerprint(g)).toBe(before);
  });
});

describe('the --rank option', () => {
  it('is 0 by default and reaches the context', () => {
    expect(OPTIONS.find((o) => o.name === 'rank')?.default).toBe('0');
    expect(makeCtx(CONTENT, DEFAULTS).rank).toBe(0);
    expect(makeCtx(CONTENT, { ...DEFAULTS, rank: '13' }).rank).toBe(13);
    expect(makeCtx(CONTENT, { ...DEFAULTS, rank: '99' }).rank).toBe(14);
  });

  it('dresses the raid block’s hero only when asked: rank 0 is the game as it was', () => {
    const c = makeCtx(CONTENT, DEFAULTS);
    const plain = raidGame(c, false, 'dkp', 1, 50, { raidId: 'raid:469' });
    const zero = raidGame(c, false, 'dkp', 1, 50, { raidId: 'raid:469', rank: 0 });
    expect(fingerprint(zero)).toBe(fingerprint(plain));
    const ranked = raidGame(c, false, 'dkp', 1, 50, { raidId: 'raid:469', rank: 13 });
    expect(heroRank(ranked.player)).toBe(13);
    expect(goods(ranked).length).toBeGreaterThan(0);
    expect(fingerprint(ranked)).not.toBe(fingerprint(plain));
  });
});
