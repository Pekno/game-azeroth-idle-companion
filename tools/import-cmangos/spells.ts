import type { AuraKind, SpellModOp, DispelMechanic, DispelType, ClassSpellLine, ClassSpells, PetSpells, CreatureCast, PowerType, School, ShapeshiftForm, SpellArea, SpellDef, SpellEffectDef, SpellTarget, SupplyTier } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import type { SpellLineConfig } from './config.ts';
import type { Cols } from './cols.ts';
import type { Value } from './sql.ts';

/*
 * The spells: spell_template (the dump) read into the SpellDef the fight plays, with the client's tables resolving its
 * indexes (SpellCastTimes, SpellDuration, SpellRange, SpellRadius, SpellMisc + ManifestInterfaceData for the icon). The
 * classes' curated lines (config.json classSpells) are resolved from the trainers' tables, every rank, and parsed
 * STRICT: an effect or an aura the maps below don't know throws, naming the spell. The creatures' spells are parsed LENIENT:
 * an effect nothing models is dropped and counted for the report; a spell left with none is dropped.
 * Pure: everything it reads is passed in, so a unit test feeds it inline rows.
 */

/* ---------- the 1.12 enums the maps transcribe ---------- */

const SCHOOL_NAMES: readonly School[] = ['physical', 'holy', 'fire', 'nature', 'frost', 'shadow', 'arcane'];
/** The magic schools' bits of a school mask (2 holy … 64 arcane). */
const MAGIC_MASK = 126;

/**
 * Spell effects (Effect1..3 of spell_template) by id: what the importer does with them. `kind` names the handler; the
 * `skip` ones are deliberately ignored (never throw), anything not listed here is unmodeled (strict: throw).
 */
export type EffectRule =
  | 'damage' | 'leech' | 'heal' | 'weapon' | 'weaponPct' | 'weaponNorm' | 'energize' | 'combo' | 'taunt' | 'threat'
  | 'healFull' | 'interrupt' | 'extraAttacks' | 'aura' | 'areaParty' | 'persistent' | 'areaPet' | 'summon' | 'summonPet' | 'summonDemon'
  | 'totem' | 'trigger' | 'script' | 'enchant' | 'enchantHeld' | 'dispel' | 'dispelMech' | 'conjure' | 'resurrect' | 'summonAdd' | 'powerDrain' | 'powerBurn' | 'skip';

export const EFFECT_MAP: Readonly<Record<number, EffectRule>> = {
  2: 'damage', // SCHOOL_DAMAGE
  9: 'leech', // HEALTH_LEECH
  10: 'heal', // HEAL
  67: 'healFull', // HEAL_MAX_HEALTH (Lay on Hands)
  17: 'weapon', // WEAPON_DAMAGE_NOSCHOOL (flat points added to the swing)
  58: 'weapon', // WEAPON_DAMAGE
  31: 'weaponPct', // WEAPON_PERCENT_DAMAGE
  121: 'weaponNorm', // NORMALIZED_WEAPON_DMG
  30: 'energize', // ENERGIZE
  80: 'combo', // ADD_COMBO_POINTS
  114: 'taunt', // ATTACK_ME
  63: 'threat', // THREAT
  68: 'interrupt', // INTERRUPT_CAST
  19: 'extraAttacks', // ADD_EXTRA_ATTACKS
  6: 'aura', // APPLY_AURA
  35: 'areaParty', // APPLY_AREA_AURA_PARTY
  27: 'persistent', // PERSISTENT_AREA_AURA (Blizzard, Rain of Fire)
  119: 'areaPet', // APPLY_AREA_AURA_PET
  28: 'summon', // SUMMON
  56: 'summonPet', // SUMMON_PET
  112: 'summonDemon', // SUMMON_DEMON
  74: 'totem', // SUMMON_TOTEM
  87: 'totem', // SUMMON_TOTEM_SLOT1
  88: 'totem', // SUMMON_TOTEM_SLOT2
  89: 'totem', // SUMMON_TOTEM_SLOT3
  90: 'totem', // SUMMON_TOTEM_SLOT4
  64: 'trigger', // TRIGGER_SPELL
  77: 'script', // SCRIPT_EFFECT (by the special cases, else skipped)
  3: 'script', // DUMMY (by the special cases, else skipped)
  54: 'enchant', // ENCHANT_ITEM_TEMPORARY (Rockbiter, Windfury, Flametongue: the special cases)
  // Listed skips: nothing in a fight without positions, items or a world models them.
  96: 'skip', // CHARGE
  98: 'skip', // KNOCK_BACK
  38: 'dispel', // DISPEL (the totems' cleansing: a totem's effect spell alone, else listed)
  108: 'dispelMech', // DISPEL_MECHANIC (Tremor Totem; idem)
  92: 'enchantHeld', // ENCHANT_HELD_ITEM (the Windfury and Flametongue totems' weapon enchant on the party; idem)
  61: 'skip', // SEND_EVENT
  16: 'skip', // QUEST_COMPLETE
  24: 'conjure', // CREATE_ITEM (a mage's food and water, a warlock's Soulstone, Firestone and Spellstone, a rogue's poison; strict: the item must be one of them)
  33: 'skip', // OPEN_LOCK
  59: 'skip', // OPEN_LOCK_ITEM
  50: 'skip', // TRANS_DOOR
  53: 'skip', // ENCHANT_ITEM
  36: 'skip', // LEARN_SPELL (a teach spell)
  44: 'skip', // SKILL_STEP
  60: 'skip', // PROFICIENCY
  48: 'skip', // STEALTH (the effect id; stealth is an aura)
  49: 'skip', // DETECT
  66: 'skip', // (listed skip)
  69: 'skip', // DISTRACT
  70: 'skip', // PULL
  71: 'skip', // PICKPOCKET
  72: 'skip', // ADD_FARSIGHT
  75: 'skip', // HEAL_MECHANICAL
  76: 'skip', // SUMMON_OBJECT_WILD
  104: 'skip', // SUMMON_OBJECT_SLOT1
  105: 'skip', // SUMMON_OBJECT_SLOT2
  106: 'skip', // SUMMON_OBJECT_SLOT3
  107: 'skip', // SUMMON_OBJECT_SLOT4
  78: 'skip', // ATTACK
  85: 'skip', // SUMMON_CRITTER
  95: 'skip', // SKINNING
  101: 'skip', // FEED_PET
  102: 'skip', // DISMISS_PET
  103: 'skip', // REPUTATION
  109: 'skip', // SUMMON_DEAD_PET
  110: 'skip', // DESTROY_ALL_TOTEMS
  118: 'skip', // SKILL
  120: 'skip', // TELEPORT_GRAVEYARD
  1: 'skip', // INSTAKILL
  18: 'skip', // RESURRECT
  113: 'resurrect', // RESURRECT_NEW (Rebirth, a class line; strict alone, as nothing else casts it)
  94: 'skip', // SELF_RESURRECT
  117: 'skip', // SPIRIT_HEAL
  8: 'powerDrain', // POWER_DRAIN (Dark Pact, a class spell, is the pet's `petTap`: handled before the rule; the scripted drains: `SCRIPT_DRAINS`)
  62: 'powerBurn', // POWER_BURN (Mana Burn, Disrupting Shout)
  41: 'summonAdd', // SUMMON_WILD (a creature's summons that join its side: Summon Theradrim Shardling, Summon Ouro Mound)
  42: 'summonAdd', // SUMMON_GUARDIAN (Summon Frost Spectres)
};

/** SPELLMOD ops (the miscvalue of the modifier auras 107 / 108) → the model's op: the talents' gate and the charged `spellMod` auras read the same table. */
export const MOD_OPS: Readonly<Record<number, SpellModOp>> = {
  0: 'damage', 1: 'duration', 2: 'threat', 3: 'auraValue', 23: 'auraValue', 7: 'critChance', 8: 'allEffects', 10: 'castTime', 11: 'cooldown',
  14: 'cost', 15: 'critDamage', 16: 'hit', 18: 'procChance', 22: 'dot', 24: 'coef',
  // SPELLMOD_MULTIPLE_VALUE: the spell's EffectMultipleValue, a percent (Improved Mana Shield's change to the mana a point of damage costs).
  27: 'multipleValue',
  // SPELLMOD_NOT_LOSE_CASTING_TIME: the percent chance that a hit pushes the cast or channel back by nothing (combat/pushback.ts).
  9: 'pushbackResist',
};

/**
 * What an aura (EffectApplyAuraName) comes to: the AuraKind it plays as (`pct`: its numbers are percentages), `shapeshift`
 * (its own effect kind), or `skip` (a listed aura the fight doesn't play). Anything not listed is unmodeled.
 */
export interface AuraRule {
  kind: AuraKind | 'shapeshift' | 'skip';
  pct?: boolean;
}

export const AURA_MAP: Readonly<Record<number, AuraRule>> = {
  3: { kind: 'dot' }, // PERIODIC_DAMAGE
  89: { kind: 'dot', pct: true }, // PERIODIC_DAMAGE_PERCENT
  53: { kind: 'dot' }, // PERIODIC_LEECH (leech flag set by the handler)
  8: { kind: 'hot' }, // PERIODIC_HEAL
  20: { kind: 'hot', pct: true }, // OBS_MOD_HEALTH (a percent of the life per tick)
  24: { kind: 'manaRegen' }, // PERIODIC_ENERGIZE (misc = the power)
  21: { kind: 'manaRegen', pct: true }, // OBS_MOD_MANA (a percent of the mana per tick)
  85: { kind: 'manaRegen' }, // MOD_POWER_REGEN (mp5 when misc = 0)
  110: { kind: 'manaRegenPct', pct: true }, // MOD_POWER_REGEN_PERCENT (Evocation: +1500 %)
  134: { kind: 'castRegen', pct: true }, // MOD_MANA_REGEN_INTERRUPT (the share of the regeneration kept while casting)
  29: { kind: 'stat' }, // MOD_STAT (misc -1: all)
  137: { kind: 'statPct', pct: true }, // MOD_TOTAL_STAT_PERCENTAGE
  80: { kind: 'statPct', pct: true }, // MOD_PERCENT_STAT
  22: { kind: 'resist' }, // MOD_RESISTANCE (misc = school mask; mask 1 = armor)
  143: { kind: 'resist' }, // MOD_RESISTANCE_EXCLUSIVE (Mark of the Wild)
  83: { kind: 'resist' }, // MOD_BASE_RESISTANCE
  101: { kind: 'resistPct', pct: true }, // MOD_RESISTANCE_PCT (armor when mask 1)
  142: { kind: 'resistPct', pct: true }, // MOD_BASE_RESISTANCE_PCT
  13: { kind: 'spellPower' }, // MOD_DAMAGE_DONE (misc = school mask; physical only: meleePower)
  135: { kind: 'healing' }, // MOD_HEALING_DONE
  99: { kind: 'ap' }, // MOD_ATTACK_POWER
  124: { kind: 'rap' }, // MOD_RANGED_ATTACK_POWER
  79: { kind: 'damageDonePct', pct: true }, // MOD_DAMAGE_PERCENT_DONE
  87: { kind: 'damageTakenPct', pct: true }, // MOD_DAMAGE_PERCENT_TAKEN
  14: { kind: 'damageTakenFlat' }, // MOD_DAMAGE_TAKEN
  125: { kind: 'damageTakenFlat' }, // MOD_MELEE_DAMAGE_TAKEN (Stoneskin Totem; melee only: school physical)
  126: { kind: 'damageTakenPct', pct: true }, // MOD_MELEE_DAMAGE_TAKEN_PCT (melee only: school physical)
  69: { kind: 'absorb' }, // SCHOOL_ABSORB
  97: { kind: 'absorb' }, // MANA_SHIELD
  36: { kind: 'shapeshift' }, // MOD_SHAPESHIFT
  10: { kind: 'threatPct', pct: true }, // MOD_THREAT
  103: { kind: 'threatFlat' }, // MOD_TOTAL_THREAT
  11: { kind: 'taunt' }, // MOD_TAUNT (the effect 114 already taunts: a no-op kept so the spell isn't dropped)
  15: { kind: 'damageShield' }, // DAMAGE_SHIELD
  42: { kind: 'procTrigger' }, // PROC_TRIGGER_SPELL
  43: { kind: 'procDamage' }, // PROC_TRIGGER_DAMAGE
  23: { kind: 'periodicTrigger' }, // PERIODIC_TRIGGER_SPELL
  96: { kind: 'spellMagnet' }, // SPELL_MAGNET (Grounding Totem: the next harmful spells go to the totem; its charges in `charges`)
  113: { kind: 'rangedTakenFlat' }, // MOD_RANGED_DAMAGE_TAKEN (Windwall Totem)
  138: { kind: 'haste', pct: true }, // MOD_MELEE_HASTE
  9: { kind: 'haste', pct: true }, // MOD_ATTACKSPEED
  140: { kind: 'rangedHaste', pct: true }, // MOD_RANGED_HASTE
  65: { kind: 'castSpeed', pct: true }, // MOD_CASTING_SPEED_NOT_STACK
  12: { kind: 'stun' }, // MOD_STUN
  7: { kind: 'fear' }, // MOD_FEAR
  5: { kind: 'stun' }, // MOD_CONFUSE
  26: { kind: 'root' }, // MOD_ROOT
  33: { kind: 'slow', pct: true }, // MOD_DECREASE_SPEED (a no-op in a fight without positions)
  31: { kind: 'speed', pct: true }, // MOD_INCREASE_SPEED (idem)
  27: { kind: 'silence' }, // MOD_SILENCE
  67: { kind: 'disarm' }, // MOD_DISARM (Riposte: the target's white blows stop)
  25: { kind: 'pacify' }, // MOD_PACIFY (no melee swing, no physical ability; the spells go on: not a silence)
  60: { kind: 'silence' }, // MOD_PACIFY_SILENCE
  47: { kind: 'parry', pct: true }, // MOD_PARRY_PERCENT
  49: { kind: 'dodge', pct: true }, // MOD_DODGE_PERCENT
  51: { kind: 'block', pct: true }, // MOD_BLOCK_PERCENT
  158: { kind: 'blockValue' }, // MOD_SHIELD_BLOCKVALUE
  52: { kind: 'crit', pct: true }, // MOD_CRIT_PERCENT
  57: { kind: 'spellCrit', pct: true }, // MOD_SPELL_CRIT_CHANCE
  71: { kind: 'spellCrit', pct: true }, // MOD_SPELL_CRIT_CHANCE_SCHOOL
  54: { kind: 'hit', pct: true }, // MOD_HIT_CHANCE
  55: { kind: 'spellHit', pct: true }, // MOD_SPELL_HIT_CHANCE
  30: { kind: 'skill' }, // MOD_SKILL (misc 95 = Defense)
  117: { kind: 'mechResist' }, // MOD_MECHANIC_RESISTANCE (misc = the mechanic's id, the points the chance in percent: Hardiness, Unbreakable Will)
  59: { kind: 'damageVsType', pct: true }, // MOD_DAMAGE_DONE_CREATURE (misc = the creature-type mask)
  168: { kind: 'damageVsType', pct: true }, // MOD_DAMAGE_DONE_VERSUS (misc = the creature-type mask: Beast Slaying, spell 20557, as the dump has it)
  34: { kind: 'hp' }, // MOD_INCREASE_HEALTH
  133: { kind: 'hpPct', pct: true }, // MOD_INCREASE_HEALTH_PERCENT
  35: { kind: 'powMax' }, // MOD_INCREASE_ENERGY
  // The immunities, one kind each (the miscvalue says which: a school mask, an aura id, an effect id, a dispel type, a mechanic id).
  39: { kind: 'immuneSchool' }, // SCHOOL_IMMUNITY (misc = the schools' mask)
  40: { kind: 'immuneDamage' }, // DAMAGE_IMMUNITY (misc = the schools' mask: the damage only, not the auras)
  37: { kind: 'immuneEffect' }, // EFFECT_IMMUNITY (misc = a spell effect id)
  38: { kind: 'immuneState' }, // STATE_IMMUNITY (misc = an aura id: fear 7, stun 12, root 26…)
  41: { kind: 'immuneDispel' }, // DISPEL_IMMUNITY (misc = a dispel type)
  77: { kind: 'immuneMechanic' }, // MECHANIC_IMMUNITY (misc = a mechanic id)
  72: { kind: 'powerCostPct', pct: true }, // MOD_POWER_COST_SCHOOL_PCT
  73: { kind: 'powerCostPct' }, // MOD_POWER_COST_SCHOOL
  118: { kind: 'healingTakenPct', pct: true }, // MOD_HEALING_PCT
  136: { kind: 'healDonePct', pct: true }, // MOD_HEALING_DONE_PERCENT (Power Infusion)
  132: { kind: 'powMaxPct', pct: true }, // MOD_INCREASE_ENERGY_PERCENT (Arcane Mind: the maximum mana in percent)
  149: { kind: 'pushbackResist', pct: true }, // REDUCE_PUSHBACK (Concentration Aura's kind, Focused Casting: a class spell only, a creature's stays unmodeled: `aura()`)
  123: { kind: 'spellPen' }, // MOD_TARGET_RESISTANCE (Arcane Subtlety: its points are negative, the resistance the target loses)
  179: { kind: 'critTaken', pct: true }, // MOD_ATTACKER_SPELL_CRIT_CHANCE (Winter's Chill: on the target, misc = the schools' mask)
  116: { kind: 'hpRegen' }, // MOD_REGEN_DURING_COMBAT
  84: { kind: 'hpRegen' }, // MOD_REGEN
  88: { kind: 'hpRegen', pct: true }, // MOD_HEALTH_REGEN_PERCENT
  161: { kind: 'hpRegen' }, // MOD_HEALTH_REGEN_IN_COMBAT
  // Listed skips: nothing of a fight reads them.
  4: { kind: 'skip' }, // DUMMY (by the special cases)
  68: { kind: 'skip' }, // MOD_STALKED (Hunter's Mark: the tracking)
  127: { kind: 'rapTaken' }, // RANGED_ATTACK_POWER_ATTACKER_BONUS (Hunter's Mark: ranged attackers' bonus)
  61: { kind: 'skip' }, // MOD_SCALE
  56: { kind: 'skip' }, // TRANSFORM
  16: { kind: 'skip' }, // MOD_STEALTH
  18: { kind: 'skip' }, // MOD_INVISIBILITY
  44: { kind: 'skip' }, // TRACK_CREATURES
  45: { kind: 'skip' }, // TRACK_RESOURCES
  46: { kind: 'skip' }, // MOD_PARRY_SKILL
  75: { kind: 'skip' }, // MOD_LANGUAGE
  78: { kind: 'skip' }, // MOUNTED
  82: { kind: 'skip' }, // WATER_BREATHING
  104: { kind: 'skip' }, // WATER_WALK
  105: { kind: 'skip' }, // FEATHER_FALL
  106: { kind: 'skip' }, // HOVER
  107: { kind: 'skip' }, // ADD_FLAT_MODIFIER (talent-like spell mods; a class spell's, with a modelled op and a mask, is read as a charged `spellMod` in `aura()`)
  108: { kind: 'skip' }, // ADD_PCT_MODIFIER
  86: { kind: 'skip' }, // CHANNEL_DEATH_ITEM (Shadowburn, Drain Soul: a Soul Shard when the target dies; the game plays no shards)
  32: { kind: 'skip' }, // MOD_INCREASE_MOUNTED_SPEED
  129: { kind: 'skip' }, // MOD_SPEED_ALWAYS
  130: { kind: 'skip' }, // MOD_MOUNTED_SPEED_ALWAYS
  115: { kind: 'healingTakenFlat' }, // MOD_HEALING (the flat healing a unit receives: Amplify Magic, Dampen Magic; a class spell only, a creature's stays a listed skip: `aura()`)
  94: { kind: 'skip' }, // INTERRUPT_REGEN
  92: { kind: 'skip' }, // PREVENTS_FLEEING
  66: { kind: 'skip' }, // FEIGN_DEATH
  148: { kind: 'skip' }, // RETAIN_COMBO_POINTS (Premeditation: the points stay on the target for the time, which the combo rule already does)
  64: { kind: 'manaLeech' }, // PERIODIC_MANA_LEECH (Drain Mana: a class spell only, a creature's stays a listed skip: `aura()`)
  63: { kind: 'skip' }, // PERIODIC_MANA_FUNNEL
  62: { kind: 'skip' }, // PERIODIC_HEALTH_FUNNEL
  70: { kind: 'skip' }, // EXTRA_ATTACKS
  81: { kind: 'skip' }, // SPLIT_DAMAGE_PCT
  153: { kind: 'skip' }, // SPLIT_DAMAGE_FLAT
  100: { kind: 'skip' }, // AURAS_VISIBLE
  102: { kind: 'skip' }, // MOD_MELEE_ATTACK_POWER_VERSUS
  114: { kind: 'skip' }, // MOD_RANGED_DAMAGE_TAKEN_PCT
  131: { kind: 'skip' }, // MOD_RANGED_ATTACK_POWER_VERSUS
  28: { kind: 'reflect' }, // REFLECT_SPELLS (Magic Reflection: every school, the points the chance in percent; only a script-target creature spell: `aura()`)
  74: { kind: 'reflect' }, // REFLECT_SPELLS_SCHOOL (Fire Ward, Frost Ward: `misc` the schools' mask, the points the chance in percent; a class spell only: `aura()`)
};

