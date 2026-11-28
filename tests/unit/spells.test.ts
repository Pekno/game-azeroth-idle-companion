import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { classSpells, creatureSpells, expandSpells, petSpells, SpellParser, type SpellClient, type SpellDump } from '../../tools/import-cmangos/spells.ts';
import type { Table } from '../../tools/lib/item-icons.ts';
import type { Value } from '../../tools/import-cmangos/sql.ts';

/*
 * The spell parser on inline rows built like the dump's: the numbers of the samples the importer was written against
 * (Fireball, Heroic Strike, Eviscerate, Slice and Dice, Bear Form, a totem, a seal), and its two modes.
 */

const COLUMNS = [
  'Id', 'School', 'Category', 'Attributes', 'AttributesEx', 'AttributesEx3', 'StackAmount', 'PreventionType', 'Stances', 'CastingTimeIndex', 'RecoveryTime', 'CategoryRecoveryTime', 'ProcFlags', 'ProcChance', 'ProcCharges', 'MaxLevel', 'BaseLevel', 'SpellLevel',
  'DurationIndex', 'PowerType', 'ManaCost', 'ManaCostPerlevel', 'RangeIndex', 'ManaCostPercentage', 'StartRecoveryTime', 'SpellFamilyName', 'SpellFamilyFlags', 'DmgClass', 'SpellName', 'Rank1', 'Dispel', 'MaxAffectedTargets', 'CasterAuraState', 'AuraInterruptFlags', 'TargetCreatureType',
  ...[1, 2, 3].flatMap((j) => [`Effect${j}`, `EffectDieSides${j}`, `EffectBaseDice${j}`, `EffectRealPointsPerLevel${j}`, `EffectBasePoints${j}`, `EffectImplicitTargetA${j}`, `EffectImplicitTargetB${j}`, `EffectApplyAuraName${j}`, `EffectAmplitude${j}`, `EffectMiscValue${j}`, `EffectItemType${j}`, `EffectTriggerSpell${j}`, `EffectPointsPerComboPoint${j}`, `EffectRadiusIndex${j}`, `EffectChainTarget${j}`, `EffectMultipleValue${j}`, `DmgMultiplier${j}`]),
];

/** The inputs of creatureSpells for a creature 100 whose list 10000 has these rows, and the dump's own targeting table. */
const listInput = (rows: Value[][]) => ({
  spells: table(['entry', 'setId', 'spell1', 'spell2', 'spell3', 'spell4', 'spell5', 'spell6', 'spell7', 'spell8', 'spell9', 'spell10'], [[100, 0, 10, 11, 0, 0, 0, 0, 0, 0, 0, 0]]),
  lists: table(['Id', 'Position', 'SpellId', 'Flags', 'CombatCondition', 'TargetId', 'ScriptId', 'Availability', 'Probability', 'InitialMin', 'InitialMax', 'RepeatMin', 'RepeatMax'], rows),
  targeting: table(['Id', 'Type', 'Comments'], [0, 1, 2, 3, 6, 7, 100, 101, 107, 108, 109, 110, 120, 121, 200, 201].map((id) => [id, 0, ''])),
  listOf: (entry: number) => (entry === 100 ? 10000 : 0),
});
/** A spell_template row from the fields given (the rest 0 or ''). */
const spell = (o: Record<string, Value>): Value[] => COLUMNS.map((c) => o[c] ?? (c === 'SpellName' || c === 'Rank1' ? '' : c.startsWith('DmgMultiplier') ? 1 : 0));
const table = (columns: string[], rows: Value[][]) => new Cols({ columns, rows });
const client = (extra: Partial<SpellClient> = {}): SpellClient => ({
  castTimes: { columns: ['ID', 'Base', 'PerLevel', 'Minimum'], rows: [{ ID: '1', Base: '0', PerLevel: '0', Minimum: '0' }, { ID: '16', Base: '1500', PerLevel: '0', Minimum: '1500' }] },
  durations: {
    columns: ['ID', 'Duration', 'DurationPerLevel', 'MaxDuration'],
    rows: [{ ID: '35', Duration: '4000', DurationPerLevel: '0', MaxDuration: '4000' }, { ID: '185', Duration: '6000', DurationPerLevel: '0', MaxDuration: '21000' }, { ID: '21', Duration: '-1', DurationPerLevel: '0', MaxDuration: '-1' }, { ID: '9', Duration: '30000', DurationPerLevel: '0', MaxDuration: '30000' }],
  },
  ranges: { columns: ['ID', 'RangeMax'], rows: [{ ID: '2', RangeMax: '5,5' }, { ID: '4', RangeMax: '30,30' }] },
  radii: { columns: ['ID', 'Radius'], rows: [{ ID: '11', Radius: '45' }, { ID: '13', Radius: '10' }, { ID: '14', Radius: '8' }] },
  misc: { columns: ['ID', 'SpellID', 'SpellIconFileDataID'], rows: [133, 78, 2098, 5171, 5487, 8075, 21084, 116, 1142].map((id) => ({ ID: String(id), SpellID: String(id), SpellIconFileDataID: '900' })) },
  manifest: { columns: ['ID', 'FilePath', 'FileName'], rows: [{ ID: '900', FilePath: 'Interface\\Icons\\', FileName: 'Spell_Fire_FlameBolt.blp' }] },
  enchantments: { columns: ['ID'], rows: [] } as Table,
  ...extra,
});
const dump = (rows: Value[][], extra: Partial<SpellDump> = {}): SpellDump => ({
  spells: table(COLUMNS, rows),
  chain: table(['spell_id', 'prev_spell', 'first_spell', 'rank', 'req_spell'], []),
  bonus: table(['entry', 'direct_bonus', 'dot_bonus', 'ap_bonus', 'ap_dot_bonus', 'comments'], [[133, 1, 0, 0, 0, 'Mage - Fire Ball']]),
  threat: table(['entry', 'Threat', 'multiplier', 'ap_bonus'], []),
  creatureSpells: table(['entry', 'setId', 'spell1', 'spell2', 'spell3', 'spell4', 'spell5', 'spell6', 'spell7', 'spell8', 'spell9', 'spell10'], [[5874, 0, 8076, 0, 0, 0, 0, 0, 0, 0, 0, 0]]),
  ...extra,
});

