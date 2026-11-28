import { describe, expect, it } from 'vitest';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { expandSpells, SpellParser, type SpellClient, type SpellDump } from '../../tools/import-cmangos/spells.ts';
import { eventAiStartMana } from '../../tools/import-cmangos/eventai.ts';
import { applySummonCounts, loadBossLists, type BossCtx } from '../../tools/import-cmangos/boss-lists.ts';
import type { Table } from '../../tools/lib/item-icons.ts';
import type { Value } from '../../tools/import-cmangos/sql.ts';

/*
 * What the importer reads for the raid walls' fixes (issue #14, #111) on inline rows built like the dump's: a cone's angle, the forms' passive spells,
 * the power drain and burn, the creatures' disarms and summons, the threat scripts, Thundercrash, Inferno's ticks, the charms left out, the enrage
 * dispel and Tranquilizing Shot, an EventAI start mana, the boss lists' new fields. The regenerated world is checked in content/raid-walls.test.ts.
 */

const COLUMNS = [
  'Id', 'School', 'Category', 'Attributes', 'AttributesEx', 'AttributesEx3', 'StackAmount', 'PreventionType', 'Stances', 'CastingTimeIndex', 'RecoveryTime', 'CategoryRecoveryTime', 'ProcFlags', 'ProcChance', 'ProcCharges', 'MaxLevel', 'BaseLevel', 'SpellLevel',
  'DurationIndex', 'PowerType', 'ManaCost', 'ManaCostPerlevel', 'RangeIndex', 'ManaCostPercentage', 'StartRecoveryTime', 'SpellFamilyName', 'SpellFamilyFlags', 'DmgClass', 'SpellName', 'Rank1', 'Dispel', 'MaxAffectedTargets', 'CasterAuraState', 'AuraInterruptFlags', 'TargetCreatureType', 'Mechanic',
  ...[1, 2, 3].flatMap((j) => [`Effect${j}`, `EffectDieSides${j}`, `EffectBaseDice${j}`, `EffectRealPointsPerLevel${j}`, `EffectBasePoints${j}`, `EffectImplicitTargetA${j}`, `EffectImplicitTargetB${j}`, `EffectApplyAuraName${j}`, `EffectAmplitude${j}`, `EffectMiscValue${j}`, `EffectItemType${j}`, `EffectTriggerSpell${j}`, `EffectPointsPerComboPoint${j}`, `EffectRadiusIndex${j}`, `EffectChainTarget${j}`, `EffectMultipleValue${j}`, `DmgMultiplier${j}`]),
];
const spell = (o: Record<string, Value>): Value[] => COLUMNS.map((c) => o[c] ?? (c === 'SpellName' || c === 'Rank1' ? '' : c.startsWith('DmgMultiplier') ? 1 : 0));
const table = (columns: string[], rows: Value[][]) => new Cols({ columns, rows });
const client = (): SpellClient => ({
  castTimes: { columns: ['ID', 'Base', 'PerLevel', 'Minimum'], rows: [{ ID: '1', Base: '0', PerLevel: '0', Minimum: '0' }] },
  durations: { columns: ['ID', 'Duration', 'DurationPerLevel', 'MaxDuration'], rows: [{ ID: '21', Duration: '-1', DurationPerLevel: '0', MaxDuration: '-1' }, { ID: '31', Duration: '8000', DurationPerLevel: '0', MaxDuration: '8000' }] },
  ranges: { columns: ['ID', 'RangeMax'], rows: [{ ID: '4', RangeMax: '30,30' }] },
  radii: { columns: ['ID', 'Radius'], rows: [{ ID: '11', Radius: '45' }, { ID: '12', Radius: '100' }, { ID: '13', Radius: '10' }, { ID: '20', Radius: '25' }] },
  misc: { columns: ['ID', 'SpellID', 'SpellIconFileDataID'], rows: [] },
  manifest: { columns: ['ID', 'FilePath', 'FileName'], rows: [] },
  enchantments: { columns: ['ID'], rows: [] } as Table,
});
const dump = (rows: Value[][], extra: Partial<SpellDump> = {}): SpellDump => ({
  spells: table(COLUMNS, rows),
  chain: table(['spell_id', 'prev_spell', 'first_spell', 'rank', 'req_spell'], []),
  bonus: table(['entry', 'direct_bonus', 'dot_bonus', 'ap_bonus', 'ap_dot_bonus', 'comments'], []),
  threat: table(['entry', 'Threat', 'multiplier', 'ap_bonus'], []),
  creatureSpells: table(['entry', 'setId', 'spell1'], []),
  ...extra,
});
const parserOf = (rows: Value[][], extra?: Partial<SpellDump>) => new SpellParser(dump(rows, extra), client());
const lenient = (p: SpellParser, id: number) => p.parse(id, { strict: false });

