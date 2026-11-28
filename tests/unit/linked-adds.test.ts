import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { RouteEntry } from '../../src/content/route-steps.ts';
import { AGGRO_LINK, mobsOf, type Creature, type InstSpawn } from '../../tools/import-cmangos/dungeons.ts';
import { capturedInput } from '../../tools/dungeon-routes/input.ts';
import { buildInstance } from '../../tools/dungeon-routes/store.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * A boss's adds are the monsters CMaNGOS links to it to fight together (creature_linking / creature_linking_template flags FLAG_AGGRO_ON_AGGRO 0x1 and
 * FLAG_TO_AGGRO_ON_AGGRO 0x2, CreatureLinkingMgr.h), never a link that only keeps trash from respawning once the boss is dead (0x400) or ties a despawn or a follow.
 * The world's bosses are checked against the committed routes; where local/ holds the dump, against the dump's own links.
 */

const bossOf = (id: string, name: string) => [...CONTENT.dungeons, ...CONTENT.raids].find((d) => d.id === id)!.bosses.find((b) => b.name === name)!;
const addsOf = (id: string, name: string) => (bossOf(id, name).adds ?? []).map((m) => `${CONTENT.creatures[m.id].name} x${m.n}`);

describe('the bosses’ adds in the world', () => {
  it('the bosses whose only ties are links that keep trash from respawning have no adds: Skeram, Kurinnaxx, Ayamiss, the Broodlord, Fankriss, Huhuran, Ossirian…', () => {
    for (const [raid, name] of [['raid:531', 'The Prophet Skeram'], ['raid:531', 'Fankriss the Unyielding'], ['raid:531', 'Princess Huhuran'], ['raid:509', 'Kurinnaxx'], ['raid:509', 'Ayamiss the Hunter'], ['raid:509', 'Ossirian the Unscarred'], ['raid:509', 'General Rajaxx'], ['raid:469', 'Broodlord Lashlayer'], ['raid:469', 'Vaelastrasz the Corrupt']] as const) {
      expect(bossOf(raid, name).adds, name).toBeUndefined();
    }
    // Archaedas's Earthen Guardians are tied by a despawn-on-death link (0x10), not an aggro one.
    expect(bossOf('dungeon:70', 'Archaedas').adds).toBeUndefined();
  });

  it('the bosses the dump links to aggro-together monsters have them: Drakkisath, Gehennas, Garr, Golemagg, the Naxxramas bosses, Thekal…', () => {
    expect(addsOf('dungeon:229:2', 'General Drakkisath')).toEqual(['Chromatic Elite Guard x2']);
    expect(addsOf('raid:409', 'Gehennas')).toEqual(['Flamewaker x2']);
    expect(addsOf('raid:409', 'Garr')).toEqual(['Firesworn x8']);
    expect(addsOf('raid:409', 'Golemagg the Incinerator')).toEqual(['Core Rager x2']);
    expect(addsOf('raid:533', 'Anub\'Rekhan')).toEqual(['Crypt Guard x2']); // 36 and 43 yards
    expect(addsOf('raid:533', 'Grand Widow Faerlina').sort()).toEqual(['Naxxramas Follower x2', 'Naxxramas Worshipper x4']);
    expect(addsOf('raid:533', 'Instructor Razuvious')).toEqual(['Deathknight Understudy x4']);
    expect(addsOf('raid:309', 'High Priest Thekal')).toEqual(['Zealot Lor\'Khan x1', 'Zealot Zath x1', 'Zulian Tiger x2']);
    // Within 45 yards only (config linkedAddRange): Tendris's eight Ironbark Protectors stand 143 to 269 yards away, trash before him; Ukorz keeps his four Guardians.
    expect(bossOf('dungeon:429:2', 'Tendris Warpwood').adds).toBeUndefined();
    expect(addsOf('dungeon:209', 'Chief Ukorz Sandscalp')).toEqual(['Sandfury Guardian x4']);
    expect(bossOf('raid:469', 'Razorgore the Untamed').adds).toBeUndefined();
    expect(bossOf('raid:531', 'Emperor Vek\'lor').adds).toBeUndefined();
    expect(addsOf('dungeon:349', 'Celebras the Cursed')).toEqual(['Corrupt Force of Nature x3']);
    expect(addsOf('dungeon:36', 'Mr. Smite')).toEqual(['Defias Blackguard x2']);
    expect(addsOf('dungeon:36', 'Edwin VanCleef')).toEqual(['Defias Blackguard x2']);
  });

  it('a lootless add (Garr’s Firesworn, no table of their own) fights with the empty table, and is a creature of the world', () => {
    for (const m of bossOf('raid:409', 'Garr').adds!) expect(m.loot).toBe('empty');
    expect(CONTENT.creatures['npc:12099']).toBeDefined();
    expect(CONTENT.lootTables.empty).toBeDefined();
  });

  it('Majordomo Executus comes with his script’s eight (config summonedAdds): four Flamewaker Elites and four Flamewaker Healers, with their tables and casts', () => {
    const b = bossOf('raid:409', 'Majordomo Executus');
    expect(b.adds).toEqual([{ id: 'npc:11664', loot: 'creature:11664', n: 4 }, { id: 'npc:11663', loot: 'creature:11663', n: 4 }]);
    expect(CONTENT.lootTables['creature:11664']).toBeDefined();
    expect(CONTENT.creatures['npc:11664'].casts?.map((c) => c.spell)).toEqual([20229, 20623, 20420]);
    expect(CONTENT.creatures['npc:11663'].casts?.map((c) => c.spell)).toEqual([20603, 21077]);
  });

  it('every add of every boss is a creature of the world with a table, and the displays it wears are the sheets the game loads', () => {
    for (const d of [...CONTENT.dungeons, ...CONTENT.raids]) {
      for (const b of d.bosses) for (const m of b.adds ?? []) {
        expect(CONTENT.creatures[m.id], `${d.id} ${b.name} ${m.id}`).toBeDefined();
        expect(CONTENT.lootTables[m.loot], `${d.id} ${b.name} ${m.id}`).toBeDefined();
      }
    }
  });
});