/** The auras of AURA_MAP that only a class spell plays: a creature's spell that holds one stays as it was before the map knew them (the part dropped and counted). */
const CLASS_ONLY_AURAS: ReadonlySet<number> = new Set([28, 64, 74, 115, 149]);

/**
 * The AuraKind an aura plays as, from its map entry refined by its miscvalue: MOD_DAMAGE_DONE (13) is spell power over a magic
 * school mask, melee power otherwise; a resistance (22, 83) is armor on the mask 1; the resistance percentages (101, 142) too.
 * One rule for a spell's aura and a talent's, so the two read the same numbers the same way.
 */
export function refineKind(aura: number, misc: number, kind: AuraKind): AuraKind {
  switch (aura) {
    case 13:
      return misc & MAGIC_MASK ? 'spellPower' : 'meleePower';
    case 22:
    case 83:
      return misc === 1 ? 'armor' : 'resist';
    case 101:
      // (A school mask holding armor's bit: Death Wish's -20 % on every school takes 20 % off the armor; the resistances' share is not played.)
      return (misc & 1) !== 0 ? 'armorPct' : 'resistPct';
    case 142:
      // MOD_BASE_RESISTANCE_PCT on armor is a percent of the BASE armor (the items' own: CMaNGOS's UnitMods base value), 101's a percent of the total armor: two kinds.
      return (misc & 1) !== 0 ? 'armorBasePct' : 'resistPct';
    default:
      return kind;
  }
}

/** The dispel types (a DISPEL's miscvalue, and spell_template's Dispel) the game plays: 9 is the enrage, which Tranquilizing Shot removes (a creature's Frenzy). */
export const DISPEL_TYPE_MISC: Readonly<Record<number, DispelType>> = { 1: 'magic', 2: 'curse', 3: 'disease', 4: 'poison', 9: 'enrage' };

/** The mechanics (EffectMechanic ids) a DISPEL_MECHANIC clears that the game plays: Tremor Totem's charm, fear and sleep, and Escape Artist's root (7) and snare (11). */
export const DISPEL_MECHANIC_MISC: Readonly<Record<number, DispelMechanic>> = { 1: 'charm', 5: 'fear', 10: 'sleep', 7: 'root', 11: 'snare' };

/** Adds a part to the spell's one weapon blow. */
function weaponPart(def: SpellDef, part: { pct?: number; flat?: number; normalized?: boolean; perCombo?: number; area?: SpellArea }): void {
  const blow = def.effects.find((e) => e.kind === 'weapon');
  if (blow) Object.assign(blow, part);
  else def.effects.push({ kind: 'weapon', ...part });
}

/**
 * The charges a modifier aura has in the server's code, not in the dump (`SpellAuras.cpp HandleAddModifier`, « Add custom charges for some mod aura »):
 * Shadow Trance (the warlock's Nightfall) lasts one cast though its row has no ProcCharges.
 */
const SPELL_MOD_CHARGES: Readonly<Record<number, number>> = { 17941: 1 };

/** The shapeshift forms (MOD_SHAPESHIFT's misc, SpellShapeshiftForm) the game plays; any other misc fails strict. 31 is FORM_MOONKIN (SpellDefines.h, 0x1F). */
export const SHAPESHIFT_MISC: Readonly<Record<number, ShapeshiftForm>> = { 1: 'cat', 5: 'bear', 8: 'bear', 3: 'travel', 17: 'battle', 18: 'defensive', 19: 'berserker', 30: 'stealth', 31: 'moonkin' };

/** A food or a drink an item makes when it is created by a spell (CREATE_ITEM): its kind and its tier (no price). */
export interface ConjuredItem {
  supply: 'food' | 'drink';
  tier: SupplyTier;
}

/* ---------- inputs ---------- */

/** The client's tables the parser resolves indexes with (wow.export CSVs, read by `readTable`). */
export interface SpellClient {
  castTimes: ClientTable;
  durations: ClientTable;
  ranges: ClientTable;
  radii: ClientTable;
  misc: ClientTable;
  manifest: ClientTable;
  /** SpellItemEnchantment (the shamans' weapon imbues). */
  enchantments: ClientTable;
  /** SpellEffect (the per-effect coefficients: EffectBonusCoefficient, BonusCoefficientFromAP). Optional. */
  effects?: ClientTable;
  /** Resolves the item a CREATE_ITEM spell makes (null when it is neither a food nor a drink); without it nothing is conjured. */
  conjured?: (itemId: number) => ConjuredItem | null;
  /** The spells of the Soulstone a CREATE_ITEM spell makes (the item's, then what its holder casts on falling); null for any other item. */
  soulstone?: (itemId: number) => { held: number; use: number; category: number; categoryMs: number } | null;
  /**
   * The weapon poison a CREATE_ITEM spell makes (the rogue's Instant Poison): the item's spell is an ENCHANT_ITEM_TEMPORARY whose
   * client enchantment (SpellItemEnchantment, type 1) names the spell a hit may set off and its chance; null for any other item.
   */
  poison?: (itemId: number) => { spell: number; chance: number } | null;
  /**
   * The warlock's stone a CREATE_ITEM spell makes (Firestone, Spellstone), or a Create Healthstone makes (its script effect 77 names no item: `healthstones`, the core's table
   * from the spell to the item): the world item and the spells its use and equip slots bring (the item's cast, its held enchant's proc); null for any other item.
   */
  stone?: (itemId: number) => { item: string; spells: number[] } | null;
  /** Create Healthstone's spells → the item each makes (config `healthstones`: CMaNGOS's Spell::EffectScriptEffect picks it by the spell id, which nothing in the dump links). */
  healthstones?: Readonly<Record<string, number>>;
  /** The proc rate of a weapon enchant's spell in procs per minute (the dump's spell_proc_item_enchant, keyed by the spell's own id as the core reads it); absent: the enchant has none. */
  enchantPpm?: (spell: number) => number | undefined;
}

/** The dump's tables the spell code reads. */
export interface SpellDump {
  spells: Cols;
  chain: Cols;
  bonus: Cols;
  threat: Cols;
  creatureSpells: Cols;
  /** spell_affect: the family mask of a modifier's effect (a class spell's `spellMod` aura reads it; absent: the effect's own EffectItemType). */
  affect?: Cols;
  /** spell_cone (`Id`, `ConeDegrees`): the angle of a cone spell, by the first spell of its chain (CMaNGOS Spell::GetCone, Spell.cpp:7590); absent: no cone has an angle. */
  cone?: Cols;
  /** spell_scripts (`Id`, `ScriptName`): the core's spell scripts by spell id (the threat scripts: Hate to Zero, Hate to 50 %); absent: none. */
  scripts?: Cols;
  /** spell_script_target (`entry`, `type`, `targetEntry`): the creatures a script-target spell (implicit targets 7 and 8) lands on; absent: none. */
  scriptTargets?: Cols;
}

/** How a spell is read: strict throws on an unmodeled effect or aura, lenient drops it. */
export interface ParseOpts {
  strict: boolean;
  /** The icon is required (a class spell): a missing one throws. */
  icon?: boolean;
  /** Keep the spell when no effect is modeled (a gathering spell: its lock, skill and skinning effects are the sim's). Lenient only. */
  keepEmpty?: boolean;
}

/** A spell dropped or a part of it: what the report counts for the creatures' spells. */
export interface DropTally {
  n: number;
  examples: string[];
}

const fail = (id: number, name: string, why: string): never => {
  throw new Error(`spell ${id} ${name}: ${why}`);
};

/** 'Rank 3' → 3 (a spell without a rank text is rank 1). */
const rankOf = (text: string): number => {
  const m = /(\d+)/.exec(text);
  return m ? Number(m[1]) : 1;
};

const bigStr = (v: Value): string => (v == null ? '0' : String(v));

/** Garr's Antimagic Pulse (boss_garr.cpp): a dispel of magic on the raid around him, the one creature dispel the fight plays (a boss script's spell, tools/import-cmangos/bosses/molten-core.json). */
const ANTIMAGIC_PULSE = 19492;

/** The effect spell of a shaman's totem (« Tremor Totem Effect », « Windfury Totem Effect »…): the only dispels and weapon enchants the game plays. */
const isTotemEffect = (def: SpellDef): boolean => def.family === 11 && def.name.includes('Totem');

/** A Spellstone's use spell (« Spellstone », « Greater Spellstone », « Major Spellstone »; warlock family): the one non-totem dispel the game plays, on its holder. */
const isSpellstone = (def: SpellDef): boolean => def.family === 5 && /Spellstone$/.test(def.name);

/** Who a totem's effect reaches: the area around the caster (target 22) with the party (33) as its second target is the party (not the enemies the first target alone suggests). */
const totemSide = (raw: Raw, side: SpellTarget | undefined): SpellTarget | undefined => (raw.tA === 22 && T_PARTY.has(raw.tB) ? 'party' : side);

/** One effect of a spell row, raw. */
export interface Raw {
  j: number;
  effect: number;
  aura: number;
  bp: number;
  sides: number;
  baseDice: number;
  perLevel: number;
  misc: number;
  /** The effect's mechanic (EffectMechanic, else the spell's Mechanic): what a mechanic immunity refuses. */
  mech: number;
  /** EffectItemType: the item a CREATE_ITEM makes. */
  item: number;
  trigger: number;
  amp: number;
  mult: number;
  chain: number;
  ppc: number;
  tA: number;
  tB: number;
  radius: number;
  min: number;
  max: number;
}

/** A spell row as the talents' reading needs it (`SpellParser.describe`). */
export interface RawSpell {
  id: number;
  name: string;
  rankText: string;
  attributes: number;
  family: number;
  /** SpellFamilyFlags, a decimal string of the 64 bits. */
  familyFlags: string;
  procFlags: number;
  procChance: number;
  procCharges: number;
  school: number;
  /** EquippedItemClass (-1 none) and the mask of its subclasses. */
  equippedClass: number;
  equippedSub: number;
  stances: number;
  level: number;
  effects: Array<Raw & { idx: number }>;
}

/** Implicit targets (1.12 TARGET_*) by the side they land on. */
const T_SELF = new Set([1]);
const T_PET = new Set([5]);
// 27 TARGET_MASTER: the caster's owner (Sacrifice's absorb goes to the warlock whose Voidwalker casts it).
const T_OWNER = new Set([27]);
const T_ENEMY = new Set([6]);
// 21 a single friend, 35 a single party member, 45 a chain heal's first, 57 TARGET_SINGLE_FRIEND_2 (Blessing of Protection, Amplify Magic, Dampen Magic); 20 33 37 the party around the caster.
const T_FRIEND = new Set([21, 35, 45, 57]);
const T_PARTY = new Set([20, 33, 37]);
const T_AREA = new Set([15, 16, 22, 24, 28, 30, 31, 50]);

/**
 * Where an area effect is centred, from its two implicit targets (CMaNGOS's SpellTargetInfoTable in Spells/SpellTargets.cpp
 * classifies every 1.12 target id by its enumerator: SINGLE, CHAIN, AOE or CONE, and a location id sets the centre).
 *
 *  - An AOE enumerator is centred where its name says: `AT_SRC_LOC` on the caster, `AT_DEST_LOC` on the spell's destination,
 *    `WITHIN_CASTER_RANGE` on the caster, `AT_DYNOBJ_LOC` on a dynamic object (the persistent area, effect 27).
 *      7 SCRIPT_AOE_AT_SRC_LOC, 15 ENEMY_AOE_AT_SRC_LOC, 30 FRIEND_AOE_AT_SRC_LOC, 36 ENEMY_WITHIN_CASTER_RANGE → caster
 *      8 SCRIPT_AOE_AT_DEST_LOC, 16 ENEMY_AOE_AT_DEST_LOC, 31 FRIEND_AOE_AT_DEST_LOC, 28 ENEMY_AOE_AT_DYNOBJ_LOC → the destination
 *      24 and 54 ENEMY_IN_CONE, 60 SCRIPT_IN_CONE → a cone in front of the caster (the friendly cone, 59, is a buff's)
 *  - The destination is the caster's own place when the effect's other target is a location tied to the caster: 18
 *    CASTER_DEST, 22 CASTER_SRC, 41-44 and 47-50 the points around the caster (front, back, left, right…), 9 and 10 the
 *    binds, 17 DATABASE (a fixed point of the encounter: its radius covers the room around the boss, so `caster`) and 46
 *    SCRIPT_NEAR_CASTER. Anything else (a unit target such as 6 ENEMY or 25 UNIT, 53 CASTER_TARGET_POSITION, 63
 *    UNIT_POSITION, or nothing at all) puts it on the spell's target: Rain of Fire (28 alone) lands where it was cast.
 *  - A location id alone (22, 50) with no enumerator is an area around the caster.
 */
const AREA_SHAPE: Readonly<Record<number, 'caster' | 'dest' | 'cone'>> = { 7: 'caster', 15: 'caster', 30: 'caster', 36: 'caster', 8: 'dest', 16: 'dest', 31: 'dest', 28: 'dest', 24: 'cone', 54: 'cone', 60: 'cone' };
/** The location targets that are the caster's own place, or a point around it. */
const T_CASTER_PLACE = new Set([1, 9, 10, 17, 18, 22, 41, 42, 43, 44, 46, 47, 48, 49, 50]);

