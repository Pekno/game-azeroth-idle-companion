import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CHR_OF_RACE } from '../../tools/lib/races.ts';
import { assertContent, BASE, buildContent, innOf, townOf, type Content, type World } from '../../src/content/index.ts';
import { nodeDisplays } from '../../src/content/displays.ts';
import type { Item } from '../../src/sim/types.ts';
import { Game } from '../../src/sim/game.ts';
import { simulate } from '../../src/sim/headless.ts';

import { buildWorld as buildWorldWith, poisonResolver, shapeOf, TABLES } from '../../tools/import-cmangos/build.ts';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { loadConfig, type ImportConfig } from '../../tools/import-cmangos/config.ts';
import type { MapsFile } from '../../tools/dungeon-maps/floors.ts';
import { checkDungeon, doorName, placeLayout, wingFloorBy } from '../../tools/import-cmangos/dungeons.ts';
import committed from '../../tools/import-cmangos/config.json' with { type: 'json' };
import { fitBounds, landMask, toCell, toWorld, type Bounds, type Pt } from '../../tools/import-cmangos/map-art.ts';
import { stanceLookup } from '../../tools/import-cmangos/people.ts';
import { lockBook } from '../../tools/import-cmangos/professions.ts';
import { formatReport, zoneDrops } from '../../tools/import-cmangos/report.ts';
import { setName } from '../../tools/import-cmangos/sets.ts';
import { heroSet } from '../../src/sim/sets.ts';
import { dropsOf, runChance } from '../../src/sim/wishlist.ts';
import type { Rgba } from '../../tools/lib/pixelize.ts';
import { createColumns, eachTuple, readDump } from '../../tools/import-cmangos/sql.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';

const FIXTURE = fileURLToPath(new URL('../fixtures/cmangos-mini.sql', import.meta.url));
/** The committed config: the real world's ids, levels, names and rules. */
const REAL = committed as unknown as ImportConfig;
/** Its rules, over the mini dump's invented zones, factions and instances. */
const CONFIG: ImportConfig = {
  ...REAL,
  continents: {},
  zones: [
    { id: 9001, map: 0, minLevel: 5, maxLevel: 10, name: 'Vallée d’essai', town: ' Bourg-d’Essai ' },
    { id: 9002, map: 0, minLevel: 10, maxLevel: 15, name: '', town: '' },
  ],
  // Every race starts in one of the two zones, as the game wants of a world.
  raceStart: { humain: 9001, nain: 9002, gnome: 9002, 'elfe-de-la-nuit': 9001, orc: 9001, 'mort-vivant': 9002, tauren: 9001, troll: 9002 },
  // The factions' names, like the zones'; 701 rewards one quest of 9002 only, under factionMinQuests.
  factions: { '700': ' Gardiens d’essai ', '701': 'Collinards' },
  factionMinQuests: 2,
  // The mini dump's healing potion: 3010, a heal spell (4 + 1 to 4 + 9), 30 pc, a 90 s category cooldown, nobody sells it at the inn;
  // its mana potion: 3011, a mana spell (9 + 1 to 9 + 11), 40 pc; vendor 130 sells both without limit (the merchant's).
  healingPotions: [3010],
  manaPotions: [3011],
  // 9011, a starting valley that is no zone of its own: its quests join 9001's.
  questZones: { '9011': 9001 },
  label: { k: 3, radius: 400, anchorReach: 1200 },
  worldMap: { cols: 40, rows: 20, radius: 60 },
  // 206 has no spawn: a boss a script summons, pinned.
  dungeons: [
    { map: 9100, minLevel: 20, maxLevel: 25, name: 'Caverne d’essai', bosses: [206] },
    { map: 9200, minLevel: 30, maxLevel: 33, name: 'Les Ailes', wings: [{ triggers: [7003], name: 'Ouest' }, { triggers: [7004], name: 'Est' }] },
  ],
};

const dump = await readDump([FIXTURE], new Set(TABLES));
/** The client's two suffix tables, in small: RandomProperty 612's two suffixes of the fixture (stat enchantments, type 5). */
const MINI_CLIENT = {
  // What every race × class of the base starts with: one weapon, a sword for those who can use it, else a staff.
  startOutfit: {
    columns: ['ID', 'ClassID', 'SexID', 'ItemID', 'RaceID'],
    rows: BASE.races.flatMap((r) => (r.classes ?? []).map((c) => {
      const id = Object.entries(CONFIG.classes).find(([, name]) => name === c)![0];
      return { ID: `${r.id}.${c}`, ClassID: id, SexID: '0', ItemID: CONFIG.weapons[7]?.includes(c) ? '2099,0,0' : '2098,0,0', RaceID: String(CHR_OF_RACE[r.id]) };
    })),
  },
  properties: { columns: ['ID', 'Name_lang', 'Enchantment'], rows: [{ ID: '5', Name_lang: 'of the Test', Enchantment: '11,0,0,0,0' }, { ID: '6', Name_lang: 'of the Mini', Enchantment: '11,12,0,0,0' }] },
  // The flight nodes: Stormwind-like (Alliance, in 9001), Orgrimmar-like (Horde, in 9002), one never shown (Flags 0), one off the two continents.
  taxi: {
    columns: ['ID', 'Name_lang', 'Pos', 'ContinentID', 'Flags', 'MountCreatureID'],
    rows: [
      { ID: '1', Name_lang: 'Hautebrume', Pos: '50,50,0', ContinentID: '0', Flags: '1', MountCreatureID: '0,541' },
      { ID: '2', Name_lang: 'Fortvent', Pos: '1005,1000,0', ContinentID: '0', Flags: '2', MountCreatureID: '2224,0' },
      { ID: '3', Name_lang: 'Hidden', Pos: '1005,1000,0', ContinentID: '0', Flags: '0', MountCreatureID: '541,541' },
      { ID: '4', Name_lang: 'Outland', Pos: '1005,1000,0', ContinentID: '530', Flags: '3', MountCreatureID: '541,541' },
    ],
  },
  // The Forge's tables: item levels 1 to 12 (every weapon multiplier 1, the armor's 2), and the qualities' modifiers.
  durabilityCosts: {
    columns: ['ID', 'WeaponSubClassCost', 'ArmorSubClassCost'],
    rows: Array.from({ length: 12 }, (_, i) => ({ ID: String(i + 1), WeaponSubClassCost: Array(21).fill('1').join(','), ArmorSubClassCost: Array(8).fill('2').join(',') })),
  },
  durabilityQuality: {
    columns: ['ID', 'Data'],
    rows: [['2', '0.6000000238418579'], ['4', '0.800000011920929'], ['6', '1'], ['8', '1.25'], ['10', '2.5']].map(([ID, Data]) => ({ ID, Data })),
  },
  // The people's tables: faction template 35 is a neutral town's (no side, no enemy), 14 the monsters' (hostile to both sides); displays 1105 (the vendor) and 1110 (the innkeeper, a quest giver) wear a human man and a goblin woman.
  factions: {
    columns: ['ID', 'Faction', 'Flags', 'FactionGroup', 'FriendGroup', 'EnemyGroup', 'Enemies', 'Friend'],
    rows: [
      { ID: '35', Faction: '35', Flags: '0', FactionGroup: '0', FriendGroup: '0', EnemyGroup: '0', Enemies: '0', Friend: '0' },
      { ID: '14', Faction: '14', Flags: '0', FactionGroup: '8', FriendGroup: '0', EnemyGroup: '6', Enemies: '0', Friend: '0' },
    ],
  },
  displays: {
    columns: ['ID', 'ModelID', 'ExtendedDisplayInfoID'],
    rows: [{ ID: '1105', ModelID: '1', ExtendedDisplayInfoID: '1' }, { ID: '1110', ModelID: '2', ExtendedDisplayInfoID: '3' }, { ID: '1101', ModelID: '3', ExtendedDisplayInfoID: '0' }],
  },
  displayExtras: {
    columns: ['ID', 'DisplayRaceID', 'DisplaySexID'],
    rows: [{ ID: '1', DisplayRaceID: '1', DisplaySexID: '0' }, { ID: '2', DisplayRaceID: '2', DisplaySexID: '1' }, { ID: '3', DisplayRaceID: '9', DisplaySexID: '1' }],
  },
  enchantments: {
    columns: ['ID', 'Name_lang', 'Effect', 'EffectPointsMin', 'EffectArg'],
    rows: [{ ID: '11', Name_lang: '+4 Stamina', Effect: '5,0,0', EffectPointsMin: '4,0,0', EffectArg: '7,0,0' }, { ID: '12', Name_lang: '+2 Agility', Effect: '5,0,0', EffectPointsMin: '2,0,0', EffectArg: '3,0,0' }],
  },
  // The nodes' locks: 38 a mining skill lock (skill 0), 29 an herbalism one, 77 a lock on a quest item (Type 1), no node's.
  locks: {
    columns: ['ID', 'Index', 'Skill', 'Type', 'Action'],
    rows: [
      { ID: '38', Index: '3,0,0,0,0,0,0,0', Skill: '0,0,0,0,0,0,0,0', Type: '2,0,0,0,0,0,0,0', Action: '0,0,0,0,0,0,0,0' },
      { ID: '29', Index: '2,0,0,0,0,0,0,0', Skill: '0,0,0,0,0,0,0,0', Type: '2,0,0,0,0,0,0,0', Action: '0,0,0,0,0,0,0,0' },
      { ID: '77', Index: '5,0,0,0,0,0,0,0', Skill: '0,0,0,0,0,0,0,0', Type: '1,0,0,0,0,0,0,0', Action: '0,0,0,0,0,0,0,0' },
    ],
  },
  // The twelve gathering spells' cast time indexes (28 3.2 s, 6 5 s, 5 2 s, 20 2.5 s, 14 3 s), their icons (the manifest's three files) and the client's icons.
  spellMisc: {
    columns: ['ID', 'DifficultyID', 'CastingTimeIndex', 'SpellIconFileDataID', 'SpellID'],
    rows: Object.entries({ 2575: [28, 136248], 2576: [28, 136248], 3564: [28, 136248], 10248: [28, 136248], 2366: [6, 136065], 2368: [6, 136065], 3570: [6, 136065], 11993: [6, 136065], 8613: [5, 134366], 8617: [20, 134366], 8618: [14, 134366], 10768: [14, 134366] }).map(([spell, [cast, icon]], i) => ({ ID: String(300000 + i), DifficultyID: '0', CastingTimeIndex: String(cast), SpellIconFileDataID: String(icon), SpellID: spell })),
  },
  castTimes: { columns: ['ID', 'Base'], rows: [{ ID: '28', Base: '3200' }, { ID: '6', Base: '5000' }, { ID: '5', Base: '2000' }, { ID: '20', Base: '2500' }, { ID: '14', Base: '3000' }] },
  manifest: { columns: ['ID', 'FileName', 'FilePath'], rows: [{ ID: '136248', FileName: 'TRADE_MINING.blp', FilePath: 'Interface/Icons/' }, { ID: '136065', FileName: 'SPELL_NATURE_NATURETOUCHGROW.blp', FilePath: 'Interface/Icons/' }, { ID: '134366', FileName: 'INV_MISC_PELT_WOLF_01.blp', FilePath: 'Interface/Icons/' }] },
  hasIcon: (_name: string) => true,
  // The instances' real floors, in small: 9100 on two floors split at x = 100 (the picture's box is the floor's), 9200 on one.
  dungeonMaps: {
    build: null,
    maps: {
      '9100': {
        floors: [
          { uiMap: 9901, name: 'Étage bas', n: 1, region: [-100, -200, -50, 100, 200, 50], rows: [{ group: 0, region: [-100, -200, -50, 100, 200, 50] }] },
          { uiMap: 9902, name: 'Étage haut', n: 2, region: [100.1, -200, -50, 400, 200, 50], rows: [{ group: 0, region: [100.1, -200, -50, 400, 200, 50] }] },
        ],
        groups: [],
        // The Encounter Journal's entry of the scripted boss 206, on the upper floor (0..1 across and down its picture).
        encounters: [{ name: 'Esprit invoqué', uiMap: 9902, u: 0.25, v: 0.5 }],
      },
      '9200': { floors: [{ uiMap: 9903, name: 'Les Ailes', n: 0, region: [-100, -100, -50, 1100, 100, 50], rows: [{ group: 0, region: [-100, -100, -50, 1100, 100, 50] }] }], groups: [] },
    },
  } as MapsFile,
};
const buildWorld = (...a: Parameters<typeof buildWorldWith>): ReturnType<typeof buildWorldWith> => buildWorldWith(a[0], a[1], a[2], null, MINI_CLIENT, { lenientBosses: true });
const { world, report } = buildWorld(dump.tables, CONFIG, 'test');
/**
 * The mini dump's world as the game's content: over the base, validated. The client's side (the zones' areas, the
 * achievements: tools/import-cmangos/achievements.ts, tested on the real world) is a stand-in here.
 */
const STONE_ITEMS: Record<string, Item> = Object.fromEntries(Object.values(CONTENT.spells).flatMap((s) => s.effects.flatMap((e) => (e.kind === 'conjureItem' ? [[e.item, CONTENT.items[e.item]] as const] : []))));
const contentOf = (o: World): Content =>
  assertContent(buildContent(BASE, {
    ...o,
    // The spells and the level tables come from the real world (the mini dump has none); its creatures lay over the real ones (the spells' summons, the hunters' pets).
    spells: CONTENT.spells,
    // (The warlock's conjured stones are items of the real world: the real spells name them.)
    items: { ...o.items, ...STONE_ITEMS },
    spellGroups: CONTENT.spellGroups,
    classSpells: CONTENT.classSpells,
    petSpells: CONTENT.petSpells,
    classLevels: CONTENT.classLevels,
    raceStats: CONTENT.raceStats,
    // The racials are the real world's (the base's racial texts name them; the mini dump has no racial spells).
    racials: CONTENT.racials,
    petStats: CONTENT.petStats,
    // The hunter pets are the real world's (its creatures carry `tame`; the mini dump has no client tables for them).
    hunterPets: CONTENT.hunterPets,
    // The lines name real talents: the trees come with them.
    talentTabs: CONTENT.talentTabs,
    talents: CONTENT.talents,
    talentPoints: CONTENT.talentPoints,
    // (Without their kill reputation: it names the real world's factions, which the mini world lacks.)
    creatures: { ...Object.fromEntries(Object.entries(CONTENT.creatures).map(([id, c]) => [id, { ...c, repOnKill: undefined }])), ...o.creatures },
    zones: o.zones.map((z) => ({ ...z, areas: z.areas.length ? z.areas : [{ id: 'area:1', name: 'Area' }] })),
    achievements: o.achievements.length ? o.achievements : [{ id: 'ach:6', title: 'Level 10', desc: 'Reach level 10.', points: 10, icon: 'achievement_level_10', cat: 'general', order: 1, crit: { t: 'level', n: 10 } }],
  }));
