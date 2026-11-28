import { describe, expect, it } from 'vitest';
import { dungeonEncounters, type Creature } from '../../tools/import-cmangos/dungeons.ts';
import type { DungeonConfig } from '../../tools/import-cmangos/config.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * A dungeon's bosses are the client's encounters of its map (tools/import-cmangos/dungeons.ts `dungeonEncounters`; the owner,
 * 2026-11-23: « Why can't I find Bael'Gar in Blackrock Depths ? », « Yes do full switch »).
 */

const NAMES: Record<number, string> = { 1: 'Alpha', 2: 'Beta', 3: 'Gamma', 4: 'Delta', 5: 'Delta', 6: 'Announcer', 7: 'Fighter' };
const creature = (e: number): Creature | undefined => (NAMES[e] ? ({ entry: e, name: NAMES[e] } as Creature) : undefined);
const named = (n: string) => Object.entries(NAMES).filter(([, x]) => x.toLowerCase() === n.toLowerCase()).map(([e]) => Number(e));
const row = (ID: number, Name_lang: string, OrderIndex: number, MapID = 900) => ({ ID: String(ID), Name_lang, MapID: String(MapID), DifficultyID: '0', OrderIndex: String(OrderIndex) });
const D = (more: Partial<DungeonConfig> = {}): DungeonConfig => ({ map: 900, minLevel: 10, maxLevel: 20, ...more });

describe('a dungeon’s bosses from the client’s encounters', () => {
  const rows = [row(10, 'Beta', 1000), row(11, 'Alpha', 0), row(12, 'Ring of Something', 2000), row(13, 'Gamma', 3000), row(14, 'Other map', 0, 901)];
  const input = { encounters: { rows }, credits: new Map([[11, 1]]), named, creature };

  it('takes each encounter in order: its credit creature, else the one of its name, else the config’s list', () => {
    const enc = dungeonEncounters(D({ encounters: { 'Ring of Something': [6, 7] } }), input, new Set([2, 3]))!;
    expect([...enc.order].sort((a, b) => a[1] - b[1]).map(([e]) => e)).toEqual([1, 2, 6, 7, 3]);
    expect(enc.name.get(7)).toBe('Ring of Something');
    // The encounter of another map is not this one's.
    expect(enc.order.has(4)).toBe(false);
  });

  it('leaves out an encounter the config gives an empty list, and is null for a map the client lists none of', () => {
    const enc = dungeonEncounters(D({ encounters: { 'Ring of Something': [] } }), input, new Set())!;
    expect([...enc.order.keys()].sort()).toEqual([1, 2, 3]);
    expect(dungeonEncounters(D({ map: 902 }), input, new Set())).toBeNull();
  });

  it('stops on an encounter it can’t resolve, a stale config name, two creatures of a name, and a pin no encounter names', () => {
    expect(() => dungeonEncounters(D(), input, new Set())).toThrow(/Ring of Something.*no creature/);
    expect(() => dungeonEncounters(D({ encounters: { 'Ring of Something': [6], Nope: [7] } }), input, new Set())).toThrow(/Nope/);
    const two = { ...input, encounters: { rows: [row(20, 'Delta', 0)] } };
    expect(() => dungeonEncounters(D(), two, new Set())).toThrow(/2 creatures/);
    // A creature of the name spawned on the map (or pinned) wins over the others.
    expect([...dungeonEncounters(D(), two, new Set([5]))!.order.keys()]).toEqual([5]);
    expect(() => dungeonEncounters(D({ bosses: [4], encounters: { 'Ring of Something': [] } }), input, new Set())).toThrow(/pins boss 4/);
  });

  it('gives the world’s Blackrock Depths its 21 encounters: Bael’Gar, The Seven’s seven dwarves, the Ring of Law’s six (one drawn a run)', () => {
    const brd = CONTENT.dungeons.find((d) => d.id === 'dungeon:230')!;
    const names = brd.bosses.map((b) => b.name);
    expect(names).toHaveLength(32);
    for (const n of ["Bael'Gar", 'Houndmaster Grebmar', 'Gorosh the Dervish', "Anger'rel", "Doom'rel", 'Watchman Doomgrip', 'Hurley Blackbreath', 'Emperor Dagran Thaurissan']) expect(names, n).toContain(n);
  });
});