/**
 * A periodic trigger that names a dummy spell (no effect of its own: the server's script does the work) is read as the spell the
 * script casts. Baron Geddon's Inferno (19695) ticks 18947 "Inferno Dummy Effect"; the damage is 19698 "Inferno" (area, fire).
 */
const DUMMY_TRIGGERS: Readonly<Record<number, number>> = { 18947: 19698 };

/** The racials whose spell is a dummy effect: the spells the core casts on the caster for it (Blood Fury: the attack power, then the healing taken; Berserking, a spell a power: the haste, ranged haste and cast speed aura). */
/** Escape Artist, the gnome's racial: its two DISPEL_MECHANIC effects (root, snare) play on the caster. */
const ESCAPE_ARTIST = 20589;

const RACIAL_DUMMIES: Readonly<Record<number, readonly number[]>> = { 20572: [23234, 23230], 20554: [26635], 26296: [26635], 26297: [26635] };

/**
 * The points a periodic trigger's script gives its triggered spell at each tick in turn (`ticks` on the aura effect), the server's code, not the
 * dump's (the triggered spell's own damage is a 1-point placeholder, which the script overrides with CastCustomSpell):
 * - 19695 Inferno (Baron Geddon): mangos-classic src/game/Spells/SpellEffects.cpp 718-722, case 18947, casts 19698 on each of the aura's 8 ticks
 *   with damageForTick = { 500, 500, 1000, 1000, 2000, 2000, 3000, 5000 } (the 15,000 of the eight ticks together; the world held their mean, 1,875).
 */
const PERIODIC_TICKS: Readonly<Record<number, readonly number[]>> = { 19695: [500, 500, 1000, 1000, 2000, 2000, 3000, 5000] };

/**
 * Thundercrash (Rajaxx): its damage is half of each target's current life, at least 200, and it raises the caster's threat on the target by
 * 100 % (mangos-classic SpellEffects.cpp 262-269, EffectSchoolDMG, « percent from health with min »; the dump's own points are 0).
 */
const THUNDERCRASH = 25599;

/**
 * The scripted mana drains: a script effect (77) that casts the drain spell on each of its targets (mangos-classic SpellEffects.cpp 3943-3958,
 * EffectScriptEffect), which only mana users are (Spell.cpp 8043-8049, CheckTarget: `GetPowerType() != POWER_MANA` refuses). Played as the
 * drain itself, on the script spell's area (its radius and MaxAffectedTargets): 25676 Moam and 26559 Obsidian Nullifier cast 25671,
 * 25754 Obsidian Destroyer and 26457 Obsidian Eradicator cast 25755. (The drain's own second effect, 26639, is only the visual.)
 */
const SCRIPT_DRAINS: Readonly<Record<number, number>> = { 25676: 25671, 26559: 25671, 25754: 25755, 26457: 25755 };

/**
 * The creatures' summons that join the fight as adds (`summon` of `what: 'add'`): the three of issue #111, all that the boss casts need: Summon Frost Spectres
 * (12670, 12671: Frost Spectres, npc 8585), Summon Theradrim Shardling (21809: npc 11783), Summon Ouro Mound (26617: npc 15712, triggered by Ouro's Berserk 26615).
 * Since issue #158, Summon Brood (25789: ten of Yauj's Brood, npc 15621), which the bug trio's script casts when Princess Yauj falls.
 * Nefarian's phases (2026-11-25, `nefarian.ts`): the five Spawn Drakonid spells of the tunnels' spawners (22654-22658: the black, red, green, bronze and blue drakonids), Spawn Chromatic Drakonid (22680) and Raise Undead Drakonid (23361, a Bone Construct, npc 14605); Viscidus's shatter (2026-11-25, `viscidus.ts`): Summon Glob of Viscidus (25865, npc 15667, the first of the twenty one-glob spells, which the script reads); Loatheb's spores (2026-11-25, `loatheb.ts`): Summon Spore 29234 (npc 16286); Kel'Thuzad's phase 1 and Gothik's waves (2026-11-25, `kelthuzad.ts`, `gothik.ts`): Summon Type A, B and C (28421-28423: a Soldier of the Frozen Wastes, an Unstoppable Abomination, a Soul Weaver), Gothik's Summon Trainee, Knight and Mounted Knight (27884, 28008, 28010) and the dead side's Summon Spectral Trainee, Knight and Rivendare (27921, 27932, 27939: the trainee, the knight, the horse and its rider).
 * The dump holds about a hundred and thirty more SUMMON_WILD / SUMMON_GUARDIAN spells that creatures cast (Minions of Malathrom, Summon Living Flame…): the
 * fight does not play them yet, each is a creature of the world to draw and to balance; they stay counted as dropped effects 41 and 42 in the report.
 */
const SUMMONED_ADDS: ReadonlySet<number> = new Set([12670, 12671, 21809, 26617, 25789, 22654, 22655, 22656, 22657, 22658, 22680, 23361, 25865, 29234, 28421, 28422, 28423, 27884, 28008, 28010, 27921, 27932, 27939]);

/**
 * The creatures' disarms the game plays: « Dropped Weapon », which Lash (6607, 25852, Shockwave 25425) and Tail Lash (23364) trigger. It lands on the
 * victim of the triggering spell (the dump's target is « self »: CMaNGOS casts 6608 from the victim, SpellEffects.cpp 1608-1611, EffectTriggerSpell).
 * 23365 reads the same: the same disarm, from the same Tail Lash row. The creatures' other disarms (Disarm 676, 6713…) stay unplayed, as they were.
 */
const DROPPED_WEAPON: ReadonlySet<number> = new Set([6608, 23365]);

/**
 * The charms the game does not play: MOD_POSSESS (2), MOD_CHARM (6) and MOD_POSSESS_PET (128). A creature's spell that holds one is left out whole:
 * its other auras (True Fulfillment's +300 % damage, Cause Insanity's haste) are the charmed victim's, never a buff on the target of a game
 * that has no mind control (`SpellParser.charmed` lists the spells that went).
 */
const CHARM_AURAS: ReadonlySet<number> = new Set([2, 6, 128]);

/**
 * The spells a script (spell_scripts' ScriptName) turns into a change of the caster's threat on the spell's target, in percent
 * (mangos-classic AI/ScriptDevAI/scripts/world/spell_scripts.cpp 289-320, OnEffectExecute of effect 0: modifyThreatPercent). By script name, as the dump
 * registers them. `THREAT_SPELLS` are those the dump's table lacks: Net Guard (11920, « spell_net_guard », the C++ names it) and Ragnaros's Wrath of Ragnaros
 * (20566: his script wipes the threat of each target the spell hits, boss_ragnaros.cpp 184-187, SpellHitTarget).
 */
const THREAT_SCRIPTS: Readonly<Record<string, number>> = { spell_hate_to_zero: -100, spell_hate_to_half: -50, spell_net_guard: -50 };
const THREAT_SPELLS: Readonly<Record<number, number>> = { 11920: -50, 20566: -100 };

/**
 * The passive spells a shapeshift casts on its holder while it lasts (mangos-classic Spells/SpellAuras.cpp 4229-4275, Aura::HandleShapeshiftBoosts),
 * by the form's miscvalue: Cat 3025, Bear 1178 + 21178, Dire Bear 9635 + 21178, Travel 5419, Moonkin 24905 (+360 % of the items' armor), Battle Stance
 * 21156, Defensive Stance 7376, Berserker Stance 7381. The forms the world has not (Tree 5420, Aquatic 5421) are not here; Heart of the Wild (24899, 24900)
 * is the talent's.
 */
const FORM_PASSIVES: Readonly<Record<number, readonly number[]>> = { 1: [3025], 5: [1178, 21178], 8: [9635, 21178], 3: [5419], 31: [24905], 17: [21156], 18: [7376], 19: [7381] };

/** Bloodthirst's ranks → the aura the core casts on the warrior after the blow (mangos-classic Spell.cpp, EffectSchoolDMG: BTAura). */
/**
 * Devour Magic's companion heals: after a successful dispel the core casts the heal on the caster (Spell::EvaluateResultLists, SpellEffects.cpp:2593-2611,
 * « On success dispel / Devour Magic »): 19505 → 19658, 19731 → 19732, 19734 → 19733, 19736 → 19735 (the dump's « Devour Magic Effect », a HEAL on the caster).
 */
const DEVOUR_MAGIC_HEAL: Readonly<Record<number, number>> = { 19505: 19658, 19731: 19732, 19734: 19733, 19736: 19735 };
const isDevourMagic = (def: SpellDef): boolean => def.family === 5 && def.name === 'Devour Magic';

const BLOODTHIRST_AURA: Readonly<Record<number, number>> = { 23881: 23885, 23892: 23886, 23893: 23887, 23894: 23888 };
/**
 * The family mask of a charged modifier whose dump value is cut short. Divine Favor's EffectItemType, 2121728 (0x206000), has lost the top bits
 * of Holy Light's and Flash of Light's family flags (0x80000000, 0x40000000) that its tooltip and Illumination (spell_proc_event 20210: 3223347200,
 * 0xC0206000: Holy Light, Flash of Light, Holy Shock) both name.
 */
const CHARGED_MASKS: Readonly<Record<number, number>> = { 20216: 3223347200 };

/** Forbearance (25771), the debuff that bars a second invulnerability: mangos-classic Spell.cpp casts it before Divine Shield, Divine Protection and Blessing of Protection. */
const FORBEARANCE = 25771;

/** A modifier with no mask of its own that meets every spell of its family (none yet: a lane's case goes here with its reason). */
const ALL_FAMILY: ReadonlySet<number> = new Set<number>();
const ALL_FLAGS = '18446744073709551615';

/**
 * Holy Shock's ranks (the spell's effect is a dummy): the spell the core casts at a foe and at a friend, by the cast's target.
 * mangos-classic src/game/Spells/SpellEffects.cpp, `EffectDummy`, case SpellIconID 156: 20473 hurts with 25912 and heals with 25914,
 * 20929 with 25911 and 25913, 20930 with 25902 and 25903 (`CanAssistSpell` picks the heal).
 */
const HOLY_SHOCK: Readonly<Record<number, readonly [hurt: number, heal: number]>> = { 20473: [25912, 25914], 20929: [25911, 25913], 20930: [25902, 25903] };

export class SpellParser {
  private readonly d: SpellDump;
  private readonly rows = new Map<number, Value[]>();
  private readonly chainRows = new Map<number, Value[]>();
  private readonly bonusRows = new Map<number, Value[]>();
  private readonly threatRows = new Map<number, Value[]>();
  /** spell_affect's family masks by `spell:effect index` (a decimal string). */
  private readonly affectRows = new Map<string, string>();
  /** spell_cone's angles in degrees by spell id (the first spell of a chain). */
  private readonly coneAngle = new Map<number, number>();
  /** The threat change in percent of the spells a script (spell_scripts) turns into one, by spell id. */
  private readonly threatOf = new Map<number, number>();
  /** The creatures (`npc:<entry>`) a script-target spell lands on (spell_script_target, type 1), by spell id. */
  private readonly scriptTargets = new Map<number, string[]>();
  /** The spells whose target kind the script-target rule set: id → name, for the report. */
  readonly scriptTargeted = new Map<number, string>();
  private readonly cast = new Map<string, number>();
  private readonly dur = new Map<string, { base: number; perLevel: number; max: number }>();
  private readonly range = new Map<string, number>();
  /** SpellRadius: the radius in yards by index (the table's base radius; none of 1.12's radii grows per level). */
  private readonly radius = new Map<number, number>();
  private readonly rangeMin = new Map<string, number>();
  private readonly iconFile = new Map<string, string>();
  private readonly file = new Map<string, string>();
  private readonly enchants = new Map<string, Record<string, string>>();
  /** The client's coefficients by `SpellID:EffectIndex`. */
  private readonly coefs = new Map<string, { coef: number; ap: number }>();
  private readonly cache = new Map<string, SpellDef | null>();
  /** Lines of the config to flag as « under a life threshold » (Execute, Hammer of Wrath). */
  private readonly executeLines: ReadonlySet<string>;
  /** Dropped effects / auras of the lenient parses (`effect:<id>`, `aura:<id>`), counted once per spell. */
  readonly dropped = new Map<string, DropTally>();
  /** Area effects the client's SpellRadius gave no radius for (kept without an `area`), as « spell id name ». */
  readonly noRadius: string[] = [];
  /** Spells a lenient parse left with no modeled effect (dropped), with their names. */
  readonly empty: Array<{ id: number; name: string }> = [];
  /** Spells a lenient parse dropped whole because they hold a charm (CHARM_AURAS), with their names. */
  readonly charmed: Array<{ id: number; name: string }> = [];
  /** Every spell parsed so far that is kept, by id (a strict parse wins over a lenient one). */
  readonly parsed = new Map<number, SpellDef>();
  /** The spells a rogue's poison sets off (its enchantment's proc): a class spell's own, so a class-only aura of theirs is played (Wound Poison's healing taken). */
  private readonly poisonProcs = new Set<number>();
  private readonly conjured: SpellClient['conjured'];
  private readonly soulstone: SpellClient['soulstone'];
  private readonly poison: SpellClient['poison'];
  private readonly stone: SpellClient['stone'];
  private readonly healthstones: SpellClient['healthstones'];
  private readonly enchantPpm: SpellClient['enchantPpm'];

  constructor(dump: SpellDump, client: SpellClient, executeLines: readonly string[] = []) {
    this.d = dump;
    this.executeLines = new Set(executeLines);
    this.conjured = client.conjured;
    this.soulstone = client.soulstone;
    this.poison = client.poison;
    this.stone = client.stone;
    this.healthstones = client.healthstones;
    this.enchantPpm = client.enchantPpm;
    for (const r of dump.spells.rows) this.rows.set(dump.spells.num(r, 'Id'), r);
    for (const r of dump.chain.rows) this.chainRows.set(dump.chain.num(r, 'spell_id'), r);
    for (const r of dump.bonus.rows) this.bonusRows.set(dump.bonus.num(r, 'entry'), r);
    for (const r of dump.threat.rows) this.threatRows.set(dump.threat.num(r, 'entry'), r);
    for (const r of dump.affect?.rows ?? []) this.affectRows.set(`${dump.affect!.num(r, 'entry')}:${dump.affect!.num(r, 'effectId')}`, String(dump.affect!.get(r, 'SpellFamilyMask') ?? '0'));
    for (const r of dump.cone?.rows ?? []) this.coneAngle.set(dump.cone!.num(r, 'Id'), dump.cone!.num(r, 'ConeDegrees'));
    for (const r of dump.scriptTargets?.rows ?? []) {
      if (dump.scriptTargets!.num(r, 'type') !== 1) continue;
      const id = dump.scriptTargets!.num(r, 'entry');
      const list = this.scriptTargets.get(id) ?? [];
      list.push(`npc:${dump.scriptTargets!.num(r, 'targetEntry')}`);
      this.scriptTargets.set(id, list);
    }
    for (const [id, pct] of Object.entries(THREAT_SPELLS)) this.threatOf.set(Number(id), pct);
    for (const r of dump.scripts?.rows ?? []) {
      const pct = THREAT_SCRIPTS[dump.scripts!.str(r, 'ScriptName')];
      if (pct !== undefined) this.threatOf.set(dump.scripts!.num(r, 'Id'), pct);
    }
    for (const r of client.castTimes.rows) this.cast.set(r.ID, Number(r.Base) || 0);
    for (const r of client.durations.rows) this.dur.set(r.ID, { base: Number(r.Duration), perLevel: Number(r.DurationPerLevel) || 0, max: Number(r.MaxDuration) || 0 });
    // A range is « min,max » (hostile, friendly) in each field: the widest end.
    for (const r of client.ranges.rows) this.range.set(r.ID, Math.max(0, ...r.RangeMax.split(',').map(Number).filter((n) => Number.isFinite(n))));
    for (const r of client.radii.rows) this.radius.set(Number(r.ID), Number(r.Radius) || 0);
    // The minimum range (the hunter's dead zone): the smallest finite end, 0 when none.
    for (const r of client.ranges.rows) {
      const ends = (r.RangeMin ?? '').split(',').map(Number).filter((n) => Number.isFinite(n));
      this.rangeMin.set(r.ID, ends.length ? Math.min(...ends) : 0);
    }
    // SpellMisc: the icon's file id per spell (the first row of the spell; the difficulty 0 one comes first in the export).
    for (const r of client.misc.rows) if (!this.iconFile.has(r.SpellID) && Number(r.SpellIconFileDataID) > 0) this.iconFile.set(r.SpellID, r.SpellIconFileDataID);
    for (const r of client.manifest.rows) this.file.set(r.ID, r.FileName);
    for (const r of client.enchantments.rows) this.enchants.set(r.ID, r);
    for (const r of client.effects?.rows ?? []) this.coefs.set(`${r.SpellID}:${r.EffectIndex}`, { coef: Number(r.EffectBonusCoefficient) || 0, ap: Number(r.BonusCoefficientFromAP) || 0 });
  }

