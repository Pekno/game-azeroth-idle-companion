import { describe, expect, it } from 'vitest';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { buildRacials, formatRacialReport, type RacialConfig, type RacialHandEntry } from '../../tools/import-cmangos/racials.ts';
import { SpellParser, type SpellClient, type SpellDump } from '../../tools/import-cmangos/spells.ts';
import type { Value } from '../../tools/import-cmangos/sql.ts';
import type { Table } from '../../tools/lib/item-icons.ts';

/*
 * What the importer writes of the racials (tools/import-cmangos/racials.ts) on fixture rows built like the dump's, as raid-walls-import.test.ts builds them:
 * a stat passive, a weapon-scoped skill, a pet aura, a hand-table `world` effect, a strict active with its icon, aura 117 as `mechResist`, a misnamed spell
 * and the checks of the hand table. The committed config's racials are checked against the real dump at the import (step 10), which a unit test cannot read.
 */

const COLUMNS = [
  'Id', 'School', 'Category', 'Attributes', 'AttributesEx', 'AttributesEx3', 'StackAmount', 'PreventionType', 'Stances', 'CastingTimeIndex', 'RecoveryTime', 'CategoryRecoveryTime', 'ProcFlags', 'ProcChance', 'ProcCharges', 'MaxLevel', 'BaseLevel', 'SpellLevel',
  'DurationIndex', 'PowerType', 'ManaCost', 'ManaCostPerlevel', 'RangeIndex', 'ManaCostPercentage', 'StartRecoveryTime', 'SpellFamilyName', 'SpellFamilyFlags', 'DmgClass', 'SpellName', 'Rank1', 'Dispel', 'MaxAffectedTargets', 'CasterAuraState', 'AuraInterruptFlags', 'TargetCreatureType', 'Mechanic',
  'EquippedItemClass', 'EquippedItemSubClassMask',
  ...[1, 2, 3].flatMap((j) => [`Effect${j}`, `EffectDieSides${j}`, `EffectBaseDice${j}`, `EffectRealPointsPerLevel${j}`, `EffectBasePoints${j}`, `EffectImplicitTargetA${j}`, `EffectImplicitTargetB${j}`, `EffectApplyAuraName${j}`, `EffectAmplitude${j}`, `EffectMiscValue${j}`, `EffectItemType${j}`, `EffectTriggerSpell${j}`, `EffectPointsPerComboPoint${j}`, `EffectRadiusIndex${j}`, `EffectChainTarget${j}`, `EffectMultipleValue${j}`, `DmgMultiplier${j}`]),
];
const spell = (o: Record<string, Value>): Value[] => COLUMNS.map((c) => o[c] ?? (c === 'SpellName' || c === 'Rank1' ? '' : c === 'EquippedItemClass' ? -1 : c.startsWith('DmgMultiplier') ? 1 : 0));
const table = (columns: string[], rows: Value[][]) => new Cols({ columns, rows });
const client = (): SpellClient => ({
  castTimes: { columns: ['ID', 'Base', 'PerLevel', 'Minimum'], rows: [{ ID: '1', Base: '0', PerLevel: '0', Minimum: '0' }] },
  durations: { columns: ['ID', 'Duration', 'DurationPerLevel', 'MaxDuration'], rows: [{ ID: '21', Duration: '-1', DurationPerLevel: '0', MaxDuration: '-1' }, { ID: '31', Duration: '8000', DurationPerLevel: '0', MaxDuration: '8000' }] },
  ranges: { columns: ['ID', 'RangeMax'], rows: [{ ID: '4', RangeMax: '30,30' }] },
  radii: { columns: ['ID', 'Radius'], rows: [{ ID: '11', Radius: '45' }] },
  // Every fixture spell wears the icon "inv_fixture"; the spell 9999 (the icon the client lacks) has a file id the manifest does not know.
  misc: { columns: ['ID', 'SpellID', 'SpellIconFileDataID'], rows: [...[7001, 7002, 7003, 7004, 7005, 7006, 7007, 7008, 7009].map((id) => ({ ID: String(id), SpellID: String(id), SpellIconFileDataID: '500' }))] },
  manifest: { columns: ['ID', 'FilePath', 'FileName'], rows: [{ ID: '500', FilePath: 'interface/icons', FileName: 'INV_Fixture.blp' }] },
  enchantments: { columns: ['ID'], rows: [] } as Table,
});
const dump = (rows: Value[][]): SpellDump => ({
  spells: table(COLUMNS, rows),
  chain: table(['spell_id', 'prev_spell', 'first_spell', 'rank', 'req_spell'], []),
  bonus: table(['entry', 'direct_bonus', 'dot_bonus', 'ap_bonus', 'ap_dot_bonus', 'comments'], []),
  threat: table(['entry', 'Threat', 'multiplier', 'ap_bonus'], []),
  creatureSpells: table(['entry', 'setId', 'spell1'], []),
});