describe('a cone’s angle (spell_cone)', () => {
  const BREATH = spell({ Id: 5000, School: 2, SpellName: 'Breath', Effect1: 2, EffectBasePoints1: 99, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 24, EffectRadiusIndex1: 13 });
  const BREATH2 = spell({ Id: 5001, School: 2, SpellName: 'Breath', Rank1: 'Rank 2', Effect1: 2, EffectBasePoints1: 199, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 24, EffectRadiusIndex1: 13 });
  const SWEEP = spell({ Id: 5002, SpellName: 'Tail Sweep', Effect1: 2, EffectBasePoints1: 99, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 24, EffectRadiusIndex1: 13 });
  const PLAIN = spell({ Id: 5003, SpellName: 'Plain Cone', Effect1: 2, EffectBasePoints1: 99, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 24, EffectRadiusIndex1: 13 });
  const RING = spell({ Id: 5004, SpellName: 'Ring', Effect1: 2, EffectBasePoints1: 99, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 13 });
  const extra = {
    cone: table(['Id', 'ConeDegrees'], [[5000, 71], [5002, -82], [5004, 120]]),
    chain: table(['spell_id', 'prev_spell', 'first_spell', 'rank', 'req_spell'], [[5000, 0, 5000, 1, 0], [5001, 5000, 5000, 2, 0]]),
  };
  const area = (p: SpellParser, id: number) => (lenient(p, id)!.effects[0] as { area?: { r: number; at: string; angle?: number } }).area;

  it('gives a cone the angle of its row, and a later rank the one of the first spell of its chain', () => {
    const p = parserOf([BREATH, BREATH2, SWEEP, PLAIN, RING], extra);
    expect(area(p, 5000)).toEqual({ r: 10, at: 'cone', angle: 71 });
    expect(area(p, 5001)).toEqual({ r: 10, at: 'cone', angle: 71 });
  });

  it('keeps a negative angle (behind the caster), leaves a cone with no row without one, and an area that is no cone', () => {
    const p = parserOf([BREATH, BREATH2, SWEEP, PLAIN, RING], extra);
    expect(area(p, 5002)).toEqual({ r: 10, at: 'cone', angle: -82 });
    expect(area(p, 5003)).toEqual({ r: 10, at: 'cone' });
    expect(area(p, 5004)).toEqual({ r: 10, at: 'caster' });
  });

  it('reads a dump with no spell_cone table as every cone in front', () => {
    expect(area(parserOf([BREATH]), 5000)).toEqual({ r: 10, at: 'cone' });
  });
});

