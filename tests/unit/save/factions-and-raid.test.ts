import { rareLeftAll } from '../../../src/sim/rares.ts';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { createPlayer } from '../../../src/sim/player.ts';
import { DEFAULTS } from './shared.ts';

describe('the zones’ factions and the mount in the save', () => {
  /** Stormwind and Orgrimmar. */
  const DAWN = 'faction:72';
  const RED = 'faction:76';

  it('round-trip: the points, the tabards and the one worn, the potions, the factions’ items, the mount', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, reputations: { [DAWN]: 12_340 }, tabards: [DAWN, RED], tabard: RED, potions: { [DAWN]: 3 }, factionItems: [RED], attuned: ['raid:533'], mount: 1 } });
    g.dispatch({ type: 'wearTabard', faction: DAWN });
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved).toMatchObject({ reputations: { [DAWN]: 12_340 }, tabards: [DAWN, RED], tabard: DAWN, potions: { [DAWN]: 3 }, factionItems: [RED], attuned: ['raid:533'], mount: 1 });
    const back = sanitizeV4(saved, DEFAULTS, CONTENT);
    expect(back).toMatchObject(saved);
    const next = new Game({ content: CONTENT, seed: 2, save: back });
    expect(next.player).toMatchObject({ reputations: { [DAWN]: 12_340 }, tabard: DAWN, mount: 1 });
    // A new hero: none of it.
    expect(DEFAULTS).toMatchObject({ reputations: {}, tabards: [], tabard: null, potions: {}, factionItems: [], attuned: [], mount: 0 });
  });

  it('drops bad values: points whole within 0..max, tabards the pack knows (the worn one among them), potions 1..max, a mount 0..2', () => {
    const s = sanitizeV4(
      {
        ...DEFAULTS,
        reputations: { [DAWN]: 99_999.7, [RED]: -40, 'faction:other': 12.4, bad: 'x' },
        tabards: [DAWN, DAWN, 'faction:nowhere', 7],
        tabard: 'faction:nowhere',
        potions: { [DAWN]: 9, [RED]: 0, 'faction:nowhere': 2, x: 'y' },
        factionItems: [RED, RED, 3],
        attuned: ['raid:533', 'raid:533', 'raid:nowhere', 7],
        mount: 3,
      },
      DEFAULTS,
      CONTENT,
    );
    expect(s.reputations).toEqual({ [DAWN]: CONFIG.reputation.max, [RED]: 0, 'faction:other': 12 });
    expect(s.tabards).toEqual([DAWN]);
    expect(s.tabard).toBeNull();
    expect(s.potions).toEqual({ [DAWN]: 5 });
    expect(s.factionItems).toEqual([RED]);
    // The raids' attunements: the world's raids, once each (the content given); without it, any name once.
    expect(s.attuned).toEqual(['raid:533']);
    expect(sanitizeV4({ ...DEFAULTS, attuned: ['raid:nowhere', 'raid:nowhere'] }, DEFAULTS).attuned).toEqual(['raid:nowhere']);
    expect(s.mount).toBe(0);
    // An older v4 save, without them.
    const old: Record<string, unknown> = { ...DEFAULTS };
    for (const k of ['reputations', 'tabards', 'tabard', 'potions', 'factionItems', 'attuned', 'mount']) delete old[k];
    expect(sanitizeV4(old, DEFAULTS)).toMatchObject({ reputations: {}, tabards: [], tabard: null, potions: {}, factionItems: [], attuned: [], mount: 0 });
  });
});