const FIREBALL = spell({ Id: 133, School: 2, CastingTimeIndex: 16, DurationIndex: 35, ManaCost: 30, BaseLevel: 1, SpellLevel: 1, MaxLevel: 5, RangeIndex: 4, StartRecoveryTime: 1500, SpellFamilyName: 3, DmgClass: 1, SpellName: 'Fireball', Rank1: 'Rank 1', Effect1: 2, EffectDieSides1: 9, EffectBaseDice1: 1, EffectRealPointsPerLevel1: 0.6, EffectBasePoints1: 13, EffectImplicitTargetA1: 6, Effect2: 6, EffectDieSides2: 1, EffectBaseDice2: 1, EffectBasePoints2: 0, EffectApplyAuraName2: 3, EffectAmplitude2: 2000, EffectImplicitTargetA2: 6 });
const HEROIC = spell({ Id: 78, Attributes: 327700, PowerType: 1, ManaCost: 150, BaseLevel: 1, SpellLevel: 1, RangeIndex: 2, StartRecoveryTime: 0, SpellFamilyName: 4, DmgClass: 2, SpellName: 'Heroic Strike', Rank1: 'Rank 1', Effect1: 17, EffectDieSides1: 1, EffectBaseDice1: 1, EffectBasePoints1: 10, EffectImplicitTargetA1: 6 });
const GROWL = spell({ Id: 2649, Category: 82, PowerType: 2, ManaCost: 15, CategoryRecoveryTime: 5000, BaseLevel: 1, SpellLevel: 1, RangeIndex: 2, SpellName: 'Growl', Rank1: 'Rank 1', Effect1: 63, EffectDieSides1: 1, EffectBaseDice1: 1, EffectBasePoints1: 49, EffectImplicitTargetA1: 6 });
const EVISCERATE = spell({ Id: 2098, AttributesEx: 1049088, PowerType: 3, ManaCost: 35, StartRecoveryTime: 1000, SpellFamilyName: 8, DmgClass: 2, SpellName: 'Eviscerate', Rank1: 'Rank 1', Effect1: 2, EffectDieSides1: 5, EffectBaseDice1: 1, EffectBasePoints1: 0, EffectPointsPerComboPoint1: 5, Effect2: 80, EffectBasePoints2: 0 });
const SLICE = spell({ Id: 5171, AttributesEx: 4195328, PowerType: 3, ManaCost: 25, DurationIndex: 185, StartRecoveryTime: 1000, SpellFamilyName: 8, SpellName: 'Slice and Dice', Rank1: 'Rank 1', Effect1: 3, Effect2: 6, EffectDieSides2: 1, EffectBaseDice2: 1, EffectBasePoints2: 19, EffectApplyAuraName2: 138, EffectImplicitTargetA2: 1 });
const BEAR = spell({ Id: 5487, DurationIndex: 21, ManaCostPercentage: 55, SpellFamilyName: 7, SpellName: 'Bear Form', Effect1: 6, EffectApplyAuraName1: 36, EffectMiscValue1: 5, EffectImplicitTargetA1: 1 });
const TOTEM = spell({ Id: 8075, DurationIndex: 9, ManaCost: 25, SpellFamilyName: 11, SpellName: 'Strength of Earth Totem', Rank1: 'Rank 1', Effect1: 88, EffectMiscValue1: 5874 });
const TOTEM_AURA = spell({ Id: 8076, SpellName: 'Strength of Earth', Effect1: 35, EffectBasePoints1: 9, EffectDieSides1: 1, EffectBaseDice1: 1, EffectApplyAuraName1: 29, EffectMiscValue1: 0 });
const SEAL = spell({ Id: 21084, School: 1, DurationIndex: 9, ManaCost: 20, BaseLevel: 1, SpellLevel: 1, SpellFamilyName: 10, SpellName: 'Seal of Righteousness', Rank1: 'Rank 1', Effect1: 6, EffectApplyAuraName1: 4, EffectBasePoints1: 107, EffectDieSides1: 1, EffectBaseDice1: 1, EffectRealPointsPerLevel1: 18, Effect3: 6, EffectApplyAuraName3: 4, EffectBasePoints3: 20186, EffectDieSides3: 1, EffectBaseDice3: 1 });
const JUDGEMENT = spell({ Id: 20187, School: 1, SpellFamilyName: 10, SpellName: 'Judgement of Righteousness', Rank1: 'Rank 1', Effect1: 2, EffectBasePoints1: 14, EffectDieSides1: 1, EffectBaseDice1: 1, EffectRealPointsPerLevel1: 0.5, EffectImplicitTargetA1: 6 });

const STEALTH = spell({ Id: 1784, DurationIndex: 21, SpellFamilyName: 8, SpellName: 'Stealth', Rank1: 'Rank 1', Effect1: 6, EffectApplyAuraName1: 36, EffectMiscValue1: 30, EffectImplicitTargetA1: 1, Effect2: 6, EffectApplyAuraName2: 16, EffectImplicitTargetA2: 1, Effect3: 6, EffectApplyAuraName3: 33, EffectBasePoints3: -51, EffectDieSides3: 1, EffectBaseDice3: 1, EffectImplicitTargetA3: 1 });
const DEFENSIVE = spell({ Id: 71, DurationIndex: 21, PowerType: 1, SpellFamilyName: 4, SpellName: 'Defensive Stance', Effect1: 6, EffectApplyAuraName1: 36, EffectMiscValue1: 18, EffectImplicitTargetA1: 1 });
const AMBUSH = spell({ Id: 8676, Stances: 536870912, PowerType: 3, ManaCost: 60, SpellFamilyName: 8, SpellName: 'Ambush', Rank1: 'Rank 1', Effect1: 58, EffectBasePoints1: 27, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 6 });
const TRAVEL = spell({ Id: 783, DurationIndex: 21, SpellFamilyName: 7, SpellName: 'Travel Form', Effect1: 6, EffectApplyAuraName1: 36, EffectMiscValue1: 3, EffectImplicitTargetA1: 1 });
const CONJURE_FOOD = spell({ Id: 587, CastingTimeIndex: 16, SpellFamilyName: 3, SpellName: 'Conjure Food', Rank1: 'Rank 1', Effect1: 24, EffectBasePoints1: 0, EffectItemType1: 5349, EffectImplicitTargetA1: 1 });
const CREATE_SWORD = spell({ Id: 903, SpellName: 'Make A Sword', Effect1: 24, EffectItemType1: 1234 });
const CREATE_STONE = spell({ Id: 693, SpellName: 'Create Soulstone (Minor)', School: 5, Effect1: 24, EffectItemType1: 5232, CastingTimeIndex: 14 });
const HELD_STONE = spell({ Id: 20707, SpellName: 'Soulstone Resurrection', DurationIndex: 35 });
const USE_STONE = spell({ Id: 3026, SpellName: 'Use Soulstone', Effect1: 94, EffectBasePoints1: -401, EffectBaseDice1: 1, EffectDieSides1: 1, EffectMiscValue1: 700 });
const BAD_FORM = spell({ Id: 904, SpellName: 'Odd Form', Effect1: 6, EffectApplyAuraName1: 36, EffectMiscValue1: 4, EffectImplicitTargetA1: 1 });

const parserOf = (rows: Value[][], extra?: Partial<SpellDump>) => new SpellParser(dump(rows, extra), client());
/** A parser whose client resolves the items a CREATE_ITEM makes: 5349 is the Conjured Muffin (a food), 1234 is not a supply. */
const conjuringParser = (rows: Value[][]) =>
  new SpellParser(dump(rows), client({ conjured: (id) => (id === 5349 ? { supply: 'food', tier: { level: 1, name: 'Conjured Muffin', heal: 61, seconds: 18 } } : null) }));

