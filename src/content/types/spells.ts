import type { MealKind } from '../../sim/types.ts';
import type { SupplyTier } from './base.ts';
import type { PowerKind } from './classes.ts';
import type { MobRank } from './monsters.ts';
import type { SpellModOp } from './talents.ts';

/* ---------- the spells and the creatures' combat numbers (the importer: spell_template, creature_template…) ---------- */

/** The seven schools, in the dump's numbering (0 physical … 6 arcane). */
export const SCHOOLS = ['physical', 'holy', 'fire', 'nature', 'frost', 'shadow', 'arcane'] as const;
export type School = (typeof SCHOOLS)[number];

/** What a spell costs: the dump's PowerType 0 mana, 1 rage, 2 focus (the hunter's beast), 3 energy. */
export type PowerType = PowerKind;

/**
 * Who a spell or one of its effects lands on: the caster, an enemy, a friend, the party, every enemy around, the caster's pet, the caster's
 * master (a pet's owner: the dump's implicit target 27, Sacrifice's absorb).
 */
export type SpellTarget = 'self' | 'enemy' | 'ally' | 'party' | 'enemies' | 'pet' | 'owner';

/**
 * What an aura does (the importer's AURA_MAP, one entry per 1.12 aura id the game models). `pct` on the effect says its
 * numbers are percentages (damage done +x %), otherwise flat points.
 */
export const AURA_KINDS = [
  'dot', 'hot', 'manaRegen', 'manaRegenPct', 'castRegen', 'hpRegen', 'powerCostPct',
  'stat', 'statPct', 'resist', 'armor', 'armorPct', 'resistPct', 'hp', 'hpPct', 'powMax',
  'spellPower', 'meleePower', 'healing', 'ap', 'rap', 'rapTaken',
  'damageDonePct', 'damageTakenPct', 'damageTakenFlat', 'healingTakenPct', 'absorb', 'damageShield',
  'threatPct', 'threatFlat', 'taunt',
  'procDamage', 'procTrigger', 'periodicTrigger', 'spellMagnet', 'rangedTakenFlat',
  'haste', 'rangedHaste', 'castSpeed', 'speed', 'slow',
  'stun', 'fear', 'root', 'silence', 'disarm',
  // The immunities (the effect's `misc` says which): the schools of a mask (`immuneSchool`: the damage and the harmful auras of them; `immuneDamage`: the damage only),
  // the mechanics (`immuneMechanic`, an id: fear 5, stun 12, polymorph 17…), the auras (`immuneState`, the dump's aura id: fear 7, stun 12, root 26…), the dispel types (`immuneDispel`) and the spell effects (`immuneEffect`; not played).
  'immuneSchool', 'immuneDamage', 'immuneMechanic', 'immuneState', 'immuneDispel', 'immuneEffect',
  'parry', 'dodge', 'block', 'blockValue', 'crit', 'spellCrit', 'hit', 'spellHit', 'skill',
  // A warlock's stone on an ally: they stand again when they fall, with `min` life and `misc` mana (combat/fight.ts onStoneRise).
  'soulstone',
  // A spell modifier that lasts a number of casts (Presence of Mind, Clearcasting, Inner Focus): the effect's `mod` says what it changes (sim/combat/mods.ts).
  'spellMod',
  // A warrior's Sweeping Strikes: his next melee blows also strike another foe for the same damage; the aura's `charges` count the blows (combat/fight.ts sweep).
  'sweeping',
  // The healing a unit does, in percent (Power Infusion: +20 %); and a priest's Vampiric Embrace on a foe: a share of the damage its caster's shadow spells do to it heals the caster's party (combat/fight.ts strike).
  'healDonePct', 'vampiric',
  // The caster's maximum mana in percent (Arcane Mind), the target resistance its spells ignore (Arcane Subtlety, the engine reads it as a penetration),
  // and, on a target, the crit chance of the spells of a school against it (Winter's Chill: `misc` the schools' mask).
  'powMaxPct', 'spellPen', 'critTaken',
  // A periodic mana drain that feeds the caster (Drain Mana: `manaGain` the share of what it drains the caster gets), a school's reflect chance (Fire Ward, Frost Ward: `misc` the schools' mask,
  // `min` the chance in percent: the talents add to it), a flat healing taken change (Amplify Magic +, Dampen Magic -, MOD_HEALING: points of every heal it receives), a pacify (no melee swing, no physical
  // ability: spells go on; Blessing of Protection) and the percent of the BASE armor (the items') a form or a talent adds (MOD_BASE_RESISTANCE_PCT on armor: Moonkin Form's +360 %, Thick Hide's +10 %).
  'manaLeech', 'reflect', 'healingTakenFlat', 'pacify', 'armorBasePct',
  // The spirit a priest with Spirit of Redemption becomes for a while after he falls (combat/fight.ts `fall`); engine-only, shown in the buff row with its timer.
  'spirit',
  // A racial's or a talent's resistance to a mechanic (Hardiness: stun; `misc` the mechanic's id, the points the chance in percent) and its damage bonus against a creature type
  // (Beast Slaying: `misc` the creature-type mask, bit CreatureDef.ctype - 1, the points a percent).
  'mechResist', 'damageVsType',
  // The percent chance to ignore a hit's pushback (MOD_PUSHBACK resist, aura 149: combat/pushback.ts; 100 or more: nothing is delayed).
  'pushbackResist',
] as const;
export type AuraKind = (typeof AURA_KINDS)[number];