/** A passive's one aura effect: the points are the die's base + 1. */
const passive = (id: number, name: string, aura: number, misc: number, points: number, extra: Record<string, Value> = {}): Value[] =>
  spell({ Id: id, SpellName: name, Attributes: 0x40, Effect1: 6, EffectApplyAuraName1: aura, EffectMiscValue1: misc, EffectBasePoints1: points - 1, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 1, ...extra });

const ROWS = [
  passive(7001, 'Fixture Resistance', 22, 16, 10),
  passive(7002, 'Fixture Axe Specialization', 30, 44, 5, { EquippedItemClass: 2, EquippedItemSubClassMask: 1 }),
  spell({ Id: 7003, SpellName: 'Fixture Command', Attributes: 0x40, Effect1: 6, EffectApplyAuraName1: 4, EffectImplicitTargetA1: 1 }),
  passive(7004, 'Fixture Command Aura', 79, 127, 5),
  spell({ Id: 7005, SpellName: 'Fixture Diplomacy', Attributes: 0x40, Effect1: 6, EffectApplyAuraName1: 4, EffectImplicitTargetA1: 1 }),
  spell({ Id: 7006, SpellName: 'Fixture Fury', School: 0, RangeIndex: 4, DurationIndex: 31, Effect1: 2, EffectBasePoints1: 99, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 6 }),
  passive(7007, 'Fixture Hardiness', 117, 12, 25),
  passive(7008, 'Fixture Slaying', 59, 1, 5),
  passive(7009, 'Fixture Cultivation', 98, 182, 15),
];
const BAD_ICON = spell({ Id: 7010, SpellName: 'Fixture Iconless', RangeIndex: 4, Effect1: 2, EffectBasePoints1: 99, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 6 });

const src = {
  affect: table(['entry', 'effectId', 'SpellFamilyMask'], []),
  procEvent: table(['entry', 'SchoolMask', 'SpellFamilyName', 'SpellFamilyMask0', 'SpellFamilyMask1', 'SpellFamilyMask2', 'procFlags', 'procEx', 'ppmRate', 'CustomChance', 'Cooldown'], []),
  petAuras: table(['spell', 'effectId', 'pet', 'aura'], [[7003, 0, 0, 7004]]),
};
const petAuras = new Map<number, number[]>([[7003, [7004]]]);
const build = (config: Record<string, RacialConfig>, hand: Record<string, RacialHandEntry> = {}, rows: Value[][] = ROWS) =>
  buildRacials(new SpellParser(dump(rows), client()), config, hand, (n) => n === 'inv_fixture', { src, classes: {}, petAuras });
const fail = (config: Record<string, RacialConfig>, hand: Record<string, RacialHandEntry> = {}, rows: Value[][] = ROWS): string[] => build(config, hand, rows).errors;