const zone = (id: number) => world.zones.find((z) => z.id === `zone:${id}`)!;
const mob = (z: number, entry: number) => zone(z).mobs.find((m) => m.id === `npc:${entry}@${z}`);

describe('SQL dump reader', () => {
  it('splits statements around comments, quotes and semicolons inside strings', () => {
    expect(dump.problems).toEqual([]);
    const ct = dump.tables.get('creature_template')!;
    const names = ct.rows.map((r) => r[1]);
    expect(names).toContain('Loup d’essai'.replace('’', "'"));
    expect(names).toContain("Bandit 'Sans-Nom'");
    expect(names).toContain('Marchand; ambulant');
    expect(dump.tables.get('creature')!.rows).toHaveLength(38);
  });

  it('parses tuples and CREATE TABLE columns', () => {
    const rows: unknown[][] = [];
    eachTuple(`(1,'a\\'b',NULL,-2.5,'c''d'),(2,"x\\ny",0x10,'')`, 0, (r) => rows.push(r));
    expect(rows).toEqual([[1, "a'b", null, -2.5, "c'd"], [2, 'x\ny', 16, '']]);
    expect(createColumns('CREATE TABLE `t` (`a` int, `b` decimal(10,2) NOT NULL, PRIMARY KEY (`a`), KEY `k` (`a`,`b`))')).toEqual(['a', 'b']);
  });

  it('counts every table when inspecting, and flags a schema that doesn’t fit', async () => {
    const all = await readDump([FIXTURE], new Set(), true);
    expect(all.tables.size).toBe(0);
    expect(all.counts.get('item_template')).toBe(43);
    expect(all.counts.get('areatrigger_teleport')).toBe(4);
    expect(all.counts.get('creature_zone')).toBeUndefined();
  });
});