/**
 * What a dispel removes: the dump's dispel types (SpellDispelType 1-4, and 9 `enrage`: a creature's Frenzy, which Tranquilizing Shot
 * takes off a foe), and the mechanics a dispel of a mechanic clears (Tremor Totem: charm, fear, sleep).
 */
export const DISPEL_TYPES = ['magic', 'curse', 'disease', 'poison', 'enrage'] as const;
export type DispelType = (typeof DISPEL_TYPES)[number];
export const DISPEL_MECHANICS = ['charm', 'fear', 'sleep', 'root', 'snare'] as const;
export type DispelMechanic = (typeof DISPEL_MECHANICS)[number];

/** One effect of a spell, the dump's Effect1..3 turned into what the fight plays. Numbers are raw: the engine adds the level part. */
/** The forms a shapeshift spell puts its caster in (SpellShapeshiftForm): the druid's, the warrior's stances, the rogue's stealth, and Prowl, a druid's cat in stealth. */
export const SHAPESHIFT_FORMS = ['bear', 'cat', 'travel', 'battle', 'defensive', 'berserker', 'stealth', 'prowl', 'moonkin'] as const;
export type ShapeshiftForm = (typeof SHAPESHIFT_FORMS)[number];

/** What a `spellMod` aura changes (the same as a talent's `mod` effect: `TalentFx`): the op, whether the value (the effect's points) is a percentage, and the spells it matches by family and flag mask (a decimal string). */
export interface SpellModSpec {
  op: SpellModOp;
  pct?: true;
  fam: number;
  mask: string;
}

export type SpellEffectDef = SpellCoefs & SpellEffectBody;

/**
 * The client's per-effect scaling of the damage, heal, dot, hot, absorb and shield effects: `coef` (EffectBonusCoefficient) is
 * the share of spell power added, `apCoef` (BonusCoefficientFromAP) the share of attack power. The engine prefers `coef`,
 * then the spell's `bonus` (spell_bonus_data), then the default formula (cast time / 3.5, duration / 15 for a dot).
 */
export interface SpellCoefs {
  coef?: number;
  apCoef?: number;
}

/**
 * The area an effect strikes: its radius in yards and where it is centred (`caster`, in front of the caster as a `cone`, or on
 * the `target`); `ground`: it stays on the ground and ticks.
 */
export interface SpellArea {
  r: number;
  at: 'caster' | 'cone' | 'target';
  ground?: true;
  /**
   * A cone's angle in degrees, the dump's `spell_cone` (CMaNGOS Spell::GetCone): positive in front of the caster, negative behind it
   * (Tail Sweep, Tail Lash: −82). Absent on a cone the table does not list: in front.
   */
  angle?: number;
}

