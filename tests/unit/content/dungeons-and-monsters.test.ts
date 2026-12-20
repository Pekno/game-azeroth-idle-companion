import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { type Loose, loose, zoneIndex } from './shared.ts';

describe('the content', () => {
  it('checks a stored dungeon map, its bosses and packs, and the raids', () => {
    const p = loose();
    const d = p.dungeons[0];
    d.packs = [{ name: 'Gardes', mobs: [{ loot: 'nulle-part', n: 1 }, { loot: 'nulle-part', n: 0 }] }];
    d.bosses = [{ name: 'Seul', level: 0 }];
    d.layout = {
      floors: [{ map: 1.5, name: '' }],
      route: [{ x: 10, y: 10, f: 0, t: 'pack', ref: 3 }, { x: 40, y: 30, f: 1, t: 'boss', ref: 0 }, { x: 40, y: 40, f: 0 }, { x: 310, y: 40, f: 0 }, { x: 40, y: 50, f: -1 }],
      graveyard: { x: 5, y: 10, f: 7 },
    };
    p.raids[0].lockout = 'day';
    p.raids[1].zone = 'nulle-part';
    const errors = validateContent(p).join('\n');
    expect(errors).toMatch(/dungeons\[0\]\.packs\[0\]\.mobs\[0\]\.loot: unknown loot table "nulle-part"/);
    expect(errors).toMatch(/dungeons\[0\]\.packs\[0\]\.mobs\[1\]\.n: expected a whole count of 1 or more/);
    expect(errors).toMatch(/dungeons\[0\]\.bosses\[0\]\.level: expected a level/);
    expect(errors).toMatch(/dungeons\[0\]\.layout\.floors\[0\]: expected \{ map: a UiMap id, name \}/);
    expect(errors).toMatch(/dungeons\[0\]\.layout\.graveyard\.f: expected the index of one of its 1 floors/);
    expect(errors).toMatch(/dungeons\[0\]\.layout\.route\[1\]\.f: expected the index of one of its 1 floors/);
    expect(errors).toMatch(/dungeons\[0\]\.layout\.route\[3\]: expected a point on the map/);
    expect(errors).toMatch(/dungeons\[0\]\.layout\.route\[4\]\.f: expected the index of one of its 1 floors/);
    expect(errors).toMatch(/dungeons\[0\]\.layout\.route\[0\]\.t: the route starts at its only start/);
    expect(errors).toMatch(/dungeons\[0\]\.layout\.route\[0\]\.ref: expected the index of one of its 1 packs/);
    expect(errors).toMatch(/dungeons\[0\]\.layout\.route\[4\]\.t: the route ends at its only chest/);
    expect(errors).toMatch(/dungeons\[0\]\.layout\.route: expected the last boss, then the chest/);
    expect(errors).toMatch(/raids\[0\]\.lockout: expected "week"/);
    expect(errors).toMatch(/raids\[1\]\.zone: unknown zone "nulle-part"/);
  });

  it('every floor a dungeon or a raid uses has its picture, and every picture is used', () => {
    const used = new Set(CONTENT.dungeons.concat(CONTENT.raids as never[]).flatMap((d) => d.layout.floors.map((f) => f.map)));
    for (const id of used) expect(existsSync(new URL(`../../../src/assets/dungeon-maps/${id}.webp`, import.meta.url)), `floor ${id}`).toBe(true);
    expect(readdirSync(new URL('../../../src/assets/dungeon-maps/', import.meta.url)).sort()).toEqual([...used].map((id) => `${id}.webp`).sort());
  });

  it('every monster has its loot table, its life and its coins, a rare its respawn timer', () => {
    const p = loose();
    const at = zoneIndex(p, 'zone:12');
    const mobs = p.zones[at].mobs;
    // Thuros Lightfingers, Elwynn Forest's rare.
    const rare = mobs.findIndex((m: Loose) => m.id === 'npc:61@12');
    expect(mobs[rare].rank).toBe('rare');
    delete mobs[0].loot;
    delete mobs[1].hp;
    delete mobs[2].gold;
    mobs[3].loot = 'nulle-part';
    delete mobs[rare].respawn;
    const errors = validateContent(p).join('\n');
    expect(errors).toContain(`zones[${at}].mobs[0].loot: expected a loot table id`);
    expect(errors).toContain(`zones[${at}].mobs[1].hp: expected [life at min level, life at max level]`);
    expect(errors).toContain(`zones[${at}].mobs[2].gold: expected [min, max] copper`);
    expect(errors).toContain(`zones[${at}].mobs[3].loot: unknown loot table "nulle-part"`);
    expect(errors).toContain(`zones[${at}].mobs[${rare}].respawn: a rare needs its respawn timer (seconds)`);
    // The world's: every monster has all three, every rare its timer.
    const all = CONTENT.zones.flatMap((z) => z.mobs);
    expect(all.every((m) => m.loot && m.hp && m.gold)).toBe(true);
    expect(all.filter((m) => m.rank === 'rare' || m.rank === 'rareElite').every((m) => m.respawn! > 0)).toBe(true);
  });

  it('a monster carries its detection range only when it is not the usual 18 yards: 79 of the zones\' do, Elwynn\'s Kobold Vermin 10 and Dun Morogh\'s Starving Winter Wolf 30', () => {
    const all = CONTENT.zones.flatMap((z) => [...z.mobs, ...(z.questMobs ?? [])]);
    const odd = all.filter((m) => m.detect !== undefined);
    expect(odd).toHaveLength(79);
    expect([...new Set(odd.map((m) => m.detect))].sort((a, b) => a! - b!)).toEqual([10, 25, 30, 40, 50]);
    expect(all.find((m) => m.name === 'Kobold Vermin')!.detect).toBe(10);
    expect(all.find((m) => m.name === 'Starving Winter Wolf')!.detect).toBe(30);
    expect(all.find((m) => m.name === 'Kobold Tunneler')!.detect).toBeUndefined();
    const p = loose();
    const at = zoneIndex(p, 'zone:12');
    p.zones[at].mobs[0].detect = 0;
    expect(validateContent(p).join('\n')).toContain(`zones[${at}].mobs[0].detect: expected a positive whole number of yards`);
  });

  it("a monster carries its faction, and who it attacks on sight, whether it answers a call and how far its own carries only when not Classic's usual", () => {
    const all = CONTENT.zones.flatMap((z) => z.mobs);
    const by = (name: string) => all.find((m) => m.name === name)!;
    expect(all.every((m) => Number.isInteger(m.faction))).toBe(true);
    // Neutral (yellow in the client): Dun Morogh's boars, Northshire's kobolds and wolves; they never answer a call either.
    expect(all.filter((m) => m.aggro === 'none')).toHaveLength(207);
    expect(by('Crag Boar')).toMatchObject({ faction: 189, aggro: 'none', assist: false });
    expect(by('Kobold Vermin')).toMatchObject({ aggro: 'none', assist: false, call: 5 });
    // One side only: Ashenvale's Forsaken attack the Alliance, Silverpine's Dalaran mages the Horde.
    expect(all.filter((m) => m.aggro === 'alliance')).toHaveLength(12);
    expect(all.filter((m) => m.aggro === 'horde')).toHaveLength(58);
    expect(by('Forsaken Seeker').aggro).toBe('alliance');
    expect(by('Dalaran Apprentice').aggro).toBe('horde');
    // The usual: both sides, it answers, 10 yards. A faction with a reputation reads the standing a race starts with (the Syndicate: Hated).
    expect(by('Defias Pillager')).toMatchObject({ faction: 17 });
    for (const k of ['aggro', 'assist', 'call'] as const) expect(by('Defias Pillager')[k]).toBeUndefined();
    expect(by('Syndicate Rogue').aggro).toBeUndefined();
    // A hostile beast answers no call: Durotar's tigers.
    expect(by('Durotar Tiger')).toMatchObject({ faction: 14, assist: false });
    expect(by('Durotar Tiger').aggro).toBeUndefined();
    expect(all.filter((m) => m.assist === false)).toHaveLength(550);
    expect([...new Set(all.map((m) => m.call))].sort()).toEqual([20, 5, undefined]);
    const p = loose();
    const at = zoneIndex(p, 'zone:12');
    Object.assign(p.zones[at].mobs[0], { aggro: 'both', assist: true, call: -1 });
    delete p.zones[at].mobs[1].faction;
    const errors = validateContent(p).join('\n');
    expect(errors).toContain(`zones[${at}].mobs[0].aggro: expected "alliance", "horde" or "none", not "both"`);
    expect(errors).toContain(`zones[${at}].mobs[0].assist: expected false, or nothing`);
    expect(errors).toContain(`zones[${at}].mobs[0].call: expected a whole number of yards`);
    expect(errors).toContain(`zones[${at}].mobs[1].faction: an imported monster has its faction template id`);
  });

  it('every dungeon and raid has its map, its packs, its bosses, each with its loot table and its level', () => {
    const p = loose();
    delete p.dungeons[0].layout;
    delete p.dungeons[1].packs;
    delete p.dungeons[2].bosses[0].loot;
    delete p.dungeons[3].packs[0].level;
    p.raids[0].bosses = [];
    delete p.raids[1].layout;
    const errors = validateContent(p).join('\n');
    expect(errors).toMatch(/dungeons\[0\]\.layout: expected its map/);
    expect(errors).toMatch(/dungeons\[1\]\.packs: expected a list/);
    expect(errors).toMatch(/dungeons\[2\]\.bosses\[0\]\.loot: expected a loot table id/);
    expect(errors).toMatch(/dungeons\[3\]\.packs\[0\]\.level: expected a level/);
    expect(errors).toMatch(/raids\[0\]\.bosses: expected 1 to 20 bosses/);
    expect(errors).toMatch(/raids\[1\]\.layout: expected its map/);
  });

  it('every pack of every dungeon and raid has one spot per monster', () => {
    for (const d of [...CONTENT.dungeons, ...CONTENT.raids]) {
      for (const [k, pack] of d.packs.entries()) {
        for (const [j, m] of pack.mobs.entries()) {
          expect(m.at?.length, `${d.id} pack ${k} mob ${j}`).toBe(m.n);
          for (const [x, y, f] of m.at!) {
            expect(x >= 0 && x <= 300 && y >= 0 && y <= 200).toBe(true);
            expect(Number.isInteger(f) && f >= 0 && f < d.layout.floors.length).toBe(true);
          }
        }
      }
    }
  });

  it('lists the path of a pack whose spots are cut short', () => {
    const p = loose();
    p.dungeons[0].packs[0].mobs[0].at.pop();
    expect(validateContent(p).join('\n')).toMatch(/dungeons\[0\]\.packs\[0\]\.mobs\[0\]\.at: expected one \[x, y, floor\]/);
  });
});

describe('the world’s raids', () => {
  it('validate the seven raids, all playable: their bosses with loot tables on a stored map, a weekly lockout', () => {
    expect(CONTENT.raids).toHaveLength(7);
    for (const r of CONTENT.raids) {
      expect(r.bosses.length, r.id).toBeGreaterThan(0);
      expect(r.lockout, r.id).toBe('week');
      expect([20, 40], r.id).toContain(r.size);
      expect(r.minLevel, r.id).toBe(60);
      for (const b of r.bosses) expect(CONTENT.lootTables[b.loot], `${r.id}: ${b.name}`).toBeTruthy();
      expect(r.layout.route.filter((n) => n.t === 'boss'), r.id).toHaveLength(r.bosses.length);
    }
    // A 40-man of 8 to 10 bosses: the balance script's first raid.
    expect(CONTENT.raids.some((r) => r.size === 40 && r.bosses.length >= 8 && r.bosses.length <= 10)).toBe(true);
  });
});