describe('mobsOf', () => {
  const look = { shape: 'humanoid' as const, color: '#aaaaaa', display: 1 };
  const c = (entry: number, lootId: number): Creature => ({ entry, name: `K${entry}`, minLevel: 60, maxLevel: 60, rank: 1, type: 7, lootId, trash: true, boss: false, look });
  const sp = (guid: number, entry: number, lootId: number): InstSpawn & { c: Creature } => ({ guid, map: 1, x: 0, y: 0, z: 0, entry, share: 1, c: c(entry, lootId) });

  it('leaves a kind with no table out of a pack, and keeps it in a boss’s adds with the empty table', () => {
    const pts = [sp(1, 10, 10), sp(2, 11, 0), sp(3, 11, 0)];
    expect(mobsOf(pts)).toEqual([{ id: 'npc:10', loot: 'creature:10', n: 1 }]);
    expect(mobsOf(pts, undefined, true)).toEqual([{ id: 'npc:10', loot: 'creature:10', n: 1 }, { id: 'npc:11', loot: 'empty', n: 2 }]);
  });

  it('the aggro-together flags are 0x1 and 0x2 only', () => {
    expect(AGGRO_LINK).toBe(0x3);
    for (const flag of [0x400, 0x10, 0x200, 0x2480, 0x1000]) expect(flag & AGGRO_LINK).toBe(0);
    for (const flag of [0x1, 0x2, 0x3, 0x7, 0x407, 0x487, 0x203]) expect(flag & AGGRO_LINK).not.toBe(0);
  });
});

describe.skipIf(!existsSync('local/cmangos') || !existsSync('local/client/dungeon-maps/maps.json'))('the bosses’ adds against the dump’s links', () => {
  const root = `${process.cwd().split(String.fromCharCode(92)).join('/')}/`;
  const routes = () => JSON.parse(readFileSync('tools/import-cmangos/routes.json', 'utf8')) as Record<string, RouteEntry>;

  it('every add a raid’s boss point holds is aggro-linked to its boss (a chain of links through another add included)', async () => {
    const input = await capturedInput(root);
    const byGuid = new Map(input.spawns.map((s) => [s.guid, s] as const));
    const bad: string[] = [];
    for (const [id, entry] of Object.entries(routes())) {
      if (!id.startsWith('raid:')) continue;
      for (const p of entry.route) {
        if (p.k !== 'boss' || !p.add?.length) continue;
        const map = input.spawns.find((s) => s.entry === p.entry)?.map;
        const bossGuids = new Set(input.spawns.filter((s) => s.entry === p.entry && s.map === map).map((s) => s.guid));
        const tied = new Set<number>();
        const tiedEntries = new Set<number>([p.entry!]);
        for (let pass = 0; pass < 4; pass++) {
          for (const l of input.links ?? []) if (l.flag & AGGRO_LINK && (bossGuids.has(l.master) || tied.has(l.master)) && byGuid.has(l.guid)) tied.add(l.guid);
          for (const g of tied) tiedEntries.add(byGuid.get(g)!.entry);
          for (const t of input.linkTemplates ?? []) if (t.flag & AGGRO_LINK && t.map === map && tiedEntries.has(t.master)) for (const s of input.spawns) if (s.entry === t.entry && s.map === map) tied.add(s.guid);
        }
        for (const g of p.add) if (!tied.has(g)) bad.push(`${id} boss ${p.entry} add ${g} (${byGuid.get(g)?.entry})`);
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it('the workshop’s default adds follow the same rule: Skeram’s Eradicators and Sentinels (a 0x400 link) are none, Drakkisath’s two guards are', async () => {
    const input = await capturedInput(root);
    const aq40 = buildInstance(input, 'raid:531').wing.bossAdds;
    expect(aq40[15263]).toBeUndefined();
    expect(aq40[15510]).toBeUndefined();
    const ubrs = buildInstance(input, 'dungeon:229:2').wing.bossAdds;
    expect(ubrs[10363]?.length).toBe(2);
    const mc = buildInstance(input, 'raid:409').wing.bossAdds;
    expect(mc[12259]?.length).toBe(2);
    expect(mc[12057]?.length).toBe(8);
    // Only a linked monster within linkedAddRange (45 yards) of its boss: Tendris's far Protectors are none.
    expect(buildInstance(input, 'dungeon:429:2').wing.bossAdds[11489]).toBeUndefined();
  }, 60_000);
});