export type SpellEffectBody =
  /**
   * Direct damage; `chain` the targets of a chain (the dump's number, the first included), `aoe` around the target, `leech` heals the caster by the damage, `ragePerPoint` Execute's damage per unit of the remaining rage (the dump's rage is ×10).
   * `lifePct`: the damage is that percent of the target's current life, at least `floor`, in place of min..max (Thundercrash: CMaNGOS SpellEffects.cpp « percent from health with min »).
   */
  | { kind: 'damage'; school: School; min: number; max: number; perLevel: number; perCombo?: number; chain?: number; aoe?: boolean; leech?: boolean; ragePerPoint?: number; area?: SpellArea; lifePct?: number; floor?: number }
  /** A weapon blow: `pct` of the weapon damage (a percent, 100 = the swing), `flat` points added, `normalized` as if a fixed-speed weapon. */
  | { kind: 'weapon'; pct?: number; flat?: number; normalized?: boolean; perCombo?: number; area?: SpellArea }
  /** A heal; `full` is the caster's whole life (Lay on Hands), `chain` the targets of a chain heal (the first included). */
  | { kind: 'heal'; min: number; max: number; perLevel: number; target: SpellTarget; full?: boolean; chain?: number }
  /** (`ticks`, on a `periodicTrigger`: the points its triggered spell deals at each tick in turn, a script's ramp: Baron Geddon's Inferno 500 … 5,000, CMaNGOS SpellEffects.cpp 18947.) */
  | { kind: 'aura'; aura: AuraKind; target: SpellTarget; min: number; max: number; perLevel: number; perCombo?: number; periodMs?: number; pct?: boolean; misc?: number; school?: School; stacks?: number; mech?: number; spell?: number; chance?: number; procFlags?: number; leech?: boolean; manaPerPoint?: number; manaGain?: number; charges?: number; area?: SpellArea; mod?: SpellModSpec; ticks?: number[] }
  | { kind: 'energize'; power: PowerType; amount: number; perLevel: number }
  | { kind: 'combo'; n: number }
  | { kind: 'taunt' }
  | { kind: 'threat'; amount: number }
  // An interrupt carries its mechanic (EffectMechanic, else the spell's Mechanic): a mechanic immunity refuses that effect (IsImmuneToSpellEffect).
  | { kind: 'interrupt'; mech?: number }
  | { kind: 'extraAttacks'; n: number }
  /**
   * A shapeshift; `passives` the spells the form casts on its holder while it lasts (CMaNGOS Aura::HandleShapeshiftBoosts: Dire Bear Form
   * (Passive) 9635, Cat Form (Passive) 3025, the stances' passives 21156, 7376, 7381…), every one in the world's `spells`.
   */
  | { kind: 'shapeshift'; form: ShapeshiftForm; passives?: number[] }
  /** A mage's conjuring (CREATE_ITEM of a food or a drink): `n` units of the `tier` (no price: it is not sold). */
  | { kind: 'conjure'; supply: MealKind; n: number; tier: SupplyTier }
  /**
   * A warlock's conjuring of a stone (Create Healthstone, Firestone, Spellstone): the world item `item` (`item:<id>`), whose `Item.cast` and `Item.heldProc` hold
   * what it does; its spells are in the creating spell's `triggers`, so the talents that name them (Improved Firestone, Improved Spellstone) meet them.
   */
  | { kind: 'conjureItem'; item: string }
  /**
   * A summon: the creature (`npc:<entry>`), and for a totem the spell its creature casts. `absorb` (Stoneclaw Totem only): the damage
   * the summon's own points shield the caster with while the totem stands.
   */
  /*
   * (`add`: a creature's summon, SUMMON_WILD 41 and SUMMON_GUARDIAN 42 cast by a creature: `n` of `creature` join the caster's side of the
   * fight at the caster's level: Summon Frost Spectres, Summon Theradrim Shardling, Summon Ouro Mound.)
   */
  | { kind: 'summon'; what: 'pet' | 'minion' | 'totem' | 'add'; creature: string; totemSpell?: number; absorb?: number; n?: number }
  /**
   * POWER_DRAIN (8): takes min..max (+ perLevel) of the target's `power` and gives the caster `gain` times what it took (EffectMultipleValue;
   * CMaNGOS Spell::EffectPowerDrain: nothing gained from a target of another power type). POWER_BURN (62): burns it and deals `gain` times
   * what burned as damage of the spell's school (Mana Burn, Disrupting Shout).
   */
  | { kind: 'powerDrain' | 'powerBurn'; power: PowerType; min: number; max: number; perLevel: number; gain: number; target: SpellTarget; area?: SpellArea }
  /** Changes the caster's threat on the target by `pct` percent (ThreatManager::modifyThreatPercent): Hate to Zero −100, Net Guard −50, Thundercrash +100. */
  | { kind: 'threatPct'; pct: number }
  /**
   * A dispel (the shaman's cleansing totems and Tremor): removes `n` harmful effects of a dispel `type` (poison, disease…), or of
   * a `mechanic` (charm, fear, sleep), from `target`.
   */
  | { kind: 'dispel'; target: SpellTarget; n: number; type?: DispelType; mechanic?: DispelMechanic; area?: SpellArea }
  /**
   * Casts another spell; `when` only when the cast's target is a foe (`enemy`) or a friend (`ally`): Holy Shock's dummy casts its damage on the one, its heal on the other;
   * `dispelled`, only once a dispel of the same cast took an effect off (Devour Magic's companion heal on its caster, Spell::EvaluateResultLists).
   */
  | { kind: 'trigger'; spell: number; when?: 'enemy' | 'ally' | 'dispelled' }
  /** The caster's own death (INSTAKILL on itself: the Voidwalker's Sacrifice, after its absorb is on its master). */
  | { kind: 'selfKill' }
  /** Judgement: the engine casts the active seal's `judgementSpell`. */
  | { kind: 'judgement' }
  /** Brings a fallen ally back in the fight (Rebirth, the battle rez), with this life and mana (combat/fight.ts revive). */
  | { kind: 'resurrect'; hp: number; mana: number }
  /** Life Tap: costs `amount` (plus `perLevel` per level over the spell's) life, gives that mana. */
  | { kind: 'lifeTap'; amount: number; perLevel: number }
  /** Dark Pact: drains up to `amount` (plus `perLevel` per level over the spell's) mana from the caster's pet and gives what it took to the caster. */
  | { kind: 'petTap'; amount: number; perLevel: number }
  /**
   * A shaman's weapon imbue (Rockbiter, Windfury, Flametongue), read from the enchantment's companion spells: `ap` the attack
   * power it adds (to every blow for Rockbiter, to the extra attacks for Windfury; `apPerLevel` per level over the spell's),
   * `proc` what a hit may set off: `chance` percent, `extraAttacks`, or `damagePct` fire damage of that percent of the
   * weapon speed, or `spell` a spell of the world it casts on the target (a rogue's poison: the enchantment's proc spell, at `chance`
   * percent; or `ppm` procs per minute of weapon speed (Frostbrand: the chance is weapon speed × ppm / 60, CMaNGOS's GetPPMProcChance), or `perSec` percent per second of the weapon speed (the core's GetWeaponProcChance, 1.8 on the main hand, for an enchant the dump gives neither a chance nor a ppm). A totem's enchant (Windfury, Flametongue) lays the same on `target` (the party's weapons); absent, it is the
   * caster's own weapon. `reach` is the family and flags of the companion spell whose numbers the effect plays (the dump's Rockbiter Weapon (Passive),
   * Windfury Weapon, Flametongue Weapon Proc, a totem's Windfury and Flametongue procs): the talents' modifiers (Elemental Weapons, Improved Weapon
   * Totems) name that spell, not the line that lays the enchant, so a modifier meets the enchant through it (`mods.ts enchantMods`).
   */
  | { kind: 'weaponEnchant'; target?: SpellTarget; ap?: number; apPerLevel?: number; proc?: { chance?: number; ppm?: number; perSec?: number; extraAttacks?: number; damagePct?: number; school?: School; spell?: number }; reach?: { fam: number; mask: string } }
  /** Feign Death: the caster drops every foe's threat (the engine clears it on each foe, and they pick another victim). */
  | { kind: 'dropThreat' }
  /**
   * Cold Snap, Preparation: the caster's own cooldowns are over at once, the spell itself apart: those of the spells of `school` (Cold Snap's frost),
   * of family `fam` (Preparation: its class's, CMaNGOS's RemoveSomeCooldown over the family), or of both when both are given.
   */
  | { kind: 'resetCooldowns'; school?: School; fam?: number };