describe('the stacking data (v120)', () => {
  const STACKER = spell({ Id: 7000, SpellName: 'Stacker', AttributesEx: 0x800, AttributesEx3: 0x80, StackAmount: 5, PreventionType: 2, DurationIndex: 35, Effect1: 6, EffectApplyAuraName1: 29, EffectBasePoints1: 9, EffectDieSides1: 1, EffectBaseDice1: 1 });
  const PLAIN = spell({ Id: 7001, SpellName: 'Plain', StackAmount: 1, DurationIndex: 35, Effect1: 6, EffectApplyAuraName1: 29, EffectBasePoints1: 9, EffectDieSides1: 1, EffectBaseDice1: 1 });

  it('reads StackAmount, AURA_UNIQUE, DOT_STACKING_RULE and PreventionType, and fills the aura effects’ stacks', () => {
    const p = parserOf([STACKER, PLAIN]);
    const s = p.parse(7000, { strict: false })!;
    expect(s).toMatchObject({ stacks: 5, unique: true, perCaster: true, prevention: 2 });
    expect(s.effects.every((e) => e.kind !== 'aura' || e.stacks === 5)).toBe(true);
    const q = p.parse(7001, { strict: false })!;
    expect(q.stacks).toBeUndefined();
    expect(q.unique).toBeUndefined();
    expect(q.perCaster).toBeUndefined();
    expect(q.prevention).toBeUndefined();
  });

  // These read the regenerated world.json (after the importer's build carries the fields).
  it('the world: Sunder Armor stacks to 5 and is physical-prevented, Corruption does not stack, Mortal Wound stacks to 10', () => {
    expect(CONTENT.spells[11597]).toMatchObject({ name: 'Sunder Armor', stacks: 5, prevention: 2 });
    expect(CONTENT.spells[172].stacks).toBeUndefined();
    expect(CONTENT.spells[25646]).toMatchObject({ name: 'Mortal Wound', stacks: 10 });
  });

  it('the world: Curse of Agony is stacked per caster, and a Curse and an Aspect sit in their per-caster groups', () => {
    for (const id of [980, 1014, 6217, 11711, 11712, 11713]) expect(CONTENT.spells[id].perCaster).toBe(true);
    const group = (id: number) => CONTENT.spellGroups.find((g) => g.id === id)!;
    expect(group(12)).toMatchObject({ rule: 'perCaster', name: 'Curse' });
    expect(group(10)).toMatchObject({ rule: 'perCaster', name: 'Aspect' });
    expect(CONTENT.spells[980].groups).toContain(12);
    const aspect = Object.values(CONTENT.spells).find((s) => s.groups?.includes(10));
    expect(aspect?.name).toMatch(/^Aspect of/);
    expect(group(5).rule).toBe('unique');
  });
});