describe('the forms’ passive spells (Aura::HandleShapeshiftBoosts)', () => {
  const form = (id: number, name: string, misc: number) => spell({ Id: id, DurationIndex: 21, SpellFamilyName: 7, SpellName: name, Effect1: 6, EffectApplyAuraName1: 36, EffectMiscValue1: misc, EffectImplicitTargetA1: 1 });
  const BEAR_PASSIVE = spell({ Id: 1178, SpellName: 'Bear Form (Passive)', Rank1: 'Passive', Effect1: 6, EffectApplyAuraName1: 142, EffectBasePoints1: 179, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 1, Effect2: 6, EffectApplyAuraName2: 34, EffectBasePoints2: 19, EffectDieSides2: 1, EffectBaseDice2: 1, EffectRealPointsPerLevel2: 18, Effect3: 6, EffectApplyAuraName3: 99, EffectBasePoints3: 29, EffectDieSides3: 1, EffectBaseDice3: 1, EffectRealPointsPerLevel3: 3 });
  const DIRE_PASSIVE = spell({ Id: 9635, SpellName: 'Dire Bear Form (Passive)', Rank1: 'Passive', Effect1: 6, EffectApplyAuraName1: 142, EffectBasePoints1: 359, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 1, Effect2: 6, EffectApplyAuraName2: 34, EffectBasePoints2: 599, EffectDieSides2: 1, EffectBaseDice2: 1, EffectRealPointsPerLevel2: 32, Effect3: 6, EffectApplyAuraName3: 99, EffectBasePoints3: 119, EffectDieSides3: 1, EffectBaseDice3: 1, EffectRealPointsPerLevel3: 3 });
  const BEAR_THREAT = spell({ Id: 21178, SpellName: 'Bear Form (Passive2)', Rank1: 'Passive', Effect1: 6, EffectApplyAuraName1: 10, EffectBasePoints1: 29, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 127 });
  const CAT_PASSIVE = spell({ Id: 3025, SpellName: 'Cat Form (Passive)', Rank1: 'Passive', Effect1: 6, EffectApplyAuraName1: 99, EffectBasePoints1: 39, EffectDieSides1: 1, EffectBaseDice1: 1, EffectRealPointsPerLevel1: 2, Effect2: 6, EffectApplyAuraName2: 10, EffectBasePoints2: -30, EffectDieSides2: 1, EffectBaseDice2: 1, EffectMiscValue2: 127 });
  const rows = [form(5487, 'Bear Form', 5), form(9634, 'Dire Bear Form', 8), form(768, 'Cat Form', 1), form(783, 'Travel Form', 3), form(71, 'Defensive Stance', 18), BEAR_PASSIVE, DIRE_PASSIVE, BEAR_THREAT, CAT_PASSIVE];

  it('names the passives of each form: Bear 1178 and 21178, Dire Bear 9635 and 21178, Cat 3025', () => {
    const p = parserOf(rows);
    expect(p.parse(5487, { strict: true })!.effects).toEqual([{ kind: 'shapeshift', form: 'bear', passives: [1178, 21178] }]);
    expect(p.parse(9634, { strict: true })!.effects).toEqual([{ kind: 'shapeshift', form: 'bear', passives: [9635, 21178] }]);
    expect(p.parse(768, { strict: true })!.effects).toEqual([{ kind: 'shapeshift', form: 'cat', passives: [3025] }]);
  });

  it('leaves out a passive the dump does not hold (Travel’s and the stance’s rows are not in this one)', () => {
    const p = parserOf(rows);
    expect(p.parse(783, { strict: true })!.effects).toEqual([{ kind: 'shapeshift', form: 'travel' }]);
    expect(p.parse(71, { strict: true })!.effects).toEqual([{ kind: 'shapeshift', form: 'defensive' }]);
  });

  it('puts the passives in the world’s spells, with the bear’s per-level parts and the item armor percent as armorBasePct', () => {
    const p = parserOf(rows);
    const bear = p.parse(5487, { strict: true })!;
    const dire = p.parse(9634, { strict: true })!;
    expandSpells(p, [bear, dire]);
    for (const id of [1178, 9635, 21178]) expect(p.parsed.has(id), String(id)).toBe(true);
    expect(p.parsed.has(3025)).toBe(false);
    expect(p.parsed.get(1178)!.effects).toEqual([
      { kind: 'aura', aura: 'armorBasePct', target: 'ally', min: 180, max: 180, perLevel: 0, pct: true, misc: 1 },
      { kind: 'aura', aura: 'hp', target: 'ally', min: 20, max: 20, perLevel: 18 },
      { kind: 'aura', aura: 'ap', target: 'ally', min: 30, max: 30, perLevel: 3 },
    ]);
    expect(p.parsed.get(9635)!.effects).toEqual([
      { kind: 'aura', aura: 'armorBasePct', target: 'ally', min: 360, max: 360, perLevel: 0, pct: true, misc: 1 },
      { kind: 'aura', aura: 'hp', target: 'ally', min: 600, max: 600, perLevel: 32 },
      { kind: 'aura', aura: 'ap', target: 'ally', min: 120, max: 120, perLevel: 3 },
    ]);
    expect(p.parsed.get(21178)!.effects).toEqual([{ kind: 'aura', aura: 'threatPct', target: 'ally', min: 30, max: 30, perLevel: 0, pct: true, misc: 127 }]);
  });
});