/** A spell as the fight plays it. Times in ms, costs in the power's own points (rage ÷ 10 already), ranges in yards. */
export interface SpellDef {
  id: number;
  name: string;
  /** Classic's English name when `name` is translated (content/names.ts `enOf`). */
  en?: string;
  /** The rank (1 when the spell has none). */
  rank: number;
  /** The curated line it belongs to (the chain's first spell's name); '' for a creature's spell. */
  line: string;
  /** The level it is learned at (BaseLevel) and the level its numbers scale from (SpellLevel). */
  level: number;
  spellLevel: number;
  /** The most levels above `spellLevel` that add to a numbers' per-level part (0: no cap). */
  maxLevel: number;
  /** The client icon's name (lower case, no extension): required for a class spell. */
  icon?: string;
  /** A race's active racial (Blood Fury, War Stomp…): the importer marks it, the rotation reads its condition from `CONFIG.racials.conditions` by `line`. */
  racial?: true;
  school: School;
  power: PowerType;
  /** The cost is life, not the power (Bloodrage: `costPct` of the caster's life). */
  healthCost?: boolean;
  cost: number;
  costPct: number;
  costPerLevel: number;
  castMs: number;
  channelMs?: number;
  /**
   * The spell never loses time to a hit (CONFIG.combat.pushback): a cast whose InterruptFlags lack SPELL_INTERRUPT_FLAG_PUSH_BACK (0x02), a
   * channel whose ChannelInterruptFlags lack CHANNEL_FLAG_DELAY (0x4000). Negative on purpose: a spell that says nothing is pushed back.
   */
  steady?: true;
  cooldownMs: number;
  category?: number;
  categoryMs?: number;
  gcdMs: number;
  durationMs: number;
  /** A duration of « until cancelled » (the dump's -1). */
  permanent?: boolean;
  /** While its aura is on the caster, spells of this school cannot be cast (Shadowform: no holy spell; combat/spells.ts formAllows). */
  blocksSchool?: School;
  /** On a finisher, the duration each combo point adds. */
  durationPerCombo?: number;
  /** The spell goes through an immunity (SPELL_ATTR_NO_IMMUNITIES: « unaffected by invulnerability »). */
  ignoresImmunity?: true;
  /** Its immunity also takes off the harmful auras the holder is then immune to (SPELL_ATTR_EX_IMMUNITY_PURGES_EFFECT). */
  purgesImmune?: true;
  /** The spell's own Mechanic (spell_template.Mechanic): a mechanic immunity of the target refuses the whole spell, damage included (IsImmuneToSpell); absent: none. */
  mech?: number;
  /** SPELL_ATTR_EX3_NO_AVOIDANCE (AttributesEx3 0x40): the spell's hit is not rolled (SpellHitResult). */
  noAvoid?: true;
  /** SPELL_ATTR_EX3_ALWAYS_HIT (AttributesEx3 0x40000): the spell has no miss chance (CalculateSpellMissChance). */
  alwaysHit?: true;
  /** The aura it lays on the target breaks when the target takes damage (AuraInterruptFlags & 2: Polymorph). */
  breaksOnDamage?: boolean;
  /** The creature types it can target (CreatureType ids 1-13, from TargetCreatureType's mask: Polymorph, beast 1, humanoid 7 and critter 8); absent: any. */
  creatureTypes?: number[];
  /** A transform of the enemy it stuns, into this creature (`npc:<entry>`, the TRANSFORM aura's misc value: Polymorph's sheep); the renderer draws that creature's look. */
  morph?: string;
  /** Usable only after the caster's defence worked (`defended`: it dodged, parried or blocked: Revenge) or the target's did (`dodged`: Overpower); a window the engine plays. */
  reactive?: 'dodged' | 'defended';
  /** Casting it does not end the caster's stealth (AttributesEx & 0x20, NOT_BREAK_STEALTH: Cold Blood, Premeditation, Preparation); class spells only. */
  keepsStealth?: true;
  range: number;
  /** The nearest the target may be, in yards (the hunter's shots and stings: the dead zone of 8; 0 for any other spell). */
  minRange: number;
  /** The missile's speed in yards a second (spell_template.Speed, the client's), absent when the spell has none: it lands at once. The renderer flies a bolt for it. */
  speed?: number;
  /** The dispel type of its aura (spell_template.Dispel 1-4, and 9 `enrage`: a creature's Frenzy); absent when none. */
  dispel?: DispelType;
  /** Forms it works in (a bit per form − 1; 0: any). */
  stances: number;
  /** Wants a shield in the off hand (Shield Slam, Shield Bash, Shield Block: the dump's EquippedItemClass 4, subclass 64): a unit with no shield cannot cast it. */
  needsShield?: true;
  /** Wants a dagger in the main hand (Ambush, Backstab: the dump's EquippedItemClass 2 with the dagger subclass alone, mask 1 << 15): a unit whose main hand is no dagger cannot cast it. */
  needsDagger?: true;
  /** Only cast from stealth (a rogue's openers, a druid's Ravage and Pounce). */
  onlyStealthed?: boolean;
  onNextSwing?: boolean;
  /** Only usable on a target under a share of its life (Execute, Hammer of Wrath: the engine's condition). */
  execute?: boolean;
  comboReq?: boolean;
  reagents?: boolean;
  dmgClass: 'none' | 'magic' | 'melee' | 'ranged';
  family: number;
  familyFlags: string;
  /** The dump's DmgMultiplier of each effect. */
  multiplier: number[];
  /** Spell power / attack power coefficients (spell_bonus_data). */
  bonus?: { direct?: number; dot?: number; ap?: number; apDot?: number };
  /** The spell's own threat (spell_threat). */
  threat?: number;
  /** A seal's judgement spell, and its melee proc: `pct` of the weapon speed's worth, plus `perLevel` per level over `spellLevel`. */
  judgementSpell?: number;
  seal?: { pct: number; perLevel: number };
  /** The spells its proc and periodic auras cast. */
  triggers?: number[];
  /** The creatures (`npc:<entry>`) a script-target spell lands on (spell_script_target; implicit targets 7 and 8): its `party` effects reach only these, caster's side. */
  scriptTargets?: string[];
  /** The most targets an area effect takes (a positive integer); absent: no cap. */
  maxTargets?: number;
  /** Applications that add a stack, up to this many (spell_template.StackAmount, at least 2); absent: a new cast refreshes the one aura. */
  stacks?: number;
  /** One copy per target whoever casts it (SPELL_ATTR_EX_AURA_UNIQUE). */
  unique?: true;
  /** A separate stack per caster (SPELL_ATTR_EX3_DOT_STACKING_RULE: Curse of Agony). */
  perCaster?: true;
  /** spell_template.PreventionType (armor and resistance debuffs that exclude one another: Sunder Armor and Expose Armor, 2); absent when 0. */
  prevention?: number;
  /** The `spellGroups` ids it belongs to. */
  groups?: number[];
  /** Not castable in these forms (StancesNot, a bit per form − 1 like `stances`): Tranquility and Insect Swarm in Moonkin Form. Absent: no form refuses it. */
  stancesNot?: number;
  /** Castable out of any form although it has `stances` (SPELL_ATTR_EX2_ALLOW_WHILE_NOT_SHAPESHIFTED, AttributesEx2 0x80000). */
  unshifted?: true;
  /** Cast out of combat only (SPELL_ATTR_NOT_IN_COMBAT_ONLY_PEACEFUL, Attributes 0x10000000; read on class spells alone): such a rez stays off the bar (sim/uses.ts). */
  peaceful?: true;
  /** The spells the core casts on the caster before the effects play (Spell.cpp AddPrecastSpell): Forbearance 25771 after Blessing of Protection, a spell whose Mechanic is 25 (invulnerability). */
  precast?: number[];
  effects: SpellEffectDef[];
}