  has(id: number): boolean {
    return this.rows.has(id);
  }

  /** The icon name of a client file id (ManifestInterfaceData: a TalentTab's SpellIconID), lower case without `.blp`; undefined when the manifest has none. */
  iconOfFile(fileId: number): string | undefined {
    const name = this.file.get(String(fileId));
    return name ? name.replace(/\.blp$/i, '').toLowerCase() : undefined;
  }

  /**
   * A spell's row as raw fields, for the talents' reading (a talent's rank spell is a passive the strict parse does not play: the
   * importer reads what it does from these numbers). `effects` holds the used slots only, each with its 0-based index `j - 1`
   * in `idx`.
   */
  describe(id: number): RawSpell {
    const r = this.rows.get(id);
    if (!r) throw new Error(`spell ${id} is not in spell_template`);
    const effects: RawSpell['effects'] = [];
    for (let j = 1; j <= 3; j++) {
      const raw = this.raw(r, j);
      if (raw.effect) effects.push({ ...raw, idx: j - 1 });
    }
    return {
      id,
      name: this.d.spells.str(r, 'SpellName').trim(),
      rankText: this.d.spells.str(r, 'Rank1'),
      attributes: this.n(r, 'Attributes'),
      family: this.n(r, 'SpellFamilyName'),
      familyFlags: bigStr(this.d.spells.get(r, 'SpellFamilyFlags')),
      procFlags: this.n(r, 'ProcFlags'),
      procChance: this.n(r, 'ProcChance'),
      procCharges: this.n(r, 'ProcCharges'),
      school: this.n(r, 'School'),
      equippedClass: this.n(r, 'EquippedItemClass'),
      equippedSub: this.n(r, 'EquippedItemSubClassMask'),
      stances: this.n(r, 'Stances'),
      level: this.n(r, 'BaseLevel'),
      effects,
    };
  }

  /** Counts a dropped part (a lenient parse's, or a later pruning's) for the report. */
  tally(kind: string, example: string): void {
    const t = this.dropped.get(kind) ?? { n: 0, examples: [] };
    t.n++;
    if (t.examples.length < 3 && !t.examples.includes(example)) t.examples.push(example);
    this.dropped.set(kind, t);
  }

  /** The spell's English name. */
  name(id: number): string {
    const r = this.rows.get(id);
    if (!r) throw new Error(`spell ${id} is not in spell_template`);
    return this.d.spells.str(r, 'SpellName').trim();
  }

  /** The 1-based index of a spell's first direct damage or heal effect (null: none). */
  directEffect(id: number): number | null {
    const r = this.rows.get(id);
    if (!r) return null;
    for (let j = 1; j <= 3; j++) if ([2, 9, 10, 77].includes(this.n(r, `Effect${j}`))) return j;
    return null;
  }

  /** The ability a teach spell (Effect1 = 36 for a trainer's, 57 for a pet's) teaches (its EffectTriggerSpell1); any other spell is itself. */
  teaches(id: number): number {
    const r = this.rows.get(id);
    const effect = r ? this.n(r, 'Effect1') : 0;
    return r && (effect === 36 || effect === 57) && this.n(r, 'EffectTriggerSpell1') > 0 ? this.n(r, 'EffectTriggerSpell1') : id;
  }

  /** The pet abilities the dump teaches (every LEARN_PET_SPELL row, Effect1 = 57), by the real spell's id: its level is its BaseLevel, its price unknown (0). */
  petPool(): Map<number, Found> {
    const pool = new Map<number, Found>();
    for (const r of this.rows.values()) {
      if (this.n(r, 'Effect1') !== 57) continue;
      const id = this.n(r, 'EffectTriggerSpell1');
      if (id > 0 && this.rows.has(id)) pool.set(id, { id, level: this.baseLevel(id), price: 0, from: 'pet' });
    }
    return pool;
  }

  baseLevel(id: number): number {
    const r = this.rows.get(id);
    return r ? this.n(r, 'BaseLevel') : 0;
  }

  /** Every spell of the chains that start at these spells. */
  chainMembers(firsts: ReadonlySet<number>): number[] {
    const out: number[] = [];
    for (const [id, row] of this.chainRows) if (firsts.has(this.d.chain.num(row, 'first_spell')) && this.rows.has(id)) out.push(id);
    return out;
  }

  /** The chain row of a spell (rank > 1; a rank 1 has a row too when it starts a chain), if any. */
  /**
   * The family mask (a decimal string, '0': none) of a modifier's effect, as CMaNGOS reads it (`GetSpellAffectMask`): the spell's spell_affect row
   * (the first rank's serves the chain), then the 1.12 EffectItemType; `CHARGED_MASKS` corrects the few the dump cuts short.
   */
  private affectMask(id: number, raw: Raw): string {
    const fixed = CHARGED_MASKS[id];
    if (fixed !== undefined) return String(fixed);
    const first = this.chainOf(id)?.first ?? id;
    const row = this.affectRows.get(`${id}:${raw.j - 1}`) ?? this.affectRows.get(`${first}:${raw.j - 1}`);
    if (row !== undefined) return BigInt(row).toString();
    return ALL_FAMILY.has(id) ? ALL_FLAGS : String(raw.item < 0 ? raw.item + 2 ** 32 : raw.item);
  }

  /**
   * An aura 107 / 108 of a class spell (a strict parse): a `spellMod` aura on `target`, which changes the spells of its family its mask meets
   * (sim/combat/mods.ts) for its `charges` casts (ProcCharges, or the server's own count: `SPELL_MOD_CHARGES`), else for its duration; `stacks`
   * when the spell stacks (Combustion). False (the effect stays the listed skip it was) for an op the game does not model or an effect with no mask.
   */
  private spellMod(def: SpellDef, r: Value[], raw: Raw, target: SpellTarget): boolean {
    const op = MOD_OPS[raw.misc];
    if (!op || !def.family) return false;
    const mask = this.affectMask(def.id, raw);
    if (BigInt(mask) === 0n) return false;
    const e: Extract<SpellEffectDef, { kind: 'aura' }> = {
      kind: 'aura', aura: 'spellMod', target, min: raw.min, max: raw.max, perLevel: raw.perLevel,
      mod: { op, ...(raw.aura === 108 ? { pct: true as const } : {}), fam: def.family, mask },
    };
    const charges = this.n(r, 'ProcCharges') || SPELL_MOD_CHARGES[def.id] || 0;
    if (charges > 0) e.charges = charges;
    if (def.stacks) e.stacks = def.stacks;
    def.effects.push(e);
    return true;
  }

  chainOf(id: number): { first: number; rank: number } | undefined {
    const r = this.chainRows.get(id);
    return r ? { first: this.d.chain.num(r, 'first_spell'), rank: this.d.chain.num(r, 'rank') } : undefined;
  }

  /** The row's field. */
  private n(r: Value[], col: string): number {
    return this.d.spells.num(r, col);
  }

  /** The client's icon name of a spell (lower case, no extension), undefined when the client has none. */
  iconOf(id: number): string | undefined {
    const f = this.iconFile.get(String(id));
    const name = f === undefined ? undefined : this.file.get(f);
    return name ? name.replace(/\.blp$/i, '').toLowerCase() : undefined;
  }

  /** A duration index: its length, what a finisher's combo point adds (the table's per-level part, else a fifth of the gap to its maximum) and whether it is « until cancelled ». */
  private durationOf(index: number): { ms: number; perCombo: number; permanent: boolean } {
    const d = index ? this.dur.get(String(index)) : undefined;
    if (!d) return { ms: 0, perCombo: 0, permanent: false };
    if (d.base < 0) return { ms: 0, perCombo: 0, permanent: true };
    return { ms: d.base, perCombo: d.perLevel > 0 ? d.perLevel : d.max > d.base ? (d.max - d.base) / 5 : 0, permanent: false };
  }

  private raw(r: Value[], j: number): Raw {
    const bp = this.n(r, `EffectBasePoints${j}`);
    const sides = this.n(r, `EffectDieSides${j}`);
    const baseDice = this.n(r, `EffectBaseDice${j}`);
    return {
      j,
      effect: this.n(r, `Effect${j}`),
      aura: this.n(r, `EffectApplyAuraName${j}`),
      bp,
      sides,
      baseDice,
      perLevel: this.n(r, `EffectRealPointsPerLevel${j}`),
      misc: this.n(r, `EffectMiscValue${j}`),
      mech: this.n(r, `EffectMechanic${j}`) || this.n(r, 'Mechanic'),
      item: this.n(r, `EffectItemType${j}`),
      trigger: DUMMY_TRIGGERS[this.n(r, `EffectTriggerSpell${j}`)] ?? this.n(r, `EffectTriggerSpell${j}`),
      amp: this.n(r, `EffectAmplitude${j}`),
      mult: this.n(r, `EffectMultipleValue${j}`),
      chain: this.n(r, `EffectChainTarget${j}`),
      ppc: this.n(r, `EffectPointsPerComboPoint${j}`),
      tA: this.n(r, `EffectImplicitTargetA${j}`),
      tB: this.n(r, `EffectImplicitTargetB${j}`),
      radius: this.n(r, `EffectRadiusIndex${j}`),
      // The dump's dice: bp + baseDice up to bp + sides (a die of 1 is the exact bp + 1; no dice, the exact bp).
      min: bp + baseDice,
      max: bp + Math.max(baseDice, sides),
    };
  }