describe('the spell parser', () => {
  it('reads Fireball rank 1: base points + dice, the level part raw, a cast time, a cost, the GCD, the tiny dot', () => {
    const d = parserOf([FIREBALL]).parse(133, { strict: true, icon: true })!;
    expect(d).toMatchObject({ id: 133, name: 'Fireball', rank: 1, school: 'fire', power: 'mana', cost: 30, castMs: 1500, gcdMs: 1500, durationMs: 4000, range: 30, level: 1, spellLevel: 1, maxLevel: 5, dmgClass: 'magic', family: 3, icon: 'spell_fire_flameBolt'.toLowerCase(), bonus: { direct: 1 } });
    expect(d.effects).toEqual([
      { kind: 'damage', school: 'fire', min: 14, max: 22, perLevel: 0.6 },
      { kind: 'aura', aura: 'dot', target: 'enemy', min: 1, max: 1, perLevel: 0, periodMs: 2000, school: 'fire' },
    ]);
  });

  it('reads Heroic Strike rank 1: a flat weapon blow on the next swing, 15 rage (the dump’s ×10), off the GCD', () => {
    const d = parserOf([HEROIC]).parse(78, { strict: true, icon: true })!;
    expect(d).toMatchObject({ power: 'rage', cost: 15, gcdMs: 0, onNextSwing: true, dmgClass: 'melee', range: 5 });
    expect(d.effects).toEqual([{ kind: 'weapon', flat: 11 }]);
  });

  it('reads Eviscerate as a combo finisher and Slice and Dice’s duration per combo point', () => {
    const p = parserOf([EVISCERATE, SLICE]);
    const e = p.parse(2098, { strict: true })!;
    expect(e.comboReq).toBe(true);
    expect(e.effects[0]).toEqual({ kind: 'damage', school: 'physical', min: 1, max: 5, perLevel: 0, perCombo: 5 });
    expect(e.effects[1]).toEqual({ kind: 'combo', n: 1 });
    const s = p.parse(5171, { strict: true })!;
    expect(s).toMatchObject({ comboReq: true, durationMs: 6000, durationPerCombo: 3000, power: 'energy', gcdMs: 1000 });
    expect(s.effects).toEqual([{ kind: 'aura', aura: 'haste', target: 'self', min: 20, max: 20, perLevel: 0, pct: true }]);
  });

  it('reads a beast’s Growl: PowerType 2 is focus, 15 of it, and its THREAT effect is the rank’s points (base + 1)', () => {
    const g = parserOf([GROWL]).parse(2649, { strict: true })!;
    expect(g).toMatchObject({ power: 'focus', cost: 15, categoryMs: 5000, rank: 1, name: 'Growl' });
    expect(g.effects).toEqual([{ kind: 'threat', amount: 50 }]);
  });

  it('reads Bear Form as a shapeshift, a permanent one that costs a share of the mana', () => {
    const d = parserOf([BEAR]).parse(5487, { strict: true })!;
    expect(d.effects).toEqual([{ kind: 'shapeshift', form: 'bear' }]);
    expect(d).toMatchObject({ permanent: true, costPct: 55 });
  });

  it('reads Stealth as a shapeshift into the stealth form and the slow it puts on the rogue', () => {
    const d = parserOf([STEALTH]).parse(1784, { strict: true })!;
    expect(d.effects).toHaveLength(2);
    expect(d.effects[0]).toEqual({ kind: 'shapeshift', form: 'stealth' });
    expect(d.effects[1]).toMatchObject({ kind: 'aura', aura: 'slow', target: 'self', min: -50, pct: true });
  });

  it('reads the stances and Travel Form as shapeshifts, and Ambush’s stance bit', () => {
    const p = parserOf([DEFENSIVE, TRAVEL, AMBUSH]);
    expect(p.parse(71, { strict: true })!.effects).toEqual([{ kind: 'shapeshift', form: 'defensive' }]);
    expect(p.parse(783, { strict: true })!.effects).toEqual([{ kind: 'shapeshift', form: 'travel' }]);
    expect(p.parse(8676, { strict: true })!.stances).toBe(536870912);
  });

  it('reads Conjure Food as a conjure effect of the item’s tier; a creature’s parse skips it', () => {
    const p = conjuringParser([CONJURE_FOOD]);
    expect(p.parse(587, { strict: true })!.effects).toEqual([{ kind: 'conjure', supply: 'food', n: 1, tier: { level: 1, name: 'Conjured Muffin', heal: 61, seconds: 18 } }]);
    expect(parserOf([CONJURE_FOOD]).parse(587, { strict: false })).toBeNull();
  });

  it('reads a Soulstone’s conjuring as the stone’s aura: the held spell’s duration, the life and mana of its Use Soulstone', () => {
    const p = new SpellParser(dump([CREATE_STONE, HELD_STONE, USE_STONE]), client({ soulstone: (id) => (id === 5232 ? { held: 20707, use: 3026, category: 831, categoryMs: 1800000 } : null) }));
    const d = p.parse(693, { strict: true })!;
    expect(d.effects).toEqual([{ kind: 'aura', aura: 'soulstone', target: 'ally', min: 400, max: 400, perLevel: 0, misc: 700 }]);
    expect(d).toMatchObject({ durationMs: 4000, category: 831, categoryMs: 1800000 });
  });

  it('fails strict on a shapeshift misc the game doesn’t play and on a CREATE_ITEM of something that is not a food or a drink', () => {
    const p = conjuringParser([BAD_FORM, CREATE_SWORD]);
    expect(() => p.parse(904, { strict: true })).toThrow(/spell 904 Odd Form: shapeshift into form 4/);
    expect(() => p.parse(903, { strict: true })).toThrow(/spell 903 Make A Sword: creates item 1234, which is neither a food, a drink, a poison, a Soulstone, a Firestone nor a Spellstone/);
    expect(p.parse(903, { strict: false })).toBeNull();
  });

  it('reads a totem as a summon with the spell its creature casts, and the area aura it casts', () => {
    const p = parserOf([TOTEM, TOTEM_AURA]);
    expect(p.parse(8075, { strict: true })!.effects).toEqual([{ kind: 'summon', what: 'totem', creature: 'npc:5874', totemSpell: 8076 }]);
    expect(p.parse(8076, { strict: true })!.effects).toEqual([{ kind: 'aura', aura: 'stat', target: 'party', min: 10, max: 10, perLevel: 0 }]);
  });

  it('reads the other totems’ effects: Stoneclaw’s absorb, a dispel on the party, Grounding’s one-charge magnet, Windfury’s and Flametongue’s party enchant, Windwall', () => {
    const e = (id: number, o: Record<string, Value>) => spell({ Id: id, SpellFamilyName: 11, ...o });
    const rows = [
      e(5730, { SpellName: 'Stoneclaw Totem', Rank1: 'Rank 1', Effect1: 88, EffectBasePoints1: 49, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 3579 }),
      e(8146, { SpellName: 'Tremor Totem Effect', Effect1: 108, EffectMiscValue1: 1, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 33, Effect2: 108, EffectMiscValue2: 5, EffectImplicitTargetA2: 22, EffectImplicitTargetB2: 33, Effect3: 108, EffectMiscValue3: 4, EffectImplicitTargetA3: 22, EffectImplicitTargetB3: 33 }),
      e(8168, { SpellName: 'Poison Cleansing Totem Effect', Effect1: 38, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 4, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 33 }),
      e(8178, { SpellName: 'Grounding Totem Effect', ProcCharges: 1, Effect1: 35, EffectApplyAuraName1: 96, EffectBasePoints1: -1, EffectDieSides1: 1, EffectBaseDice1: 0, EffectImplicitTargetA1: 1 }),
      e(8514, { SpellName: 'Windfury Totem Effect', Effect1: 92, EffectMiscValue1: 1783, EffectImplicitTargetA1: 20 }),
      e(8516, { SpellName: 'Windfury Totem', Effect1: 6, EffectApplyAuraName1: 99, EffectBasePoints1: 121, EffectDieSides1: 1, EffectBaseDice1: 1, Effect2: 19, EffectDieSides2: 1 }),
      e(8230, { SpellName: 'Flametongue Totem Effect', Effect1: 92, EffectMiscValue1: 124, EffectImplicitTargetA1: 20 }),
      e(8253, { School: 2, SpellName: 'Flametongue Totem Proc', Effect1: 3, EffectBasePoints1: 488, EffectDieSides1: 1, EffectBaseDice1: 1 }),
      e(15108, { SpellName: 'Windwall', Effect1: 35, EffectApplyAuraName1: 113, EffectBasePoints1: -33, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 1, EffectImplicitTargetA1: 1 }),
      // A creature's dispel is nothing the fight plays: the family and the name keep it out.
      spell({ Id: 1, SpellName: 'Purge', SpellFamilyName: 11, Effect1: 38, EffectMiscValue1: 1 }),
    ];
    const enchantments = {
      columns: ['ID', 'Effect', 'EffectPointsMin', 'EffectArg'],
      rows: [{ ID: '1783', Effect: '1,0,0', EffectPointsMin: '20,0,0', EffectArg: '8516,0,0' }, { ID: '124', Effect: '1,0,0', EffectPointsMin: '100,0,0', EffectArg: '8253,0,0' }],
    } as Table;
    const p = new SpellParser(dump(rows), client({ enchantments }));
    const fx = (id: number) => p.parse(id, { strict: false })!.effects;
    expect(fx(5730)).toEqual([{ kind: 'summon', what: 'totem', creature: 'npc:3579', absorb: 50 }]);
    expect(fx(8146)).toEqual([
      { kind: 'dispel', target: 'party', n: 1, mechanic: 'charm' },
      { kind: 'dispel', target: 'party', n: 1, mechanic: 'fear' },
    ]);
    expect(fx(8168)).toEqual([{ kind: 'dispel', target: 'party', n: 1, type: 'poison' }]);
    expect(fx(8178)).toEqual([{ kind: 'aura', aura: 'spellMagnet', target: 'party', min: -1, max: 0, perLevel: 0, charges: 1 }]);
    expect(fx(8514)).toEqual([{ kind: 'weaponEnchant', target: 'party', ap: 122, apPerLevel: 0, proc: { extraAttacks: 1, chance: 20 } }]);
    expect(fx(8230)).toEqual([{ kind: 'weaponEnchant', target: 'party', proc: { damagePct: 489, school: 'fire', chance: 100 } }]);
    expect(fx(15108)).toEqual([{ kind: 'aura', aura: 'rangedTakenFlat', target: 'party', min: -32, max: -32, perLevel: 0, misc: 1 }]);
    expect(p.parse(1, { strict: false })).toBeNull();
  });

  it('reads a seal’s judgement spell and its melee proc', () => {
    const d = parserOf([SEAL, JUDGEMENT]).parse(21084, { strict: true })!;
    expect(d.judgementSpell).toBe(20187);
    expect(d.seal).toEqual({ pct: 108, perLevel: 18 });
    expect(d.effects).toEqual([{ kind: 'aura', aura: 'procDamage', target: 'self', min: 108, max: 108, perLevel: 18, pct: true, school: 'holy' }]);
  });

  it('throws on an unknown effect id in strict mode, naming the spell; drops it, counted, in lenient mode', () => {
    const odd = spell({ Id: 900, SpellName: 'Odd Spell', Effect1: 2, EffectBasePoints1: 5, EffectDieSides1: 1, EffectBaseDice1: 1, Effect2: 199 });
    const onlyOdd = spell({ Id: 901, SpellName: 'Only Odd', Effect1: 199 });
    const oddAura = spell({ Id: 902, SpellName: 'Odd Aura', Effect1: 6, EffectApplyAuraName1: 199 });
    const p = parserOf([odd, onlyOdd, oddAura]);
    expect(() => p.parse(900, { strict: true })).toThrow(/spell 900 Odd Spell: unmodeled effect 199/);
    expect(() => p.parse(902, { strict: true })).toThrow(/spell 902 Odd Aura: unmodeled aura 199/);
    const d = p.parse(900, { strict: false })!;
    expect(d.effects).toHaveLength(1);
    expect(p.parse(901, { strict: false })).toBeNull();
    expect(p.parse(902, { strict: false })).toBeNull();
    expect(p.dropped.get('effect:199')).toMatchObject({ n: 2 });
    expect(p.dropped.get('aura:199')).toMatchObject({ n: 1 });
    expect(p.empty.map((x) => x.id)).toEqual([901, 902]);
  });

  it('throws on a class spell the client has no icon for', () => {
    const p = parserOf([spell({ Id: 700, SpellName: 'No Icon', Effect1: 2, EffectBasePoints1: 5 })]);
    expect(() => p.parse(700, { strict: true, icon: true })).toThrow(/spell 700 No Icon: the client has no icon/);
    expect(p.parse(700, { strict: true })!.icon).toBeUndefined();
  });
});