/**
 * One spell of a creature's casts (from the dump's `creature_spell_list`, EventAI or a written boss list):
 * `initial` and `repeat` the delay ranges in ms, `weight` its share among the ready spells, `availability` the percent chance it is
 * ready when its time comes (absent: 100), `target` who it is cast on (`other`: a random enemy that is not the caster's current
 * victim), `hp` only while the caster's life percent is within [min, max], `once` cast once a fight, `ifMissing` only when the
 * target lacks the spell's aura.
 */
export interface CreatureCast {
  spell: number;
  initial: [number, number];
  repeat: [number, number];
  weight: number;
  availability?: number;
  /**
   * `hateful`: the living unit with the most life among the top `top` (default 4) on the creature's threat that stand in its melee
   * (Patchwerk's Hateful Strike: boss_patchwerk.cpp HatefulStrikePrimer, SCHEME_HIGHEST_HP).
   */
  target: 'self' | 'victim' | 'ally' | 'random' | 'other' | 'ranged' | 'melee' | 'hateful';
  top?: number;
  /** A group name: of a creature's casts that share it, a fight plays one (Chromaggus's breaths). */
  pick?: string;
  hp?: [number, number];
  once?: true;
  ifMissing?: true;
  /** Only while its victim is out of its melee reach (nobody holds it in melee): Ragnaros's Magma Blast, Ouro's Boulder (their scripts' CanReachWithMeleeAttack). */
  outOfReach?: true;
  /**
   * The stance the cast is played in: EventAI's EFLAG_RANGED_MODE_ONLY (0x100) is `ranged`, EFLAG_MELEE_MODE_ONLY (0x200) `melee`
   * (CMaNGOS CreatureEventAI); a creature_spell_list row with Flags & 2 (SPELL_LIST_FLAG_RANGED_ACTION) is the ranged-mode pair of
   * its `chance`. Absent: any stance. (The importer fills it in from P4; the engine reads it from P2.)
   */
  mode?: 'ranged' | 'melee';
  /** Only while the victim is in melee reach (an EventAI event 9 whose MaxDist is short). */
  near?: true;
  /**
   * The percent chance the list row is picked on each list tick: [in ranged mode, in melee mode]. The dump's
   * creature_spell_list_entry.ChanceRangedAttack C is rolled as it is in ranged mode and as max(C - 50, 0) in melee (CMaNGOS's list AI).
   */
  chance?: [number, number];
  /** CAST_TRIGGERED (0x02) or CAST_FORCE_CAST (0x04) of the EventAI action: cast with no mana cost and no cast time. */
  free?: true;
  /**
   * The percent chance the event does its action each time it fires (EventAI event_chance on a repeating event, 2026-11-07): the core rolls
   * it when the event's conditions hold, and a failed roll resets the repeat timer as a cast would (CreatureEventAI::ProcessEvent). Absent: 100.
   * (On a `once` cast the same roll is the `availability`, made once a fight.)
   */
  fire?: number;
  /** The creature's mana percent must be within [min, max] (EventAI event 3, MANA); a creature with no mana never casts it. */
  mana?: [number, number];
  /** The victim's life percent must be within [min, max] (EventAI event 12, TARGET_HP: an execute). */
  targetHp?: [number, number];
  /** Only while the victim is casting (EventAI event 13, TARGET_CASTING: a creature's own interrupt). */
  whenCasting?: true;
  /**
   * Only while a friend (the creature itself included) misses more than that much life (EventAI event 14, FRIENDLY_HP): `missing` points,
   * or percent of its life with `percent`; an `ally` cast then goes to the friend who misses the most.
   */
  allyHurt?: { missing: number; percent?: true };
}