  /**
   * Parses a spell. Strict: an effect or aura missing from the maps throws, naming the spell; a spell with nothing the fight
   * plays throws. Lenient: the unmodeled parts are dropped and tallied; a spell left empty is dropped (null) and listed.
   * Memoized per spell and mode; a strict parse is kept in `parsed` over a lenient one.
   */
  parse(id: number, opts: ParseOpts): SpellDef | null {
    const key = `${id}:${opts.strict ? 's' : 'l'}${opts.icon ? 'i' : ''}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const r = this.rows.get(id);
    if (!r) throw new Error(`spell ${id} is not in spell_template`);
    const def = this.build(id, r, opts);
    this.cache.set(key, def);
    if (def && (opts.strict || !this.parsed.has(id))) this.parsed.set(id, def);
    return def;
  }

  /**
   * A profession's gathering spell (Mining, Herb Gathering, Skinning): read leniently with its client icon required, kept with
   * no effect (its OPEN_LOCK, SKILL or SKINNING effects are counted as unmodeled, the sim plays them), its `line` the
   * profession's English name and its `rank` the rank's number (the dump's rank texts, « Apprentice », carry no digit).
   * Not part of `parsed`: the fight's spells prune the effectless ones.
   */
  gathering(id: number, rank: number, line: string): SpellDef {
    const r = this.rows.get(id);
    if (!r) throw new Error(`spell ${id} is not in spell_template`);
    const def = this.build(id, r, { strict: false, icon: true, keepEmpty: true });
    if (!def) throw new Error(`spell ${id}: not kept`);
    def.rank = rank;
    def.line = line;
    return def;
  }

  private build(id: number, r: Value[], opts: ParseOpts): SpellDef | null {
    const name = this.d.spells.str(r, 'SpellName').trim();
    const chain = this.chainOf(id);
    const rankText = this.d.spells.str(r, 'Rank1');
    const first = chain?.first ?? id;
    const powerId = this.n(r, 'PowerType');
    // 0 mana, 1 rage, 2 focus (the hunter's beast: Growl), 3 energy; health (-2) is a Life Tap's, whose cost is in its effect.
    const power: PowerType = powerId === 1 ? 'rage' : powerId === 2 ? 'focus' : powerId === 3 ? 'energy' : 'mana';
    const unit = power === 'rage' ? 10 : 1;
    const attrs = this.n(r, 'Attributes');
    const ex = this.n(r, 'AttributesEx');
    const duration = this.durationOf(this.n(r, 'DurationIndex'));
    const comboFlag = (ex & 0x100000) !== 0 || (ex & 0x400000) !== 0;
    // Overpower (a warrior's, family 4) carries the combo-points flag, but it is a reactive: usable after the target dodged. Only
    // the class spell (it has a rank text): a creature's Overpower keeps the flag it always had (nothing changes for it).
    const dodgedReactive = comboFlag && this.n(r, 'SpellFamilyName') === 4 && rankText.trim() !== '';
    const comboReq = comboFlag && !dodgedReactive;
    const channeled = (ex & 0x4) !== 0 || (ex & 0x40) !== 0;
    const school = SCHOOL_NAMES[this.n(r, 'School')] ?? 'physical';
    const dmgClass = (['none', 'magic', 'melee', 'ranged'] as const)[this.n(r, 'DmgClass')] ?? 'none';
    const def: SpellDef = {
      id,
      name,
      rank: chain && chain.rank > 0 ? chain.rank : rankOf(rankText),
      line: '',
      level: this.n(r, 'BaseLevel'),
      spellLevel: this.n(r, 'SpellLevel'),
      maxLevel: this.n(r, 'MaxLevel'),
      school,
      power,
      cost: this.n(r, 'ManaCost') / unit,
      costPct: this.n(r, 'ManaCostPercentage'),
      costPerLevel: this.n(r, 'ManaCostPerlevel') / unit,
      castMs: Math.max(0, this.cast.get(String(this.n(r, 'CastingTimeIndex'))) ?? 0),
      cooldownMs: this.n(r, 'RecoveryTime'),
      gcdMs: this.n(r, 'StartRecoveryTime'),
      durationMs: duration.ms,
      range: this.range.get(String(this.n(r, 'RangeIndex'))) ?? 0,
      minRange: this.rangeMin.get(String(this.n(r, 'RangeIndex'))) ?? 0,
      stances: this.n(r, 'Stances'),
      dmgClass,
      family: this.n(r, 'SpellFamilyName'),
      familyFlags: bigStr(this.d.spells.get(r, 'SpellFamilyFlags')),
      multiplier: [1, 2, 3].map((j) => this.n(r, `DmgMultiplier${j}`)),
      effects: [],
    };
    const catMs = this.n(r, 'CategoryRecoveryTime');
    if (this.n(r, 'Category') && catMs) {
      def.category = this.n(r, 'Category');
      def.categoryMs = catMs;
    }
    const dispel = DISPEL_TYPE_MISC[this.n(r, 'Dispel')];
    if (dispel) def.dispel = dispel;
    // The client's missile speed (yards a second): a spell with one flies, one without lands at once (the renderer reads it).
    const speed = this.n(r, 'Speed');
    if (speed > 0) def.speed = speed;
    // Classic's stacking data: StackAmount (applications add a stack up to it), AURA_UNIQUE, DOT_STACKING_RULE (a stack per caster)
    // and PreventionType (the armor and resistance debuffs that exclude one another).
    const stackAmount = this.n(r, 'StackAmount');
    if (stackAmount > 1) def.stacks = stackAmount;
    if ((ex & 0x800) !== 0) def.unique = true;
    if ((this.n(r, 'AttributesEx3') & 0x80) !== 0) def.perCaster = true;
    const prevention = this.n(r, 'PreventionType');
    if (prevention > 0) def.prevention = prevention;
    if (powerId === 4294967294 || powerId === -2) def.healthCost = true;
    if (duration.permanent) def.permanent = true;
    // SPELL_ATTR_ONLY_STEALTHED: the druid's openers (Ravage, Pounce) say it here, their Stances being just Cat Form's.
    if ((attrs & 0x20000) !== 0) def.onlyStealthed = true;
    // SPELL_ATTR_NO_IMMUNITIES (Attributes 0x20000000, « unaffected by invulnerability »): the spell goes through an immunity.
    if ((attrs & 0x20000000) !== 0) def.ignoresImmunity = true;
    // SPELL_ATTR_EX_IMMUNITY_PURGES_EFFECT (AttributesEx 0x8000): the immunity it gives also takes off the harmful auras it makes the holder immune to.
    if ((ex & 0x8000) !== 0 && [1, 2, 3].some((j) => [37, 38, 39, 41, 77].includes(this.n(r, `EffectApplyAuraName${j}`)))) def.purgesImmune = true;
    // The spell's own Mechanic (a mechanic immunity refuses the whole spell), and the two hit-roll flags of AttributesEx3.
    if (this.n(r, 'Mechanic') > 0) def.mech = this.n(r, 'Mechanic');
    if ((this.n(r, 'AttributesEx3') & 0x40) !== 0) def.noAvoid = true;
    if ((this.n(r, 'AttributesEx3') & 0x40000) !== 0) def.alwaysHit = true;
    if (comboReq) {
      def.comboReq = true;
      // Kidney Shot rank 1 has a duration of 0 plus a point-by-point part (index 187, « 0;0;5000 »): the guard must not need a base.
      if (duration.perCombo > 0) def.durationPerCombo = duration.perCombo;
    }
    if (channeled && duration.ms > 0) {
      def.channelMs = duration.ms;
      def.castMs = 0;
    }
    // Pushback: a cast whose InterruptFlags lack SPELL_INTERRUPT_FLAG_PUSH_BACK (0x02), a channel whose ChannelInterruptFlags lack
    // CHANNEL_FLAG_DELAY (0x4000), never loses time to a hit. (A test's mini dump without the column says nothing: the spell is pushed back.)
    const [flags, bit] = def.channelMs ? ['ChannelInterruptFlags', 0x4000] as const : ['InterruptFlags', 0x2] as const;
    if ((def.channelMs || def.castMs > 0) && this.d.spells.has(flags) && (this.n(r, flags) & bit) === 0) def.steady = true;
    if (dodgedReactive) def.reactive = 'dodged';
    // CasterAuraState 1 (AURA_STATE_DEFENSE): usable after the caster dodged, parried or blocked (Revenge).
    else if (this.n(r, 'CasterAuraState') === 1) def.reactive = 'defended';
    // AURA_INTERRUPT_FLAG_DAMAGE: the aura it lays breaks when the target takes damage (Polymorph, Sap, Gouge).
    if ((this.n(r, 'AuraInterruptFlags') & 0x2) !== 0) def.breaksOnDamage = true;
    // AttributesEx NOT_BREAK_STEALTH (0x20): the class spells that leave the caster hidden (Cold Blood, Premeditation, Preparation).
    if (opts.strict && (this.n(r, 'AttributesEx') & 0x20) !== 0) def.keepsStealth = true;
    // TargetCreatureType: a mask with a bit per CreatureType id − 1 (Polymorph: beast, humanoid and critter), as the list of ids.
    const typeMask = this.n(r, 'TargetCreatureType');
    if (typeMask > 0) {
      const types: number[] = [];
      for (let k = 0; k < 31; k++) if ((typeMask & (1 << k)) !== 0) types.push(k + 1);
      def.creatureTypes = types;
    }
    // StancesNot: the forms that refuse the spell (Tranquility, Insect Swarm in Moonkin Form); AttributesEx2 0x80000, SPELL_ATTR_EX2_ALLOW_WHILE_NOT_SHAPESHIFTED: a spell with `stances` that is also cast out of any form.
    const stancesNot = this.n(r, 'StancesNot');
    if (stancesNot > 0) def.stancesNot = stancesNot;
    if ((this.n(r, 'AttributesEx2') & 0x80000) !== 0) def.unshifted = true;
    // Attributes 0x10000000, SPELL_ATTR_NOT_IN_COMBAT_ONLY_PEACEFUL: cast out of combat only (a class's Resurrection, Redemption, Ancestral Spirit).
    if (opts.strict && (attrs & 0x10000000) !== 0) def.peaceful = true;
    if ((attrs & 0x4) !== 0 || (attrs & 0x400) !== 0) def.onNextSwing = true;
    if ([1, 2, 3, 4, 5, 6, 7, 8].some((k) => this.n(r, `Reagent${k}`) > 0)) def.reagents = true;
    const bonus = this.bonusRows.get(first) ?? this.bonusRows.get(id);
    if (bonus) {
      const b = this.d.bonus;
      const pick = (c: string) => b.num(bonus, c);
      const out: NonNullable<SpellDef['bonus']> = {};
      if (pick('direct_bonus')) out.direct = pick('direct_bonus');
      if (pick('dot_bonus')) out.dot = pick('dot_bonus');
      if (pick('ap_bonus')) out.ap = pick('ap_bonus');
      if (pick('ap_dot_bonus')) out.apDot = pick('ap_dot_bonus');
      if (Object.keys(out).length) def.bonus = out;
    }
    const th = this.threatRows.get(first) ?? this.threatRows.get(id);
    if (th) def.threat = this.d.threat.num(th, 'Threat');
    const icon = this.iconOf(id);
    if (icon) def.icon = icon;
    else if (opts.icon) fail(id, name, 'the client has no icon for it (SpellMisc.SpellIconFileDataID → ManifestInterfaceData)');
    if (this.executeLines.has(name)) def.execute = true;
    // EquippedItemClass 4 (armor) with the shield subclass (64): Shield Slam, Shield Bash, Shield Block, Shield Wall.
    if (this.n(r, 'EquippedItemClass') === 4 && this.n(r, 'EquippedItemSubClassMask') === 64) def.needsShield = true;
    // EquippedItemClass 2 (weapon) with the dagger subclass alone (mask 1 << 15, ITEM_SUBCLASS_WEAPON_DAGGER): Ambush, Backstab.
    if (this.n(r, 'EquippedItemClass') === 2 && this.n(r, 'EquippedItemSubClassMask') === 1 << 15) def.needsDagger = true;
    // The dump's cap on the targets an area spell takes (MaxAffectedTargets): absent when it has none.
    const cap = this.n(r, 'MaxAffectedTargets');
    if (cap > 0) def.maxTargets = cap;

    // The effects.
    const tally = (kind: string) => {
      if (!opts.strict) this.tally(kind, name);
    };
    for (let j = 1; j <= 3; j++) {
      const raw = this.raw(r, j);
      if (!raw.effect) continue;
      const rule = EFFECT_MAP[raw.effect];
      if (rule === undefined) {
        if (opts.strict) fail(id, name, `unmodeled effect ${raw.effect}`);
        tally(`effect:${raw.effect}`);
        continue;
      }
      // Dark Pact: POWER_DRAIN (effect 8) from the caster's pet to the caster (a class spell only: a creature's mana burn stays unplayed).
      if (raw.effect === 8 && opts.strict && def.family === 5 && name === 'Dark Pact') {
        def.effects.push({ kind: 'petTap', amount: raw.min, perLevel: raw.perLevel });
        continue;
      }
      if (rule === 'skip') {
        // INSTAKILL on the caster itself, in a class's or a demon's line (strict): the caster dies by its own spell (Sacrifice: the Voidwalker, once its absorb is on its master).
        if (raw.effect === 1 && opts.strict && this.target(raw).target === 'self') {
          def.effects.push({ kind: 'selfKill' });
          continue;
        }
        tally(`effect:${raw.effect}`);
        continue;
      }
      const from = def.effects.length;
      this.effect(def, r, raw, rule, opts, tally);
      // The client's coefficients (the Classic rule per rank) on the effects that scale: damage, heals, dots, hots, absorbs, shields.
      const k = this.coefs.get(`${id}:${j - 1}`);
      if (k) {
        for (const e of def.effects.slice(from)) {
          const scales = e.kind === 'damage' || e.kind === 'heal' || (e.kind === 'aura' && ['dot', 'hot', 'absorb', 'damageShield'].includes(e.aura));
          if (!scales) continue;
          if (k.coef > 0) e.coef = k.coef;
          if (k.ap > 0) e.apCoef = k.ap;
        }
      }
    }
    // A charm the game does not play drops the whole creature's spell, its other auras with it (they are the charmed victim's).
    if (!opts.strict && [1, 2, 3].some((j) => this.n(r, `Effect${j}`) === 6 && CHARM_AURAS.has(this.n(r, `EffectApplyAuraName${j}`)))) {
      this.charmed.push({ id, name });
      return null;
    }
    // A threat script (Hate to Zero, Hate to 50 %, Net Guard): the caster's threat on the target changes by its percent.
    const threat = this.threatOf.get(id);
    if (threat !== undefined) def.effects.push({ kind: 'threatPct', pct: threat });
    // A transform on an enemy (Polymorph, Hex): a stun with the TRANSFORM aura (56) beside it, whose misc value is the creature entry it becomes.
    if (def.effects.some((e) => e.kind === 'aura' && e.aura === 'stun' && (e.target === 'enemy' || e.target === 'enemies'))) {
      for (let j = 1; j <= 3; j++) {
        const raw = this.raw(r, j);
        if (raw.effect === 6 && raw.aura === 56 && raw.misc > 0) def.morph = `npc:${raw.misc}`;
      }
    }
    // Bloodthirst: the core casts its companion aura on the caster after the blow (Spell.cpp, the BTAura table): the next 5 melee hits heal.
    const btAura = def.name === 'Bloodthirst' && def.family === 4 && def.familyFlags === '33554432' ? BLOODTHIRST_AURA[id] : undefined;
    if (btAura && opts.strict) {
      def.effects.push({ kind: 'trigger', spell: btAura });
      (def.triggers ??= []).push(btAura);
    }
    // Forbearance: the core casts 25771 on the caster before a generic or paladin spell of the Mechanic 25 (invulnerability: Divine Shield, Divine Protection, Blessing of Protection) applies its effects (Spell.cpp, AddPrecastSpell).
    if (opts.strict && def.mech === 25 && def.id !== FORBEARANCE && (def.family === 0 || def.family === 10)) {
      def.precast = [FORBEARANCE];
      (def.triggers ??= []).push(FORBEARANCE);
    }
    if (!def.effects.length) {
      if (opts.keepEmpty && !opts.strict) return def;
      if (opts.strict) fail(id, name, 'no effect the fight plays');
      this.empty.push({ id, name });
      return null;
    }
    return def;
  }

  /**
   * The shape of the area an effect strikes, from its implicit targets (AREA_SHAPE) and its radius (SpellRadius through
   * EffectRadiusIndex); undefined when the effect is no area. `persistent`: effect 27, an area that stays and ticks
   * (`ground`). An area whose radius index the client's table lacks is listed in `noRadius` and left without a shape.
   */
  private area(def: SpellDef, raw: Raw, persistent = false): SpellArea | undefined {
    const ids = [raw.tA, raw.tB];
    const en = ids.find((t) => AREA_SHAPE[t] !== undefined);
    let at: SpellArea['at'];
    if (en !== undefined) {
      const shape = AREA_SHAPE[en];
      const other = ids[ids[0] === en ? 1 : 0];
      at = shape === 'cone' ? 'cone' : shape === 'caster' ? 'caster' : T_CASTER_PLACE.has(other) ? 'caster' : 'target';
    } else if (ids.some((t) => t === 22 || t === 50 || (persistent && T_CASTER_PLACE.has(t)))) at = 'caster';
    else if (persistent) at = 'target';
    else return undefined;
    const r = this.radius.get(raw.radius);
    if (!r) {
      this.noRadius.push(`${def.id} ${def.name}`);
      return undefined;
    }
    if (persistent) return { r, at, ground: true };
    // A cone's angle: the table's row of the first spell of the chain (Spell::GetCone), the default (60°, in front) when it has none.
    const angle = at === 'cone' ? this.coneAngle.get(this.chainOf(def.id)?.first ?? def.id) : undefined;
    return angle !== undefined ? { r, at, angle } : { r, at };
  }

  private areaPart(def: SpellDef, raw: Raw): { area?: SpellArea } {
    const area = this.area(def, raw);
    return area ? { area } : {};
  }

  /** The side an effect lands on, from its implicit targets (undefined when they say nothing). */
  private target(raw: Raw, spell?: number): { target?: SpellTarget; area: boolean } {
    const area = T_AREA.has(raw.tA) || T_AREA.has(raw.tB);
    // 7 and 8 TARGET_ENUM_UNITS_SCRIPT_AOE_AT_SRC/DEST_LOC: the units the spell_script_target rows name around the caster (Majordomo's Damage Shield and
    // Magic Reflection land on his Flamewakers), not the caster's enemies that the caster-place target 22 beside it would make of them.
    if (spell !== undefined && (raw.tA === 7 || raw.tB === 7 || raw.tA === 8 || raw.tB === 8) && this.scriptTargets.has(spell)) return { target: 'party', area: false };
    for (const t of [raw.tA, raw.tB]) {
      if (T_SELF.has(t)) return { target: 'self', area };
      if (T_PET.has(t)) return { target: 'pet', area };
      if (T_OWNER.has(t)) return { target: 'owner', area };
      if (T_PARTY.has(t)) return { target: 'party', area };
      if (T_FRIEND.has(t)) return { target: 'ally', area };
      if (T_ENEMY.has(t)) return { target: 'enemy', area };
      if (T_AREA.has(t)) return { target: 'enemies', area };
    }
    return { area };
  }

  private effect(def: SpellDef, r: Value[], raw: Raw, rule: EffectRule, opts: ParseOpts, tally: (k: string) => void): void {
    const { id, name } = def;
    const level = { perLevel: raw.perLevel };
    const side = this.target(raw, id);
    const only = this.scriptTargets.get(id);
    if (only && [raw.tA, raw.tB].some((t) => t === 7 || t === 8)) {
      def.scriptTargets = only;
      this.scriptTargeted.set(id, name);
    }
    switch (rule) {
      case 'damage':
      case 'leech': {
        const e: SpellEffectDef = { kind: 'damage', school: def.school, min: raw.min, max: raw.max, ...level };
        // Bloodthirst: CMaNGOS's Spell::EffectSchoolDMG turns its points into a share of the attack power (damage * AP / 100).
        if (def.name === 'Bloodthirst' && def.family === 4 && def.familyFlags === '33554432') {
          e.apCoef = raw.min / 100;
          e.min = 0;
          e.max = 0;
        }
        if (raw.ppc) e.perCombo = raw.ppc;
        if (raw.chain > 1) e.chain = raw.chain;
        if (side.area && !raw.chain) e.aoe = true;
        if (rule === 'leech') e.leech = true;
        const area = this.area(def, raw);
        if (area) e.area = area;
        // Thundercrash: half of the target's life, at least 200, and its threat doubled (SpellEffects.cpp 262-269).
        if (id === THUNDERCRASH && raw.j === 1) {
          e.lifePct = 50;
          e.floor = 200;
          def.effects.push(e, { kind: 'threatPct', pct: 100 });
          return;
        }
        def.effects.push(e);
        return;
      }
      case 'resurrect':
        // Rebirth: the life is the die's (bp + 1), the mana its misc value. A spell read leniently (a creature's, an item's) stays without it.
        if (opts.strict) def.effects.push({ kind: 'resurrect', hp: raw.min, mana: raw.misc });
        return;
      case 'healFull':
        def.effects.push({ kind: 'heal', min: 0, max: 0, perLevel: 0, target: side.target === 'self' ? 'self' : 'ally', full: true });
        return;
      case 'heal':
        def.effects.push({ kind: 'heal', min: raw.min, max: raw.max, ...level, target: side.target === 'self' ? 'self' : side.target === 'party' ? 'party' : 'ally', ...(raw.chain > 1 ? { chain: raw.chain } : {}) });
        return;
      // A flat part and a percent part are one blow, Classic's (weapon + flat) × percent: Ravage, Ambush, Backstab.
      // The blow's area, when its targets are one (Whirlwind, a boss's cleave): the engine stops guessing from the range.
      case 'weapon':
        weaponPart(def, { flat: raw.min, ...(raw.ppc ? { perCombo: raw.ppc } : {}), ...this.areaPart(def, raw) });
        return;
      case 'weaponPct':
        weaponPart(def, { pct: raw.min, ...(raw.ppc ? { perCombo: raw.ppc } : {}), ...this.areaPart(def, raw) });
        return;
      case 'weaponNorm':
        weaponPart(def, { flat: raw.min, normalized: true, ...(raw.ppc ? { perCombo: raw.ppc } : {}), ...this.areaPart(def, raw) });
        return;
      case 'energize': {
        const power: PowerType = raw.misc === 1 ? 'rage' : raw.misc === 3 ? 'energy' : 'mana';
        const u = power === 'rage' ? 10 : 1;
        def.effects.push({ kind: 'energize', power, amount: raw.min / u, perLevel: raw.perLevel / u });
        return;
      }
      case 'combo':
        def.effects.push({ kind: 'combo', n: Math.max(1, raw.min) });
        return;
      case 'taunt':
        def.effects.push({ kind: 'taunt' });
        return;
      case 'threat':
        def.effects.push({ kind: 'threat', amount: raw.min });
        return;
      case 'interrupt':
        def.effects.push(raw.mech ? { kind: 'interrupt', mech: raw.mech } : { kind: 'interrupt' });
        return;
      case 'extraAttacks':
        def.effects.push({ kind: 'extraAttacks', n: Math.max(1, raw.bp) });
        return;
      case 'trigger':
        // Execute's second effect only spends the rest of the rage: the engine does it.
        if (name === 'Execute' && def.family === 4) return;
        if (!raw.trigger) {
          if (opts.strict) fail(id, name, `effect ${raw.effect} triggers nothing`);
          tally(`effect:${raw.effect}`);
          return;
        }
        def.effects.push({ kind: 'trigger', spell: raw.trigger });
        (def.triggers ??= []).push(raw.trigger);
        return;
      case 'summonAdd':
        // A creature's summon that joins its side of the fight: `n` of them (the effect's points: EffectSummonWild / EffectSummonGuardian, `amount = damage > 0 ? damage : 1`).
        if (!SUMMONED_ADDS.has(id)) {
          tally(`effect:${raw.effect}`);
          return;
        }
        if (!raw.misc) {
          if (opts.strict) fail(id, name, `summon effect ${raw.effect} names no creature`);
          tally(`effect:${raw.effect}`);
          return;
        }
        def.effects.push({ kind: 'summon', what: 'add', creature: `npc:${raw.misc}`, n: Math.max(1, raw.min) });
        return;
      case 'powerDrain':
      case 'powerBurn': {
        const e = this.powerOf(def, raw, rule, side);
        if (e) def.effects.push(e);
        else tally(`effect:${raw.effect}`);
        return;
      }
      case 'summon':
      case 'summonPet':
      case 'summonDemon':
        if (!raw.misc) {
          if (opts.strict) fail(id, name, `summon effect ${raw.effect} names no creature`);
          tally(`effect:${raw.effect}`);
          return;
        }
        def.effects.push({ kind: 'summon', what: rule === 'summonPet' ? 'pet' : 'minion', creature: `npc:${raw.misc}` });
        return;
      case 'totem': {
        if (!raw.misc) {
          if (opts.strict) fail(id, name, `totem effect ${raw.effect} names no creature`);
          tally(`effect:${raw.effect}`);
          return;
        }
        const e: Extract<SpellEffectDef, { kind: 'summon' }> = { kind: 'summon', what: 'totem', creature: `npc:${raw.misc}` };
        const t = this.totemSpell(raw.misc);
        if (t) e.totemSpell = t;
        // Stoneclaw's summon carries the damage it shields the shaman with (the dump's points; every other totem's are the 5 health).
        if (def.family === 11 && name === 'Stoneclaw Totem') e.absorb = raw.min;
        def.effects.push(e);
        return;
      }
      case 'dispel':
      case 'dispelMech': {
        // A cleansing totem's effect spell, and the hunter's Tranquilizing Shot (a foe's enrage): the creatures' dispels are nothing the fight plays.
        const shot = (opts.strict && def.name === 'Tranquilizing Shot' && def.family === 9) || def.id === ANTIMAGIC_PULSE;
        // Devour Magic (the Felhunter's, target 25: any unit the pet's AI picks, its victim): a dispel of one magic buff off an enemy, then the core's companion heal on the caster.
        if (opts.strict && isDevourMagic(def)) {
          const heal = DEVOUR_MAGIC_HEAL[id];
          const made = heal ? this.dispelOf(raw, rule, 'enemy') : undefined;
          if (!made || !heal || !this.rows.has(heal)) fail(id, name, 'a Devour Magic the importer has no companion heal for');
          def.effects.push(made!, { kind: 'trigger', spell: heal, when: 'dispelled' });
          (def.triggers ??= []).push(heal);
          return;
        }
        // (A Spellstone's dispel is the totems' own rule: its holder's side, Create Spellstone's item cast on its maker.)
        // (Escape Artist, the gnome's racial: a dispel of root and snare on the caster itself.)
        const made = def.id === ESCAPE_ARTIST ? this.dispelOf(raw, rule, 'self') : isTotemEffect(def) || isSpellstone(def) ? this.dispelOf(raw, rule, totemSide(raw, side.target)) : shot ? this.dispelOf(raw, rule, side.target) : undefined;
        if (made) {
          // Antimagic Pulse's area around Garr (a dispel with a shape reaches the creatures' enemies in it).
          const area = def.id === ANTIMAGIC_PULSE ? this.area(def, raw) : undefined;
          def.effects.push(area && made.kind === 'dispel' ? { ...made, area } : made);
        } else tally(`effect:${raw.effect}`);
        return;
      }
      case 'enchantHeld': {
        const made = isTotemEffect(def) ? this.heldEnchant(raw, totemSide(raw, side.target)) : undefined;
        if (made) def.effects.push(made);
        else tally(`effect:${raw.effect}`);
        return;
      }
      case 'aura':
      case 'areaParty':
      case 'persistent':
      case 'areaPet':
        this.aura(def, r, raw, rule, side, opts, tally);
        return;
      case 'conjure': {
        // The rogue's poisons: a CREATE_ITEM of a weapon poison, played as a weapon enchant whose proc is the enchantment's spell.
        const poison = this.poison?.(raw.item) ?? null;
        if (poison) {
          def.effects.push({ kind: 'weaponEnchant', proc: { spell: poison.spell, chance: poison.chance } });
          (def.triggers ??= []).push(poison.spell);
          this.poisonProcs.add(poison.spell);
          return;
        }
        // A warlock's Firestone or Spellstone: the world item (its use and held spells are in `triggers`).
        const made0 = this.stone?.(raw.item) ?? null;
        if (made0) {
          def.effects.push({ kind: 'conjureItem', item: made0.item });
          (def.triggers ??= []).push(...made0.spells);
          return;
        }
        const stone = this.soulstone?.(raw.item) ?? null;
        if (stone) {
          // A Soulstone: the line is its conjuring, what it plays is the stone's. The aura lasts as the item's spell says; the life
          // and the mana are its Use Soulstone's (a SELF_RESURRECT: the die's points, negated, then its misc value).
          const held = this.rows.get(stone.held);
          const use = this.rows.get(stone.use);
          if (!held || !use) fail(id, name, `its Soulstone spells ${stone.held} and ${stone.use} are not in spell_template`);
          def.durationMs = this.durationOf(this.n(held!, 'DurationIndex')).ms;
          def.category = stone.category;
          def.categoryMs = stone.categoryMs;
          const hp = -(this.n(use!, 'EffectBasePoints1') + this.n(use!, 'EffectBaseDice1'));
          def.effects.push({ kind: 'aura', aura: 'soulstone', target: 'ally', min: hp, max: hp, perLevel: 0, misc: this.n(use!, 'EffectMiscValue1') });
          return;
        }
        const made = this.conjured?.(raw.item) ?? null;
        if (!made) {
          if (opts.strict) fail(id, name, `creates item ${raw.item}, which is neither a food, a drink, a poison, a Soulstone, a Firestone nor a Spellstone`);
          tally(`effect:${raw.effect}`);
          return;
        }
        def.effects.push({ kind: 'conjure', supply: made.supply, n: Math.max(1, raw.bp + Math.max(1, raw.baseDice)), tier: made.tier });
        return;
      }
      case 'script':
      case 'enchant':
        if (this.special(def, r, raw, rule)) return;
        if (opts.strict && rule === 'enchant') fail(id, name, `weapon enchant ${raw.misc} is not one the importer models`);
        tally(`effect:${raw.effect}`);
        return;
      default:
        return;
    }
  }

  /**
   * POWER_DRAIN (8) / POWER_BURN (62): the power is the effect's miscvalue (0 mana, 1 rage, 2 focus, 3 energy; 4, a pet's happiness, is not played), its
   * points as any point effect (rage ÷ 10 as the game holds it), `gain` the effect's EffectMultipleValue: what the caster gains of a drain,
   * what the burn deals as damage per point burned (Spell::EffectPowerDrain / EffectPowerBurn).
   */
  private powerOf(def: SpellDef, raw: Raw, rule: EffectRule, side: { target?: SpellTarget; area: boolean }): SpellEffectDef | undefined {
    const power: PowerType | undefined = ([ 'mana', 'rage', 'focus', 'energy' ] as const)[raw.misc];
    if (!power) return undefined;
    const u = power === 'rage' ? 10 : 1;
    const found = this.area(def, raw);
    return {
      kind: rule === 'powerBurn' ? 'powerBurn' : 'powerDrain',
      power,
      min: raw.min / u,
      max: raw.max / u,
      perLevel: raw.perLevel / u,
      gain: raw.mult,
      target: side.target ?? 'enemy',
      ...(found ? { area: found } : {}),
    };
  }

  /** A dispel of a type (DISPEL, misc 1-4, 9) or of a mechanic (DISPEL_MECHANIC): what the game plays of it, undefined for another. */
  private dispelOf(raw: Raw, rule: EffectRule, target: SpellTarget | undefined): SpellEffectDef | undefined {
    if (rule === 'dispel') {
      const type: DispelType | undefined = DISPEL_TYPE_MISC[raw.misc];
      return type ? { kind: 'dispel', target: target ?? 'ally', n: Math.max(1, raw.min), type } : undefined;
    }
    const mechanic = DISPEL_MECHANIC_MISC[raw.misc];
    return mechanic ? { kind: 'dispel', target: target ?? 'ally', n: 1, mechanic } : undefined;
  }

  /**
   * A totem's weapon enchant on the party (ENCHANT_HELD_ITEM): the client's SpellItemEnchantment names the spell a hit may set
   * off (its type 1, EffectArg) and its chance (EffectPointsMin); that spell is Windfury's (an attack power aura and an extra
   * attack) or Flametongue's (a fire dummy: its points are the percent of the weapon speed). Another enchant is not modeled.
   */
  private heldEnchant(raw: Raw, target: SpellTarget | undefined): SpellEffectDef | undefined {
    const ench = this.enchants.get(String(raw.misc));
    if (!ench || (ench.Effect ?? '').split(',')[0] !== '1') return undefined;
    const row = this.rows.get(Number((ench.EffectArg ?? '').split(',')[0]));
    if (!row) return undefined;
    const chance = Number((ench.EffectPointsMin ?? '').split(',')[0]) || undefined;
    const parts = [1, 2, 3].map((j) => this.raw(row, j));
    const extra = parts.find((x) => x.effect === 19);
    const ap = parts.find((x) => x.effect === 6 && x.aura === 99);
    const reach = this.reachOf(row);
    if (extra && ap) {
      return { kind: 'weaponEnchant', target: target ?? 'party', ap: ap.min, apPerLevel: ap.perLevel, proc: { extraAttacks: Math.max(1, extra.bp), ...(chance ? { chance } : {}) }, ...reach };
    }
    const dummy = parts.find((x) => x.effect === 3);
    if (dummy) {
      return { kind: 'weaponEnchant', target: target ?? 'party', proc: { damagePct: dummy.min, school: SCHOOL_NAMES[this.n(row, 'School')] ?? 'physical', ...(chance ? { chance } : {}) }, ...reach };
    }
    return undefined;
  }

  /** The family and flags of an enchant's companion spell (what the talents' modifiers name: see SpellEffectDef `weaponEnchant.reach`), none when it has no flags. */
  private reachOf(row: Value[]): { reach: { fam: number; mask: string } } | Record<string, never> {
    const mask = bigStr(this.d.spells.get(row, 'SpellFamilyFlags'));
    return mask !== '0' ? { reach: { fam: this.n(row, 'SpellFamilyName'), mask } } : {};
  }

  /** The first spell a totem's creature casts (creature_template_spells.spell1), if it has one. */
  totemSpell(creature: number): number | undefined {
    const row = this.d.creatureSpells.rows.find((x) => this.d.creatureSpells.num(x, 'entry') === creature);
    const s = row ? this.d.creatureSpells.num(row, 'spell1') : 0;
    return s > 0 ? s : undefined;
  }


  private aura(def: SpellDef, r: Value[], raw: Raw, rule: EffectRule, side: { target?: SpellTarget; area: boolean }, opts: ParseOpts, tally: (k: string) => void): void {
    // Prowl: MOD_STEALTH with no form of its own, cast in Cat Form (the rogue's Stealth is a MOD_SHAPESHIFT, form 30).
    if (raw.aura === 16 && (def.stances & 1) !== 0) {
      def.effects.push({ kind: 'shapeshift', form: 'prowl' });
      return;
    }
    // A disarm is a class spell's (Riposte) or a creature's Dropped Weapon (DROPPED_WEAPON); the creatures' others (Disarm, Riptide's) stay unplayed, as they were.
    if (raw.aura === 67 && !opts.strict && !DROPPED_WEAPON.has(def.id)) {
      tally(`aura:${raw.aura}`);
      return;
    }
    // Feign Death: the caster drops every foe's threat (a class spell only: a creature's stays unplayed, as it was).
    if (raw.aura === 66 && opts.strict) {
      def.effects.push({ kind: 'dropThreat' });
      return;
    }
    // Shadowform: the priest's form is no form of the game's (no stance, no picture of its own): the spell is its two auras (shadow damage up, physical
    // damage taken down) and a rule, `blocksSchool`: no holy spell while it stands.
    if (raw.aura === 36 && raw.misc === 28 && opts.strict && def.family === 6) {
      def.blocksSchool = 'holy';
      return;
    }
    const { id, name } = def;
    // A modifier a class spell lays (Divine Favor, Presence of Mind, Arcane Power, Clearcasting, Cold Blood, Amplify Curse…): a `spellMod` aura.
    if ((raw.aura === 107 || raw.aura === 108) && opts.strict && this.spellMod(def, r, raw, side.target ?? 'self')) return;
    const a = AURA_MAP[raw.aura];
    if (raw.aura === 0 || a === undefined) {
      if (opts.strict) fail(id, name, `unmodeled aura ${raw.aura} (effect ${raw.effect})`);
      tally(`aura:${raw.aura}`);
      return;
    }
    // Mana leech, reflect and healing taken are a class spell's: a creature's spell holding one stays as it was (the part dropped, counted).
    // (Magic Reflection, a script-target spell a boss lays on his adds, is the one creature's reflect the fight plays; a rogue's poison's
    // proc, parsed lenient as every proc is, is a class spell's: Wound Poison's healing taken.)
    if (CLASS_ONLY_AURAS.has(raw.aura) && !opts.strict && !this.poisonProcs.has(id) && !((raw.aura === 74 || raw.aura === 28) && this.scriptTargets.has(id))) {
      tally(`aura:${raw.aura}`);
      return;
    }
    if (a.kind === 'skip') {
      // A dummy aura is a special case's (a seal, a judgement); the rest of the skips are listed.
      if (raw.aura === 4 && this.special(def, r, raw, 'aura')) return;
      tally(`aura:${raw.aura}`);
      return;
    }
    if (a.kind === 'shapeshift') {
      const form = SHAPESHIFT_MISC[raw.misc];
      if (!form) {
        if (opts.strict) fail(id, name, `shapeshift into form ${raw.misc} is not one the game plays`);
        tally(`aura:${raw.aura}`);
        return;
      }
      // (A dump without a passive row — a test's mini dump — gives the form no passive: the world's tests check that every form has its.)
      const passives = (FORM_PASSIVES[raw.misc] ?? []).filter((p) => this.rows.has(p));
      def.effects.push({ kind: 'shapeshift', form, ...(passives.length ? { passives: [...passives] } : {}) });
      return;
    }
    // Where it lands: an area aura on the party (effect 35) or the pet (119), a persistent area on the enemies (27).
    let target: SpellTarget | undefined = side.target;
    if (rule === 'areaParty') target = 'party';
    else if (rule === 'areaPet') target = 'pet';
    else if (rule === 'persistent') target = 'enemies';
    // Dropped Weapon lands on the one the triggering Lash hit (DROPPED_WEAPON), not on the one who casts it.
    if (DROPPED_WEAPON.has(def.id)) target = 'enemy';
    const harmful = a.kind === 'rapTaken' || a.kind === 'manaLeech' || a.kind === 'dot' || a.kind === 'stun' || a.kind === 'fear' || a.kind === 'root' || a.kind === 'silence' || a.kind === 'slow' || a.kind === 'periodicTrigger';
    target ??= harmful ? 'enemy' : 'ally';
    let kind: AuraKind = a.kind;
    let min = raw.min;
    let max = raw.max;
    let perLevel = raw.perLevel;
    const e: Extract<SpellEffectDef, { kind: 'aura' }> = { kind: 'aura', aura: kind, target, min, max, perLevel };
    // MOD_DAMAGE_DONE: school mask (physical alone: the melee's); resistances: mask 1 is armor.
    kind = refineKind(raw.aura, raw.misc, kind);
    switch (raw.aura) {
      case 53:
        e.leech = true;
        break;
      case 24: // periodic energize: misc = the power; rage values are ×10
        if (raw.misc === 1) {
          min /= 10;
          max /= 10;
          perLevel /= 10;
        }
        break;
      case 85: // MOD_POWER_REGEN: misc = the power (0 mana: mp5)
        break;
      case 97: // MANA_SHIELD: the damage absorbed per mana point (misc 1: the dump's physical mask, kept)
        e.manaPerPoint = raw.mult || 1;
        break;
      case 64: // PERIODIC_MANA_LEECH: the caster gains what it drains times EffectMultipleValue
        e.manaGain = raw.mult || 1;
        break;
      default:
        break;
    }
    if (raw.amp && (a.kind === 'dot' || a.kind === 'hot' || a.kind === 'manaLeech' || a.kind === 'periodicTrigger' || raw.aura === 24 || raw.aura === 21)) e.periodMs = raw.amp;
    // The school a damaging aura deals (a dot, a proc, a shield).
    if (kind === 'dot' || kind === 'procDamage' || kind === 'damageShield') e.school = def.school;
    if (raw.aura === 125 || raw.aura === 126) e.school = 'physical';
    if (raw.aura === 42 || raw.aura === 43 || raw.aura === 23) {
      if (raw.trigger) {
        e.spell = raw.trigger;
        (def.triggers ??= []).push(raw.trigger);
      }
      const chance = this.n(r, 'ProcChance');
      if (chance && raw.aura !== 23) e.chance = chance;
      const flags = this.n(r, 'ProcFlags');
      if (flags && raw.aura !== 23) e.procFlags = flags;
    }
    // The charges of a Grounding Totem's magnet, and of the melee-hit auras the warrior's talents lay (Enrage, Flurry: a damage or haste aura that goes
    // after its blows; Bloodthirst's heal; Shield Block's block, spent by a blocked blow; Hemorrhage's extra damage, spent by a physical blow it added to): ProcFlags 4 and 16 are a successful melee blow or melee spell.
    if (raw.aura === 96 || raw.aura === 87 || ((raw.aura === 42 || raw.aura === 79 || raw.aura === 138) && def.family === 0 && (this.n(r, 'ProcFlags') & 0x14) !== 0) || (raw.aura === 42 && def.name === 'Bloodthirst') || ((raw.aura === 51 || raw.aura === 14) && this.n(r, 'ProcCharges') > 0 && (def.name === 'Shield Block' || def.name === 'Hemorrhage'))) {
      const charges = this.n(r, 'ProcCharges');
      if (charges > 0) e.charges = charges;
    }
    if (raw.ppc) e.perCombo = raw.ppc;
    if (def.stacks) e.stacks = def.stacks;
    if (raw.aura === 23 && PERIODIC_TICKS[def.id]) e.ticks = [...PERIODIC_TICKS[def.id]];
    e.aura = kind;
    e.min = min;
    e.max = max;
    e.perLevel = perLevel;
    if (a.pct) e.pct = true;
    // The area an aura lands on the enemies in (a fear around the caster, Rain of Fire's persistent aura).
    if (rule === 'persistent' || target === 'enemies') {
      const area = this.area(def, raw, rule === 'persistent');
      if (area) e.area = area;
    }
    // The raw misc value: a school mask, a stat, a power, a skill (-1 « all » included).
    if (raw.misc) e.misc = raw.misc;
    // REFLECT_SPELLS (28) has no school in its misc: all of them.
    if (raw.aura === 28) e.misc = 127;
    // The mechanic a harmful aura carries (stun, fear, root, polymorph…): a mechanic immunity refuses it.
    if (raw.mech && (harmful || target === 'enemy' || target === 'enemies')) e.mech = raw.mech;
    def.effects.push(e);
  }

  /**
   * The special cases: effects whose meaning is in the spell's name or family, not in its numbers. Returns true when it
   * handled the effect (Judgement, the seals, Holy Light and Flash of Light, Life Tap, Execute, the weapon imbues).
   */
  private special(def: SpellDef, r: Value[], raw: Raw, rule: EffectRule | 'aura'): boolean {
    const { name } = def;
    const paladin = def.family === 10;
    if (rule === 'script' && raw.effect === 77) {
      // Judgement unleashes the active seal's judgement spell.
      if (name === 'Judgement' && paladin) {
        def.effects.push({ kind: 'judgement' });
        return true;
      }
      // Create Healthstone (script effect 77, no item of its own): CMaNGOS's EffectScriptEffect picks the stone by the spell id (config `healthstones`).
      if (def.family === 5 && name.startsWith('Create Healthstone')) {
        const itemId = this.healthstones?.[String(def.id)];
        const made = itemId ? this.stone?.(itemId) : null;
        if (!made) return false;
        def.effects.push({ kind: 'conjureItem', item: made.item });
        (def.triggers ??= []).push(...made.spells);
        return true;
      }
      // Holy Light and Flash of Light heal through a script effect with the heal's numbers.
      if ((name === 'Holy Light' || name === 'Flash of Light') && paladin) {
        def.effects.push({ kind: 'heal', min: raw.min, max: raw.max, perLevel: raw.perLevel, target: 'ally' });
        return true;
      }
      // A scripted mana drain: the drain itself on the script spell's area (SCRIPT_DRAINS).
      const drain = SCRIPT_DRAINS[def.id];
      const drainRow = drain ? this.rows.get(drain) : undefined;
      if (drainRow) {
        const inner = this.raw(drainRow, 1);
        const e = inner.effect === 8 ? this.powerOf(def, { ...inner, tA: raw.tA, tB: raw.tB, radius: raw.radius }, 'powerDrain', { target: 'enemies', area: true }) : undefined;
        if (e) {
          def.effects.push(e);
          return true;
        }
      }
      return false;
    }
    if (rule === 'script' && raw.effect === 3) {
      // A racial's dummy (Blood Fury, Berserking: CMaNGOS's EffectDummy casts the spells of RACIAL_DUMMIES on the caster): the spell is their auras, for the first one's duration.
      const buffs = RACIAL_DUMMIES[def.id];
      if (buffs && buffs.every((b) => this.rows.has(b))) {
        buffs.forEach((b, i) => {
          const row = this.rows.get(b)!;
          if (i === 0) def.durationMs = this.durationOf(this.n(row, 'DurationIndex')).ms;
          for (let j = 1; j <= 3; j++) {
            const x = this.raw(row, j);
            const rule = x.effect === 6 ? AURA_MAP[x.aura] : undefined;
            if (!rule || rule.kind === 'skip' || rule.kind === 'shapeshift') continue;
            // (The core's script sets the amounts: Blood Fury's attack power is 4 a level + 2 (EffectDummy of 20572, 242 at 60), Berserking's one percent, the dump's lowest, on all three
            // of its auras; the sim scales it with the life lost, CONFIG.racials.berserking.)
            const ap = x.aura === 99 && def.name === 'Blood Fury';
            const hasteMin = def.name === 'Berserking' ? this.raw(this.rows.get(buffs[0])!, 1).min : undefined;
            const [min, max, perLevel] = ap ? [2, 2, 4] : hasteMin !== undefined ? [hasteMin, hasteMin, 0] : [x.min, x.max, x.perLevel];
            def.effects.push({ kind: 'aura', aura: rule.kind, target: 'self', min, max, perLevel, ...(rule.pct ? { pct: true } : {}), ...(x.misc ? { misc: x.misc } : {}) });
          }
        });
        return def.effects.length > 0;
      }
      // Holy Shock: the dummy casts the damage spell on a foe and the heal on a friend; both are triggered, each for its kind of target.
      const shock = paladin && name === 'Holy Shock' ? HOLY_SHOCK[def.id] : undefined;
      if (shock && this.rows.has(shock[0]) && this.rows.has(shock[1])) {
        def.effects.push({ kind: 'trigger', spell: shock[0], when: 'enemy' }, { kind: 'trigger', spell: shock[1], when: 'ally' });
        (def.triggers ??= []).push(shock[0], shock[1]);
        return true;
      }
      // Cold Snap: a dummy effect the core scripts; it makes the caster's frost spells ready again.
      if (name === 'Cold Snap' && def.family === 3) {
        def.effects.push({ kind: 'resetCooldowns', school: 'frost' });
        return true;
      }
      // Life Tap: life into mana. Execute: its damage is a dummy effect, plus a damage per remaining rage point.
      if (name === 'Life Tap' && def.family === 5) {
        def.effects.push({ kind: 'lifeTap', amount: raw.min, perLevel: raw.perLevel });
        return true;
      }
      // Preparation: the rogue's own cooldowns are over (CMaNGOS's class script: every spell of the rogue family but itself).
      // (The spell itself carries no family in the dump: the rogue's is 8, SPELLFAMILY_ROGUE.)
      if (name === 'Preparation') {
        def.effects.push({ kind: 'resetCooldowns', fam: 8 });
        return true;
      }
      if (name === 'Execute' && def.family === 4) {
        def.effects.push({ kind: 'damage', school: 'physical', min: raw.min, max: raw.max, perLevel: raw.perLevel, ragePerPoint: def.multiplier[0] });
        return true;
      }
      // Last Stand: the dummy casts 12976 (SpellEffects.cpp), +30 % of the maximum life for its duration (SPELL_AURA_MOD_INCREASE_HEALTH, whose amount the core
      // sets to 30 % of the warrior's maximum life) and the same amount of life now; the heal is the talent script's (`warrior.lastStand`).
      if (name === 'Last Stand' && def.id === 12975) {
        const buff = this.rows.get(12976);
        if (!buff) return false;
        def.durationMs = this.durationOf(this.n(buff, 'DurationIndex')).ms;
        def.effects.push({ kind: 'aura', aura: 'hpPct', target: 'self', min: 30, max: 30, perLevel: 0, pct: true });
        return true;
      }
      return false;
    }
    // Sweeping Strikes: a dummy aura whose charges (ProcCharges 5) are the blows that strike one more foe (UnitAuraProcHandler.cpp, 12292 and 18765).
    if (rule === 'aura' && raw.aura === 4 && name === 'Sweeping Strikes' && def.family === 0) {
      const charges = this.n(r, 'ProcCharges');
      if (charges <= 0) return false;
      def.effects.push({ kind: 'aura', aura: 'sweeping', target: 'self', min: 0, max: 0, perLevel: 0, charges });
      return true;
    }
    if (rule === 'aura' && raw.aura === 4 && paladin && name.startsWith('Seal of')) {
      // A seal: a dummy aura whose value names its judgement spell (Judgement of …), or is its melee proc's damage.
      let target = raw.bp + 1;
      if (this.rows.has(target) && this.name(target).startsWith('Judgement of')) {
        // Seal of Command's judgement spell is a dummy too: its points name the damage spell (the core's EffectDummy, SpellIconID 561), which is the judgement.
        const inner = this.raw(this.rows.get(target)!, 1);
        const next = inner.bp + 1;
        if (inner.effect === 3 && this.rows.has(next) && this.name(next).startsWith('Judgement of')) target = next;
        def.judgementSpell = target;
        return true;
      }
      def.seal = { pct: raw.min, perLevel: raw.perLevel };
      def.effects.push({ kind: 'aura', aura: 'procDamage', target: 'self', min: raw.min, max: raw.max, perLevel: raw.perLevel, pct: true, school: def.school });
      return true;
    }
    if (rule === 'aura' && raw.aura === 4 && name === 'Healing Way') {
      // The shaman's Healing Way (talent 29206, an ADD_TARGET_TRIGGER of Healing Wave): a dummy aura on the healed ally, `StackAmount` stacks, that the caster's Healing Wave heals
      // read (the talent's spell_affect row says Healing Wave: family 11, flag 64; the dump's own family 10 on this spell is the core's placeholder).
      def.effects.push({ kind: 'aura', aura: 'healingTakenPct', target: 'ally', min: raw.min, max: raw.max, perLevel: raw.perLevel, pct: true, ...(def.stacks ? { stacks: def.stacks } : {}), mod: { op: 'allEffects', pct: true, fam: 11, mask: '64' } });
      return true;
    }
    if (rule === 'enchant' && raw.effect === 54 && def.family !== 10) {
      const e = this.imbue(def, raw);
      if (!e) return false;
      def.effects.push(e);
      return true;
    }
    // Vampiric Embrace: a dummy aura on the foe whose points are the percent of the caster's shadow damage to it that heals the party (CMaNGOS's
    // UnitAuraProcHandler: the damage × the points / 100, cast as the heal 15290 on the caster's party).
    if (rule === 'aura' && raw.aura === 4 && name === 'Vampiric Embrace' && def.family === 6) {
      def.effects.push({ kind: 'aura', aura: 'vampiric', target: 'enemy', min: raw.min, max: raw.max, perLevel: raw.perLevel, pct: true, school: def.school });
      return true;
    }
    void r;
    return false;
  }

  /** Rockbiter, Windfury and Flametongue Weapon: the companion spells of the same name and rank hold the numbers. */
  private imbue(def: SpellDef, raw: Raw): SpellDef['effects'][number] | undefined {
    const rank = this.d.spells.str(this.rows.get(def.id)!, 'Rank1');
    const pick = (n: string, pred: (row: Value[]) => boolean): Value[] | undefined => {
      for (const [id, row] of this.rows) {
        if (id !== def.id && this.d.spells.str(row, 'SpellName').trim() === n && this.d.spells.str(row, 'Rank1') === rank && this.n(row, 'SpellFamilyName') === 11 && pred(row)) return row;
      }
      return undefined;
    };
    const auraOf = (row: Value[], aura: number) => [1, 2, 3].map((j) => this.raw(row, j)).find((x) => x.effect === 6 && x.aura === aura);
    // The enchantment's own chance (the client's SpellItemEnchantment: Windfury 20 %), when it names one.
    const ench = this.enchants.get(String(raw.misc));
    const chance = ench ? Number((ench.EffectPointsMin ?? '').split(',')[0]) || undefined : undefined;
    if (def.name === 'Rockbiter Weapon') {
      const row = pick('Rockbiter Weapon (Passive)', () => true);
      const ap = row && auraOf(row, 99);
      return ap ? { kind: 'weaponEnchant', ap: ap.min, apPerLevel: ap.perLevel, ...this.reachOf(row) } : undefined;
    }
    if (def.name === 'Windfury Weapon') {
      const row = pick('Windfury Weapon', (x) => this.n(x, 'Effect2') === 19);
      const ap = row && auraOf(row, 99);
      const extra = row && this.raw(row, 2);
      return ap && extra ? { kind: 'weaponEnchant', ap: ap.min, apPerLevel: ap.perLevel, proc: { extraAttacks: Math.max(1, extra.bp), ...(chance ? { chance } : {}) }, ...this.reachOf(row) } : undefined;
    }
    // Frostbrand Weapon: the enchantment's own spell (EffectArg: Frostbrand Attack, a slow and frost damage, parsed strict) is the proc. The rate is the core's (Player::CastItemCombatSpell):
    // GetItemEnchantProcChance(the proc spell's own id) is the spell_proc_item_enchant row, which the dump has for rank 1 (8034: 9 procs per minute) only, so the later ranks read the enchantment's
    // EffectPointsMin (0 here), and then Unit::GetWeaponProcChance, weapon speed in seconds x 1.8 percent (the main hand's rule): `perSec` 1.8. The ranks are written as the core plays them.
    if (def.name === 'Frostbrand Weapon') {
      const spell = ench && (ench.Effect ?? '').split(',')[0] === '1' ? Number((ench.EffectArg ?? '').split(',')[0]) : 0;
      const row = spell ? this.rows.get(spell) : undefined;
      if (!row) return undefined;
      this.parse(spell, { strict: true });
      (def.triggers ??= []).push(spell);
      const ppm = this.enchantPpm?.(spell);
      return { kind: 'weaponEnchant', proc: { spell, ...(ppm ? { ppm } : chance ? { chance } : { perSec: 1.8 }) }, ...this.reachOf(row) };
    }
    if (def.name === 'Flametongue Weapon') {
      const row = pick('Flametongue Weapon Proc', () => true);
      const dummy = row && this.raw(row, 1);
      return dummy && dummy.effect === 3 ? { kind: 'weaponEnchant', proc: { damagePct: dummy.min, school: 'fire', ...(chance ? { chance } : {}) }, ...this.reachOf(row) } : undefined;
    }
    return undefined;
  }
}

/* ---------- the classes' curated lines ---------- */

/** One rank the resolution found, before it is parsed. */
export interface Found {
  id: number;
  level: number;
  price: number;
  /** Where it was found: the trainer, the starting spells, a pin of the config, or only the chain. */
  from: 'trainer' | 'start' | 'pin' | 'chain' | 'pet';
}

/** What the class resolution says for the report. */
export interface ClassReport {
  cls: string;
  lines: Array<{ line: string; ranks: Array<{ id: number; rank: number; level: number; price: number; from: Found['from'] }> }>;
  /** Total price (copper) of the trainable ranks from level 1 to 60. */
  total: number;
}

export interface ClassInput {
  parser: SpellParser;
  /** npc_trainer_template and playercreateinfo_spell. */
  trainer: Cols;
  start: Cols;
  /** Game class id → its lines (the config), → its npc_trainer_template entry, → the dump's class id. */
  lines: Record<string, SpellLineConfig[]>;
  templates: Record<string, number>;
  dumpClass: Record<string, number>;
  /** The active talents' first-rank spells → their talent id (talents.ts): a line holding one is that talent's line (`ClassSpellLine.talent`). */
  talentOf?: ReadonlyMap<number, number>;
}

/**
 * The classes' curated spells. For each class: its trainable spells (every row of its trainer template: a teach spell,
 * Effect1 = 36, whose EffectTriggerSpell1 is the ability, with the row's level and price in copper) and its starting
 * spells (playercreateinfo_spell, any race: price 0, level 1). A configured line is the pool's spells with that English
 * name (plus the config's `pin`ned ids the tables don't list, and the `also` names whose chains go on under another
 * name), extended to every spell of their spell_chain; each rank is parsed STRICT with its icon required.
 */
export function classSpells(input: ClassInput): { classes: Record<string, ClassSpells>; report: ClassReport[] } {
  const { parser } = input;
  const classes: Record<string, ClassSpells> = {};
  const report: ClassReport[] = [];
  for (const [cls, lines] of Object.entries(input.lines)) {
    const template = input.templates[cls];
    const dumpId = input.dumpClass[cls];
    if (template === undefined) throw new Error(`classSpells: no trainerTemplates entry for the class "${cls}"`);
    if (dumpId === undefined) throw new Error(`classSpells: the class "${cls}" is not one of the config's classes`);
    // The pool: what a hero of the class can learn or starts with, by real spell id.
    const pool = new Map<number, Found>();
    const startIds = new Set<number>();
    for (const row of input.start.rows) {
      if (input.start.num(row, 'class') !== dumpId) continue;
      const id = input.start.num(row, 'Spell');
      if (!parser.has(id)) continue;
      startIds.add(id);
      pool.set(id, { id, level: 1, price: 0, from: 'start' });
    }
    for (const row of input.trainer.rows) {
      if (input.trainer.num(row, 'entry') !== template) continue;
      const id = parser.teaches(input.trainer.num(row, 'spell'));
      if (!parser.has(id)) continue;
      pool.set(id, { id, level: input.trainer.num(row, 'reqlevel') || parser.baseLevel(id), price: input.trainer.num(row, 'spellcost'), from: 'trainer' });
    }
    const spells: ClassSpells = { start: [], lines: [] };
    const rep: ClassReport = { cls, lines: [], total: 0 };
    const taken = new Set<number>();
    for (const [en, fr, opts] of lines) {
      const names = new Set([en, ...(opts?.also ?? [])]);
      const hits = new Map<number, Found>();
      for (const f of pool.values()) if (names.has(parser.name(f.id))) hits.set(f.id, f);
      for (const id of opts?.pin ?? []) {
        if (!parser.has(id)) throw new Error(`${cls}: the pinned spell ${id} of the line "${en}" is not in spell_template`);
        if (!hits.has(id)) hits.set(id, pool.get(id) ?? { id, level: opts?.level ?? parser.baseLevel(id), price: 0, from: 'pin' });
      }
      if (!hits.size) throw new Error(`${cls}: the line "${en}" resolves to nothing: no trainable or starting spell of that name (rename it in config.json classSpells, or pin its spell id)`);
      // The chain: every spell of the chains the hits belong to.
      const firsts = new Set<number>();
      for (const id of hits.keys()) {
        const c = parser.chainOf(id);
        if (c) firsts.add(c.first);
      }
      for (const id of parser.chainMembers(firsts)) {
        if (!hits.has(id)) hits.set(id, pool.get(id) ?? { id, level: parser.baseLevel(id), price: 0, from: 'chain' });
      }
      for (const id of opts?.exclude ?? []) hits.delete(id);
      const ranks = [...hits.values()].map((f) => ({ f, def: parser.parse(f.id, { strict: true, icon: true })! }));
      ranks.sort((a, b) => a.def.rank - b.def.rank || a.f.level - b.f.level);
      // A line that goes on under another name (Frost Armor, then Ice Armor) numbers its ranks in the order they are learned.
      if ((opts?.also?.length ?? 0) > 0) {
        ranks.sort((a, b) => a.f.level - b.f.level || a.def.id - b.def.id);
        ranks.forEach((x, i) => (x.def.rank = i + 1));
      }
      for (let i = 1; i < ranks.length; i++) {
        if (ranks[i].def.rank === ranks[i - 1].def.rank) {
          throw new Error(`${cls}: the line "${en}" has two spells of rank ${ranks[i].def.rank}: ${ranks[i - 1].def.id} and ${ranks[i].def.id} (pin the right ones or rename the line)`);
        }
      }
      for (const { f, def } of ranks) {
        def.line = en;
        taken.add(f.id);
        if (startIds.has(f.id)) spells.start.push(f.id);
      }
      const talent = ranks.map(({ f }) => input.talentOf?.get(f.id)).find((t) => t !== undefined);
      // A talent's first rank is learned with the talent, never sold: its price is 0.
      spells.lines.push({ line: en, fr, ranks: ranks.map(({ f, def }) => ({ id: f.id, rank: def.rank, level: f.level, price: input.talentOf?.has(f.id) ? 0 : f.price })), ...(talent !== undefined ? { talent } : {}), ...(opts?.races ? { races: opts.races } : {}) });
      rep.lines.push({ line: en, ranks: ranks.map(({ f, def }) => ({ id: f.id, rank: def.rank, level: f.level, price: f.price, from: f.from })) });
      rep.total += ranks.reduce((n, { f }) => n + f.price, 0);
    }
    spells.start = [...new Set(spells.start)].sort((a, b) => a - b);
    classes[cls] = spells;
    report.push(rep);
  }
  return { classes, report };
}