describe('power drain and power burn', () => {
  const DRAIN = spell({ Id: 25671, School: 5, SpellName: 'Drain Mana', Effect1: 8, EffectBasePoints1: 499, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMultipleValue1: 2, EffectMiscValue1: 0, EffectImplicitTargetA1: 6, Effect2: 77 });
  const SCRIPT = spell({ Id: 25676, School: 5, MaxAffectedTargets: 6, SpellName: 'Drain Mana', Effect1: 77, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 12 });
  const SCRIPT2 = spell({ Id: 26559, School: 5, MaxAffectedTargets: 12, SpellName: 'Drain Mana', Effect1: 77, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 12 });
  const SCRIPT3 = spell({ Id: 25754, School: 5, MaxAffectedTargets: 6, SpellName: 'Drain Mana', Effect1: 77, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 12 });
  const DRAIN2 = spell({ Id: 25755, School: 5, SpellName: 'Drain Mana', Effect1: 8, EffectBasePoints1: 249, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMultipleValue1: 2, EffectMiscValue1: 0, EffectImplicitTargetA1: 6, Effect2: 77 });
  const BURN = spell({ Id: 29310, School: 5, RangeIndex: 4, SpellName: 'Mana Burn', Effect1: 62, EffectBasePoints1: 2312, EffectDieSides1: 375, EffectBaseDice1: 1, EffectMultipleValue1: 1, EffectMiscValue1: 0, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 20 });
  const SHOUT = spell({ Id: 29107, SpellName: 'Disrupting Shout', Effect1: 62, EffectBasePoints1: 4049, EffectDieSides1: 901, EffectBaseDice1: 1, EffectMultipleValue1: 2, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 11 });
  const PACT = spell({ Id: 18220, SpellFamilyName: 5, SpellName: 'Dark Pact', Effect1: 8, EffectBasePoints1: 149, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 0, EffectImplicitTargetA1: 1, EffectRealPointsPerLevel1: 2 });
  const HAPPY = spell({ Id: 5555, SpellName: 'Feed Happiness', Effect1: 8, EffectBasePoints1: 9, EffectMiscValue1: 4, EffectImplicitTargetA1: 6 });
  const p = parserOf([DRAIN, SCRIPT, SCRIPT2, SCRIPT3, DRAIN2, BURN, SHOUT, PACT, HAPPY]);

  it('reads a burn as its points, the damage multiplier and its area around the caster', () => {
    expect(lenient(p, 29310)!.effects).toEqual([{ kind: 'powerBurn', power: 'mana', min: 2313, max: 2687, perLevel: 0, gain: 1, target: 'enemies', area: { r: 25, at: 'caster' } }]);
    expect(lenient(p, 29107)!.effects).toEqual([{ kind: 'powerBurn', power: 'mana', min: 4050, max: 4950, perLevel: 0, gain: 2, target: 'enemies', area: { r: 45, at: 'caster' } }]);
  });

  it('reads a single drain as its points and the caster’s gain, on an enemy', () => {
    expect(lenient(p, 25671)!.effects).toEqual([{ kind: 'powerDrain', power: 'mana', min: 500, max: 500, perLevel: 0, gain: 2, target: 'enemy' }]);
  });

  it('plays a scripted drain (Moam, the Obsidian Nullifier, Destroyer and Eradicator) as the drain of its spell on the script’s area, with its target cap', () => {
    for (const [id, drain, cap] of [[25676, 500, 6], [26559, 500, 12], [25754, 250, 6]] as const) {
      const d = lenient(p, id)!;
      expect(d.effects, String(id)).toEqual([{ kind: 'powerDrain', power: 'mana', min: drain, max: drain, perLevel: 0, gain: 2, target: 'enemies', area: { r: 100, at: 'caster' } }]);
      expect(d.maxTargets, String(id)).toBe(cap);
    }
  });

  it('leaves Dark Pact the pet’s tap, and a drain of a pet’s happiness unplayed', () => {
    expect(p.parse(18220, { strict: true })!.effects).toEqual([{ kind: 'petTap', amount: 150, perLevel: 2 }]);
    expect(lenient(p, 5555)).toBeNull();
  });
});