/** A creature's combat sheet (creature_template), keyed `npc:<entry>`: the numbers the fight plays, raw. */
export interface CreatureDef {
  id: string;
  name: string;
  /** Classic's English name when `name` is translated (content/names.ts `enOf`). */
  en?: string;
  display: number;
  /** Every distinct client model of the creature (CMaNGOS ModelId1..4, non-zero, in order, the first equal to `display`); left out when there is only one. */
  displays?: number[];
  /** The main-hand and off-hand item entries of its equipment template (0 for none); left out when both are 0. */
  equip?: [number, number];
  level: [number, number];
  rank: MobRank;
  /** UnitClass: 1 warrior, 2 paladin, 4 rogue, 8 mage. */
  cls: 'warrior' | 'paladin' | 'rogue' | 'mage';
  hp: [number, number];
  mana: [number, number];
  armor: number;
  /** The melee swing: [MinMeleeDmg, MaxMeleeDmg], MeleeAttackPower, MeleeBaseAttackTime, DamageMultiplier (the engine applies CMaNGOS's formula). */
  dmg: [number, number];
  ap: number;
  speedMs: number;
  dmgK: number;
  /** How fast it runs (creature_template SpeedRun), as a multiple of the player's 7 yd/s: 1.14286 for most, 0.857 for many of the first levels' monsters. */
  run: number;
  school: School;
  resist: Partial<Record<School, number>>;
  /** The creature's timed casts (CreatureCast): all it casts (2026-11-07: no bar of spells any more). Absent for a creature whose AI in the dump casts nothing; an empty array for a boss declared silent. */
  casts?: CreatureCast[] | null;
  /**
   * A creature that fights from a distance (EventAI action 57 ACTION_T_SET_RANGED_MODE, set on 520 world creatures): `main` its
   * main spells (an EventAI cast with flag 0x100 CAST_MAIN_SPELL, or a creature_spell_list row with Flags & 2), every one of them an
   * entry of `casts`; `chase` the distance it keeps (the action's second parameter); `noMelee` the action's type 3 (it never closes);
   * `meleeBelow` the life percent under which it goes back to melee for good (action 57 with 0, 0 on event 2, HP). Needs `casts`.
   */
  ranged?: { main: number[]; chase: number; noMelee?: true; meleeBelow?: number };
  /** The life percent at which it flees once (EventAI action 25 ACTION_T_FLEE on event 2, HP; 794 creatures). */
  flee?: number;
  /** CreatureType (creature_template: 1 beast, 2 dragonkin, 3 demon, 4 elemental, 5 giant, 6 undead, 7 humanoid, 8 critter, 9 mechanical, 10 not specified, 11 totem…); absent: 0. */
  ctype?: number;
  /** MechanicImmuneMask (creature_template): a bit per mechanic id − 1 the creature is immune to (stun, fear, polymorph…); absent: none. */
  mechImmune?: number;
  /** SchoolImmuneMask (creature_template): a bit per school (the order of `SCHOOLS`) the creature is immune to; absent: none. Not played yet. */
  schoolImmune?: number;
  /** creature_immunities Type 0: the spell effects (SpellEffects ids: 114 ATTACK_ME, Ossirian's) it refuses; sorted; absent: none. Only the taunt's (114) is played: any other id is kept and not refused. */
  effectImmune?: number[];
  /** creature_immunities Type 1: the auras (AuraType ids: 11 MOD_TAUNT, 33 slow…) it refuses; sorted; absent: none. Ids past CMaNGOS's TOTAL_AURAS (216) are left out by the importer. */
  auraImmune?: number[];
  /** The mana it starts a fight with, when its EventAI sets it out of combat (action 17 SET_UNIT_FIELD on UNIT_FIELD_POWER1: the Obsidian Eradicator and Nullifier start at 0); absent: full. */
  startMana?: number;
  /**
   * The reputation its death pays (creature_onkill_reputation), for the factions the world keeps and only the positive values:
   * `value` points, up to the standing `cap` (MaxStanding as a rank index, 0 Hated … 7 Exalted: above it the kill pays nothing).
   */
  repOnKill?: Array<{ faction: string; value: number; cap: number }>;
  /** The share of the normal XP its death pays (ExperienceMultiplier; absent when 1; 0 for a creature that gives none: CREATURE_EXTRA_FLAG_NO_XP_AT_KILL). */
  xpK?: number;
  /**
   * A beast a hunter can tame (CMaNGOS `CreatureInfo::isTameable`: CreatureType 1, a Family, CreatureTypeFlags & 1 TAMEABLE), of a family of
   * the world's `hunterPets`: `family` its creature_template.Family; `spells` the hunter pet abilities it knows (the client's CreatureSpellData
   * row its PetSpellDataId names, only the ranks of its family's lines: what Classic's Beast Training learns from it), absent when none.
   */
  tame?: { family: number; spells?: number[] };
}