/** What the pets' resolution says for the report. */
export interface PetReport {
  creature: string;
  lines: ClassReport['lines'];
}

export interface PetInput {
  parser: SpellParser;
  /** `npc:<entry>` → its lines (the config's petSpells), in rotation priority order. */
  lines: Record<string, SpellLineConfig[]>;
  /** The spell ids of the creature's creature_template_spells rows. */
  own: (entry: number) => number[];
}

/**
 * The demons' ability lines. No trainer teaches them: the pool is the dump's LEARN_PET_SPELL teach spells (Effect1 = 57,
 * `petPool`: the real spell by id, level = its BaseLevel, price 0) plus the creature's own spells. A configured line is the
 * pool's spells of that English name (plus `pin`s); the pet spells have no spell_chain, their rank is the Rank1 text. Each
 * rank is parsed STRICT with its icon required.
 */
export function petSpells(input: PetInput): { pets: Record<string, PetSpells>; report: PetReport[] } {
  const { parser } = input;
  const pets: Record<string, PetSpells> = {};
  const report: PetReport[] = [];
  const shared = parser.petPool();
  for (const [creature, lines] of Object.entries(input.lines)) {
    const entry = Number(creature.replace(/^npc:/, ''));
    if (!Number.isInteger(entry)) throw new Error(`petSpells: "${creature}" is not an npc:<entry> key`);
    const pool = new Map(shared);
    for (const id of input.own(entry)) if (parser.has(id) && !pool.has(id)) pool.set(id, { id, level: parser.baseLevel(id), price: 0, from: 'pet' });
    const out: PetSpells = { lines: [] };
    const rep: PetReport = { creature, lines: [] };
    for (const cfg of lines) {
      const r = petLine(parser, pool, creature, cfg);
      out.lines.push(r.line);
      rep.lines.push(r.report);
    }
    pets[creature] = out;
    report.push(rep);
  }
  return { pets, report };
}

