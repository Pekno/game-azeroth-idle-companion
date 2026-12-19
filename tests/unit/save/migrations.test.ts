import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { itemFromV2, loadSave, migrateV1, migrateV2, migrateV3, sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { LEGACY_KEYS, SAVE_KEY, type SaveV3, type SaveV4 } from '../../../src/save/schema.ts';
import { Game } from '../../../src/sim/game.ts';
import { initCrafts } from '../../../src/sim/artisans.ts';
import type { CraftSkillId } from '../../../src/content/types.ts';
import { createPlayer, newSave } from '../../../src/sim/player.ts';
import { DEFAULTS, NOW, V2 } from './shared.ts';

describe('v2 → v4 migration', () => {
  const s = migrateV2(V2, NOW, DEFAULTS);

  it('keeps the progression', () => {
    expect(s).toMatchObject({ v: 4, level: 22, xp: 0.4, gold: 99999, rep: 75, runs: 6, autoEquip: false, companion: 'Lumifoi' });
  });

  it('the prototype hero was a druid with no name: they get the default hero', () => {
    expect(s).toMatchObject({ name: 'Aventurier', race: 'elfe-de-la-nuit', cls: 'Druide' });
  });

  it('turns the wall-clock deserter deadline into remaining game time', () => {
    expect(s.deserterMs).toBe(20_000);
    expect(migrateV2({ ...V2, desUntil: NOW - 5 }, NOW, DEFAULTS).deserterMs).toBe(0);
    expect(migrateV2({ ...V2, desUntil: NOW + 10 ** 9 }, NOW, DEFAULTS).deserterMs).toBe(45_000);
  });

  it('parses the preformatted stat lines', () => {
    expect(s.equipment.weapon).toEqual({
      name: 'Bâton des Ronces', quality: 'blue', kind: 'staff', slot: 'weapon', use: ['Druide', 'Mage'], level: 17, price: 4000,
      dmg: { min: 44, max: 70, speed: 3.2 }, stats: [{ stat: 'Esprit', v: 5 }, { stat: 'Intelligence', v: 3 }],
    });
    expect(s.equipment.feet?.armor).toBe(28);
    expect(s.bag[0].effect).toMatch(/rend 3 points de mana/);
    expect(s.bag[1]).toMatchObject({ quality: 'gray', price: 276 });
    expect(s.bag[1].slot).toBeUndefined();
  });

  it('keeps unknown lines verbatim instead of losing them', () => {
    expect(itemFromV2({ n: 'X', q: 'green', k: 'ring', st: ['Ligne inconnue'] })?.extra).toEqual(['Ligne inconnue']);
  });

  it('maps guild members and drops session-only fields', () => {
    // A save with members has a guild (founded, the smallest tier that holds them, one place); a member with no gear score
    // or gear keeps none: createPlayer makes the gear (player.ts runtimeMember).
    expect(s.guild).toEqual({
      name: 'Les Testeurs',
      founded: true,
      tier: 0,
      places: 1,
      members: [
        { name: 'Lumifoi', cls: 'Prêtre', role: 'heal', level: 22, loyalty: 64, xp: 0, traits: [], dkp: 0, pace: 1 },
        { name: 'Ferblanc', cls: 'Guerrier', role: 'tank', level: 21, loyalty: 8, xp: 0, traits: [], dkp: 0, pace: 1 },
      ],
      lootRule: 'dkp',
      renown: 0,
      contacts: [],
      applicants: [],
      applicantsIn: 0,
      poachIn: 0,
      former: [],
    });
    expect(s).not.toHaveProperty('friends');
  });
});

describe('one key for the world', () => {
  it('a save of the old invented zones loads from the bare key: its troll is back in Durotar, nothing thrown', () => {
    expect(SAVE_KEY).toBe('azeroth-idle-v5');
    expect(LEGACY_KEYS.v4).toBe('groupe-aleatoire-v4');
    const store = (o: Record<string, unknown>) => (k: string) => (k in o ? JSON.stringify(o[k]) : null);
    const old = {
      ...DEFAULTS, race: 'troll', cls: 'Mage', level: 14, zone: 'vallon-des-brumes', questsDone: [3],
      outing: { zone: 'vallon-des-brumes', route: true, plans: [], track: [{ kind: 'fight' }, { kind: 'fight' }], at: 1, state: 'road', t: 0, life: [{ name: 'Toi', hp: 40, mana: 70 }] },
    };
    const { save, from } = loadSave(store({ [LEGACY_KEYS.v4]: old }), NOW, DEFAULTS, CONTENT);
    expect(from).toBe('v4');
    let g: Game | null = null;
    expect(() => (g = new Game({ seed: 1, content: CONTENT, save }))).not.toThrow();
    const p = g!.player;
    expect(p).toMatchObject({ race: 'troll', cls: 'Mage', level: 14, zone: 'zone:14' });
    expect(g!.zoneDef().id).toBe('zone:14');
    // The old zone's outing is not this zone's: a new outing, the life kept.
    expect(g!.zone).toMatchObject({ outing: 0, phase: 'wait' });
    expect(g!.group[0].hp).toBe(40);
    for (let i = 0; i < 500; i++) g!.step();
  });
});

describe('v3 → v4 migration', () => {
  it('keeps every field and adds the default hero', () => {
    const v3 = { ...migrateV2(V2, NOW, DEFAULTS), v: 3 } as unknown as SaveV3;
    delete (v3 as Record<string, unknown>).name;
    const s = migrateV3(v3, DEFAULTS);
    expect(s).toEqual({ ...migrateV2(V2, NOW, DEFAULTS), name: 'Aventurier', race: 'elfe-de-la-nuit', cls: 'Druide' });
  });

  it('a v3 guild with members and no `founded` flag predates the charter: it is founded; an explicit flag, or no member, is kept', () => {
    const guildOf = (g: Record<string, unknown>) =>
      migrateV3({ ...(migrateV2(V2, NOW, DEFAULTS) as object), v: 3, guild: g } as unknown as SaveV3, DEFAULTS).guild.founded;
    const members = [{ name: 'Lumifoi', cls: 'Prêtre', role: 'heal', level: 22, loyalty: 64 }];
    expect(guildOf({ name: 'Vieille', members })).toBe(true);
    expect(guildOf({ name: 'Vieille', members, founded: false })).toBe(false);
    expect(guildOf({ name: 'Vide', members: [] })).toBe(false);
    expect(guildOf({ name: 'Vieille', members, founded: true })).toBe(true);
  });

  it('a v2 guild with members is a founded one (the prototype had no charter), the default one is not', () => {
    expect(migrateV2(V2, NOW, DEFAULTS).guild.founded).toBe(true);
    expect(migrateV2({ ...V2, guild: { name: 'Vide', members: [] } }, NOW, DEFAULTS).guild.founded).toBe(false);
  });
});

describe('v1 → v4 migration', () => {
  it('turns recruits into guild members, as the prototype did', () => {
    const s = migrateV2(migrateV1({ lvl: 19, xp: 0.2, gold: 500, rep: 40, runs: 2, recruits: [{ n: 'Pyrofou', cls: 'Mage', r: 'dps' }], comp: { n: 'Pyrofou' } }), NOW, DEFAULTS);
    expect(s).toMatchObject({ level: 19, gold: 500, rep: 40, runs: 2, companion: 'Pyrofou' });
    expect(s.guild.members).toEqual([{ name: 'Pyrofou', cls: 'Mage', role: 'dps', level: 19, loyalty: 55, xp: 0, traits: [], dkp: 0, pace: 1 }]);
    expect(s.guild.founded).toBe(true);
    expect(s.guild.name).toBe('Les Égarés');
  });
});

describe('loadSave', () => {
  const store = (o: Record<string, unknown>) => (k: string) => (k in o ? (typeof o[k] === 'string' ? (o[k] as string) : JSON.stringify(o[k])) : null);

  it('prefers v4, then v3, then v2, then v1', () => {
    expect(loadSave(store({ [LEGACY_KEYS.v4]: { ...DEFAULTS, level: 30, cls: 'Mage' }, [LEGACY_KEYS.v3]: { ...DEFAULTS, v: 3, level: 25 } }), NOW, DEFAULTS)).toMatchObject({ from: 'v4', save: { level: 30, cls: 'Mage' } });
    expect(loadSave(store({ [LEGACY_KEYS.v3]: { ...DEFAULTS, v: 3, level: 25, cls: 'Mage' }, [LEGACY_KEYS.v2]: V2 }), NOW, DEFAULTS)).toMatchObject({ from: 'v3', save: { level: 25, cls: 'Druide' } });
    expect(loadSave(store({ [LEGACY_KEYS.v2]: V2, [LEGACY_KEYS.v1]: { lvl: 40 } }), NOW, DEFAULTS)).toMatchObject({ from: 'v2', save: { level: 22 } });
    expect(loadSave(store({ [LEGACY_KEYS.v1]: { lvl: 40 } }), NOW, DEFAULTS)).toMatchObject({ from: 'v1', save: { level: 40 } });
    expect(loadSave(store({}), NOW, DEFAULTS)).toEqual({ save: null, from: null });
  });

  it('skips corrupted entries and survives a throwing storage', () => {
    expect(loadSave(store({ [LEGACY_KEYS.v4]: '{oops', [LEGACY_KEYS.v2]: V2 }), NOW, DEFAULTS).from).toBe('v2');
    expect(loadSave(() => { throw new Error('denied'); }, NOW, DEFAULTS)).toEqual({ save: null, from: null });
  });
});

describe('player ↔ save', () => {
  it('round-trips and gives starters to a fresh character', () => {
    const fresh = createPlayer(CONTENT, null);
    expect(fresh).toMatchObject({ name: 'Aventurier', race: 'elfe-de-la-nuit', cls: 'Druide' });
    expect(fresh.equipment.weapon?.name).toBe('Handcrafted Staff');
    expect(fresh.equipment.legs?.name).toBe('Novice\'s Pants');
    const made = createPlayer(CONTENT, newSave(CONTENT, { name: 'Brudin', race: 'nain', cls: 'Guerrier' }));
    expect(made).toMatchObject({ name: 'Brudin', race: 'nain', cls: 'Guerrier' });
    expect(made.equipment.weapon?.name).toBe('Worn Battleaxe');
    expect(made.equipment.shirt?.name).toBe('Recruit\'s Shirt');
    expect(toSave(made)).toMatchObject({ v: 4, name: 'Brudin', race: 'nain', gender: 'm', cls: 'Guerrier' });
    const heroine = createPlayer(CONTENT, newSave(CONTENT, { name: 'Brunhild', race: 'nain', gender: 'f', cls: 'Chasseur' }));
    expect(toSave(heroine)).toMatchObject({ name: 'Brunhild', gender: 'f', cls: 'Chasseur' });
    const migrated = migrateV2(V2, NOW, DEFAULTS);
    const p = createPlayer(CONTENT, migrated);
    p.guild.members[0].online = true;
    const back = toSave(p);
    // The supplies carried, « the tier of the hero's level » (0), come back as that tier: the bread of 15 at level 22.
    // And the spells of an older save, none listed: the class's start and every rank of the level, for free (knownSpells).
    expect(migrated.spells).toBeNull();
    expect(back.spells!.length).toBeGreaterThan(CONTENT.classSpells[back.cls].start.length);
    // (The members come back with the gear made for them, and no `gs`.)
    const bare = (s: SaveV4) => s.guild.members.map(({ gear: _gear, gs: _gs, mastery: _mastery, known: _known, crafts: _crafts, ...m }) => m);
    expect(bare(back)).toEqual(bare(migrated));
    // The one field that differs is `crafts`: the migrated members have none, the saved ones the skill `initCrafts` gives at hydration.
    expect(migrated.guild.members.every((m) => m.crafts === undefined)).toBe(true);
    for (const m of back.guild.members) {
      const want: { name: string; level: number; crafts?: Partial<Record<CraftSkillId, number>> } = { name: m.name, level: m.level };
      initCrafts(want);
      expect(m.crafts).toEqual(want.crafts);
    }
    expect(back.guild.members.every((m) => Object.keys(m.gear ?? {}).length > 3 && m.gs === undefined)).toBe(true);
    expect({ ...back, guild: { ...back.guild, members: [] } }).toEqual({ ...migrated, guild: { ...migrated.guild, members: [] }, supplyLevel: { food: 15, drink: 15, potion: 3, mana: 14 }, spells: back.spells, taxi: back.taxi });
    // The flight masters of the hero's zone are known at load (a save with none: issue #339, step 2).
    expect(migrated.taxi).toEqual([]);
    expect(back.taxi.length).toBeGreaterThan(0);
    expect(JSON.stringify(back)).not.toMatch(/online|nextToggle|busy|warned/);
  });
});

describe('the time the save was written (no version bump)', () => {
  it('round-trips `savedAt` (the offline catch-up measures the absence from it), whole ms ≥ 0, 0 when missing or bad', () => {
    expect(DEFAULTS.savedAt).toBe(0);
    const g = new Game({ content: CONTENT, seed: 1 });
    const saved = JSON.parse(JSON.stringify(toSave(g.player, null, NOW + 0.6)));
    expect(saved.savedAt).toBe(NOW + 1);
    expect(sanitizeV4(saved, DEFAULTS).savedAt).toBe(NOW + 1);
    // Without a time: unknown (0), so nothing is caught up.
    expect(toSave(g.player).savedAt).toBe(0);
    for (const bad of [-5, 'hier', NaN, null, {}]) expect(sanitizeV4({ ...DEFAULTS, savedAt: bad }, DEFAULTS).savedAt).toBe(0);
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.savedAt;
    expect(sanitizeV4(old, DEFAULTS).savedAt).toBe(0);
    // Older formats never had one.
    expect(migrateV2(V2, NOW, DEFAULTS).savedAt).toBe(0);
  });
});
