import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { farmDrops, farmDungeon, farmGain, needWinner } from '../../src/sim/guild-farm.ts';
import { canWear, isUpgrade } from '../../src/sim/items.ts';
import { dressed, memberGear, wearOn } from '../../src/sim/mate-gear.ts';
import { Rng } from '../../src/sim/rng.ts';
import { isCosmetic } from '../../src/sim/items.ts';
import type { ClassId, Gear, GuildMember, Item, Role } from '../../src/sim/types.ts';

/* The guild's farming runs at 60 (issue #4): the pure helpers of sim/guild-farm.ts. */

const member = (name: string, role: Role, cls: ClassId, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls, race: 'humain', gender: 'm', role, level: 60, loyalty: 60, gs: 100, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});
/** Nothing worn that counts (a non-empty gear is kept as it is, an empty one is generated). */
const naked = (m: GuildMember): GuildMember => ({ ...m, gear: { tabard: 'none' } as Gear });
/** Every farmable drop worn, a few rounds over: nothing left to upgrade. */
const maxed = (m: GuildMember): GuildMember => {
  const gear: Gear = { tabard: 'none' } as Gear;
  for (let round = 0; round < 4; round++) {
    for (const d of dungeons60) for (const id of farmDrops(CONTENT, d).keys()) wearOn(CONTENT, m, gear, ids(CONTENT.items[id] as Item, id));
  }
  return { ...m, gear };
};
const dungeons60 = CONTENT.dungeons.filter((d) => (d.size ?? 5) <= 5 && d.maxLevel >= 55);
const ids = (it: Item, id: string): Item => ({ ...it, id });

describe('farmDrops', () => {
  it('holds gear only: no purple, no cosmetic, and no Upper Blackrock Spire (it is not a candidate)', () => {
    for (const d of CONTENT.dungeons) {
      for (const [id, n] of farmDrops(CONTENT, d)) {
        const t = CONTENT.items[id];
        expect(t.slot).toBeTruthy();
        expect(t.quality).not.toBe('purple');
        expect(isCosmetic(t)).toBe(false);
        expect(n).toBeGreaterThan(0);
      }
    }
    const ubrs = CONTENT.dungeons.find((d) => (d.size ?? 5) > 5)!;
    expect(ubrs).toBeTruthy();
    const g = game(1);
    const lead = naked(member('Aa', 'dps', 'warrior'));
    expect(farmDungeon(g, new Rng(1), [lead])?.size ?? 5).toBeLessThanOrEqual(5);
  });

  it('is memoized per dungeon', () => {
    const d = dungeons60[0];
    expect(farmDrops(CONTENT, d)).toBe(farmDrops(CONTENT, d));
  });
});

describe('farmGain and farmDungeon', () => {
  const group = [naked(member('Aa', 'tank', 'warrior')), naked(member('Bb', 'dps', 'rogue')), naked(member('Cc', 'heal', 'priest'))];
  const best = (grp: GuildMember[]) => Math.max(...dungeons60.map((d) => farmGain(CONTENT, grp, d)));

  it('a naked group gains more than one already wearing the pieces', () => {
    const full = group.map(maxed);
    expect(best(group)).toBeGreaterThan(0);
    expect(best(group)).toBeGreaterThan(best(full));
  });

  it('picks a dungeon with the highest gain', () => {
    const g = game(2);
    const d = farmDungeon(g, new Rng(5), group)!;
    expect(d).toBeTruthy();
    expect(farmGain(CONTENT, group, d)).toBeCloseTo(best(group), 9);
  });

  it('returns null when the gear beats every drop', () => {
    const g = game(3);
    const strong = group.map(maxed);
    expect(best(strong)).toBe(0);
    expect(farmDungeon(g, new Rng(1), strong)).toBeNull();
  });
});

describe('needWinner', () => {
  const group = [naked(member('Aa', 'tank', 'warrior')), naked(member('Bb', 'dps', 'rogue')), naked(member('Cc', 'heal', 'priest')), naked(member('Dd', 'dps', 'mage'))];

  it('only returns a member the item upgrades, and null when none needs it', () => {
    const r = new Rng(7);
    let won = 0;
    let none = 0;
    for (const d of dungeons60) {
      for (const id of farmDrops(CONTENT, d).keys()) {
        const it = ids(CONTENT.items[id] as Item, id);
        const w = needWinner(CONTENT, group, it, r);
        if (!w) {
          none++;
          expect(group.some((m) => isUpgrade(dressed(CONTENT, m, memberGear(CONTENT, m)), it, CONTENT))).toBe(false);
        } else {
          won++;
          expect(isUpgrade(dressed(CONTENT, w, memberGear(CONTENT, w)), it, CONTENT)).toBe(true);
          // Class-aware: a cloth wearer never takes plate (isUpgrade runs canWear).
          expect(canWear(it, CONTENT, w.cls, w.level, dressed(CONTENT, w, memberGear(CONTENT, w)).talents)).toBe(true);
        }
      }
    }
    expect(won).toBeGreaterThan(0);
    expect(none).toBeGreaterThan(0);
    expect(CONFIG.guild.own.farm.mates).toBe(4);
  });
});