/**
 * One configured pet line (`[en, fr, opts]`) resolved in a pool of spells: the pool's spells of that English name (plus `pin`s), every rank
 * parsed STRICT with its icon required, ordered by the Rank1 text; two spells of one rank are an error. `owner` names the pet in the errors.
 * The demons' lines (petSpells) and the hunter pets' (hunter-pets.ts) both resolve here.
 */
export function petLine(parser: SpellParser, pool: ReadonlyMap<number, Found>, owner: string, [en, fr, opts]: SpellLineConfig): { line: ClassSpellLine; report: ClassReport['lines'][number] } {
  const names = new Set([en, ...(opts?.also ?? [])]);
  const hits = new Map<number, Found>();
  for (const f of pool.values()) if (names.has(parser.name(f.id))) hits.set(f.id, f);
  for (const id of opts?.pin ?? []) {
    if (!parser.has(id)) throw new Error(`${owner}: the pinned spell ${id} of the line "${en}" is not in spell_template`);
    if (!hits.has(id)) hits.set(id, pool.get(id) ?? { id, level: parser.baseLevel(id), price: 0, from: 'pin' });
  }
  if (!hits.size) throw new Error(`${owner}: the line "${en}" resolves to nothing: no pet ability of that name (rename it in config.json, or pin its spell id)`);
  // Pet spells have no spell_chain: the call keeps the class resolution's shape and is a no-op here.
  const firsts = new Set<number>();
  for (const id of hits.keys()) {
    const c = parser.chainOf(id);
    if (c) firsts.add(c.first);
  }
  for (const id of parser.chainMembers(firsts)) if (!hits.has(id)) hits.set(id, pool.get(id) ?? { id, level: parser.baseLevel(id), price: 0, from: 'chain' });
  const ranks = [...hits.values()].map((f) => ({ f, def: parser.parse(f.id, { strict: true, icon: true })! }));
  ranks.sort((a, b) => a.def.rank - b.def.rank || a.f.level - b.f.level);
  for (let i = 1; i < ranks.length; i++) {
    if (ranks[i].def.rank === ranks[i - 1].def.rank) {
      throw new Error(`${owner}: the line "${en}" has two spells of rank ${ranks[i].def.rank}: ${ranks[i - 1].def.id} and ${ranks[i].def.id} (pin the right ones or rename the line)`);
    }
  }
  for (const { def } of ranks) def.line = en;
  return {
    line: { line: en, fr, ranks: ranks.map(({ f, def }) => ({ id: f.id, rank: def.rank, level: f.level, price: f.price })) },
    report: { line: en, ranks: ranks.map(({ f, def }) => ({ id: f.id, rank: def.rank, level: f.level, price: f.price, from: f.from })) },
  };
}