describe('the class lines and the creatures’ spells', () => {
  const FROSTBOLT = spell({ Id: 116, School: 4, CastingTimeIndex: 16, ManaCost: 25, BaseLevel: 4, SpellLevel: 4, StartRecoveryTime: 1500, DmgClass: 1, SpellName: 'Frostbolt', Rank1: 'Rank 1', Effect1: 2, EffectBasePoints1: 17, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 6 });
  const TEACH = spell({ Id: 1142, SpellName: 'Frostbolt', Rank1: 'Rank 1', Effect1: 36, EffectTriggerSpell1: 116 });

  it('resolves a trainer template row through its teach spell: the real spell, the level and the price', () => {
    const d = dump([FROSTBOLT, TEACH]);
    const p = new SpellParser(d, client());
    const r = classSpells({
      parser: p,
      trainer: table(['entry', 'spell', 'spellcost', 'reqskill', 'reqskillvalue', 'reqlevel'], [[71, 1142, 100, 0, 0, 4], [11, 999, 5, 0, 0, 1]]),
      start: table(['race', 'class', 'Spell', 'Note'], []),
      lines: { Mage: [['Frostbolt', 'Éclair de givre']] },
      templates: { Mage: 71 },
      dumpClass: { Mage: 8 },
    });
    expect(r.classes.Mage.lines).toEqual([{ line: 'Frostbolt', fr: 'Éclair de givre', ranks: [{ id: 116, rank: 1, level: 4, price: 100 }] }]);
    expect(r.classes.Mage.start).toEqual([]);
    expect(p.parsed.get(116)!.line).toBe('Frostbolt');
  });

  it('throws naming the class and the line when a configured line resolves to nothing', () => {
    const p = new SpellParser(dump([FROSTBOLT, TEACH]), client());
    const input = { parser: p, trainer: table(['entry', 'spell', 'spellcost', 'reqskill', 'reqskillvalue', 'reqlevel'], [[71, 1142, 100, 0, 0, 4]]), start: table(['race', 'class', 'Spell', 'Note'], []), templates: { Mage: 71 }, dumpClass: { Mage: 8 } };
    expect(() => classSpells({ ...input, lines: { Mage: [['Fireball', 'Boule de feu']] } })).toThrow(/Mage: the line "Fireball" resolves to nothing/);
    // A pinned id the tables don't list brings the line back.
    const r = classSpells({ ...input, lines: { Mage: [['Fireball', 'Boule de feu', { pin: [116] }]] } });
    expect(r.classes.Mage.lines[0].ranks[0]).toMatchObject({ id: 116, price: 100 });
  });

  it('lists a creature’s spells (template spells and its spell list), dropping those with no modeled effect', () => {
    const fine = spell({ Id: 10, SpellName: 'Bite', Effect1: 2, EffectBasePoints1: 5, EffectDieSides1: 1, EffectBaseDice1: 1 });
    const odd = spell({ Id: 11, SpellName: 'Weird', Effect1: 199 });
    const p = new SpellParser(dump([fine, odd]), client());
    const out = creatureSpells(p, listInput([[10000, 1, 10, 0, -1, 1, 0, 100, 100, 1000, 2000, 8000, 12000], [10000, 2, 11, 0, -1, 2, 0, 100, 100, 0, 0, 0, 0]]), [100, 200]);
    expect(out.get(100)).toEqual({
      spells: [10],
      casts: [{ spell: 10, initial: [1000, 2000], repeat: [8000, 12000], weight: 100, target: 'victim' }],
      left: [{ spell: 11, reason: 'a spell that models nothing the fight plays' }],
    });
    expect(out.get(200)).toEqual({ spells: null, casts: null, left: [] });
  });

  it('maps a list row’s TargetId through creature_spell_targeting, and refuses one the table lacks', () => {
    const fine = spell({ Id: 10, SpellName: 'Bite', Effect1: 2, EffectBasePoints1: 5, EffectDieSides1: 1, EffectBaseDice1: 1 });
    const cast = (target: number) => creatureSpells(new SpellParser(dump([fine]), client()), listInput([[10000, 1, 10, 0, -1, target, 0, 100, 1, 0, 0, 5000, 6000]]), [100]).get(100)!.casts![0];
    const expected: Record<number, string> = { 0: 'self', 2: 'self', 1: 'victim', 7: 'victim', 100: 'random', 101: 'other', 107: 'ranged', 108: 'ranged', 109: 'melee', 110: 'melee', 3: 'ally', 6: 'ally', 200: 'ally', 201: 'ally' };
    for (const [id, target] of Object.entries(expected)) expect(cast(Number(id)).target, `TargetId ${id}`).toBe(target);
    expect(cast(120)).toMatchObject({ target: 'other', ifMissing: true });
    expect(cast(121)).toMatchObject({ target: 'random', ifMissing: true });
    expect(() => cast(55)).toThrow(/TargetId 55 is not in creature_spell_targeting/);
  });

  it('leaves out a row with a combat condition, and keeps weight and availability', () => {
    const fine = spell({ Id: 10, SpellName: 'Bite', Effect1: 2, EffectBasePoints1: 5, EffectDieSides1: 1, EffectBaseDice1: 1 });
    const out = creatureSpells(
      new SpellParser(dump([fine]), client()),
      listInput([[10000, 1, 10, 0, 1005, 1, 0, 100, 1, 0, 0, 5000, 6000], [10000, 2, 10, 0, -1, 100, 0, 50, 3, 1000, 2000, 5000, 6000], [10000, 3, 10, 0, -1, 1, 0, 100, 0, 0, 0, 0, 0]]),
      [100],
    ).get(100)!;
    expect(out.left).toEqual([{ spell: 10, reason: 'a combat condition' }]);
    expect(out.casts).toEqual([
      { spell: 10, initial: [1000, 2000], repeat: [5000, 6000], weight: 3, availability: 50, target: 'random' },
      { spell: 10, initial: [0, 0], repeat: [0, 0], weight: 0, target: 'victim' },
    ]);
  });
});