describe('the creatures’ disarms, summons and charms', () => {
  const DROPPED = spell({ Id: 6608, SpellName: 'Dropped Weapon', DurationIndex: 31, Mechanic: 3, Effect1: 6, EffectApplyAuraName1: 67, EffectImplicitTargetA1: 1 });
  const DROPPED2 = spell({ Id: 23365, SpellName: 'Dropped Weapon', DurationIndex: 31, Mechanic: 3, Effect1: 6, EffectApplyAuraName1: 67, EffectImplicitTargetA1: 1 });
  const DISARM = spell({ Id: 6713, SpellName: 'Disarm', DurationIndex: 31, Mechanic: 3, Effect1: 6, EffectApplyAuraName1: 67, EffectImplicitTargetA1: 6 });
  const SPECTRES = spell({ Id: 12670, SpellName: 'Summon Frost Spectres', Effect1: 42, EffectBasePoints1: 0, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 8585, EffectImplicitTargetA1: 41 });
  const SHARDLING = spell({ Id: 21809, SpellName: 'Summon Theradrim Shardling', Effect1: 41, EffectBasePoints1: 0, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 11783, EffectImplicitTargetA1: 32 });
  const TWO = spell({ Id: 26617, SpellName: 'Summon Ouro Mound', Effect1: 41, EffectBasePoints1: 1, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 15712, EffectImplicitTargetA1: 18 });
  const OTHER = spell({ Id: 3537, SpellName: 'Minions of Malathrom', Effect1: 41, EffectBasePoints1: 0, EffectDieSides1: 1, EffectBaseDice1: 1, EffectMiscValue1: 2475, EffectImplicitTargetA1: 32 });
  const CHARM = spell({ Id: 785, SpellName: 'True Fulfillment', DurationIndex: 31, Effect1: 6, EffectApplyAuraName1: 6, EffectBasePoints1: 99, Effect2: 6, EffectApplyAuraName2: 79, EffectBasePoints2: 299, EffectDieSides2: 1, EffectBaseDice2: 1, EffectMiscValue2: 127 });
  const POSSESS = spell({ Id: 17244, SpellName: 'Possess', DurationIndex: 31, Effect1: 6, EffectApplyAuraName1: 2, Effect2: 6, EffectApplyAuraName2: 34, EffectBasePoints2: 99, EffectDieSides2: 1, EffectBaseDice2: 1 });
  const p = parserOf([DROPPED, DROPPED2, DISARM, SPECTRES, SHARDLING, TWO, OTHER, CHARM, POSSESS]);

  it('plays Dropped Weapon as a disarm on the victim of the Lash that triggers it, and no other creature disarm', () => {
    for (const id of [6608, 23365]) expect(lenient(p, id)!.effects, String(id)).toEqual([{ kind: 'aura', aura: 'disarm', target: 'enemy', min: 0, max: 0, perLevel: 0, mech: 3 }]);
    expect(lenient(p, 6713)).toBeNull();
  });

  it('plays the three summons of issue #111 as adds, n of them from the effect’s points, and leaves the other SUMMON_WILD spells unplayed', () => {
    expect(lenient(p, 12670)!.effects).toEqual([{ kind: 'summon', what: 'add', creature: 'npc:8585', n: 1 }]);
    expect(lenient(p, 21809)!.effects).toEqual([{ kind: 'summon', what: 'add', creature: 'npc:11783', n: 1 }]);
    expect(lenient(p, 26617)!.effects).toEqual([{ kind: 'summon', what: 'add', creature: 'npc:15712', n: 2 }]);
    expect(lenient(p, 3537)).toBeNull();
    expect(p.dropped.get('effect:41')?.examples).toContain('Minions of Malathrom');
  });

  it('drops a creature’s spell that holds a charm whole, its other auras with it, and lists it', () => {
    expect(lenient(p, 785)).toBeNull();
    expect(lenient(p, 17244)).toBeNull();
    expect(p.charmed).toEqual([{ id: 785, name: 'True Fulfillment' }, { id: 17244, name: 'Possess' }]);
    expect(p.empty.map((e) => e.id)).not.toContain(785);
  });
});