describe('the racials the importer reads', () => {
  it('reads a stat passive through the talents’ gate, with its icon', () => {
    const out = build({ orc: { passive: [['Fixture Resistance', 7001]], active: [] } });
    expect(out.errors).toEqual([]);
    expect(out.racials.orc).toEqual([{ id: 7001, name: 'Fixture Resistance', icon: 'inv_fixture', kind: 'passive', fx: [{ k: 'stat', aura: 'resist', misc: 16, v: [10] }] }]);
  });

  it('scopes a weapon skill to its weapon, as a talent’s', () => {
    const out = build({ orc: { passive: [['Fixture Axe Specialization', 7002]], active: [] } });
    expect(out.errors).toEqual([]);
    expect(out.racials.orc[0].fx).toEqual([{ k: 'stat', aura: 'skill', misc: 44, v: [5], weapon: ['axe'] }]);
  });

  it('gives the pet what spell_pet_auras names, as `to: pet`', () => {
    const out = build({ orc: { passive: [['Fixture Command', 7003]], active: [] } });
    expect(out.errors).toEqual([]);
    expect(out.racials.orc[0].fx).toMatchObject([{ k: 'stat', aura: 'damageDonePct', to: 'pet', v: [5] }]);
  });

  it('writes a hand entry’s world effect, its value read from the spell when it says "e0"', () => {
    const out = build(
      { humain: { passive: [['Fixture Diplomacy', 7005]], active: [] }, tauren: { passive: [['Fixture Cultivation', 7009]], active: [] } },
      { '7005': { name: 'Fixture Diplomacy', world: { what: 'rep', v: 10 } }, '7009': { name: 'Fixture Cultivation', world: { what: 'skill', misc: 182, v: 'e0' } } },
    );
    expect(out.errors).toEqual([]);
    expect(out.racials.humain[0].world).toEqual({ what: 'rep', v: 10 });
    expect(out.racials.tauren[0].world).toEqual({ what: 'skill', misc: 182, v: 15 });
  });

  it('parses an active strict, its icon required, and marks its spell as a racial line', () => {
    const out = build({ orc: { passive: [], active: [['Fixture Fury', [7006]]] } });
    expect(out.errors).toEqual([]);
    expect(out.racials.orc).toEqual([{ id: 7006, name: 'Fixture Fury', icon: 'inv_fixture', kind: 'active', spells: [7006] }]);
    expect(out.spells).toHaveLength(1);
    expect(out.spells[0]).toMatchObject({ id: 7006, line: 'Fixture Fury', rank: 1, racial: true, icon: 'inv_fixture' });
    expect(formatRacialReport(out.report).join('\n')).toContain('Fixture Fury (active, spell 7006)');
  });

  it('reads aura 117 as the stat mechResist, and Beast Slaying’s aura as damageVsType', () => {
    const out = build({ orc: { passive: [['Fixture Hardiness', 7007]], active: [] }, troll: { passive: [['Fixture Slaying', 7008]], active: [] } });
    expect(out.errors).toEqual([]);
    expect(out.racials.orc[0].fx).toEqual([{ k: 'stat', aura: 'mechResist', misc: 12, v: [25] }]);
    expect(out.racials.troll[0].fx).toEqual([{ k: 'stat', aura: 'damageVsType', misc: 1, v: [5] }]);
  });

  it('stops on a misnamed spell, a missing one, a missing icon and an effect it cannot place', () => {
    expect(fail({ orc: { passive: [['Hardiness', 7001]], active: [] } })[0]).toContain('is "Fixture Resistance", not "Hardiness"');
    expect(fail({ orc: { passive: [['Nothing', 1]], active: [] } })[0]).toContain('not in spell_template');
    expect(fail({ orc: { passive: [], active: [['Fixture Iconless', [7010]]] } }, {}, [...ROWS, BAD_ICON])[0]).toContain('Fixture Iconless');
    // A dummy aura with no hand entry is the gate's « hand table » error, never a silent nothing.
    expect(fail({ humain: { passive: [['Fixture Diplomacy', 7005]], active: [] } })[0]).toContain('hand table');
  });

  it('checks the hand table: the name, a key no passive uses, a missing world and fx', () => {
    const cfg = { humain: { passive: [['Fixture Diplomacy', 7005]] as Array<[string, number]>, active: [] } };
    expect(fail(cfg, { '7005': { name: 'Diplomacy', world: { what: 'rep', v: 10 } } })[0]).toContain('the hand entry says "Diplomacy"');
    expect(fail(cfg, { '7005': { name: 'Fixture Diplomacy' } })[0]).toContain('neither world nor fx');
    expect(fail(cfg, { '7005': { name: 'Fixture Diplomacy', world: { what: 'rep', v: 10 } }, '1234': { name: 'Stray', world: { what: 'rep', v: 1 } } })[0]).toContain('matches no passive');
  });
});