describe('the main spell of a creature’s list', () => {
  const fine = spell({ Id: 10, SpellName: 'Fireball', Effect1: 2, EffectBasePoints1: 5, EffectDieSides1: 1, EffectBaseDice1: 1 });
  const entries = (chance: number) => table(['Id', 'Name', 'ChanceSupportAction', 'ChanceRangedAttack'], [[10000, 'Caster', 0, chance]]);
  const read = (flags: number, chance: number) =>
    creatureSpells(new SpellParser(dump([fine]), client()), { ...listInput([[10000, 1, 10, flags, -1, 1, 0, 100, 100, 0, 0, 0, 0]]), listEntries: entries(chance) }, [100]).get(100)!;

  it('gives a row with Flags & 2 the list’s ranged chance in ranged mode and 50 less in melee mode, and lists its spell as main', () => {
    const out = read(2, 75);
    expect(out.casts).toEqual([{ spell: 10, initial: [0, 0], repeat: [0, 0], weight: 100, target: 'victim', chance: [75, 25] }]);
    expect(out.main).toEqual([10]);
    expect(out.notes).toBeUndefined();
    expect(read(2, 30).casts![0].chance).toEqual([30, 0]);
  });

  it('leaves a row without the flag as it was, and reports an unknown bit and a main row of a list with a chance of 0', () => {
    const plain = read(0, 75);
    expect(plain.casts![0]).not.toHaveProperty('chance');
    expect(plain.main).toBeUndefined();
    expect(read(2, 0).notes).toEqual(["list 10000: spell 10 has Flags & 2 but the list's ChanceRangedAttack is 0"]);
    expect(read(16, 75).notes).toEqual(['list 10000: Flags 16 has a bit the importer has no rule for']);
  });
});

describe('the shape of an area effect', () => {
  const area = (s: Value[], p = new SpellParser(dump([s]), client())) => p.parse(Number(s[0]), { strict: false })!.effects.map((e) => ('area' in e ? e.area : undefined));
  it('puts a Whirlwind around the caster with its radius, and a weapon effect carries it', () => {
    const whirlwind = spell({ Id: 15589, SpellName: 'Whirlwind', Rank1: '', Effect1: 17, EffectBasePoints1: 0, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 14 });
    expect(area(whirlwind)).toEqual([{ r: 8, at: 'caster' }]);
  });
  it('puts a fear that strikes the area around the caster there, and a cone in front of it', () => {
    const panic = spell({ Id: 19408, SpellName: 'Panic', Effect1: 6, EffectApplyAuraName1: 7, EffectBasePoints1: 0, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 11 });
    expect(area(panic)).toEqual([{ r: 45, at: 'caster' }]);
    const breath = spell({ Id: 18435, SpellName: 'Flame Breath', Effect1: 2, EffectBasePoints1: 100, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 24, EffectRadiusIndex1: 11 });
    expect(area(breath)).toEqual([{ r: 45, at: 'cone' }]);
  });
  it('lays a Rain of Fire on its target, on the ground, and one cast at the caster’s place on the caster', () => {
    const rain = spell({ Id: 5740, SpellName: 'Rain of Fire', Effect1: 27, EffectApplyAuraName1: 3, EffectBasePoints1: 40, EffectDieSides1: 1, EffectBaseDice1: 1, EffectAmplitude1: 2000, EffectImplicitTargetA1: 28, EffectRadiusIndex1: 14 });
    expect(area(rain)).toEqual([{ r: 8, at: 'target', ground: true }]);
    const rainAtCaster = spell({ Id: 5741, SpellName: 'Fire Ring', Effect1: 27, EffectApplyAuraName1: 3, EffectBasePoints1: 40, EffectDieSides1: 1, EffectBaseDice1: 1, EffectAmplitude1: 2000, EffectImplicitTargetA1: 18, EffectImplicitTargetB1: 28, EffectRadiusIndex1: 14 });
    expect(area(rainAtCaster)).toEqual([{ r: 8, at: 'caster', ground: true }]);
  });
  it('gives a single-target effect no area, and lists an area whose radius the client lacks', () => {
    const bolt = spell({ Id: 10, SpellName: 'Bolt', Effect1: 2, EffectBasePoints1: 5, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 6 });
    expect(area(bolt)).toEqual([undefined]);
    const p = new SpellParser(dump([spell({ Id: 12, SpellName: 'Odd', Effect1: 2, EffectBasePoints1: 5, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 99 })]), client());
    expect(area(spell({ Id: 12, SpellName: 'Odd', Effect1: 2, EffectBasePoints1: 5, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 99 }), p)).toEqual([undefined]);
    expect(p.noRadius).toEqual(['12 Odd']);
  });
  it('takes MaxAffectedTargets as maxTargets', () => {
    const capped = spell({ Id: 13, SpellName: 'Capped', MaxAffectedTargets: 3, Effect1: 2, EffectBasePoints1: 5, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 14 });
    expect(new SpellParser(dump([capped]), client()).parse(13, { strict: false })!.maxTargets).toBe(3);
    expect(new SpellParser(dump([FIREBALL]), client()).parse(133, { strict: false })!.maxTargets).toBeUndefined();
  });
});

describe('the client’s coefficients in the real world', () => {
  it('keep the Classic rule per rank: Fireball rank 1 at 0.123, Greater Heal rank 1 at 0.857', () => {
    const rank1 = (cls: string, line: string) => CONTENT.spells[CONTENT.classSpells[cls].lines.find((l) => l.line === line)!.ranks[0].id];
    const dmg = rank1('Mage', 'Fireball').effects.find((e) => e.kind === 'damage')!;
    expect(dmg.coef).toBeGreaterThan(0.118);
    expect(dmg.coef).toBeLessThan(0.128);
    const heal = rank1('Prêtre', 'Greater Heal').effects.find((e) => e.kind === 'heal')!;
    expect(heal.coef).toBeGreaterThan(0.847);
    expect(heal.coef).toBeLessThan(0.867);
  });
});

/* ---------- the demons' lines, the dispel type and the minimum range ---------- */

