import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { bossShare } from '../../src/sim/draws.ts';
import { expectedDrops } from '../../src/sim/loot-table.ts';
import { farmDrops, farmDungeon, farmGain, fitsOwn, needWinner } from '../../src/sim/guild-farm.ts';
import { Game } from '../../src/sim/game.ts';
import { guildStep } from '../../src/sim/guild.ts';
import { veteranSave } from './helpers/gear.ts';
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
  it('holds gear only (no purple, no cosmetic), valued as the boss tables say', () => {
    for (const d of CONTENT.dungeons) {
      for (const [id, n] of farmDrops(CONTENT, d)) {
        const t = CONTENT.items[id];
        expect(t.slot).toBeTruthy();
        expect(t.quality).not.toBe('purple');
        expect(isCosmetic(t)).toBe(false);
        expect(n).toBeGreaterThan(0);
      }
    }
    for (const d of dungeons60.slice(0, 5)) {
      const want = new Map<string, number>();
      d.bosses.forEach((boss, i) => {
        for (const [id, n] of expectedDrops(CONTENT, boss.loot)) {
          const t = CONTENT.items[id];
          if (t?.slot && !isCosmetic(t) && t.quality !== 'purple') want.set(id, (want.get(id) ?? 0) + n * bossShare(d, i));
        }
      });
      const got = farmDrops(CONTENT, d);
      expect([...got.keys()].sort()).toEqual([...want.keys()].sort());
      for (const [id, n] of want) expect(got.get(id)).toBeCloseTo(n, 9);
    }
  });

  it('farmDungeon never picks a dungeon above five players (Upper Blackrock Spire is out)', () => {
    expect(CONTENT.dungeons.some((d) => (d.size ?? 5) > 5)).toBe(true);
    const g = game(1);
    for (let s = 0; s < 10; s++) {
      const lead = naked(member('Aa', 'dps', 'warrior'));
      expect(farmDungeon(g, new Rng(s), [lead])?.size ?? 5).toBeLessThanOrEqual(5);
    }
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

describe('the farming run (wired into guildStep)', () => {
  const names = ['Aa', 'Bb', 'Cc', 'Dd', 'Ee', 'Ff'];
  const classes: Array<[Role, ClassId]> = [['tank', 'warrior'], ['heal', 'priest'], ['dps', 'rogue'], ['dps', 'mage'], ['dps', 'hunter'], ['heal', 'druid']];
  const farmGame = (n: number, level: number, seed = 5) => {
    const save = veteranSave(CONTENT);
    const members = Array.from({ length: n }, (_, i) => {
      const [role, cls] = classes[i % classes.length];
      const { name, level: lv, loyalty, gs, xp, traits, dkp, pace } = member(`${names[i % 6]}${i}`, role, cls, { level });
      return { name, cls, role, level: lv, loyalty, gs, xp, traits, dkp, pace };
    });
    const g = new Game({ content: CONTENT, seed, save: { ...save, level, guild: { ...save.guild, founded: true, tier: 3, places: 8, members } } });
    g.settings.invitePolicy = 'none';
    for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
    return g;
  };
  const guildLines = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

  it('starts groups of up to 5 level-60s on a 5-player dungeon with the highest gain', () => {
    const g = farmGame(6, 60);
    let started = false;
    for (let i = 0; i < 400 && !started; i++) {
      g.advance(60_000);
      started = g.members.some((m) => m.busy);
    }
    expect(started).toBe(true);
    const group = g.members.filter((m) => m.busy);
    expect(group.length).toBeGreaterThan(1);
    expect(group.length).toBeLessThanOrEqual(CONFIG.guild.own.farm.mates + 1);
    expect(group.every((m) => m.level === 60)).toBe(true);
    expect(group[0].busy!.farm).toBe(true);
    const d = CONTENT.dungeons.find((x) => x.name === group[0].busy!.what)!;
    expect(d.size ?? 5).toBeLessThanOrEqual(5);
    const best = Math.max(...CONTENT.dungeons.filter((x) => (x.size ?? 5) <= 5 && fitsOwn(x, 60)).map((x) => farmGain(CONTENT, group, x)));
    expect(farmGain(CONTENT, group, d)).toBe(best);
  });

  it('a run puts pieces on only members they upgrade, and says how many', () => {
    const g = farmGame(6, 60, 9);
    const snap = () => new Map(g.members.map((m) => [m.name, { ...memberGear(CONTENT, m) } as Gear]));
    let before = snap();
    let line = '';
    for (let i = 0; i < 600 && !line; i++) {
      before = snap();
      g.advance(60_000);
      line = guildLines(g).find((l) => l.includes('nettoy')) ?? '';
    }
    expect(line).toBeTruthy();
    let changed = 0;
    for (const m of g.members) {
      const old = before.get(m.name)!;
      const now = memberGear(CONTENT, m);
      for (const slot of Object.keys(now) as Array<keyof Gear>) {
        if (now[slot] === old[slot] || !now[slot]) continue;
        changed++;
        const it = { ...CONTENT.items[now[slot] as string], id: now[slot] as string } as Item;
        expect(isUpgrade(dressed(CONTENT, m, old), it, CONTENT)).toBe(true);
      }
    }
    const count = /\((\d+) pièces? équipées?\)/.exec(line);
    expect(count ? Number(count[1]) : 0).toBe(changed);
  });

  it('below 60 the runs are the old ones (no farm flag, the groups and dungeons recorded before the farm)', () => {
    const run = () => {
      const g = farmGame(6, 18, 3);
      const seen: string[] = [];
      for (let i = 0; i < 120; i++) {
        guildStep(g, 60_000);
        for (const m of g.members) if (m.busy) seen.push(`${m.name}:${m.busy.what}:${m.busy.farm ?? false}`);
      }
      return seen;
    };
    const a = run();
    expect(a.length).toBeGreaterThan(0);
    expect(a.every((s) => s.endsWith(':false'))).toBe(true);
    // Recorded on the code before the farm (5d6b2ac): the draw order below 60 must not move.
    const D = 'Shadowfang Keep';
    expect(a.length).toBe(360);
    expect(a.slice(0, 6)).toEqual([`Aa0:${D}:false`, `Dd3:${D}:false`, `Ee4:${D}:false`, `Aa0:${D}:false`, `Dd3:${D}:false`, `Ee4:${D}:false`]);
    expect(a.slice(-3)).toEqual([`Dd3:${D}:false`, `Ee4:${D}:false`, 'Ff5:Blackfathom Deeps:false']);
  });

  it('eight hours of twenty 60s finish, and farmDrops is built once per dungeon', () => {
    const g = farmGame(20, 60, 11);
    guildStep(g, 8 * 3_600_000);
    expect(g.members.length).toBe(20);
    const d = CONTENT.dungeons.find((x) => (x.size ?? 5) <= 5 && fitsOwn(x, 60))!;
    expect(farmDrops(CONTENT, d)).toBe(farmDrops(CONTENT, d));
  });
});