describe('the threat scripts, Thundercrash and Inferno’s ticks', () => {
  const ZERO = spell({ Id: 9204, SpellName: 'Hate to Zero', Effect1: 3, EffectImplicitTargetA1: 6 });
  const HALF = spell({ Id: 19707, SpellName: 'Hate to 50%', Effect1: 3, EffectImplicitTargetA1: 6 });
  const NET = spell({ Id: 11920, SpellName: 'Net Guard', DurationIndex: 31, Effect1: 6, EffectApplyAuraName1: 4, EffectImplicitTargetA1: 6 });
  const WRATH = spell({ Id: 20566, School: 2, SpellName: 'Wrath of Ragnaros', Effect1: 2, EffectBasePoints1: 999, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 20, Effect2: 98 });
  const CRASH = spell({ Id: 25599, School: 3, SpellName: 'Thundercrash', Effect1: 2, EffectImplicitTargetA1: 22, EffectImplicitTargetB1: 15, EffectRadiusIndex1: 12, Effect2: 98 });
  const INFERNO = spell({ Id: 19695, SpellName: 'Inferno', DurationIndex: 31, Effect1: 6, EffectApplyAuraName1: 23, EffectBasePoints1: 999, EffectDieSides1: 1, EffectBaseDice1: 1, EffectAmplitude1: 1000, EffectTriggerSpell1: 18947, EffectImplicitTargetA1: 1 });
  const DUMMY = spell({ Id: 18947, SpellName: 'Inferno Dummy Effect', Effect1: 3, EffectImplicitTargetA1: 1 });
  const DAMAGE = spell({ Id: 19698, School: 2, SpellName: 'Inferno', Effect1: 2, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 18, EffectImplicitTargetB1: 16, EffectRadiusIndex1: 13 });
  const scripts = table(['Id', 'ScriptName'], [[9204, 'spell_hate_to_zero'], [19707, 'spell_hate_to_half'], [10, 'spell_blizzard']]);
  const p = parserOf([ZERO, HALF, NET, WRATH, CRASH, INFERNO, DUMMY, DAMAGE], { scripts });

  it('turns Hate to Zero, Hate to 50 % and Net Guard into the caster’s threat on the target (-100, -50, -50)', () => {
    expect(lenient(p, 9204)!.effects).toEqual([{ kind: 'threatPct', pct: -100 }]);
    expect(lenient(p, 19707)!.effects).toEqual([{ kind: 'threatPct', pct: -50 }]);
    expect(lenient(p, 11920)!.effects).toEqual([{ kind: 'threatPct', pct: -50 }]);
  });

  it('gives Ragnaros’s Wrath the wipe of the threat of each target it hits', () => {
    const e = lenient(p, 20566)!.effects;
    expect(e[0]).toMatchObject({ kind: 'damage', min: 1000, max: 1000, aoe: true });
    expect(e[1]).toEqual({ kind: 'threatPct', pct: -100 });
  });

  it('reads Thundercrash as half of the target’s life, at least 200, with a doubled threat', () => {
    expect(lenient(p, 25599)!.effects).toEqual([
      { kind: 'damage', school: 'nature', min: 0, max: 0, perLevel: 0, aoe: true, area: { r: 100, at: 'caster' }, lifePct: 50, floor: 200 },
      { kind: 'threatPct', pct: 100 },
    ]);
  });

  it('gives Inferno its eight ticks, and its damage spell the dump’s own placeholder, not the mean of the ticks', () => {
    const inferno = lenient(p, 19695)!;
    expect(inferno.effects[0]).toMatchObject({ kind: 'aura', aura: 'periodicTrigger', spell: 19698, periodMs: 1000, ticks: [500, 500, 1000, 1000, 2000, 2000, 3000, 5000] });
    expect(inferno.durationMs / 1000).toBe((inferno.effects[0] as { ticks: number[] }).ticks.length);
    expect(lenient(p, 19698)!.effects[0]).toMatchObject({ kind: 'damage', min: 1, max: 1 });
  });
});