/** One rank of a class spell line: its spell, its rank, the level a trainer teaches it at and its price in copper. */
export interface ClassSpellRank {
  id: number;
  rank: number;
  level: number;
  price: number;
}

/** A curated line of a class's spells (« Fireball »): its English name, Classic's French one and its ranks, lowest first. */
export interface ClassSpellLine {
  line: string;
  fr: string;
  ranks: ClassSpellRank[];
  /** A talent's line (Mortal Strike): the talent (`TalentDef.id`) that grants its first rank; the trainer teaches the later ranks once it is learned. */
  talent?: number;
  /** A racial spell of Classic (the Dwarf priest's Fear Ward): the races (`RaceDef.id`) that have it; absent, every race of the class. */
  races?: string[];
  /** The `TalentTab.id` the client files the line under (`SkillLineAbility`); absent: « Général ». Filled by a later import. */
  tree?: number;
}

/**
 * A hunter pet family of Classic (the client's CreatureFamily row, its SkillLine's abilities in SkillLineAbility, its « Tamed Pet Passive (DND) »
 * modifiers): what every beast of the family gets once tamed, whatever the creature.
 */
export interface HunterPetFamily {
  /** creature_template.Family (1 Wolf, 2 Cat … 27 Wind Serpent). */
  id: number;
  /** The client's English name (« Wind Serpent »). */
  name: string;
  /** Classic's French name (the importer's config: « Serpent des vents »). */
  fr: string;
  /** CreatureFamily.SkillLine: the family's own skill line (Pet - Wolf, 208). */
  skill: number;
  /**
   * The family's « Tamed Pet Passive (DND) » spell (learned by CMaNGOS `Pet::LearnPetPassives`) and its three percent modifiers: damage done
   * (aura 79), armor (aura 142 on armor) and max health (aura 133), each EffectBasePoints + 1 (the Cat's +10 % damage, −2 % health).
   */
  passive: number;
  dmgPct: number;
  armorPct: number;
  hpPct: number;
  /** CreatureFamily.PetFoodMask: a bit per ItemPetFood id − 1 (1 Meat, 2 Fish, 3 Cheese, 4 Bread, 5 Fungus, 6 Fruit, 7 Raw Meat, 8 Raw Fish). */
  food: number;
  /** CreatureFamily's scale: `min` at level `minLevel` to `max` at `maxLevel` (CMaNGOS Pet::InitStatsForLevel interpolates between). */
  scale: { min: number; minLevel: number; max: number; maxLevel: number };
  /** The family's own active abilities by rank (its skill line's), in the config's order; the general ones are `HunterPets.general`. */
  lines: ClassSpellLine[];
}