const bolt = (id: number, rank: string, level: number) => spell({ Id: id, School: 2, CastingTimeIndex: 16, BaseLevel: level, SpellLevel: level, RangeIndex: 4, StartRecoveryTime: 1500, DmgClass: 1, SpellName: 'Firebolt', Rank1: rank, Effect1: 2, EffectDieSides1: 5, EffectBaseDice1: 1, EffectBasePoints1: 10 * level, EffectImplicitTargetA1: 6 });
const learnPet = (id: number, trigger: number) => spell({ Id: id, SpellName: 'Firebolt', Rank1: 'Rank 1', Effect1: 57, EffectTriggerSpell1: trigger, EffectImplicitTargetA1: 1 });
const petClient = (ids: number[]) => client({ misc: { columns: ['ID', 'SpellID', 'SpellIconFileDataID'], rows: ids.map((id) => ({ ID: String(id), SpellID: String(id), SpellIconFileDataID: '900' })) } });
const petInput = (rows: Value[][], icons: number[], lines: Record<string, [string, string][]>, own: number[] = []) => ({
  parser: new SpellParser(dump(rows), petClient(icons)),
  lines,
  own: () => own,
});
const IMP = { 'npc:416': [['Firebolt', 'Trait de feu'] as [string, string]] };

describe('the demons’ lines', () => {
  const rows = [bolt(3110, 'Rank 1', 1), bolt(7799, 'Rank 2', 8), learnPet(7886, 3110), learnPet(7832, 7799), learnPet(7833, 7799)];

  it('resolves the LEARN_PET_SPELL teach spells to the real spells: a rank from its text, a level from its BaseLevel, a price of 0, no chain', () => {
    const input = petInput(rows, [3110, 7799], IMP);
    expect(input.parser.teaches(7886)).toBe(3110);
    expect([...input.parser.petPool().keys()].sort((a, b) => a - b)).toEqual([3110, 7799]);
    const r = petSpells(input);
    expect(r.pets['npc:416'].lines).toEqual([{ line: 'Firebolt', fr: 'Trait de feu', ranks: [{ id: 3110, rank: 1, level: 1, price: 0 }, { id: 7799, rank: 2, level: 8, price: 0 }] }]);
    expect(r.report[0].lines[0].ranks.map((x) => x.from)).toEqual(['pet', 'pet']);
    expect(input.parser.parsed.get(7799)!.line).toBe('Firebolt');
  });

  it('adds the creature’s own spells to the pool', () => {
    const input = petInput([bolt(3110, 'Rank 1', 1)], [3110], IMP, [3110]);
    expect(petSpells(input).pets['npc:416'].lines[0].ranks.map((x) => x.id)).toEqual([3110]);
  });

  it('fails when a line resolves to nothing, when two spells share a rank and when a spell has no icon', () => {
    expect(() => petSpells(petInput(rows, [3110, 7799], { 'npc:416': [['Torment', 'Tourment']] }))).toThrow(/npc:416: the line "Torment" resolves to nothing/);
    expect(() => petSpells(petInput([bolt(3110, 'Rank 1', 1), bolt(7799, 'Rank 1', 8), learnPet(7886, 3110), learnPet(7832, 7799)], [3110, 7799], IMP))).toThrow(/two spells of rank 1: 3110 and 7799/);
    expect(() => petSpells(petInput(rows, [3110], IMP))).toThrow(/7799/);
  });
});

describe('the dispel type and the minimum range', () => {
  const ranged = (id: number, extra: Record<string, Value> = {}) => spell({ Id: id, School: 3, DmgClass: 3, RangeIndex: 7, SpellName: 'Arcane Shot', Rank1: 'Rank 1', Effect1: 2, EffectBasePoints1: 10, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 6, ...extra });
  const withRanges = (rows: Value[][]) => new SpellParser(dump(rows), client({ ranges: { columns: ['ID', 'RangeMin', 'RangeMax'], rows: [{ ID: '2', RangeMin: '0,0', RangeMax: '5,5' }, { ID: '7', RangeMin: '8,8', RangeMax: '35,35' }] } }));

  it('keeps a spell’s minimum range from the client’s range table next to its range, 0 when it has none', () => {
    const p = withRanges([ranged(3044), HEROIC]);
    expect(p.parse(3044, { strict: true })).toMatchObject({ range: 35, minRange: 8 });
    expect(p.parse(78, { strict: true })).toMatchObject({ range: 5, minRange: 0 });
    // A client table without the RangeMin column (the older exports) leaves 0.
    expect(parserOf([FIREBALL]).parse(133, { strict: true })!.minRange).toBe(0);
  });

  it('reads the Dispel column: 1-4 are magic, curse, disease and poison, anything else leaves it out', () => {
    const p = withRanges([ranged(1, { Dispel: 1 }), ranged(2, { Dispel: 2 }), ranged(3, { Dispel: 3 }), ranged(4, { Dispel: 4 }), ranged(5, { Dispel: 0 })]);
    expect([1, 2, 3, 4, 5].map((id) => p.parse(id, { strict: true })!.dispel)).toEqual(['magic', 'curse', 'disease', 'poison', undefined]);
  });
});