describe('the enrage dispel and Tranquilizing Shot', () => {
  const FRENZY = spell({ Id: 19451, SpellName: 'Frenzy', Dispel: 9, DurationIndex: 31, Effect1: 6, EffectApplyAuraName1: 138, EffectBasePoints1: 29, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 1 });
  const SHOT = spell({ Id: 19801, School: 3, SpellFamilyName: 9, DmgClass: 3, ManaCost: 270, SpellName: 'Tranquilizing Shot', Effect1: 38, EffectMiscValue1: 9, EffectImplicitTargetA1: 6 });
  const OTHER = spell({ Id: 6000, SpellName: 'Dispel Something', Effect1: 38, EffectMiscValue1: 1, EffectImplicitTargetA1: 6 });
  const p = parserOf([FRENZY, SHOT, OTHER]);

  it('gives a spell of the dispel type 9 the enrage type', () => {
    expect(lenient(p, 19451)!.dispel).toBe('enrage');
  });

  it('reads Tranquilizing Shot as a dispel of one enrage on an enemy, and leaves a creature’s dispel unplayed', () => {
    expect(p.parse(19801, { strict: true })!.effects).toEqual([{ kind: 'dispel', target: 'enemy', n: 1, type: 'enrage' }]);
    expect(lenient(p, 6000)).toBeNull();
  });
});

describe('the mana an EventAI sets out of combat', () => {
  const COLS = ['id', 'creature_id', 'event_type', 'event_inverse_phase_mask', 'event_chance', 'event_flags', 'action1_type', 'action1_param1', 'action1_param2', 'action1_param3', 'action2_type', 'action2_param1', 'action2_param2', 'action2_param3', 'action3_type', 'action3_param1', 'action3_param2', 'action3_param3'];
  const row = (id: number, creature: number, event: number, a1: [number, number, number, number], phase = 0): Value[] => [id, creature, event, phase, 100, 0, ...a1, 0, 0, 0, 0, 0, 0, 0];
  const ai = (rows: Value[][]) => table(COLS, rows);

  it('reads the mana of a creature set on the out-of-combat timer or at its spawn: field 23 of itself', () => {
    const rows = [row(1, 15262, 1, [17, 23, 0, 0]), row(2, 15312, 11, [17, 23, 0, 0]), row(3, 5, 1, [17, 23, 750, 0])];
    expect([...eventAiStartMana(ai(rows), new Set([15262, 15312, 5]))]).toEqual([[15262, 0], [15312, 0], [5, 750]]);
  });

  it('leaves out another field, another target, another event, a phase-masked row and a creature outside the set', () => {
    const rows = [row(1, 1, 1, [17, 147, 0, 0]), row(2, 2, 1, [17, 23, 0, 1]), row(3, 3, 4, [17, 23, 0, 0]), row(4, 4, 1, [17, 23, 0, 0], 2), row(5, 5, 1, [17, 23, 0, 0])];
    expect([...eventAiStartMana(ai(rows), new Set([1, 2, 3, 4]))]).toEqual([]);
  });
});