/** The hunter pets of Classic (the importer's `hunterPets`): one growth for all, the general abilities, and the families. */
export interface HunterPets {
  /** pet_levelstats of creature 1, the one row every hunter pet grows by (CMaNGOS `Pet::InitStatsForLevel`, HUNTER_PET): index = level − 1. */
  stats: PetLevel[];
  /** The abilities every family learns (skill line 270, Pet - General: Growl, Cower), by rank. */
  general: ClassSpellLine[];
  /** The tameable families by `String(id)`. */
  families: Record<string, HunterPetFamily>;
}

/** A demon's ability lines by rank (the importer's `petSpells`): in rotation priority order. */
export interface PetSpells {
  lines: ClassSpellLine[];
}

/** A class's spells: the ids it starts with (those that belong to its lines) and its lines. */
export interface ClassSpells {
  start: number[];
  lines: ClassSpellLine[];
}

/** A level's base life and mana (player_classlevelstats). */
export interface ClassLevel {
  hp: number;
  mana: number;
}
/** A race's stats at a level (player_levelstats). */
export interface LevelStats {
  str: number;
  agi: number;
  sta: number;
  int: number;
  spi: number;
}
/** A pet's stats at a level (pet_levelstats). */
export interface PetLevel extends LevelStats {
  hp: number;
  mana: number;
  armor: number;
}

/** A group of spells that exclude one another on a target (CMaNGOS spell_group): `unique` one aura per target, `perCaster` one per caster. */
export interface SpellGroupDef {
  id: number;
  rule: 'unique' | 'perCaster';
  name: string;
}