describe('import build', () => {
  it('weights spawn points: pools, random entries, spawn groups, respawn, seasonal spawns', () => {
    // 3 plain dens, one at twice the reference respawn (½), two dens of a 1-of-2 pool (½ each); the seasonal one is out.
    expect(mob(9001, 101)?.weight).toBeCloseTo(4.5, 3);
    // 2 plain camps and a "1 of 2" spawn group.
    expect(mob(9001, 102)?.weight).toBeCloseTo(3, 3);
    // A rare on a 2 h to 3 h timer: its point counts fully while it is up (no respawn damping), its mean timer kept.
    expect(mob(9001, 103)?.weight).toBeCloseTo(1, 3);
    expect(mob(9001, 103)?.respawn).toBe(9000);
    expect(mob(9001, 103)?.rank).toBe('rare');
    // The others have no timer: they are always up.
    expect(zone(9001).mobs.filter((m) => m.respawn).map((m) => m.id)).toEqual(['npc:103@9001']);
    expect(mob(9001, 104)?.rank).toBe('elite');
    expect([mob(9001, 108)?.weight, mob(9001, 109)?.weight]).toEqual([0.5, 0.5]);
    expect(mob(9002, 107)?.weight).toBeCloseTo(3, 3);
  });

  it('labels zones from quest anchors and neighbours, and leaves NPCs and critters out', () => {
    expect(report.labeled).toEqual({ creatureZone: 0, neighbours: 18, unlabeled: 0 });
    expect(zone(9001).mobs.map((m) => m.id).sort()).toEqual(['npc:101@9001', 'npc:102@9001', 'npc:103@9001', 'npc:104@9001', 'npc:108@9001', 'npc:109@9001']);
    expect(report.excluded).toMatchObject({ 'NPC (vendor, quest giver, trainer…)': 1, 'critter or totem': 1 });
  });

  it('takes the locale’s names, gold, shapes and quests in the order they open (MinLevel, not red), then level order', () => {
    expect(mob(9001, 101)).toMatchObject({ name: 'Loup traduit', gold: [0, 0], loot: 'creature:101' });
    expect(mob(9001, 102)).toMatchObject({ name: "Bandit 'Sans-Nom'", gold: [5, 15], shape: 'humanoid' });
    // A body from the creature family (4, bear), else a beast is a wolf.
    expect(mob(9001, 103)?.shape).toBe('bear');
    // Its display id: the first non-zero of ModelId1..4.
    expect(mob(9001, 101)?.display).toBe(1101);
    expect(mob(9001, 101)?.shape).toBe('wolf');
    // The valley's quest (its subzone mapped to 9001 by the config) comes first, by level: a new hero's first. Sans
    // faction (8) asks level 9 (its MinLevel): after Bandits (9), open from 5 (red to a hero under it).
    expect(zone(9001).quests.map((q) => [q.name, q.level, q.minLevel])).toEqual([["Le vallon d'essai", 2, undefined], ["Les loups d'essai", 6, undefined], ['Bandits', 9, undefined], ['Sans faction', 8, 9]]);
    expect(zone(9001).name).toBe('Vallée d’essai');
    expect(zone(9002).name).toBe('Zone 9002');
    // The Town's name from the config, like the zone's; none given, the game falls back to the inn's.
    expect(zone(9001).town).toBe('Bourg-d’Essai');
    expect(zone(9002).town).toBeUndefined();
    expect(townOf(zone(9002))).toBe(innOf(zone(9002)));
    expect(world.hero.startZone).toEqual({
      humain: 'zone:9001', nain: 'zone:9002', gnome: 'zone:9002', 'elfe-de-la-nuit': 'zone:9001',
      orc: 'zone:9001', 'mort-vivant': 'zone:9002', tauren: 'zone:9001', troll: 'zone:9002',
    });
  });

  it('gives a zone the reputation faction the most of its quests reward, and each quest what it gives it', () => {
    // 9001: two quests reward 700 (the class quest is left out), 500 also 701 once; one rewards none.
    expect(zone(9001).factions).toEqual({ alliance: 'faction:700', horde: 'faction:700' });
    expect(zone(9001).quests.map((q) => q.rep)).toEqual([undefined, { 'faction:700': 250 }, { 'faction:700': 75 }, undefined]);
    // 9002: one quest rewards 701, fewer than factionMinQuests: no faction, and its quests carry no reputation.
    expect(zone(9002).factions).toBeUndefined();
    expect(zone(9002).quests.every((q) => q.rep === undefined)).toBe(true);
    expect(world.reputations).toEqual({ 'faction:700': { id: 'faction:700', name: 'Gardiens d’essai', zones: ['zone:9001'] } });
    // The world validates with it, and the hero earns it there.
    const content = contentOf(world);
    const g = new Game({ seed: 4, content, save: trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) });
    expect(g.zoneDef().id).toBe('zone:9001');
    simulate(g, 6 * 60_000);
    expect(g.player.reputations['faction:700']).toBeGreaterThan(0);
    // The report lists the zones' factions, and what a quest gives on average.
    const text = formatReport(report, world);
    expect(text).toContain('Reputation factions: 1, held by 1 of 2 zones');
    expect(text).toContain('Reputation: Gardiens d’essai');
    // Without a name in the config, « Faction <id> ».
    const bare = buildWorld(dump.tables, { ...CONFIG, factions: {} }, 'test').world;
    expect(bare.reputations['faction:700']?.name).toBe('Faction 700');
  });

  it("reads who a faction attacks on sight and whether it answers a call for help, by CMaNGOS's rules", () => {
    const columns = ['ID', 'Faction', 'Flags', 'FactionGroup', 'FriendGroup', 'EnemyGroup', 'Enemies', 'Friend'];
    const row = (ID: number, Faction: number, Flags: number, EnemyGroup: number, FriendGroup = 0, Enemies = '0,0,0,0') => ({ ID: String(ID), Faction: String(Faction), Flags: String(Flags), FactionGroup: '8', FriendGroup: String(FriendGroup), EnemyGroup: String(EnemyGroup), Enemies, Friend: '0,0,0,0' });
    const reps = {
      columns: ['ID', 'ReputationIndex', 'ReputationBase', 'ReputationRaceMasks0', 'ReputationRaceMasks1', 'ReputationRaceMasks2', 'ReputationRaceMasks3'],
      rows: [
        // Timbermaw-like: every race starts Hostile. Gelkis-like: Neutral. Stormwind-like: the Horde Hated, the Alliance not. No reputation: index -1.
        { ID: '576', ReputationIndex: '35', ReputationBase: '-3500,0,0,0', ReputationRaceMasks0: '255,0', ReputationRaceMasks1: '0,0', ReputationRaceMasks2: '0,0', ReputationRaceMasks3: '0,0' },
        { ID: '92', ReputationIndex: '2', ReputationBase: '2000,0,0,0', ReputationRaceMasks0: '255,0', ReputationRaceMasks1: '0,0', ReputationRaceMasks2: '0,0', ReputationRaceMasks3: '0,0' },
        { ID: '72', ReputationIndex: '19', ReputationBase: '3100,-42000,4000,0', ReputationRaceMasks0: '76,0', ReputationRaceMasks1: '178,0', ReputationRaceMasks2: '1,0', ReputationRaceMasks3: '0,0' },
        { ID: '14', ReputationIndex: '-1', ReputationBase: '0,0,0,0', ReputationRaceMasks0: '0,0', ReputationRaceMasks1: '0,0', ReputationRaceMasks2: '0,0', ReputationRaceMasks3: '0,0' },
      ],
    };
    const rows = [
      row(14, 14, 0, 1), // a monster: any player, answers no call
      row(17, 15, 1, 1), // the Defias: any player, answers
      row(118, 71, 1, 2), // the Forsaken of Ashenvale: the Alliance
      row(76, 61, 1, 4), // Dalaran: the Horde
      row(189, 7, 0x400, 0), // a boar: nobody, flees a call
      row(36, 32, 0x401, 0), // a trogg of the starting valley: nobody, and its flee flag wins
      row(700, 576, 1, 0, 8), // a reputation faction, Hostile at the start
      row(701, 92, 1, 0, 8), // one Neutral at the start
      row(702, 72, 1, 0, 2), // Stormwind: the Horde
      row(703, 0, 1, 1), // no faction: neutral to all
    ];
    const of = stanceLookup({ columns, rows }, reps);
    expect(of(14)).toEqual({ aggro: 'both', assist: false });
    expect(of(17)).toEqual({ aggro: 'both', assist: true });
    expect(of(118)).toEqual({ aggro: 'alliance', assist: true });
    expect(of(76)).toEqual({ aggro: 'horde', assist: true });
    expect(of(189)).toEqual({ aggro: 'none', assist: false });
    expect(of(36)).toEqual({ aggro: 'none', assist: false });
    expect(of(700)).toEqual({ aggro: 'both', assist: true });
    expect(of(701)).toEqual({ aggro: 'none', assist: true });
    expect(of(702)).toEqual({ aggro: 'horde', assist: true });
    expect(of(703)!.aggro).toBe('none');
    expect(of(999)).toBeNull();
    // Without Faction.csv no faction has a reputation: 700 has no enemy group, so it attacks nobody.
    expect(stanceLookup({ columns, rows })(700)!.aggro).toBe('none');
    // An enemy list naming one race of a side: the import stops rather than pick.
    expect(() => stanceLookup({ columns, rows: [row(704, 99, 0, 0, 0, '1,0,0,0')] })).toThrow(/FactionTemplate 704: the alliance's races are not all met the same way/);
    // The mini world's monsters: faction 14 of the mini client (hostile to both sides, Flags 0: it answers no call).
    const wolf = world.zones[0].mobs.find((m) => m.id.startsWith('npc:101@'))!;
    expect(wolf).toMatchObject({ faction: 14, assist: false });
    expect(wolf.aggro).toBeUndefined();
    expect(wolf.call).toBeUndefined();
  });

  it('gives each creature a body: its family, else its type, else what its name says', () => {
    expect(shapeOf(3, 1, 'Forest Spider')).toBe('spider');
    expect(shapeOf(20, 1, 'Scorpid Worker')).toBe('scorpion');
    expect(shapeOf(7, 1, 'Carrion Vulture')).toBe('bird');
    expect(shapeOf(0, 1, 'Mottled Boar')).toBe('boar');
    expect(shapeOf(0, 1, 'Mountain Goat')).toBe('goat');
    expect(shapeOf(0, 7, 'Kobold Vermin')).toBe('kobold');
    expect(shapeOf(0, 7, 'Murloc Forager')).toBe('murloc');
    expect(shapeOf(0, 7, 'Defias Thug')).toBe('humanoid');
    // A humanoid named like a beast stays a humanoid.
    expect(shapeOf(0, 7, 'Bear Clan Hunter')).toBe('humanoid');
    expect(shapeOf(0, 6, 'Rattlecage Skeleton')).toBe('undead');
    expect(shapeOf(0, 4, 'Rockwing Gargoyle')).toBe('elemental');
    expect(shapeOf(0, 4, 'Cloned Ooze')).toBe('ooze');
    expect(shapeOf(0, 2, 'Black Whelp')).toBe('lizard');
    expect(shapeOf(0, 1, 'Fire Beetle')).toBe('wolf');
  });

  it('keeps the loot semantics: rows, groups, references with times, quest rows', () => {
    expect(world.lootTables!['creature:101']).toEqual({
      rows: [
        { chance: 60, item: 'item:2001' },
        { chance: 30, item: 'item:2002', min: 1, max: 2 },
        { chance: 50, item: 'item:2003', quest: true },
        { chance: 5, ref: 'ref:900', times: 2 },
      ],
    });
    expect(world.lootTables!['creature:102']).toEqual({
      rows: [{ chance: 10, item: 'item:2007', cond: 'cond:5' }],
      groups: [
        [{ chance: 0, item: 'item:2004' }, { chance: 0, item: 'item:2005' }],
        [{ chance: 25, item: 'item:2006' }, { chance: 25, item: 'item:2010' }],
      ],
    });
    expect(world.lootTables!['ref:900']).toEqual({ groups: [[{ chance: 0, item: 'item:2008' }, { chance: 0, item: 'item:2009' }]] });
    expect(report.skipped).toMatchObject({ 'items missing from item_template': 1 });
    // The row with a condition keeps it, folded into the world's conditions (an item the world has, held); the seasonal one is counted apart.
    expect(world.conditions).toEqual({ 'cond:5': { holds: 'item:2001', count: 1 } });
    expect(report.conditions).toMatchObject({ rows: 2, seasonal: 1, early: {}, late: {}, alwaysTrue: 0, kept: { item: 1 }, conditions: 1 });
    // A row only a holiday drops is left out, like a seasonal spawn.
    expect(report.skipped).toMatchObject({ 'seasonal loot rows (a holiday or a world event), left out': 1 });
    expect(world.lootTables!['creature:204'].rows).toBeUndefined();
  });

  it('maps items onto the paper doll and the game’s classes', () => {
    const I = world.items!;
    expect(I['item:2004']).toMatchObject({ slot: 'chest', kind: 'chest', type: 'Cuir', quality: 'green', level: 9, req: 4, armor: 40, stats: [{ stat: 'Agilité', v: 3 }] });
    expect(I['item:2004'].use.sort()).toEqual(['Chaman', 'Chasseur', 'Druide', 'Voleur']);
    expect(I['item:2005']).toMatchObject({ slot: 'weapon', hand: 'one', kind: 'sword', type: 'Épée', dmg: { min: 6, max: 12, speed: 2.2 } });
    expect(I['item:2006'].use.sort()).toEqual(['Guerrier', 'Paladin']);
    expect(I['item:2008'].use).toContain('Chasseur');
    expect(I['item:2009']).toMatchObject({ slot: 'weapon', hand: 'two', kind: 'staff', use: ['Druide'], only: ['Druide'] });
    expect(I['item:2010']).toMatchObject({ slot: 'back', kind: 'cloak' });
    expect(I['item:2010'].use).toHaveLength(9);
    expect(I['item:2010'].only).toBeUndefined();
    expect(I['item:2001']).toMatchObject({ kind: 'junk', quality: 'gray' });
    expect(I['item:2001'].slot).toBeUndefined();
    expect(I['item:2002'].kind).toBe('cloth');
    // Stacks as the template says (what waits in the bag for the innkeeper); gear doesn't.
    expect([I['item:2001'].stack, I['item:2002'].stack, I['item:2004'].stack]).toEqual([5, 20, undefined]);
    // The zones' 10, the boss's blade, the two set pieces the instance drops, the third piece of their set, the
    // quests' gloves and dagger, the six trade goods the nodes and the wolf's skin give, the innkeeper's potion and her
    // four meals, the merchant's three bags.
    // (The mini dump has no MaxDurability column, and too few kinds of gear for the procedural items' table: the real import stops on that.)
    expect(report.items).toEqual({ total: 34, randomSuffix: 1, legendary: 0, withEffects: 0, effectLines: 0, unmappedAuras: {}, durable: 0, procMissing: expect.any(Array) });
    expect(report.items.procMissing.length).toBeGreaterThan(0);
    // RandomProperty 612's two suffixes: the dump's chances as weights, the client's names, stat enchantments as stats.
    expect(I['item:2008'].suffixPool).toBe('pool:612');
    expect(world.suffixPools).toEqual({ 'pool:612': [['suffix:5', 60], ['suffix:6', 40]] });
    expect(world.suffixes).toEqual({
      'suffix:5': { name: 'of the Test', stats: [{ stat: 'Endurance', v: 4 }] },
      'suffix:6': { name: 'of the Mini', stats: [{ stat: 'Endurance', v: 4 }, { stat: 'Agilité', v: 2 }] },
    });
  });

  it('gives the quests Classic’s rewards, texts and givers: gear given or to choose, food and drink, the rest left out', () => {
    const q = (z: number, name: string) => zone(z).quests.find((x) => x.name === name)!;
    const wolves = q(9001, "Les loups d'essai");
    expect(wolves.reward).toEqual({ items: ['item:2016'] });
    // Its giver, a creature (an entry without a template has no name: passed over), and its texts: raw, CRLF made LF, trimmed.
    expect(wolves.giver).toBe("Aubergiste d'essai");
    expect(wolves.text).toEqual({
      details: 'Salut, $N. Des loups rôdent autour du bourg.\n$B$BUn $Gguerrier:guerrière; comme toi saura les chasser.',
      objectives: "Tuez 4 Loups d'essai.",
      reward: 'Merci, $N ! Prends ces gants.',
    });
    // A choice of two pieces of gear (the jerky offered beside them is left out), from a wanted poster; no text, none written.
    const bandits = q(9001, 'Bandits');
    expect(bandits.reward).toEqual({ choices: ['item:2016', 'item:2017'] });
    expect(bandits.giver).toBe('Avis de recherche');
    expect(bandits.text).toBeUndefined();
    // Five jerkies to the supplies, the potion left out; a quest that gives nothing has {}.
    expect(q(9002, 'Collines').reward).toEqual({ food: 5 });
    expect(q(9002, 'Collines').text).toEqual({ details: 'Les collines sont dangereuses.' });
    expect(q(9001, 'Sans faction').reward).toEqual({});
    // A quest an item starts: the item is its giver.
    expect(q(9001, 'Sans faction').giver).toBe("Ordres d'essai");
    expect(q(9002, 'Collines').giver).toBeUndefined();
    for (const z of world.zones) for (const x of z.quests) expect(x.reward, x.name).toBeDefined();
    // The gear is imported like a table's items, with its slot; the food and the potion aren't.
    expect(world.items!['item:2016']).toMatchObject({ slot: 'hands', kind: 'gloves', type: 'Cuir', quality: 'green', price: 60 });
    expect(world.items!['item:2016'].use).toContain('Druide');
    expect(world.items!['item:2017']).toMatchObject({ slot: 'weapon', hand: 'one', kind: 'dagger', quality: 'white' });
    expect(world.items!['item:3007']).toBeUndefined();
    expect(world.items!['item:3008']).toBeUndefined();
    // The jerky sold by no innkeeper leaves the supplies' tiers as they were (checked above).
    // The report's tallies, per zone and in all.
    const tally = (z: number) => report.zones.find((x) => x.id === z)!.questRewards;
    expect(tally(9001)).toEqual({ subzone: 1, gear: 3, choice: 1, supplies: 0, text: 2, giver: 3, giverLook: 1, dropped: { 'food or drink offered beside gear': 1 }, gated: { reputation: 0, exclusive: 0, exchange: 0, waiting: 0 } });
    expect(tally(9002)).toEqual({ subzone: 0, gear: 0, choice: 0, supplies: 1, text: 1, giver: 0, giverLook: 0, dropped: { 'consumables (no food or drink)': 1 }, gated: { reputation: 0, exclusive: 0, exchange: 0, waiting: 0 } });
    const text = formatReport(report, world);
    expect(text).toContain('  Quests: 4 (1 from its subzones) · 3 give gear (1 a choice) · 0 food or drink · 2 with their text · 3 with their giver (1 drawn as a character) · left out: 1 food or drink offered beside gear');
    expect(text).toContain('  Quests: 1 · 0 give gear (0 a choice) · 1 food or drink · 1 with their text · 0 with their giver (0 drawn as a character) · left out: 1 consumables (no food or drink)');
    expect(text).toContain(
      "Quests: 5 in 2 zones (1 from their subzones, the config's questZones); 3 give gear (1 a choice of it), 1 food or drink; 3 carry their text, 3 their giver (1 drawn as a character). " +
        "Their gear: 2 items (1 white, 1 green). Reward items left out: 1 consumables (no food or drink), 1 food or drink offered beside gear. Classic's gates: none.",
    );
    // The world validates with them.
    expect(() => contentOf(world)).not.toThrow();
  });

  it('keeps Classic’s gates: a faction the world doesn’t keep, a gear exchange; a standing waits, last; an exclusive group stays whole, as data', () => {
    // The mini dump's quests with the gate columns (none asked), and six more of 9001's: 510 asks Friendly with 700
    // (9001's faction), 511 a standing with 910 (no zone's), 512 and 513 share an exclusive group (513 gives the dagger),
    // 514 is a repeatable exchange of the gloves, 515 a repeatable delivery of two jerkies.
    const qt = dump.tables.get('quest_template')!;
    const extra = ['RequiredMinRepFaction', 'RequiredMinRepValue', 'ExclusiveGroup', 'SpecialFlags'];
    const columns = [...qt.columns, ...extra];
    const row = (o: Record<string, string | number>) => columns.map((c) => o[c] ?? (['Title', 'Details', 'Objectives', 'OfferRewardText'].includes(c) ? '' : 0));
    const tables = new Map(dump.tables);
    tables.set('quest_template', {
      columns,
      rows: [
        ...qt.rows.map((r) => [...r, 0, 0, 0, 0]),
        row({ entry: 510, ZoneOrSort: 9001, QuestLevel: 9, Title: 'Gardiens fidèles', RequiredMinRepFaction: 700, RequiredMinRepValue: 3000 }),
        row({ entry: 511, ZoneOrSort: 9001, QuestLevel: 8, Title: 'Le chemin du temps', RequiredMinRepFaction: 910 }),
        row({ entry: 512, ZoneOrSort: 9001, QuestLevel: 7, Title: 'Par la ruse', ExclusiveGroup: 512 }),
        row({ entry: 513, ZoneOrSort: 9001, QuestLevel: 7, Title: 'Par la force', ExclusiveGroup: 512, RewItemId1: 2017, RewItemCount1: 1 }),
        row({ entry: 514, ZoneOrSort: 9001, QuestLevel: 9, Title: 'Échange d’insignes', SpecialFlags: 1, RewItemId1: 2016, RewItemCount1: 1 }),
        row({ entry: 515, ZoneOrSort: 9001, QuestLevel: 9, Title: 'Livraison répétée', SpecialFlags: 1, RewItemId1: 3007, RewItemCount1: 2 }),
      ],
    });
    const { world: o, report: r } = buildWorld(tables, CONFIG, 'test');
    const qs = o.zones.find((z) => z.id === 'zone:9001')!.quests;
    // The others in the order they open; the one asking a standing last, with it. The exclusive group's two quests are both there.
    expect(qs.map((q) => q.name)).toEqual(["Le vallon d'essai", "Les loups d'essai", 'Par la ruse', 'Par la force', 'Bandits', 'Livraison répétée', 'Sans faction', 'Gardiens fidèles']);
    expect(qs.filter((q) => q.exclusive).map((q) => [q.name, q.exclusive])).toEqual([['Par la ruse', 'x:512'], ['Par la force', 'x:512']]);
    expect(qs.at(-1)!.minRep).toEqual({ faction: 'faction:700', min: 3000 });
    expect(qs.filter((q) => q.minRep)).toHaveLength(1);
    expect(qs.find((q) => q.name === 'Livraison répétée')!.reward).toEqual({ food: 2 });
    // The report's tallies leave the quests left out aside (513's dagger), and say why they are out.
    const t = r.zones.find((z) => z.id === 9001)!.questRewards;
    expect(t).toMatchObject({ gear: 4, choice: 1, supplies: 1, gated: { reputation: 1, exclusive: 0, exchange: 1, waiting: 1 } });
    expect(formatReport(r, o)).toContain(' · gates: 2 left out (1 for a faction the world doesn’t keep, 1 repeatable exchanges of gear), 1 wait for a standing');
    // The world validates with it.
    expect(() => contentOf(o)).not.toThrow();
  });

  it('lets the general bags through as quest rewards, given or to choose; the soul bags and quivers stay left out', () => {
    // 516 gives a general bag (3103), a soul bag (3104) and a quiver (3106) and a choice of two general bags (3102, 3105); 517 is a repeatable exchange of a bag.
    const qt = dump.tables.get('quest_template')!;
    const columns = [...qt.columns, 'SpecialFlags'];
    const row = (o: Record<string, string | number>) => columns.map((c) => o[c] ?? (['Title', 'Details', 'Objectives', 'OfferRewardText'].includes(c) ? '' : 0));
    const tables = new Map(dump.tables);
    tables.set('quest_template', {
      columns,
      rows: [
        ...qt.rows.map((r) => [...r, 0]),
        row({ entry: 516, ZoneOrSort: 9001, QuestLevel: 6, Title: 'Le sac promis', RewItemId1: 3103, RewItemCount1: 1, RewItemId2: 3104, RewItemCount2: 1, RewItemId3: 3106, RewItemCount3: 1, RewChoiceItemId1: 3102, RewChoiceItemCount1: 1, RewChoiceItemId2: 3105, RewChoiceItemCount2: 1 }),
        row({ entry: 517, ZoneOrSort: 9001, QuestLevel: 6, Title: 'Échange de sacs', SpecialFlags: 1, RewItemId1: 3101, RewItemCount1: 1 }),
      ],
    });
    const { world: o, report: r } = buildWorld(tables, CONFIG, 'test');
    const qs = o.zones.find((z) => z.id === 'zone:9001')!.quests;
    expect(qs.find((q) => q.name === 'Le sac promis')!.reward).toEqual({ items: ['item:3103'], choices: ['item:3102', 'item:3105'] });
    expect(qs.some((q) => q.name === 'Échange de sacs')).toBe(false);
    // The bag given is an item of the world, though only the quest names it; the left-out ones are counted by what they are.
    expect(o.items['item:3103']).toMatchObject({ kind: 'bag', slots: 10 });
    const t = r.zones.find((z) => z.id === 9001)!.questRewards;
    expect(t).toMatchObject({ gear: 4, choice: 2, dropped: { 'special bags (soul, herb, enchanting…)': 1, quivers: 1 }, gated: { exchange: 1 } });
    expect(formatReport(r, o)).toContain('left out: 1 food or drink offered beside gear, 1 quivers, 1 special bags (soul, herb, enchanting…)');
    expect(() => contentOf(o)).not.toThrow();
  });

  it('keeps a quest every class but one gets (Vile Familiars: all but the Warlock), a class quest stays out', () => {
    const qt = dump.tables.get('quest_template')!;
    const mask = qt.columns.indexOf('RequiredClasses');
    const names = (m: number) => {
      const tables = new Map(dump.tables);
      tables.set('quest_template', { columns: qt.columns, rows: qt.rows.map((r) => (r[0] === 503 ? r.map((v, i) => (i === mask ? m : v)) : r)) });
      return buildWorld(tables, CONFIG, 'test').world.zones.find((z) => z.id === 'zone:9001')!.quests.map((q) => q.name);
    };
    // 1247: the nine classes' bits less the Warlock's (256); 384: the Mage and the Warlock only.
    expect(names(1247)).toContain('Quête de classe');
    expect(names(384)).not.toContain('Quête de classe');
    expect(zone(9001).quests.map((q) => q.name)).not.toContain('Quête de classe');
  });

  it('leaves a zone with no quest at all with an empty list (no made-up hunt), and validates', () => {
    // 9002's only quest made a profession quest (left out of the list, still an anchor).
    const qt = dump.tables.get('quest_template')!;
    const skill = qt.columns.indexOf('RequiredSkill');
    const tables = new Map(dump.tables);
    tables.set('quest_template', { columns: qt.columns, rows: qt.rows.map((r) => (r[0] === 502 ? r.map((v, i) => (i === skill ? 1 : v)) : r)) });
    const { world: o, report: r } = buildWorld(tables, CONFIG, 'test');
    expect(o.zones.find((z) => z.id === 'zone:9002')!.quests).toEqual([]);
    expect(() => contentOf(o)).not.toThrow();
    expect(r.zones.find((z) => z.id === 9002)!.questRewards).toEqual({ subzone: 0, gear: 0, choice: 0, supplies: 0, text: 0, giver: 0, giverLook: 0, dropped: {}, gated: { reputation: 0, exclusive: 0, exchange: 0, waiting: 0 } });
  });

  it('puts a starting valley’s quests in their zone, the config’s questZones, and reports the quests no zone takes', () => {
    // Its reward, texts and reputation go through the same pipeline as the zone's own quests.
    const valley = zone(9001).quests[0];
    expect(valley).toMatchObject({ name: "Le vallon d'essai", level: 2, reward: { items: ['item:2017'] }, text: { details: 'Bienvenue au vallon, $N.' } });
    expect(valley!.rep).toBeUndefined();
    // 9099 is no zone of the config: its quest is reported, the class quest there isn't counted; unmapped, 9011 would be too.
    expect(report.unplacedQuests).toEqual([{ zone: 9099, quests: 1, sample: 'Ailleurs' }]);
    expect(formatReport(report, world)).toContain('by id, the most first: 9099 1 (« Ailleurs »).');
    const { world: o, report: r } = buildWorld(dump.tables, { ...CONFIG, questZones: {} }, 'test');
    expect(o.zones.find((z) => z.id === 'zone:9001')!.quests.map((q) => q.name)).not.toContain("Le vallon d'essai");
    expect(r.unplacedQuests).toEqual([{ zone: 9011, quests: 1, sample: "Le vallon d'essai" }, { zone: 9099, quests: 1, sample: 'Ailleurs' }]);
    // The committed config maps the six starting valleys to their zones, which its zones list holds.
    expect(REAL.questZones).toEqual({ '9': 12, '363': 14, '132': 1, '188': 141, '220': 215, '154': 85, '1769': 618 });
    for (const z of Object.values(REAL.questZones!)) expect(REAL.zones.some((x) => x.id === z), String(z)).toBe(true);
  });

  it('takes the innkeepers’ bread and water by level, named in the locale, with what one restores and over how long', () => {
    // The vendor 105 carries the innkeeper flag too, but his menu has no binder option: only 110 is an innkeeper (`innkeeperRule`).
    expect(report.innkeepers).toBe(1);
    // Their spells' Food and Drink auras: floor((points + dice) × seconds / 5 s). The milk's spell is missing: neither.
    expect(world.supplies).toEqual({
      food: [{ level: 1, name: "Pain d'essai", heal: 61, seconds: 18, item: 'item:3001' }, { level: 5, name: 'Pain tout frais', heal: 243, seconds: 21, item: 'item:3004' }],
      drink: [{ level: 1, name: "Eau d'essai", heal: 151, seconds: 18, item: 'item:3003' }, { level: 5, name: "Lait d'essai", item: 'item:3005' }],
      // The config's healing potions, read from the dump: BuyPrice, the spell's heal (EffectBasePoints1 + dice to + EffectDieSides1), the category's cooldown.
      potion: [{ level: 1, name: "Potion de vie d'essai", price: 30, heal: 5, healMax: 13, cooldownMs: 90000, item: 'item:3010', sold: true }],
      // The config's mana potions, read the same way from a spell giving mana (SPELL_EFFECT_ENERGIZE of POWER_MANA).
      mana: [{ level: 1, name: "Potion de mana d'essai", price: 40, heal: 10, healMax: 20, cooldownMs: 90000, item: 'item:3011', sold: true }],
    });
    // The potion is an item of the world (its icon, the looted ones of the line), though no table drops it; the meals too (their icon).
    expect(world.items!['item:3010']).toMatchObject({ kind: 'potion', name: "Potion de vie d'essai" });
    expect(world.items!['item:3004']).toMatchObject({ name: 'Pain tout frais' });
    const content = contentOf(world);
    expect(content.supplies).toEqual(world.supplies);
    const text = formatReport(report, world);
    expect(text).toContain("food Pain d'essai (1, 61 life / 18 s), Pain tout frais (5, 243 life / 21 s)");
    expect(text).toContain("drink Eau d'essai (1, 151 mana / 18 s), Lait d'essai (5).");
    expect(text).toContain("Healing potions (the config's healingPotions): Potion de vie d'essai (1, 5-13 life, 30 cp, 90 s, sold).");
    expect(text).toContain("Mana potions (the config's manaPotions): Potion de mana d'essai (1, 10-20 mana, 40 cp, 90 s, sold).");
  });

  it('makes a bag of a general container (class 1 subclass 0) with its cells, and leaves the soul bags and quivers junk', () => {
    // The merchant's three bags are items of the world with their cells, no slot on the doll; the dump's price is no stack of one (the item's own `price` is SellPrice).
    expect(world.items!['item:3101']).toMatchObject({ kind: 'bag', slots: 6, price: 25, quality: 'white' });
    expect(world.items!['item:3102']).toMatchObject({ kind: 'bag', slots: 8 });
    expect(world.items!['item:3105']).toMatchObject({ kind: 'bag', slots: 8 });
    for (const id of ['item:3101', 'item:3102', 'item:3105']) {
      expect(world.items![id].slot, id).toBeUndefined();
      expect(world.items![id].use, id).toEqual([]);
    }
    // Other items have no cells.
    expect(world.items!['item:2004'].slots).toBeUndefined();
    // A soul bag (class 1 subclass 1) and a quiver (class 11) that drop stay junk with no cells: the game has no shards or ammo. 3103, a general bag, drops too.
    const qt = dump.tables.get('creature_loot_template')!;
    const tables = new Map(dump.tables);
    tables.set('creature_loot_template', { columns: qt.columns, rows: [...qt.rows, [101, 3103, 5, 0, 1, 1, 0, ''], [101, 3104, 5, 0, 1, 1, 0, ''], [101, 3106, 5, 0, 1, 1, 0, '']] });
    const { world: o } = buildWorld(tables, CONFIG, 'test');
    expect(o.items['item:3103']).toMatchObject({ kind: 'bag', slots: 10, quality: 'green' });
    for (const id of ['item:3104', 'item:3106']) {
      expect(o.items[id], id).toMatchObject({ kind: 'junk' });
      expect(o.items[id].slots, id).toBeUndefined();
    }
    expect(() => contentOf(o)).not.toThrow();
  });

  it('gives gear its template’s durability: MaxDurability points and the repair column of its class and subclass; the client’s tables make the world’s durability', () => {
    // A MaxDurability column on the mini dump: 80 points for the leather chest 2004 (armor, subclass 2: column 2 + 21).
    const it = dump.tables.get('item_template')!;
    const col = it.columns.length;
    const tables = new Map(dump.tables);
    tables.set('item_template', { columns: [...it.columns, 'MaxDurability'], rows: it.rows.map((r) => [...r, r[it.columns.indexOf('entry')] === 2004 ? 80 : 0]) });
    expect(tables.get('item_template')!.columns).toHaveLength(col + 1);
    const { world: o, report: r } = buildWorld(tables, CONFIG, 'test');
    expect(o.items['item:2004']).toMatchObject({ maxDur: 80, dcost: 23 });
    expect(o.items['item:2004'].dur).toBeUndefined();
    expect(Object.values(o.items).filter((i) => i.maxDur)).toHaveLength(1);
    expect(r.items.durable).toBe(1);
    // The client's tables, as the CSVs have them: a row per item level, the qualities' modifiers as floats.
    expect(Object.keys(o.durability.costs)).toHaveLength(12);
    expect(o.durability.costs[10]).toEqual([...Array(21).fill(1), ...Array(8).fill(2)]);
    expect(o.durability.quality).toEqual({ gray: 0.6000000238418579, white: 0.800000011920929, green: 1, blue: 1.25, purple: 2.5 });
    // Armor with points but a subclass that has no repair column (an idol, subclass 8: 29 > 28) is an error.
    const idol = new Map(tables);
    idol.set('item_template', { columns: tables.get('item_template')!.columns, rows: tables.get('item_template')!.rows.map((r) => (r[it.columns.indexOf('entry')] === 2004 ? r.map((v, i) => (it.columns[i] === 'subclass' ? 9 : v)) : r)) });
    expect(() => buildWorld(idol, CONFIG, 'test')).toThrow(/has durability but class 4 subclass 9 has no repair multiplier/);
    // A client without the Forge's tables is refused.
    expect(() => buildWorldWith(dump.tables, CONFIG, 'test', null, { ...MINI_CLIENT, durabilityQuality: { columns: ['ID', 'Data'], rows: [] } })).toThrow(/DurabilityQuality 2 \(gray\) is missing/);
  });

  it('lists the merchant’s bags: the general bags a vendor sells without limit, at the price of one, the fewest cells first', () => {
    // 3101 (6 cells, 500 cp, sold by two vendors: once), 3105 (8 cells, 1 800 cp, from a vendor template), 3102 (8 cells, 5 000 cp for a stack of 2).
    // Not here: 3103 (a general bag, but a stock of 1), the soul bag, the quiver, the bread the template sells.
    expect(world.merchant).toEqual({
      bags: [{ item: 'item:3101', price: 500 }, { item: 'item:3105', price: 1800 }, { item: 'item:3102', price: 2500 }],
      // (No client tables for crafting here: no reagents or recipes; the real world's are tested in crafting-world.test.ts.)
      reagents: [],
      recipes: [],
    });
    expect(world.items!['item:3103']).toBeUndefined();
    expect(formatReport(report, world)).toContain("The Town merchant's bags (general bags sold without limit): Petite sacoche d'essai (6 slots, 500 cp), Sac de toile d'essai (8 slots, 1800 cp), Sac de cuir d'essai (8 slots, 2500 cp).");
    // The world validates with them; a vendor with a free bag (no BuyPrice) leaves it out, and the build stops when no bag is left.
    expect(contentOf(world).merchant).toEqual(world.merchant);
    const it = dump.tables.get('item_template')!;
    const price = it.columns.indexOf('BuyPrice');
    const free = new Map(dump.tables);
    free.set('item_template', { columns: it.columns, rows: it.rows.map((r) => (r[0] === 3101 ? r.map((v, i) => (i === price ? 0 : v)) : r)) });
    const { world: o, report: r } = buildWorld(free, CONFIG, 'test');
    expect(o.merchant.bags.map((b) => b.item)).toEqual(['item:3105', 'item:3102']);
    expect(r.skipped['vendor bags with no BuyPrice, left out']).toBe(1);
    const none = new Map(dump.tables);
    none.set('npc_vendor', { columns: dump.tables.get('npc_vendor')!.columns, rows: [] });
    none.set('npc_vendor_template', { columns: dump.tables.get('npc_vendor_template')!.columns, rows: [] });
    expect(() => buildWorld(none, CONFIG, 'test')).toThrow(/merchant\.bags: no general bag/);
    // Nobody sells a potion without limit: the merchant has none to sell (issue #27).
    expect(() => buildWorld(none, CONFIG, 'test')).toThrow(/supplies\.potion: no vendor of the dump sells one of the healingPotions without limit/);
  });

  it('stops naming a healing potion the dump lacks, whose spell does not heal, or the config forgets', () => {
    // A listed id missing from item_template; one that is not a heal (3001's spell 433 is the bread's Food aura); no list at all.
    expect(() => buildWorld(dump.tables, { ...CONFIG, healingPotions: [9999999] }, 'test')).toThrow(/healingPotions: item 9999999 is not in item_template/);
    expect(() => buildWorld(dump.tables, { ...CONFIG, healingPotions: [3001] }, 'test')).toThrow(/healingPotions: item 3001 \(Pain d'essai\) casts spell 433, which does not heal/);
    expect(() => buildWorld(dump.tables, { ...CONFIG, healingPotions: [] }, 'test')).toThrow(/supplies\.potion: the config lists no healingPotions/);
    // An item with no spell (3008, the quest's potion) is no healing potion either.
    expect(() => buildWorld(dump.tables, { ...CONFIG, healingPotions: [3008] }, 'test')).toThrow(/item 3008 .* is not in spell_template/);
    // The mana line the same way: a heal is no mana potion, no list at all stops the import.
    expect(() => buildWorld(dump.tables, { ...CONFIG, manaPotions: [3010] }, 'test')).toThrow(/manaPotions: item 3010 \(Potion de vie d'essai\) casts spell 3010, which does not give mana/);
    expect(() => buildWorld(dump.tables, { ...CONFIG, manaPotions: [] }, 'test')).toThrow(/supplies\.mana: the config lists no manaPotions/);
  });

  it('draws a world map from the spawns', () => {
    const wm = world.worldMap!;
    expect(Object.values(wm.legend).sort()).toEqual(['zone:9001', 'zone:9002']);
    const cells = wm.rows.join('');
    for (const ch of Object.keys(wm.legend)) expect(cells).toContain(ch);
    expect(new Set(wm.rows.map((r) => r.length))).toEqual(new Set([40]));
    // No world map picture: side by side, no art; every zone still names its map picture.
    expect(wm.art).toBeUndefined();
    expect(report.worldMap?.mode).toBe('sides');
    expect(zone(9001).map).toBe('zoneMap:9001');
  });

  it('lays the world map out in the picture’s frame with pinned bounds', () => {
    // 30 yards per column and 60 per row: the camp at (1000, 1000) lands in cell (3, 1), the wolves at (10, 10) in (36, 18).
    const bounds: Bounds = [1100, -100, 1100, -100];
    const cfg: ImportConfig = { ...CONFIG, worldMapArt: { id: 'worldMap', root: '', cols: 40, rows: 20, radius: 60, bounds: { 0: bounds } } };
    const { world: o, report: r } = buildWorld(dump.tables, cfg, 'test');
    const wm = o.worldMap!;
    expect(wm.art).toBe('worldMap');
    expect(wm.labels).toBeUndefined();
    expect(wm.rows).toHaveLength(20);
    expect(new Set(wm.rows.map((row) => row.length))).toEqual(new Set([40]));
    expect(toCell(bounds, 40, 20, 1000, 1000).map(Math.floor)).toEqual([3, 1]);
    expect(wm.legend[wm.rows[1][3]]).toBe('zone:9002');
    expect(wm.legend[wm.rows[18][36]]).toBe('zone:9001');
    expect(r.worldMap).toMatchObject({ mode: 'art', fits: [{ map: 0, bounds, iou: null }] });
    expect(formatReport(r, o)).toContain('map 0 [1100, -100, 1100, -100] (pinned)');
    expect(contentOf(o).worldMap?.art).toBe('worldMap');
  });
});

describe('gathering: nodes, skinning and professions', () => {
  const I = world.items!;

  it('merges a zone’s nodes by name, model, lock, loot and uses, weighted by pools, events and respawn', () => {
    const [vein, herb] = zone(9001).nodes;
    // A vein every 5 min (1), one every 10 (½), and a spawn that is 5001 or 5003 (½ each, the same table): the twins merge,
    // the lowest entry names the node and gives its size. The poster, the quest chest and the quest-only herb are no nodes.
    expect(vein).toEqual({ id: 'node:5001@9001', name: 'Copper Vein', prof: 'mining', display: 310, size: 0.5, skill: 0, loot: 'gobject:9500', weight: 2.5, uses: [2, 4] });
    // Two bushes of a pool of one at a time (½ each); the one a holiday brings is out.
    expect(herb).toEqual({ id: 'node:5002@9001', name: 'Peacebloom', prof: 'herbalism', display: 269, size: 0.5, skill: 0, loot: 'gobject:9501', weight: 1, uses: [1, 1] });
    expect(zone(9001).nodes).toHaveLength(2);
    // 9002's vein is its own node (the id carries the zone); the one inside the instance is nobody's.
    expect(zone(9002).nodes.map((n) => [n.id, n.weight])).toEqual([['node:5001@9002', 1]]);
    // The node ids are unique in the world, the displays are those of the zones' nodes.
    expect(new Set(world.zones.flatMap((z) => z.nodes.map((n) => n.id))).size).toBe(3);
    expect(nodeDisplays(contentOf(world))).toEqual([269, 310]);
  });

  it('counts the node templates, their spawn points and the objects left out', () => {
    // 5001, 5002 and 5003 (5004's lock is a quest item's, 5005 gives quest items only); six spawn points (the vein's three, the pool's two and 9002's; the
    // event's, the poster, the chest, the quest herb and the one inside the instance aren't, or are out), all labelled by the anchors.
    expect(report.nodes).toEqual({ templates: 3, spawns: 6, labeled: { pools: 0, neighbours: 6, unlabeled: 0 } });
    expect(report.skipped).toMatchObject({ 'skill-locked objects whose table gives quest items only (quest objects, not nodes), left out': 1 });
    // The creatures' own tally stays as it was.
    expect(report.labeled).toEqual({ creatureZone: 0, neighbours: 18, unlabeled: 0 });
    const lines = report.zones.find((z) => z.id === 9001)!.nodes;
    expect(lines.map((l) => [l.entry, l.name, l.prof, l.skill, l.uses, l.loot, l.points])).toEqual([
      [5001, 'Copper Vein', 'mining', 0, [2, 4], 'gobject:9500', 3],
      [5002, 'Peacebloom', 'herbalism', 0, [1, 1], 'gobject:9501', 2],
    ]);
  });

  it('reads a skill lock from any of its slots, by the profession’s lock type', () => {
    const book = lockBook(
      { columns: ['ID', 'Index', 'Skill', 'Type', 'Action'], rows: [
        { ID: '1', Index: '1,3,0,0,0,0,0,0', Skill: '0,65,0,0,0,0,0,0', Type: '1,2,0,0,0,0,0,0', Action: '' },
        { ID: '2', Index: '2,0,0,0,0,0,0,0', Skill: '15,0,0,0,0,0,0,0', Type: '2,0,0,0,0,0,0,0', Action: '' },
        { ID: '3', Index: '5,0,0,0,0,0,0,0', Skill: '0,0,0,0,0,0,0,0', Type: '2,0,0,0,0,0,0,0', Action: '' },
      ] },
      CONFIG.professions,
    );
    expect(book.get(1)).toEqual({ prof: 'mining', skill: 65 });
    expect(book.get(2)).toEqual({ prof: 'herbalism', skill: 15 });
    // A lock of another LockType (5: a lockpick's) isn't a node's; no table, no node.
    expect(book.has(3)).toBe(false);
    expect(lockBook(undefined, CONFIG.professions).size).toBe(0);
  });

  it('converts the nodes’ and the skinning tables like the creatures’: rows, groups, quest rows', () => {
    expect(world.lootTables['gobject:9500']).toEqual({
      rows: [{ chance: 100, item: 'item:2101' }, { chance: 44, item: 'item:2102', min: 1, max: 2 }],
      groups: [[{ chance: 1, item: 'item:2103' }]],
    });
    expect(world.lootTables['gobject:9501']).toEqual({ rows: [{ chance: 100, item: 'item:2104', min: 1, max: 3 }, { chance: 100, item: 'item:2003', quest: true }] });
    expect(world.lootTables['skin:9600']).toEqual({ groups: [[{ chance: 40, item: 'item:2105' }, { chance: 60, item: 'item:2106' }]] });
    // Only the tables a kept node or monster names are converted.
    expect(Object.keys(world.lootTables).filter((id) => /^(gobject|skin):/.test(id)).sort()).toEqual(['gobject:9500', 'gobject:9501', 'skin:9600']);
    // The trade goods come with their vendor price and stack; leather (class 7, subclass 6) maps to cloth, like the cloth it sits next to.
    expect(I['item:2101']).toMatchObject({ name: 'Minerai d’essai'.replace('’', "'"), kind: 'junk', quality: 'white', price: 5, stack: 10 });
    expect(I['item:2103']).toMatchObject({ kind: 'junk', quality: 'green', price: 150, stack: 20 });
    expect([I['item:2104'].price, I['item:2104'].stack, I['item:2102'].price]).toEqual([10, 20, 1]);
    expect([I['item:2105'], I['item:2106']].map((i) => [i.kind, i.price, i.stack])).toEqual([['cloth', 15, 10], ['cloth', 2, 20]]);
  });

  it('gives a skinnable monster its skinning table', () => {
    expect(mob(9001, 101)?.skin).toBe('skin:9600');
    expect(mob(9001, 102)?.skin).toBeUndefined();
    expect(zone(9002).mobs.some((m) => m.skin)).toBe(false);
    expect(report.zones.find((z) => z.id === 9001)!.skinnable).toBe(1);
  });

  it('reads the professions: the trainers’ ranks, the client’s cast times, the twelve gathering spells', () => {
    expect(world.professions.map((p) => [p.id, p.name, p.skill, p.icon])).toEqual([
      ['mining', 'Mining', 186, 'trade_mining'],
      ['herbalism', 'Herbalism', 182, 'trade_herbalism'],
      ['skinning', 'Skinning', 393, 'inv_misc_pelt_wolf_01'],
    ]);
    const [mining, herbalism, skinning] = world.professions;
    expect(mining.ranks).toEqual([
      { spell: 2581, cost: 10, reqSkill: 0, level: 0 },
      { spell: 2582, cost: 500, reqSkill: 50, level: 0 },
      { spell: 3568, cost: 4500, reqSkill: 125, level: 0 },
      { spell: 10249, cost: 50000, reqSkill: 200, level: 0 },
    ]);
    expect(herbalism.ranks.map((r) => r.cost)).toEqual([10, 500, 5000, 50000]);
    expect(skinning.ranks.map((r) => r.level)).toEqual([0, 0, 0, 35]);
    expect(mining.castSpells).toEqual([2575, 2576, 3564, 10248]);
    expect([mining.castMs, herbalism.castMs, skinning.castMs]).toEqual([[3200, 3200, 3200, 3200], [5000, 5000, 5000, 5000], [2000, 2500, 3000, 3000]]);
    // The spells join the world's, with no effect, the profession's name as their line, their rank's number and their own icon.
    for (const p of world.professions) for (const [k, id] of p.castSpells.entries()) {
      expect(world.spells[id], `${p.id} ${id}`).toMatchObject({ id, line: p.name, rank: k + 1, castMs: p.castMs[k], effects: [], cost: 0 });
    }
    expect(world.spells[2575]).toMatchObject({ name: 'Mining', icon: 'trade_mining' });
    expect(world.spells[2366]).toMatchObject({ name: 'Herb Gathering', icon: 'spell_nature_naturetouchgrow' });
    expect(world.spells[10768]).toMatchObject({ name: 'Skinning', icon: 'inv_misc_pelt_wolf_01', rank: 4 });
    // The effects the importer doesn't model (OPEN_LOCK, SKILL, SKINNING) are counted once per spell.
    const P = report.professions!;
    expect(Object.fromEntries(P.unmodeled.map(([k, t]) => [k, t.n]))).toEqual({ 'effect:118': 12, 'effect:33': 8, 'effect:95': 4 });
    expect(P.disagreements).toEqual([]);
    // Two trainers teach the Apprentice rank of Mining, the same.
    expect(P.professions[0].ranks.map((r) => r.trainers)).toEqual([2, 1, 1, 1]);
  });

  it('stops with the reasons when a profession’s trainer, cast time or icon is missing', () => {
    const t = dump.tables.get('npc_trainer')!;
    const without = new Map(dump.tables);
    without.set('npc_trainer', { columns: t.columns, rows: t.rows.filter((r) => r[1] !== 2582 && r[1] !== 8620) });
    expect(() => buildWorld(without, CONFIG, 'test')).toThrow(/professions\.mining: no npc_trainer row teaches Journeyman \(spell 2582\)[^]*professions\.skinning: no npc_trainer row teaches Expert \(spell 8620\)/);
    // A trainer row for another skill line than the profession's (the Apprentice rows ask none).
    const other = new Map(dump.tables);
    other.set('npc_trainer', { columns: t.columns, rows: t.rows.map((r) => (r[1] === 3568 ? r.map((v, i) => (t.columns[i] === 'reqskill' ? 182 : v)) : r)) });
    expect(() => buildWorld(other, CONFIG, 'test')).toThrow(/professions\.mining: Expert \(spell 3568\) has 1 trainer rows whose reqskill is not the skill line 186 \(182\)/);
    // No cast time for a spell; an icon the client's folder lacks.
    const noCast = { ...MINI_CLIENT, spellMisc: { ...MINI_CLIENT.spellMisc, rows: MINI_CLIENT.spellMisc.rows.filter((r) => r.SpellID !== '8617') } };
    expect(() => buildWorldWith(dump.tables, CONFIG, 'test', null, noCast)).toThrow(/professions\.skinning: the gathering spell 8617 \(Journeyman\) has no cast time/);
    const noIcon = { ...MINI_CLIENT, hasIcon: (name: string) => name !== 'trade_herbalism' };
    expect(() => buildWorldWith(dump.tables, CONFIG, 'test', null, noIcon)).toThrow(/professions\.herbalism: the icon "trade_herbalism" is not in the client's icons/);
    // Trainers that disagree on a price: the commonest set is taken and the report says so.
    const split = new Map(dump.tables);
    split.set('npc_trainer', { columns: t.columns, rows: [...t.rows, ...[4001, 4002, 4003].map((entry) => t.columns.map((c, i) => (c === 'entry' ? entry : c === 'spellcost' ? 12 : t.rows.find((r) => r[1] === 2581)![i])))] });
    const { world: w, report: r } = buildWorld(split, CONFIG, 'test');
    expect(w.professions[0].ranks[0].cost).toBe(12);
    expect(r.professions!.disagreements).toHaveLength(1);
  });

  it('says it in the report, and the world validates with it', () => {
    const text = formatReport(report, world);
    expect(text).toContain('Resource nodes: 3 in 2 of 2 zones');
    expect(text).toContain('Nodes (2; mining 1, herbalism 1):');
    expect(text).toMatch(/5001\s+Copper Vein\s+mining\s+skill\s+0\s+2\.50 \(71\.4 %\)\s+3\.0 points · 2-4 uses · gobject:9500/);
    expect(text).toContain('Skinnable monsters: 1 of 6');
    expect(text).toContain('== Professions ==');
    expect(text).toMatch(/Artisan\s+learn 10769\s+5 g, from skill 200, level 35 \(1 trainer rows\) · gathering spell 10768, cast 3000 ms, icon inv_misc_pelt_wolf_01/);
    expect(text).toContain('The trainers agree on every price and requirement.');
    expect(text).toMatch(/12 {2}effect:118 +Mining, Herb Gathering, Skinning/);
    expect(() => contentOf(world)).not.toThrow();
  });
});

describe('the flight masters’ flyers', () => {
  it('gives a zone its own node’s flyer per side, else the side’s nearest node of its continent, and the creature’s model', () => {
    expect(zone(9001).flyers).toEqual({ alliance: 'npc:541', horde: 'npc:2224' });
    expect(zone(9002).flyers).toEqual({ alliance: 'npc:541', horde: 'npc:2224' });
    expect(world.flyers).toEqual([{ id: 'npc:541', name: 'Riding Gryphon', display: 6852 }, { id: 'npc:2224', name: 'Wind Rider', display: 6851 }]);
    expect(formatReport(report, world)).toContain('Vallée d’essai: Alliance Riding Gryphon, Horde Wind Rider');
  });

  it('tallies each zone’s service NPCs by side and race from the client’s faction and display tables', () => {
    // The fixture's one spawned service NPC (the vendor 105, in 9001) is of a neutral template: a human man, he fits the Alliance.
    expect(zone(9001).townRaces).toEqual({ alliance: { humain: 1 }, horde: {} });
    expect(zone(9002).townRaces).toEqual({ alliance: {}, horde: {} });
    expect(report.people).toEqual({ skipped: { hostile: 0, otherSide: 0, noCharacterDisplay: 0, noDisplay: 0 }, counted: { total: 1, both: 1 } });
    expect(formatReport(report, world)).toContain('Vallée d’essai: Alliance humain 1 · Horde —');
    expect(formatReport(report, world)).toContain('Zone 9002: Alliance — · Horde —');
    // Variants: the template's side, and the vendor's display (1105 → extra 1 human man, 2 orc woman, 3 goblin woman, 0 a creature model).
    const people = (template: Record<string, string>, extra: string) => {
      const client = {
        ...MINI_CLIENT,
        factions: { ...MINI_CLIENT.factions, rows: [{ ...MINI_CLIENT.factions.rows[0], ...template }, MINI_CLIENT.factions.rows[1]] },
        displays: { ...MINI_CLIENT.displays, rows: [{ ID: '1105', ModelID: '1', ExtendedDisplayInfoID: extra }, ...MINI_CLIENT.displays.rows.slice(1)] },
      };
      const b = buildWorldWith(dump.tables, CONFIG, 'test', null, client);
      return { townRaces: b.world.zones.find((z) => z.id === 'zone:9001')!.townRaces, people: b.report.people! };
    };
    const alliance = { FactionGroup: '2' };
    // An Alliance template: a human counts for the Alliance only; the goblin (a neutral NPC race) too; an orc is of the other side.
    expect(people(alliance, '1').townRaces).toEqual({ alliance: { humain: 1 }, horde: {} });
    expect(people(alliance, '3').townRaces).toEqual({ alliance: { gobelin: 1 }, horde: {} });
    expect(people(alliance, '2')).toMatchObject({ townRaces: { alliance: {}, horde: {} }, people: { skipped: { otherSide: 1 } } });
    // A Horde template through its FriendGroup alone (FactionGroup 0, like template 76).
    expect(people({ FriendGroup: '4' }, '2').townRaces).toEqual({ alliance: {}, horde: { orc: 1 } });
    // A neutral template: a goblin counts for both sides.
    expect(people({}, '3').townRaces).toEqual({ alliance: { gobelin: 1 }, horde: { gobelin: 1 } });
    // Hostile template, creature model, no display.
    expect(people({ FactionGroup: '8', EnemyGroup: '6' }, '1')).toMatchObject({ townRaces: { alliance: {}, horde: {} }, people: { skipped: { hostile: 1 } } });
    expect(people({}, '0')).toMatchObject({ townRaces: { alliance: {}, horde: {} }, people: { skipped: { noCharacterDisplay: 1 } } });
    // The quest giver's look: quest 500's giver, the innkeeper 110, wears the goblin woman.
    const q500 = zone(9001).quests.find((q) => q.giver === "Aubergiste d'essai")!;
    expect(q500.giverLook).toEqual({ race: 'gobelin', gender: 'f' });
    expect(zone(9001).quests.filter((q) => q.giverLook)).toHaveLength(1);
  });

  it('counts the commonest creature of a zone’s nodes, then the lowest node’s, and throws when a continent has no node for a side', () => {
    const node = (id: number, mount: string, flags = '3') => ({ ID: String(id), Name_lang: `n${id}`, Pos: '50,50,0', ContinentID: '0', Flags: flags, MountCreatureID: mount });
    const taxi = (rows: ReturnType<typeof node>[]) => ({ ...MINI_CLIENT, taxi: { columns: MINI_CLIENT.taxi.columns, rows } });
    const at = (rows: ReturnType<typeof node>[]) => buildWorldWith(dump.tables, CONFIG, 'test', null, taxi(rows)).world.zones.find((z) => z.id === 'zone:9001')!.flyers;
    expect(at([node(7, '2224,541'), node(8, '3574,541'), node(9, '3574,541')])).toEqual({ alliance: 'npc:541', horde: 'npc:3574' });
    expect(at([node(7, '2224,541'), node(8, '3574,541')])).toEqual({ alliance: 'npc:541', horde: 'npc:2224' });
    expect(() => at([node(7, '0,541', '1')])).toThrow(/no horde flight node/);
  });
});

describe('the world and its config', () => {
  const races = BASE.races.map((r) => r.id).sort();

  it('writes the world: every section, no id or name, a start zone for every race of the base', () => {
    expect(Object.keys(world)).toEqual(['hero', 'startOutfits', 'zones', 'lootTables', 'conditions', 'items', 'suffixes', 'suffixPools', 'reputations', 'dungeons', 'raids', 'sets', 'worldMap', 'supplies', 'merchant', 'achievements', 'flyers', 'spells', 'creatures', 'classSpells', 'petSpells', 'classLevels', 'raceStats', 'petStats', 'talentTabs', 'talents', 'talentPoints', 'spellGroups', 'professions', 'crafting', 'factionGoods', 'turnIns', 'exchanges', 'disenchant', 'openables', 'buffs', 'objects', 'hearthstone', 'durability']);
    expect(world).not.toHaveProperty('id');
    expect(world).not.toHaveProperty('name');
    expect(Object.keys(world.hero.startZone).sort()).toEqual(races);
    // The mini dump has no raid instance: an empty list, which validates as it is.
    expect(world.raids).toEqual([]);
    expect(() => contentOf(world)).not.toThrow();
    // Every monster has its life, its coins and a loot table, and the rare its respawn: what the world's rules want.
    for (const m of world.zones.flatMap((z) => z.mobs)) {
      expect(m.hp, m.id).toEqual([expect.any(Number), expect.any(Number)]);
      expect(m.gold, m.id).toBeDefined();
      expect(m.display, m.id).toBeGreaterThan(0);
      expect(m.loot && m.loot in world.lootTables, m.id).toBe(true);
      if (m.rank === 'rare' || m.rank === 'rareElite') expect(m.respawn, m.id).toBeGreaterThan(0);
    }
    expect(mob(9001, 101)?.hp).toEqual([102, 137]);
    for (const d of [...world.dungeons, ...world.raids]) {
      expect(d.layout, d.id).toBeDefined();
      for (const f of d.bosses) {
        expect(f.loot && f.loot in world.lootTables, `${d.id} ${f.name}`).toBe(true);
        expect(f.look.display, `${d.id} ${f.name}`).toBeGreaterThan(0);
      }
      for (const p of d.packs ?? []) expect(p.look.display, `${d.id} ${p.name}`).toBeGreaterThan(0);
      for (const p of d.packs ?? []) for (const m of p.mobs) expect(m.loot in world.lootTables && m.n >= 1, `${d.id} ${p.name}`).toBe(true);
    }
  });

  it('stops with the reasons when the config or the dump can’t make a world', () => {
    // A race of the base without a start zone, a race the base doesn't have, a zone the config doesn't list.
    const noTroll = Object.fromEntries(Object.entries(CONFIG.raceStart).filter(([r]) => r !== 'troll'));
    expect(() => buildWorld(dump.tables, { ...CONFIG, raceStart: noTroll }, 'test')).toThrow(/raceStart: no start zone for the race "troll"/);
    expect(() => buildWorld(dump.tables, { ...CONFIG, raceStart: { ...CONFIG.raceStart, gobelin: 9001 } }, 'test')).toThrow(/raceStart\.gobelin: no such race in base\.json/);
    expect(() => buildWorld(dump.tables, { ...CONFIG, raceStart: { ...CONFIG.raceStart, troll: 9050 } }, 'test')).toThrow(/raceStart\.troll: zone 9050 is not one of the config's zones/);
    // A start zone the dump has no monster for: the world leaves it out, so no race can start there.
    const empty = { ...CONFIG, zones: [...CONFIG.zones, { id: 9003, map: 0, minLevel: 1, maxLevel: 5, name: 'Vide' }], raceStart: { ...CONFIG.raceStart, troll: 9003 } };
    expect(() => buildWorld(dump.tables, empty, 'test')).toThrow(/raceStart\.troll: zone 9003 has no monster to fight/);
    // No innkeeper's food and drink from level 1: the world has no supplies.
    const tables = new Map(dump.tables);
    tables.delete('npc_vendor');
    expect(() => buildWorld(tables, CONFIG, 'test')).toThrow(/supplies: the 1 innkeepers' goods \(npc_vendor, npc_vendor_template\) lack a food or a drink sold from level 1/);
  });

  it('commits one config with the real ids, levels and names, which --config overrides key by key', () => {
    expect(Object.keys(REAL.raceStart).sort()).toEqual(races);
    for (const z of Object.values(REAL.raceStart)) expect(REAL.zones.some((x) => x.id === z), String(z)).toBe(true);
    // Every zone and instance named as the game shows them, every faction the zones' quests reward too.
    for (const z of REAL.zones) expect(z.name?.trim(), String(z.id)).toBeTruthy();
    for (const d of REAL.dungeons) expect(d.name?.trim(), String(d.map)).toBeTruthy();
    expect(Object.keys(REAL.factions ?? {}).length).toBeGreaterThan(0);
    for (const [id, name] of Object.entries(REAL.factions ?? {})) expect(name.trim(), id).toBeTruthy();
    // The client's exports, the world map tiles among them, live in local/client.
    expect(REAL.worldMapArt?.root).toBe('local/client');
    expect(REAL).not.toHaveProperty('id');
    expect(REAL).not.toHaveProperty('name');
    const { config, from } = loadConfig(undefined);
    expect(config).toEqual(REAL);
    expect(from).toBe('tools/import-cmangos/config.json');
    const dir = mkdtempSync(join(tmpdir(), 'ga-import-'));
    try {
      const file = join(dir, 'mine.json');
      // A byte-order mark, as Windows editors write it.
      writeFileSync(file, `\uFEFF${JSON.stringify({ locale: 0, zones: [] })}`);
      const over = loadConfig(file);
      expect(over.config).toEqual({ ...REAL, locale: 0, zones: [] });
      expect(over.from).toBe(`tools/import-cmangos/config.json + ${file}`);
      expect(() => loadConfig(join(dir, 'none.json'))).toThrow(/No config file at/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('dungeons from the instances', () => {
  const dj = (id: string) => world.dungeons!.find((d) => d.id === id)!;
  /** The route's pack and boss stops, in order, as 'p' and 'B' after the start. */
  const stops = (d: { layout?: { route: Array<{ t?: string }> } }) => d.layout!.route.filter((n) => n.t).map((n) => (n.t === 'pack' ? 'p' : n.t === 'boss' ? 'B' : n.t === 'start' ? '>' : '$')).join('');

  it('names a door after its trigger', () => {
    expect(doorName('Caverne d’essai - Entering')).toBe('Caverne d’essai');
    expect(doorName('La Côte - Grotte des Tests')).toBe('Grotte des Tests');
    expect(doorName('Crypte (Entrance)')).toBe('Crypte');
    expect(doorName('Fosse Entrance')).toBe('Fosse');
    expect(doorName('Les Ailes - Entering West')).toBe('Les Ailes');
  });

  it('finds the bosses: single elites near the top level with a table, a rank 3, the config’s pins', () => {
    const d = dj('dungeon:9100');
    expect(d).toMatchObject({ name: 'Caverne d’essai', minLevel: 20, maxLevel: 25, zone: 'zone:9001' });
    expect(d.size).toBeUndefined();
    // In route order: the chief, the summoned spirit the config pins (no spawn: before the last), the lord last (the highest level).
    expect(d.bosses).toEqual([
      { id: expect.stringMatching(/^npc:\d+$/), name: 'Chef de la caverne', loot: 'creature:203', level: 24, look: expect.objectContaining({ shape: 'humanoid' }) },
      { id: expect.stringMatching(/^npc:\d+$/), name: 'Esprit invoqué', loot: 'creature:206', level: 25, look: expect.objectContaining({ shape: 'undead' }) },
      { id: expect.stringMatching(/^npc:\d+$/), name: 'Seigneur des essais', loot: 'creature:204', level: 25, look: expect.objectContaining({ shape: 'undead' }) },
    ]);
    // A rank 3 elite is a boss whatever its spawns; both wings of 9200 have theirs.
    expect(dj('dungeon:9200:2').bosses.map((b) => b.name)).toEqual(["Ancien de l'aile"]);
    expect(dj('dungeon:9200:1').bosses.map((b) => b.name)).toEqual(["Maître de l'aile"]);
  });

  it('clusters the other elites into packs named after their commonest creature, with its table', () => {
    const d = dj('dungeon:9100');
    // The rat, a lone elite far under the top, fights with the guards next to it.
    // Its monsters by kind (its spawns split by share among the cluster's creatures): one table roll per monster. The name
    // is the creature's alone: the fight shows what it pulls, not the cluster's count.
    expect(d.packs).toEqual([
      { name: "Gardien d'essai", mobs: [{ id: expect.stringMatching(/^npc:\d+$/), loot: 'creature:201', n: 3, at: expect.any(Array) }], level: 20, look: expect.objectContaining({ shape: 'humanoid' }) },
      { name: 'Sentinelle de pierre', mobs: [{ id: expect.stringMatching(/^npc:\d+$/), loot: 'creature:202', n: 3, at: expect.any(Array) }], level: 22, look: expect.objectContaining({ shape: 'undead' }) },
      { name: "Gardien d'essai", mobs: [{ id: expect.stringMatching(/^npc:\d+$/), loot: 'creature:201', n: 2, at: expect.any(Array) }, { id: expect.stringMatching(/^npc:\d+$/), loot: 'creature:202', n: 1, at: expect.any(Array) }], level: 21, look: expect.objectContaining({ shape: 'humanoid' }) },
    ]);
    // Each monster has its spot, on a floor of the layout.
    for (const m of d.packs.flatMap((p) => p.mobs)) {
      expect(m.at).toHaveLength(m.n);
      for (const [, , f] of m.at!) expect(f).toBeLessThan(d.layout!.floors.length);
    }
    // The first has the rat too (no table: coins only, its 4 spawns less the rat), the last mixes two kinds.
    // Down to two packs: the two closest are merged (the sentinels and the mixed pack: 6).
    const { world: o2 } = buildWorld(dump.tables, { ...CONFIG, dungeonMap: { ...CONFIG.dungeonMap, packs: 2 } }, 'test');
    const p2 = o2.dungeons!.find((x) => x.id === 'dungeon:9100')!.packs!;
    expect(p2.map((p) => [p.name, p.mobs.reduce((s, m) => s + m.n, 0)])).toEqual([["Gardien d'essai", 3], ['Sentinelle de pierre', 6]]);
  });

  it('orders the route from the entrance, the nearest stop first, the last boss at the end, each stop on its floor', () => {
    const d = dj('dungeon:9100');
    expect(stops(d)).toBe('>ppBpBB$');
    const L = d.layout!;
    const route = L.route;
    // The first pack (the guards at x 30) is on the lower floor with the entrance, the rest (x 118 to 260) on the upper one.
    const typed = route.filter((n) => n.t);
    expect(L.floors).toEqual([{ map: 9901, name: 'Étage bas' }, { map: 9902, name: 'Étage haut' }]);
    expect(typed.map((n) => n.f)).toEqual([0, 0, 1, 1, 1, 1, 1, 1]);
    // The graveyard by the entrance, on its floor.
    expect(L.graveyard.f).toBe(route[0].f);
    expect(Math.hypot(L.graveyard.x - route[0].x, L.graveyard.y - route[0].y)).toBeLessThan(10);
    // The stair between the floors is one hop between two nodes of two floors.
    expect(route.filter((n, i) => i && n.f !== route[i - 1].f)).toHaveLength(1);
    for (const p of [...route, L.graveyard]) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(300);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(200);
    }
    // A stop stands where a monster stands: the pack at x 30 is the spawn of its cluster nearest its centre.
    expect(route[1]).toMatchObject({ t: 'pack', f: 0 });
    // The wing of one floor keeps one floor.
    for (const id of ['dungeon:9200:1', 'dungeon:9200:2']) {
      expect(dj(id).layout!.floors).toEqual([{ map: 9903, name: 'Les Ailes' }]);
      expect(dj(id).layout!.route.every((n) => n.f === 0)).toBe(true);
    }    expect(route[route.length - 2]).toMatchObject({ t: 'boss', ref: 2, last: true });
  });

  it('places a boss no spawn holds where the Encounter Journal prints it, else on the config’s pin, else stops', () => {
    // The journal: the scripted spirit is on the upper floor (index 1), at 0.25 across and 0.5 down its picture.
    const spirit = (o: typeof world) => {
      const d = o.dungeons!.find((x) => x.id === 'dungeon:9100')!;
      const i = d.bosses.findIndex((b) => b.name === 'Esprit invoqué');
      return d.layout!.route.find((n) => n.t === 'boss' && n.ref === i)!;
    };
    expect(spirit(world)).toMatchObject({ x: 75, y: 100, f: 1 });
    // No journal entry: the pin's world point, projected like a spawn (x 250, y -100 is on the upper floor: 0.75 across, 0.5 down).
    const bare = { ...MINI_CLIENT, dungeonMaps: { build: null, maps: { ...MINI_CLIENT.dungeonMaps.maps, '9100': { ...MINI_CLIENT.dungeonMaps.maps['9100'], encounters: [] } } } as MapsFile };
    const pinned = { ...CONFIG, dungeons: [{ ...CONFIG.dungeons[0], summoned: { '206': [250, -100, 0] as [number, number, number] } }, CONFIG.dungeons[1]] };
    expect(spirit(buildWorldWith(dump.tables, pinned, 'test', null, bare, { lenientBosses: true }).world)).toMatchObject({ x: 225, y: 100, f: 1 });
    // Neither: the import names the boss, it doesn't guess a place.
    expect(() => buildWorldWith(dump.tables, CONFIG, 'test', null, bare, { lenientBosses: true })).toThrow(/9100: boss 206 Esprit invoqué has no spawn, no place in the Encounter Journal.*no pin in the config's `summoned`/);
  });

  it('stands a pack on one of its own monsters: the rat with no table is no place for the guards', () => {
    // The first pack's centre (32.25, 0) is nearest the rat (32, 1), which the pack doesn't fight: it stands on the guard at (30, 0).
    expect(dj('dungeon:9100').layout!.route[1]).toMatchObject({ t: 'pack', x: 150, y: 70, f: 0 });
  });

  it('walks the spawns by short hops rather than one long jump through a wall', () => {
    const one = { floors: [{ uiMap: 1, name: 'F', n: 0, region: [0, 0, -1e6, 300, 200, 1e6] as [number, number, number, number, number, number], rows: [] }], groups: [] };
    const at = (x: number, y: number) => ({ x, y, z: 0 });
    // From (0, 100) to a stop at (150, 100): a chain of spawns bends round through (75, 40) (two hops of 96 yards, 18,500 at power 2) against the straight 150 (22,500).
    const stop = [{ kind: 'boss' as const, ref: 0, at: at(150, 100), pts: [at(150, 100)] }];
    const all = [at(75, 40)];
    const bent = (power: number) => placeLayout(one, { link: 45, hop: 200, hopPower: power }, at(0, 100), stop, all, [0], []).layout.route.length;
    expect(bent(2)).toBeGreaterThan(bent(1));
    // A hop beyond `hop` yards is not taken: the straight line.
    const far = placeLayout(one, { link: 45, hop: 80, hopPower: 2 }, at(0, 100), stop, all, [0], []).layout.route;
    expect(far.map((n) => n.t)).toEqual(['start', 'boss', 'chest']);
  });

  it('draws a wing on its configured floor, and a group no floor names on the unplaced one', () => {
    const box: [number, number, number, number, number, number] = [0, 0, -1e6, 300, 200, 1e6];
    const two = { floors: [{ uiMap: 1, name: 'A', n: 1, region: box, rows: [{ group: 7, region: box }] }, { uiMap: 1001, name: 'B', n: 7, region: box, rows: [], unplaced: true }], groups: [{ id: 7, box: [0, 0, -5, 100, 100, 5] as typeof box }, { id: 8, box: [150, 0, -5, 250, 100, 5] as typeof box }] };
    const at = (x: number, y: number) => ({ x, y, z: 0 });
    const stop = [{ kind: 'boss' as const, ref: 0, at: at(200, 50), pts: [at(200, 50)] }];
    const o = { link: 45, hop: 150, hopPower: 2 };
    // Group 8 is named on no floor: the unplaced one (index 1); group 7 is floor A's.
    expect(placeLayout(two, o, at(50, 50), stop, [], [], []).layout.route.map((n) => n.f)).toEqual([0, 1, 1]);
    // The wing's own floor wins over both.
    expect(placeLayout(two, o, at(50, 50), stop, [], [], [], () => 1).layout.floors).toEqual([{ map: 1001, name: 'B' }]);
  });

  it('draws a wing on its floors by height when the config gives them (Upper Blackrock Spire’s three levels)', () => {
    const box: [number, number, number, number, number, number] = [0, 0, -1e6, 300, 200, 1e6];
    const three = { floors: [1, 1001, 1002].map((uiMap, n) => ({ uiMap, name: `F${n}`, n, region: box, rows: [] })), groups: [] };
    const by = wingFloorBy(three, 9, { floors: [{ map: 1001, below: 85 }, { map: 1, below: 105 }, { map: 1002 }] })!;
    expect([70, 85, 96, 104.9, 111].map((z) => by({ z }))).toEqual([1, 0, 0, 0, 2]);
    expect(wingFloorBy(three, 9, { floor: 1002 })!({ z: 0 })).toBe(2);
    expect(wingFloorBy(three, 9, {})).toBeUndefined();
    expect(() => wingFloorBy(three, 9, { floors: [{ map: 1001 }, { map: 1 }] })).toThrow(/below/);
    expect(() => wingFloorBy(three, 9, { floors: [{ map: 1001, below: 90 }, { map: 1, below: 80 }, { map: 1002 }] })).toThrow(/lowest up/);
    expect(() => wingFloorBy(three, 9, { floors: [{ map: 7 }] })).toThrow(/floor 7 is not one/);
    const at = (x: number, y: number, z: number) => ({ x, y, z });
    const stop = [{ kind: 'boss' as const, ref: 0, at: at(200, 50, 96), pts: [at(200, 50, 96)] }];
    const L = placeLayout(three, { link: 45, hop: 150, hopPower: 2 }, at(50, 50, 71), stop, [], [], [], by).layout;
    expect(L.floors.map((f) => f.map)).toEqual([1, 1001]);
    expect(L.route.map((n) => L.floors[n.f].map)).toEqual([1001, 1, 1]);
  });

  it('stops when an instance has no floors in the dungeon maps', () => {
    expect(() => buildWorldWith(dump.tables, CONFIG, 'test', null, { ...MINI_CLIENT, dungeonMaps: { build: null, maps: {} } }, { lenientBosses: true })).toThrow(/map 9100 has no floors in the dungeon maps: npm run dungeon-maps -- export/);
  });

  it('makes a dungeon of each wing, entered by its own door', () => {
    expect(world.dungeons!.map((d) => d.id)).toEqual(['dungeon:9100', 'dungeon:9200:1', 'dungeon:9200:2']);
    expect(dj('dungeon:9200:1')).toMatchObject({ name: 'Les Ailes – Ouest', wing: 'Ouest', minLevel: 30, maxLevel: 32, zone: 'zone:9002' });
    expect(dj('dungeon:9200:2')).toMatchObject({ name: 'Les Ailes – Est', wing: 'Est', minLevel: 30, maxLevel: 33 });
    expect(dj('dungeon:9200:2').packs).toEqual([expect.objectContaining({ name: "Garde de l'aile" })]);
    // Without the config's wings, one per door all the same, named after it.
    const { world: o } = buildWorld(dump.tables, { ...CONFIG, dungeons: [{ map: 9200, minLevel: 30, maxLevel: 33 }] }, 'test');
    expect(o.dungeons!.map((d) => d.id)).toEqual(['dungeon:9200:1', 'dungeon:9200:2']);
  });

  it('makes a raid of a raid instance: one map, its size from the instance, a weekly lockout', () => {
    const { world: o, report: r } = buildWorld(dump.tables, { ...CONFIG, dungeons: [{ map: 9200, minLevel: 60, maxLevel: 63, raid: true, name: 'Le Raid d’essai' }] }, 'test');
    expect(o.dungeons).toEqual([]);
    expect(o.raids).toHaveLength(1);
    expect(o.raids![0]).toMatchObject({ id: 'raid:9200', name: 'Le Raid d’essai', size: 40, lockout: 'week', minLevel: 60, maxLevel: 63 });
    expect(o.raids![0].bosses.map((b) => b.name)).toEqual(["Maître de l'aile", "Ancien de l'aile"]);
    expect(r.dungeons.wings[0].triggers).toEqual([7003, 7004]);
  });

  it('imports the bosses’ and packs’ tables with the items they drop, and counts them', () => {
    const T = world.lootTables!;
    for (const id of ['creature:201', 'creature:202', 'creature:203', 'creature:204', 'creature:206']) expect(T[id], id).toBeDefined();
    expect(T['creature:204'].groups).toEqual([[{ chance: 0, item: 'item:2011' }, { chance: 0, item: 'item:2010' }]]);
    expect(world.items!['item:2011']).toMatchObject({ name: 'Lame du seigneur', quality: 'blue', slot: 'weapon', kind: 'sword' });
    // The instance's five LootIds (the wings of 9200 share them), none the zones use; the blade and two set pieces.
    expect(report.dungeons.tables).toBe(5);
    expect(report.dungeons.items).toBe(3);
    expect(report.dungeons.empty).toEqual([]);
  });

  it('gives a world the game validates and plays: a run through the real map, the bosses’ tables rolled', () => {
    const content = contentOf(world);
    expect(content.dungeons.map((d) => d.id)).toEqual(['dungeon:9100', 'dungeon:9200:1', 'dungeon:9200:2']);
    const g = new Game({ seed: 4, content, save: { ...trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 22 } });
    g.settings.autoAccept = true;
    g.settings.rollPolicy = 'fair';
    g.settings.invitePolicy = 'none';
    let rolled = false;
    for (let t = 0; t < 30 * 60_000 && g.player.runs < 1; t += 1000) {
      simulate(g, 1000, { queue: { roles: ['dps'], random: false, dungeons: ['dungeon:9100'] } });
      if (g.rolls.some((r) => r.item.id === 'item:2006' || r.item.id === 'item:2011' || r.item.id === 'item:2004')) rolled = true;
    }
    expect(g.player.runs).toBe(1);
    expect(rolled).toBe(true);
    const text = formatReport(report, world);
    expect(text).toContain('== Caverne d’essai (dungeon:9100, map 9100, levels 20-25, 5 players)');
    expect(text).toContain('Per 100 pack kills');
  });

  it('draws a check picture of a map over the floors’ pictures, one cell per floor, two across', () => {
    const w = report.dungeons.wings.find((x) => x.id === 'dungeon:9100')!;
    expect(w.dots).toHaveLength(12);
    expect(w.dots.filter((d) => d[3]).length).toBe(2);
    // The dots are on the layout's floors.
    expect(w.dots.every((d) => d[2] === 0 || d[2] === 1)).toBe(true);
    const pic = { width: 10, height: 6, data: new Uint8Array(10 * 6 * 4).fill(200) };
    const img = checkDungeon(w.layout, w.dots, new Map([[9901, pic], [9902, pic]]));
    expect([img.width, img.height]).toEqual([1800, 600]);
    // A floor without its picture is an error.
    expect(() => checkDungeon(w.layout, w.dots, new Map([[9901, pic]]))).toThrow(/picture of floor 9902 .* is missing/);
  });
});

describe('item sets from the dump', () => {
  it('keeps a set a piece of which drops in a dungeon, with where each piece drops; the others stay out', () => {
    // Set 77: the helm off the chief (and the wing master, who shares his table), the gauntlets off the stone sentinels,
    // the boots nowhere. Set 78's ring drops nowhere: left out, its item not imported.
    expect(Object.keys(world.sets!)).toEqual(['set:77']);
    expect(world.sets!['set:77']).toEqual({
      id: 'set:77',
      name: 'Vaillant',
      cls: ['Guerrier', 'Paladin'],
      pieces: [
        { item: 'item:2012', from: [{ dungeon: 'dungeon:9100', boss: 0, chance: 0.25 }, { dungeon: 'dungeon:9200:1', boss: 0, chance: 0.25 }] },
        // The sentinels' pack: 3 monsters at 10 % each; the mixed pack has one sentinel.
        { item: 'item:2013', from: [{ dungeon: 'dungeon:9100', pack: 1, chance: 0.3 }, { dungeon: 'dungeon:9100', pack: 2, chance: 0.1 }] },
        { item: 'item:2014', from: [] },
      ],
    });
    expect(world.dungeons!.find((d) => d.id === 'dungeon:9100')!.packs![1].name).toBe('Sentinelle de pierre');
    // Every piece is imported and says its set; the ring isn't.
    for (const id of ['item:2012', 'item:2013', 'item:2014']) expect(world.items![id]).toMatchObject({ set: 'set:77', quality: 'blue' });
    expect(world.items!['item:2015']).toBeUndefined();
    expect(world.items!['item:2011'].set).toBeUndefined();
    expect(report.sets.total).toBe(2);
    expect(report.sets.kept).toEqual([{ id: 'set:77', name: 'Vaillant', cls: ['Guerrier', 'Paladin'], pieces: 3, sourced: 2, dungeons: [['dungeon:9100', 2], ['dungeon:9200:1', 1]] }]);
    const text = formatReport(report, world);
    expect(text).toContain('Item sets: 2 in item_template, 1 kept');
    expect(text).toMatch(/Guerrier\s+Vaillant \(set:77\), 2\/3 with a source/);
  });

  it('gives the set the world validates, the class its Dungeon Set, and the dungeons their chances per run', () => {
    const content = contentOf(world);
    expect(heroSet(content, 'Guerrier', 'tank')?.id).toBe('set:77');
    expect(heroSet(content, 'Guerrier', 'dps')?.id).toBe('set:77');
    expect(heroSet(content, 'Mage', 'dps')).toBeNull();
    // A boss's table is rolled once a kill; a pack's kinds once per monster.
    const dj = (id: string) => content.dungeons.find((d) => d.id === id)!;
    expect(runChance(content, dj('dungeon:9100'), 'item:2012')).toBeCloseTo(0.25, 9);
    expect(runChance(content, dj('dungeon:9100'), 'item:2013')).toBeCloseTo(0.4, 9);
    expect(dropsOf(content, 'item:2012').map((x) => x.dungeon.id)).toEqual(['dungeon:9100', 'dungeon:9200:1']);
    expect(dropsOf(content, 'item:2014')).toEqual([]);
    // A piece naming a set the world lacks, or a set naming a boss it doesn't have, doesn't validate.
    const broken = JSON.parse(JSON.stringify(world)) as typeof world;
    broken.sets!['set:77'].pieces[0].from[0].boss = 9;
    expect(() => contentOf(broken)).toThrow(/index of one of its bosses/);
    const orphan = JSON.parse(JSON.stringify(world)) as typeof world;
    orphan.sets = {};
    expect(() => contentOf(orphan)).toThrow(/unknown item set "set:77"/);
  });

  it('pins a set’s classes from the config: its pieces are a sensible Need for them only', () => {
    const { world: o } = buildWorld(dump.tables, { ...CONFIG, setClasses: { 77: [1] } }, 'test');
    expect(o.sets!['set:77'].cls).toEqual(['Guerrier']);
    expect(o.items!['item:2012'].use).toEqual(['Guerrier']);
    // The committed config pins the nine classes' Dungeon Sets by id.
    expect(Object.keys(REAL.setClasses ?? {})).toHaveLength(9);
  });

  it('names a set after what its pieces’ names share', () => {
    expect(setName(['Wildheart Cowl', 'Wildheart Boots', 'Wildheart Vest'])).toBe('Wildheart');
    expect(setName(["Beaststalker's Cap", "Beaststalker's Boots"])).toBe('Beaststalker');
    expect(setName(['Helm of Valor', 'Boots of Valor'])).toBe('Valor');
    expect(setName(['Heaume du Vaillant', 'Bottes du Vaillant'])).toBe('Vaillant');
    expect(setName(["The Postmaster's Tunic", "The Postmaster's Band"])).toBe('The Postmaster');
    expect(setName(['Lone Ring'])).toBe('Lone Ring');
  });
});

describe('world map picture', () => {
  /** A painted map stand-in, 3 pixels per cell: olive parchment sea, a gold island, a pink islet, the frame's gold border. */
  const COLS = 60;
  const ROWS = 40;
  const inIsland = (c: number, r: number) => ((c - 30) / 15) ** 2 + ((r - 20) / 10) ** 2 <= 1;
  const inIslet = (c: number, r: number) => Math.hypot(c - 50, r - 8) <= 2.5;
  const art: Rgba = (() => {
    const w = COLS * 3;
    const h = ROWS * 3;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [c, r] = [x / 3, y / 3];
        const col = c < 1 || r < 1 || c > COLS - 1 || r > ROWS - 1 ? [210, 160, 50] : inIsland(c, r) ? [220, 170, 60] : inIslet(c, r) ? [205, 138, 105] : [141, 130, 86];
        data.set([...col, 255], (y * w + x) * 4);
      }
    }
    return { width: w, height: h, data };
  })();

  it('finds the gold and pink land, not the parchment sea nor the frame', () => {
    const land = landMask(art, COLS, ROWS);
    expect(land[20 * COLS + 30]).toBe(1);
    expect(land[8 * COLS + 50]).toBe(1);
    expect(land[30 * COLS + 10]).toBe(0);
    expect(land[0]).toBe(0);
    expect(land[1 * COLS + 30]).toBe(0);
  });

  it('fits a continent’s bounds from its spawn points', () => {
    // Spawns over the island, from known bounds: 100 yards a cell.
    const truth: Bounds = [3000, -3000, 2000, -2000];
    const pts: Pt[] = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!inIsland(c + 0.5, r + 0.5)) continue;
        const p = toWorld(truth, COLS, ROWS, c, r);
        pts.push(p, { x: p.x + 30, y: p.y - 30 });
      }
    }
    const { bounds, iou } = fitBounds(pts, landMask(art, COLS, ROWS), COLS, ROWS, 0, COLS);
    expect(iou).toBeGreaterThan(0.75);
    const [c, r] = toCell(bounds, COLS, ROWS, 0, 0);
    expect(Math.abs(c - 30)).toBeLessThan(1);
    expect(Math.abs(r - 20)).toBeLessThan(1);
    expect((bounds[0] - bounds[1]) / COLS / 100).toBeGreaterThan(0.93);
    expect((bounds[0] - bounds[1]) / COLS / 100).toBeLessThan(1.07);
  });

  it('gives a world the game validates and plays, with a report of the drops', () => {
    const content = contentOf(world);
    const g = new Game({ seed: 3, content, save: trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) });
    expect(g.player.zone).toBe('zone:9001');
    g.settings.invitePolicy = 'none';
    simulate(g, 5 * 60_000);
    expect(g.player.questsDone.length).toBeGreaterThan(0);
    // Gray fangs drop from the two monsters using table 101 (60 %), weighted by their share of encounters.
    const weights = zone(9001).mobs.filter((m) => m.rank !== 'elite').map((m) => [m.loot, m.weight ?? 1] as const);
    const total = weights.reduce((s, [, w]) => s + w, 0);
    const wolfShare = weights.filter(([l]) => l === 'creature:101').reduce((s, [, w]) => s + w, 0) / total;
    expect(zoneDrops(world, 'zone:9001').gray).toBeCloseTo(0.6 * wolfShare, 6);
    const text = formatReport(report, world);
    expect(text).toContain('== Vallée d’essai (zone 9001, levels 5-10)');
    expect(text).toContain('Per 100 kills');
    // The rares: how many and their timers, then each zone's with its respawn and its share of the fights at its level.
    expect(text).toMatch(/^Rares: 1 in 1 zones, 1 with their respawn from the dump;.* \(median 2 h 30, 2 h 30 – 2 h 30\)/m);
    expect(text).toMatch(/^ {4}npc:103@9001 .* rare {7}respawn 2 h 30 .* % of the fights at 9$/m);
  });
});

describe('the creatures’ casts', () => {
  it('no longer writes the old spell list (the casts replace it)', () => {
    for (const c of Object.values(world.creatures)) expect('spellList' in c, c.id).toBe(false);
  });
});

describe('the class-dedicated lines of the committed config, and the weapon poisons', () => {
  const lineOf = (cls: string, en: string) => (REAL.classSpells![cls] ?? []).find((l) => l[0] === en);

  it('adds the six lines with Classic’s French names, the poison’s rank 1 pinned at level 20, and none of the deferred ones (the talent lines, Aimed Shot, Mortal Strike, Bloodthirst, Shield Slam, came with the talent trees)', () => {
    expect(lineOf('Guerrier', 'Overpower')).toEqual(['Overpower', 'Fulgurance']);
    expect(lineOf('Guerrier', 'Revenge')).toEqual(['Revenge', 'Vengeance']);
    expect(lineOf('Voleur', 'Instant Poison')).toEqual(['Instant Poison', 'Poison instantané', { pin: [8681], level: 20 }]);
    expect(lineOf('Chasseur', 'Feign Death')).toEqual(['Feign Death', 'Feindre la mort']);
    expect(lineOf('Mage', 'Polymorph')).toEqual(['Polymorph', 'Métamorphose']);
    expect(lineOf('Druide', 'Innervate')).toEqual(['Innervate', 'Innervation']);
    expect(lineOf('Démoniste', 'Fear')).toEqual(['Fear', 'Peur']);
    // The rogue's other three trainer poisons (#11): from the trainer through the chain, no pin.
    expect(lineOf('Voleur', 'Crippling Poison')).toEqual(['Crippling Poison', 'Poison affaiblissant']);
    expect(lineOf('Voleur', 'Mind-numbing Poison')).toEqual(['Mind-numbing Poison', 'Poison de distraction mentale']);
    expect(lineOf('Voleur', 'Wound Poison')).toEqual(['Wound Poison', 'Poison douloureux']);
  });

  it('follows an item’s spell to its enchantment’s proc spell and chance, and refuses an item that is no poison', () => {
    const spells = new Cols({
      columns: ['Id', 'Effect1', 'EffectMiscValue1'],
      rows: [[8679, 54, 323], [8680, 2, 0], [8681, 24, 0], [8686, 54, 999], [5000, 54, 324], [5001, 2, 0]],
    });
    const items = new Cols({ columns: ['entry', 'spellid_1'], rows: [[6947, 8679], [6949, 8686], [1234, 8681], [7777, 5000]] });
    const itemRows = new Map(items.rows.map((r) => [r[0] as number, r]));
    const enchants = {
      columns: ['ID', 'Effect', 'EffectPointsMin', 'EffectArg'],
      rows: [
        { ID: '323', Effect: '1,0,0', EffectPointsMin: '20,0,0', EffectArg: '8680,0,0' },
        // A proc of a spell the dump lacks, then an enchantment that is no combat proc (type 5, a stat).
        { ID: '324', Effect: '1,0,0', EffectPointsMin: '20,0,0', EffectArg: '9999,0,0' },
        { ID: '999', Effect: '5,0,0', EffectPointsMin: '3,0,0', EffectArg: '1,0,0' },
      ],
    };
    const poison = poisonResolver(spells, items, itemRows, enchants);
    expect(poison(6947)).toEqual({ spell: 8680, chance: 20 });
    // The item's spell is not an enchantment (a CREATE_ITEM), the enchantment is no proc, its proc spell is missing, the item is unknown.
    expect([poison(1234), poison(6949), poison(7777), poison(1)]).toEqual([null, null, null, null]);
  });
});