describe('the boss lists’ fields: startHp, awayMs, hateful, top, outOfReach', () => {
  const ctx: BossCtx = {
    isBoss: (e) => e === 1000,
    creatureName: (e) => (e === 1000 ? 'Boss' : undefined),
    spellName: (id) => (id === 100 ? 'Strike' : undefined),
    fights: () => true,
  };
  const cast = (o: Record<string, unknown> = {}) => ({ spell: 100, name: 'Strike', initial: [0, 0], repeat: [1000, 1000], target: 'victim', ...o });
  const file = (boss: Record<string, unknown>) => [{ file: 'a.json', data: { instance: 'Test', bosses: [{ entry: 1000, name: 'Boss', casts: [cast()], ...boss }] } }];
  const load = (boss: Record<string, unknown>) => {
    const errors: string[] = [];
    const out = loadBossLists(file(boss), ctx, (m) => errors.push(m));
    return { out, errors };
  };

  it('reads a boss’s start life and its time away, on a boss that casts or is silent', () => {
    expect(load({ startHp: 30, awayMs: 274000 }).out.get(1000)).toMatchObject({ startHp: 30, awayMs: 274000 });
    expect(load({ casts: undefined, silent: 'he waits', awayMs: 5000 }).out.get(1000)).toMatchObject({ silent: 'he waits', awayMs: 5000 });
    expect(load({}).out.get(1000)!.startHp).toBeUndefined();
  });

  it('refuses a start life outside 1 to 100 and a time away that is not a whole number above 0', () => {
    for (const bad of [0, 101, 30.5, '30']) expect(load({ startHp: bad }).errors.join(), String(bad)).toMatch(/startHp/);
    for (const bad of [0, -1, 1.5]) expect(load({ awayMs: bad }).errors.join(), String(bad)).toMatch(/awayMs/);
  });

  it('reads a hateful cast with its top, and an out-of-reach cast', () => {
    const got = load({ casts: [cast({ target: 'hateful', top: 4 }), cast({ spell: 100, outOfReach: true, target: 'random' })] }).out.get(1000)!.casts!;
    expect(got[0]).toMatchObject({ target: 'hateful', top: 4 });
    expect(got[1]).toMatchObject({ target: 'random', outOfReach: true });
  });

  it('refuses a top that is not the hateful target’s, a top of 0 and an outOfReach that is not true', () => {
    expect(load({ casts: [cast({ top: 4 })] }).errors.join()).toMatch(/top belongs to the hateful target/);
    expect(load({ casts: [cast({ target: 'hateful', top: 0 })] }).errors.join()).toMatch(/top as a whole number of 1 or more/);
    expect(load({ casts: [cast({ outOfReach: false })] }).errors.join()).toMatch(/outOfReach must be true or absent/);
  });

  it('reads the count a scripted spell summons, refuses one that is not a whole 1 or more', () => {
    const scripted = (n?: unknown) => ({ scripted: [{ spell: 100, name: 'Strike', why: 'the script', ...(n === undefined ? {} : { n }) }] });
    expect(load(scripted(3)).out.get(1000)!.counts).toEqual({ 100: 3 });
    expect(load(scripted()).out.get(1000)!.counts).toBeUndefined();
    for (const bad of [0, -1, 1.5]) expect(load(scripted(bad)).errors.join(), String(bad)).toMatch(/scripted 100: expected n as a whole count of 1 or more/);
  });

  it('sets the count on a spell’s add summons and fails on a spell with none', () => {
    const add = () => ({ name: 'Summon', effects: [{ kind: 'summon' as const, what: 'add' as const, creature: 'npc:1', n: 1 }] });
    const parsed = new Map([[100, add()], [200, { name: 'Strike', effects: [] }]]);
    const boss = (counts: Record<number, number>) => new Map([[1000, { file: 'a.json', entry: 1000, name: 'Boss', casts: [], counts }]]);
    const errors: string[] = [];
    applySummonCounts(parsed, boss({ 100: 3 }), (m) => errors.push(m));
    expect(errors).toEqual([]);
    expect(parsed.get(100)!.effects[0]).toMatchObject({ n: 3 });
    applySummonCounts(parsed, boss({ 200: 2, 300: 2 }), (m) => errors.push(m));
    expect(errors).toEqual([
      'a.json: boss 1000 Boss: scripted 200: n given but the spell summons no add',
      'a.json: boss 1000 Boss: scripted 300: n given but the spell summons no add',
    ]);
  });
});