describe('the weekly raid’s fields (no version bump)', () => {
  it('the raids’ lockouts, the hero’s and the members’ DKP and the guild’s loot rule round-trip', () => {
    expect(DEFAULTS).toMatchObject({ raidLocks: {}, dkp: 0, guild: { lootRule: 'dkp' } });
    const member = { name: 'Lumifoi', cls: 'Prêtre', role: 'heal' as const, level: 60, loyalty: 70, gs: 1100, xp: 0, traits: [], dkp: 45, pace: 1 };
    const save = {
      ...DEFAULTS,
      dkp: 30,
      raidLocks: { 'raid:409': { weekId: '2026-W43', down: [0, 2], ended: true }, 'raid:469': { weekId: '2026-W42', down: [] } },
      guild: { ...DEFAULTS.guild, founded: true, members: [member], lootRule: 'master' as const },
    };
    const s = sanitizeV4(JSON.parse(JSON.stringify(save)), DEFAULTS, CONTENT);
    expect(s.dkp).toBe(30);
    expect(s.raidLocks).toEqual(save.raidLocks);
    expect(s.guild.lootRule).toBe('master');
    expect(s.guild.members[0].dkp).toBe(45);
    const back = toSave(createPlayer(CONTENT, s));
    expect(back.raidLocks).toEqual(save.raidLocks);
    expect(back).toMatchObject({ dkp: 30, guild: { lootRule: 'master', members: [{ name: 'Lumifoi', dkp: 45 }] } });
  });

  it('drops bad values: unknown raids, bad weeks and boss indices, a bad rule, negative points; an older save gets the defaults', () => {
    const s = sanitizeV4(
      {
        ...DEFAULTS,
        dkp: -5,
        raidLocks: { 'raid:409': { weekId: 'w1', down: [1, 1, -2, 'x', 3.5, 4] }, 'nulle-part': { weekId: 'w1', down: [0] }, 'raid:469': { weekId: '', down: [0] } },
        guild: { ...DEFAULTS.guild, lootRule: 'loto', members: [{ name: 'A', cls: 'Mage', role: 'dps', level: 60, loyalty: 50, dkp: -3 }] },
      },
      DEFAULTS,
      CONTENT,
    );
    expect(s.dkp).toBe(0);
    expect(s.raidLocks).toEqual({ 'raid:409': { weekId: 'w1', down: [1, 4] } });
    expect(s.guild.lootRule).toBe('dkp');
    expect(s.guild.members[0].dkp).toBe(0);
    const old: Record<string, unknown> = { ...DEFAULTS, guild: { name: 'G', founded: true, tier: 0, places: 1, members: [{ name: 'A', cls: 'Mage', role: 'dps', level: 60, loyalty: 50 }] } };
    delete old.raidLocks;
    delete old.dkp;
    expect(sanitizeV4(old, DEFAULTS)).toMatchObject({ raidLocks: {}, dkp: 0, guild: { lootRule: 'dkp', members: [{ dkp: 0 }] } });
  });
});

describe('the rares and their collections (no version bump)', () => {
  it('round-trip: the kills, the time left before each is back, the zones completed; a reload changes nothing', () => {
    expect(DEFAULTS).toMatchObject({ rares: {}, rareDown: {}, collections: [] });
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, rares: { 'npc:5865@14': 2, 'npc:5823@14': 1 }, rareDown: { 'npc:5823@14': 3_600_000 }, collections: ['zone:14'] } });
    for (let i = 0; i < 50; i++) g.step();
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved).toMatchObject({ rares: { 'npc:5865@14': 2, 'npc:5823@14': 1 }, rareDown: { 'npc:5823@14': 3_600_000 - 50 * CONFIG.tickMs }, collections: ['zone:14'] });
    const back = sanitizeV4(saved, DEFAULTS, CONTENT);
    expect(back).toMatchObject(saved);
    const next = new Game({ content: CONTENT, seed: 2, save: back });
    expect(next.player).toMatchObject({ rares: saved.rares, collections: ['zone:14'] });
    expect(rareLeftAll(next.player)).toEqual(saved.rareDown);
  });

  it('drops bad values: whole kills ≥ 1, whole ms left > 0 (a week at most), ids once each, the world’s own rares and zones', () => {
    const s = sanitizeV4(
      {
        ...DEFAULTS,
        rares: { 'npc:5865@14': 2.6, 'npc:5823@14': 0, 'npc:3098@14': 3, 'npc:nowhere': 1, 'npc:5808@14': 'x' },
        rareDown: { 'npc:5865@14': 1234.4, 'npc:5823@14': -5, 'npc:5808@14': 1e12, 'npc:nowhere': 50 },
        collections: ['zone:14', 'zone:14', 'zone:nowhere', 7],
      },
      DEFAULTS,
      CONTENT,
    );
    // A common monster is no rare: it has no count.
    expect(s.rares).toEqual({ 'npc:5865@14': 3 });
    expect(s.rareDown).toEqual({ 'npc:5865@14': 1234, 'npc:5808@14': 7 * 24 * 3_600_000 });
    expect(s.collections).toEqual(['zone:14']);
    // Without the content, the shape only.
    expect(sanitizeV4({ ...DEFAULTS, rares: { 'npc:nowhere': 1 } }, DEFAULTS).rares).toEqual({ 'npc:nowhere': 1 });
    // createPlayer keeps the pack's own.
    expect(createPlayer(CONTENT, { ...DEFAULTS, rares: { 'npc:nowhere': 1, 'npc:5865@14': 1 }, collections: ['zone:nowhere'] })).toMatchObject({ rares: { 'npc:5865@14': 1 }, collections: [] });
    // An older v4 save, without them.
    const old: Record<string, unknown> = { ...DEFAULTS };
    for (const k of ['rares', 'rareDown', 'collections']) delete old[k];
    expect(sanitizeV4(old, DEFAULTS)).toMatchObject({ rares: {}, rareDown: {}, collections: [] });
  });
});