describe('the class-dedicated data (Kidney Shot, Overpower, Revenge, Polymorph, Feign Death, the poisons)', () => {
  /** Duration index 187 is the client's « 0;0;5000 »: nothing flat, a fifth of the gap to 5 s per point. */
  const withKidney = (rows: Value[][], extra: Partial<SpellClient> = {}, chain: Value[][] = []) =>
    new SpellParser(dump(rows, { chain: table(['spell_id', 'prev_spell', 'first_spell', 'rank', 'req_spell'], chain) }), client({ durations: { columns: ['ID', 'Duration', 'DurationPerLevel', 'MaxDuration'], rows: [{ ID: '187', Duration: '0', DurationPerLevel: '0', MaxDuration: '5000' }, { ID: '18', Duration: '20000', DurationPerLevel: '0', MaxDuration: '20000' }] }, ...extra }));
  const KIDNEY = spell({ Id: 408, AttributesEx: 4456960, PowerType: 3, ManaCost: 25, DurationIndex: 187, StartRecoveryTime: 1000, SpellFamilyName: 8, SpellName: 'Kidney Shot', Rank1: 'Rank 1', Effect1: 6, EffectApplyAuraName1: 12, EffectImplicitTargetA1: 6 });
  const OVERPOWER = spell({ Id: 7384, AttributesEx: 1209008640, PowerType: 1, ManaCost: 50, SpellFamilyName: 4, DmgClass: 2, RangeIndex: 2, SpellName: 'Overpower', Rank1: 'Rank 1', Effect1: 121, EffectBasePoints1: 4, EffectImplicitTargetA1: 6 });
  const NPC_OVERPOWER = spell({ Id: 14895, AttributesEx: 1209008128, SpellFamilyName: 4, DmgClass: 2, RangeIndex: 2, SpellName: 'Overpower', Effect1: 17, EffectBasePoints1: 14, EffectImplicitTargetA1: 6 });
  const REVENGE = spell({ Id: 6572, CasterAuraState: 1, PowerType: 1, ManaCost: 50, SpellFamilyName: 4, DmgClass: 2, RangeIndex: 2, SpellName: 'Revenge', Rank1: 'Rank 1', Effect1: 2, EffectBasePoints1: 11, EffectImplicitTargetA1: 6 });
  const POLYMORPH = spell({ Id: 118, School: 6, CastingTimeIndex: 16, DurationIndex: 18, ManaCost: 60, AuraInterruptFlags: 524290, TargetCreatureType: 193, RangeIndex: 4, SpellFamilyName: 3, DmgClass: 1, SpellName: 'Polymorph', Rank1: 'Rank 1', Effect1: 6, EffectApplyAuraName1: 5, EffectImplicitTargetA1: 6, Effect2: 6, EffectApplyAuraName2: 56, EffectMiscValue2: 16372, EffectImplicitTargetA2: 6 });
  const SNOWMAN = spell({ Id: 21848, DurationIndex: 18, SpellName: 'Snowman', Effect1: 6, EffectApplyAuraName1: 5, EffectImplicitTargetA1: 1, Effect2: 6, EffectApplyAuraName2: 56, EffectMiscValue2: 13636, EffectImplicitTargetA2: 1 });
  const FEIGN = spell({ Id: 5384, DurationIndex: 18, SpellFamilyName: 9, SpellName: 'Feign Death', Effect1: 6, EffectApplyAuraName1: 66, EffectBasePoints1: -1, EffectImplicitTargetA1: 1 });

  it('gives Kidney Shot rank 1 its per-point duration though its flat duration is 0', () => {
    const d = withKidney([KIDNEY]).parse(408, { strict: true })!;
    expect(d).toMatchObject({ comboReq: true, durationMs: 0, durationPerCombo: 1000 });
  });

  it('reads Overpower (the combo flag on a warrior spell) as a reactive after a dodge, not a finisher; a creature’s keeps what it had', () => {
    const p = withKidney([OVERPOWER, NPC_OVERPOWER]);
    const d = p.parse(7384, { strict: true })!;
    expect(d.comboReq).toBeUndefined();
    expect(d.reactive).toBe('dodged');
    expect(d.effects).toEqual([{ kind: 'weapon', flat: 4, normalized: true }]);
    const npc = p.parse(14895, { strict: false })!;
    expect([npc.comboReq, npc.reactive]).toEqual([true, undefined]);
  });

  it('reads CasterAuraState 1 as a reactive after a defence (Revenge)', () => {
    expect(withKidney([REVENGE]).parse(6572, { strict: true })!.reactive).toBe('defended');
  });

  it('reads Polymorph: a stun that breaks on damage, on beasts, humanoids and critters, into the creature its transform names; a self transform has no morph', () => {
    const p = withKidney([POLYMORPH, SNOWMAN]);
    const d = p.parse(118, { strict: true })!;
    expect(d).toMatchObject({ breaksOnDamage: true, creatureTypes: [1, 7, 8], morph: 'npc:16372', durationMs: 20000 });
    expect(d.effects).toEqual([{ kind: 'aura', aura: 'stun', target: 'enemy', min: 0, max: 0, perLevel: 0 }]);
    expect(p.parse(21848, { strict: false })!.morph).toBeUndefined();
  });

  it('turns Feign Death into a drop of threat for a class spell, and leaves a creature’s unplayed', () => {
    expect(withKidney([FEIGN]).parse(5384, { strict: true })!.effects).toEqual([{ kind: 'dropThreat' }]);
    expect(withKidney([FEIGN]).parse(5384, { strict: false })).toBeNull();
  });

  it('reads a CREATE_ITEM of a poison as a weapon enchant whose proc is the enchantment’s spell, and brings that spell along', () => {
    const POISON = spell({ Id: 8681, CastingTimeIndex: 16, SpellName: 'Instant Poison', Rank1: 'Rank 1', Effect1: 24, EffectItemType1: 6947, EffectImplicitTargetA1: 1 });
    const PROC = spell({ Id: 8680, School: 3, SpellFamilyName: 8, DmgClass: 1, SpellName: 'Instant Poison', Rank1: 'Rank 1', Effect1: 2, EffectBasePoints1: 18, EffectDieSides1: 7, EffectBaseDice1: 1, EffectImplicitTargetA1: 6 });
    const p = withKidney([POISON, PROC], { poison: (item) => (item === 6947 ? { spell: 8680, chance: 20 } : null) });
    const d = p.parse(8681, { strict: true })!;
    expect(d.effects).toEqual([{ kind: 'weaponEnchant', proc: { spell: 8680, chance: 20 } }]);
    expect(d.triggers).toEqual([8680]);
    expect(p.parsed.has(8680)).toBe(false);
    expandSpells(p, [d]);
    expect(p.parsed.get(8680)!.effects[0]).toMatchObject({ kind: 'damage', school: 'nature' });
    // Without the resolver the item is neither food nor drink: a strict parse refuses it.
    expect(() => withKidney([POISON]).parse(8681, { strict: true })).toThrow(/6947/);
  });

  it('learns a pinned rank no table lists at the level the config gives it', () => {
    const POISON1 = spell({ Id: 8681, SpellName: 'Instant Poison', Rank1: 'Rank 1', Effect1: 24, EffectItemType1: 6947, EffectImplicitTargetA1: 1 });
    const POISON2 = spell({ Id: 8687, SpellName: 'Instant Poison II', Rank1: 'Rank 2', Effect1: 24, EffectItemType1: 6949, EffectImplicitTargetA1: 1 });
    const TEACH2 = spell({ Id: 8701, SpellName: 'Instant Poison II', Rank1: 'Rank 2', Effect1: 36, EffectTriggerSpell1: 8687 });
    const p = withKidney([POISON1, POISON2, TEACH2], { poison: (item) => ({ spell: item === 6947 ? 8680 : 8685, chance: 20 }), misc: { columns: ['ID', 'SpellID', 'SpellIconFileDataID'], rows: [8681, 8687].map((id) => ({ ID: String(id), SpellID: String(id), SpellIconFileDataID: '900' })) } }, [[8681, 0, 8681, 1, 0], [8687, 8681, 8681, 2, 0]]);
    const r = classSpells({
      parser: p,
      trainer: table(['entry', 'spell', 'spellcost', 'reqskill', 'reqskillvalue', 'reqlevel'], [[41, 8701, 8000, 0, 0, 28]]),
      start: table(['race', 'class', 'Spell', 'Note'], []),
      lines: { Voleur: [['Instant Poison', 'Poison instantané', { pin: [8681], level: 20 }]] },
      templates: { Voleur: 41 },
      dumpClass: { Voleur: 4 },
    });
    expect(r.classes.Voleur.lines[0].ranks).toEqual([{ id: 8681, rank: 1, level: 20, price: 0 }, { id: 8687, rank: 2, level: 28, price: 8000 }]);
  });
});