/* ---------- what the parsed spells bring along ---------- */

/**
 * The spells the class lines' spells set off, parsed too (one level deep): a seal's judgement spell, the spells their
 * proc / periodic / trigger effects name and a totem's attack. They are lenient (an unmodeled effect is dropped, not an
 * error); a judgement spell is parsed strict, as it is the heart of its seal.
 */
export function expandSpells(parser: SpellParser, from: Iterable<SpellDef>): void {
  for (const d of [...from]) {
    if (d.judgementSpell && parser.has(d.judgementSpell)) parser.parse(d.judgementSpell, { strict: true });
    for (const t of d.triggers ?? []) if (parser.has(t)) parser.parse(t, { strict: false });
    for (const e of d.effects) if (e.kind === 'summon' && e.totemSpell && parser.has(e.totemSpell)) parser.parse(e.totemSpell, { strict: false });
    for (const e of d.effects) if (e.kind === 'weaponEnchant' && e.proc?.spell && parser.has(e.proc.spell)) parser.parse(e.proc.spell, { strict: false });
    // The passive spells of a form (Dire Bear Form (Passive) and the rest): the world's spells too, for the engine to play on its holder.
    for (const e of d.effects) if (e.kind === 'shapeshift') for (const p of e.passives ?? []) if (parser.has(p)) parser.parse(p, { strict: false });
  }
}

/* ---------- the creatures' spells ---------- */

/** A row of a creature_spell_list left out of a creature's casts, and why (the report counts them). */
export interface ListLeft {
  spell: number;
  reason: string;
}

/** What a creature casts: its creature_template_spells (the bar), and the casts of its creature_spell_list. */
export interface CreatureSpells {
  spells: number[] | null;
  casts: CreatureCast[] | null;
  /** The list's rows that did not become a cast. */
  left: ListLeft[];
  /** The spells of the list's rows with Flags & 2 (SPELL_LIST_FLAG_RANGED_ACTION): the creature's main spells in ranged mode. Absent: none. */
  main?: number[];
  /** What the importer could not read in the list's Flags, for the report: a bit it has no rule for, a main row of a list whose ChanceRangedAttack is 0. Absent: none. */
  notes?: string[];
}

/** creature_spell_list.Flags: 1 support action, 2 ranged action (the main spell), 4 category cooldown, 8 non-blocking. Only bit 2 is read. */
const LIST_FLAG_RANGED_ACTION = 2;
const LIST_FLAGS_KNOWN = 1 | 2 | 4 | 8;

/**
 * creature_spell_list's TargetId, through the dump's own table creature_spell_targeting (its Comments say who each id
 * picks; a TargetId the table lacks is an error, and so is one this map lacks). Type 0 are the hard-coded ones, Type 1 pick
 * an enemy (Param2 1: not the current victim; Param3 the picker's flags: 2 player, 64 in melee, 128 not in melee, 512 aura
 * not present…), Type 2 a friend by the life it misses.
 *
 *   0 none, 2 self                           → self (a spell with no target finds its own: an area around the creature)
 *   1 current, 7 current not alone           → victim
 *   3 4 5 6 eligible friend (dispel, buff)   → ally, and 200-207 a friend missing some life
 *   100 random player                        → random;     101 random non tank → other
 *   102 random non tank casting              → other (the fight does not know who casts: any non tank)
 *   103 104 « AOE eligible target exists - not passed to cast »: the cast has no target, it is an area around the caster → self
 *   107 random not in melee, 108 same non tank → ranged (a non tank is never the one in melee)
 *   109 random in melee, 110 same non tank   → melee
 *   120 random non tank aura not present     → other, ifMissing;  121 random aura not present → random, ifMissing
 */
export const LIST_TARGETING: Readonly<Record<number, { target: CreatureCast['target']; ifMissing?: true }>> = {
  0: { target: 'self' }, 1: { target: 'victim' }, 2: { target: 'self' }, 3: { target: 'ally' }, 4: { target: 'ally' }, 5: { target: 'ally' }, 6: { target: 'ally' }, 7: { target: 'victim' },
  100: { target: 'random' }, 101: { target: 'other' }, 102: { target: 'other' }, 103: { target: 'self' }, 104: { target: 'self' },
  107: { target: 'ranged' }, 108: { target: 'ranged' }, 109: { target: 'melee' }, 110: { target: 'melee' },
  120: { target: 'other', ifMissing: true }, 121: { target: 'random', ifMissing: true },
  200: { target: 'ally' }, 201: { target: 'ally' }, 202: { target: 'ally' }, 203: { target: 'ally' }, 204: { target: 'ally' }, 205: { target: 'ally' }, 206: { target: 'ally' }, 207: { target: 'ally' },
};

/** The cast target of a TargetId, checked against creature_spell_targeting. */
export function listTarget(targeting: Cols, id: number): { target: CreatureCast['target']; ifMissing?: true } {
  if (!targeting.rows.some((r) => targeting.num(r, 'Id') === id)) throw new Error(`creature_spell_list: TargetId ${id} is not in creature_spell_targeting`);
  const t = LIST_TARGETING[id];
  if (!t) throw new Error(`creature_spell_list: TargetId ${id} (${targeting.str(targeting.rows.find((r) => targeting.num(r, 'Id') === id)!, 'Comments')}) is a target the importer has no rule for (LIST_TARGETING)`);
  return t;
}

/**
 * The spells of each creature entry: its creature_template_spells (spell1..10, the bar) and the casts of the
 * creature_spell_list its template names, each spell parsed LENIENT. A row becomes a cast: `weight` its Probability,
 * `availability` its Availability when under 100, `target` from creature_spell_targeting. A row with a CombatCondition (not
 * -1: Hakkar's Aspects need to know which priests live) or whose spell models nothing the fight plays is left out and listed in
 * `left`. A creature with neither has nulls. A row with Flags & 2 is the creature's main spell: its spell goes in `main` and the
 * cast gets `chance: [C, max(C - 50, 0)]`, C the list's ChanceRangedAttack (creature_spell_list_entry): the core rolls C in ranged
 * mode and C - 50 in melee mode on each 1.2 s check of the list.
 */
export function creatureSpells(parser: SpellParser, input: { spells: Cols; lists: Cols; targeting: Cols; listOf: (entry: number) => number; listEntries?: Cols }, entries: Iterable<number>): Map<number, CreatureSpells> {
  const own = new Map<number, number[]>();
  for (const r of input.spells.rows) {
    const entry = input.spells.num(r, 'entry');
    const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((k) => input.spells.num(r, `spell${k}`)).filter((x) => x > 0);
    if (ids.length) own.set(entry, [...(own.get(entry) ?? []), ...ids]);
  }
  const lists = new Map<number, Value[][]>();
  for (const r of input.lists.rows) {
    const id = input.lists.num(r, 'Id');
    (lists.get(id) ?? lists.set(id, []).get(id)!).push(r);
  }
  const keep = (id: number): boolean => parser.has(id) && parser.parse(id, { strict: false }) !== null;
  const out = new Map<number, CreatureSpells>();
  for (const entry of entries) {
    const spells = [...new Set(own.get(entry) ?? [])].filter(keep);
    const listId = input.listOf(entry);
    const rows = listId ? (lists.get(listId) ?? []) : [];
    const casts: CreatureCast[] = [];
    const left: ListLeft[] = [];
    const main: number[] = [];
    const notes: string[] = [];
    const entryRow = listId ? input.listEntries?.rows.find((e) => input.listEntries!.num(e, 'Id') === listId) : undefined;
    const rangedChance = entryRow ? input.listEntries!.num(entryRow, 'ChanceRangedAttack') : 0;
    for (const r of [...rows].sort((a, b) => input.lists.num(a, 'Position') - input.lists.num(b, 'Position'))) {
      const spell = input.lists.num(r, 'SpellId');
      if (input.lists.num(r, 'CombatCondition') !== -1) {
        left.push({ spell, reason: 'a combat condition' });
        continue;
      }
      if (!keep(spell)) {
        left.push({ spell, reason: 'a spell that models nothing the fight plays' });
        continue;
      }
      const where = listTarget(input.targeting, input.lists.num(r, 'TargetId'));
      const availability = input.lists.num(r, 'Availability');
      const flags = input.lists.num(r, 'Flags');
      const isMain = (flags & LIST_FLAG_RANGED_ACTION) !== 0;
      if (flags & ~LIST_FLAGS_KNOWN) notes.push(`list ${listId}: Flags ${flags} has a bit the importer has no rule for`);
      if (isMain) {
        main.push(spell);
        if (rangedChance === 0) notes.push(`list ${listId}: spell ${spell} has Flags & 2 but the list's ChanceRangedAttack is 0`);
      }
      casts.push({
        spell,
        initial: [input.lists.num(r, 'InitialMin'), input.lists.num(r, 'InitialMax')],
        repeat: [input.lists.num(r, 'RepeatMin'), input.lists.num(r, 'RepeatMax')],
        weight: input.lists.num(r, 'Probability'),
        ...(availability > 0 && availability < 100 ? { availability } : {}),
        target: where.target,
        ...(where.ifMissing ? { ifMissing: true as const } : {}),
        ...(isMain ? { chance: [rangedChance, Math.max(rangedChance - 50, 0)] as [number, number] } : {}),
      });
    }
    out.set(entry, { spells: spells.length ? spells : null, casts: casts.length ? casts : null, left, ...(main.length ? { main: [...new Set(main)] } : {}), ...(notes.length ? { notes } : {}) });
  }
  return out;
}
