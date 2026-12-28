import type { AuraKind, Content, CreatureCast, CreatureDef, MobRank, PowerType, ProcEvent, School, ShapeshiftForm, SpellDef, TotemElement } from '../../content/types.ts';
import type { Rng } from '../rng.ts';
import type { ClassId, Role } from '../types.ts';
import type { EncounterState } from './boss-scripts/index.ts';
import type { PassiveEntry, ProcEntry, ScriptEntry, TalentSet, UnitMods } from './mods.ts';

/*
 * The fight engine's shapes. Everything here is plain data: a Unit is mutated by the fight only, a Fight owns the clock,
 * the event heap and the RNG it was given. Stats named crit, spellCrit, hit, spellHit, dodge, parry and block are percent
 * points (5 = 5 %), like the items' and the auras'.
 */

/** A weapon: damage range and swing time in ms. */
/** A weapon poison as the engine reads it: the poison spell applied, the spell a proc casts and its chance (percent). */
export interface PoisonEnchant {
  spell: number;
  proc: SpellDef;
  chance: number;
}

/** A spell an imbue or a held stone casts on a landed main-hand blow: `ppm` procs per minute of weapon speed, `perSec` percent per second of it (the core's GetWeaponProcChance), else `chance` percent. */
export interface ImbueProc {
  spell: SpellDef;
  ppm?: number;
  perSec?: number;
  chance?: number;
}

export interface WeaponStats {
  min: number;
  max: number;
  speedMs: number;
  /** A wand (Shoot): its damage school; the blow and the estimate read it. A wand always has this field, a bow, a gun and a melee weapon never. */
  school?: School;
  wand?: true;
}

export type SchoolPct = Partial<Record<School | 'all', number>>;

export interface UnitStats {
  str: number;
  agi: number;
  sta: number;
  int: number;
  spi: number;
  hpMax: number;
  manaMax: number;
  ap: number;
  rap: number;
  sp: number;
  spBySchool: Partial<Record<School, number>>;
  healing: number;
  mp5: number;
  crit: number;
  spellCrit: number;
  hit: number;
  spellHit: number;
  dodge: number;
  parry: number;
  block: number;
  blockValue: number;
  defense: number;
  weaponSkill: number;
  armor: number;
  /** The part of `armor` the worn items give (an enchant's armor too): what a form's base-armor percent (MOD_BASE_RESISTANCE_PCT) is a percent of, not the agility's armor nor a buff's. */
  itemArmor: number;
  resist: Partial<Record<School, number>>;
  /** Resistance points the unit's spells ignore on their target (Arcane Subtlety): `resistFraction` takes them off the target's resistance. */
  spellPen: number;
  /** The percent chance to ignore a hit's pushback (the `pushbackResist` auras, combat/pushback.ts); the spell's talent modifiers add to it. */
  pushbackResist: number;
  mainHand: WeaponStats | null;
  offHand: WeaponStats | null;
  ranged: WeaponStats | null;
  /** Melee speed bonus (0.2 = swings 20 % faster). */
  haste: number;
  rangedHaste: number;
  /** Cast time bonus. */
  castSpeed: number;
  /** Cast time factor of the slows (Mind-numbing Poison): each negative cast speed multiplies it by 1 + |n|/100, as the core does. */
  castSlow: number;
  /** Percent damage done / taken by school (and `all`). */
  damageDone: SchoolPct;
  damageTaken: SchoolPct;
  /** Points off each blow taken by school, before the percents and the armor (Stoneskin Totem: −4 a melee blow at rank 1). */
  damageTakenFlat: Partial<Record<School, number>>;
  /** Points off each ranged blow taken (a negative sum: Windwall Totem), off the ranged attacks and shots only, before the percents and the armor. */
  rangedTakenFlat: number;
  /** Percent more healing done (heals and hots). */
  healDone: number;
  /** Points added to every heal the unit receives (Amplify Magic +, Dampen Magic -: MOD_HEALING), times the heal's coefficient (Unit.cpp SpellHealingBonusTaken). Absent: none. */
  healTakenFlat?: number;
  /** Points added to every spell's damage the unit takes, by school (the same pair's MOD_DAMAGE_TAKEN), times the spell's coefficient (Unit.cpp SpellDamageBonusTaken). Absent: none. */
  spellTakenFlat?: Partial<Record<School, number>>;
  threatMult: number;
  /** The threat multipliers of single schools, on top of `threatMult` (a talent whose aura names some schools: Arcane Subtlety, Frost Channeling, Burning Soul, Silent Resolve); absent when none. */
  threatBySchool?: Partial<Record<School, number>>;
  /** Spirit regen multiplier of the five-second-free mana regen (Evocation), and whether casting stops it. */
  regenMult: number;
  castRegen: number;
  /** Percent more off-hand damage, over the off hand's own penalty (Dual Wield Specialization, the warrior's and the rogue's). */
  offHandPct: number;
  /** The energy regen's factor while an aura speeds it (Adrenaline Rush: 2); absent, 1. */
  energyMult?: number;
  /** Points off the crit chance of the melee blows aimed at this unit, and of its ranged ones (a talent's: the rogue's Sleight of Hand). */
  critAvoid?: number;
  rangedCritAvoid?: number;
  /** Points of extra miss on the ranged blows aimed at this unit, and on the spells (a talent's: the rogue's Heightened Senses). */
  rangedAvoid?: number;
  spellAvoid?: number;
  /** The chance in percent to resist a harmful aura of a mechanic (the mechanic's id: Hardiness, stun 12). Absent: none. */
  mechResist?: Partial<Record<number, number>>;
  /** The percent more damage dealt to a creature whose type bit (1 << (ctype - 1)) is in the mask (Beast Slaying). Absent: none. */
  damageVs?: Array<{ mask: number; pct: number }>;
}

/** Aura of the spell `id` on `target`, cast by `by`. Amounts are per tick for periodic ones, the pool left for an absorb. */
export interface Aura {
  id: number;
  kind: AuraKind;
  /** Stacking key: the spell's line (or id), the effect, and the caster for dots and hots. */
  key: string;
  by: string;
  target: string;
  until: number;
  period?: number;
  nextTick?: number;
  amount: number;
  school: School;
  stacks: number;
  misc?: number;
  /** The amount is a percent. */
  pct?: boolean;
  /** The spell it comes from (for the ticks' trigger, a seal's judgement…). */
  spell: SpellDef;
  /** The effect's index in the spell. */
  effect: number;
  /** How many ticks of a periodic trigger have fired (its effect's `ticks` ramp reads it). */
  fired?: number;
  /** The caster's coefficient snapshot for a dot or a hot (Classic snapshots at the cast). */
  crit?: boolean;
  /** Uses left before the aura is spent (Grounding Totem's magnet: one spell). */
  charges?: number;
  /** When an immunity aura landed (set for the `immune*` kinds only): the others in the fight notice it `reactMs` later (rotation.ts `noticed`). */
  since?: number;
}

export type ConditionKind =
  | 'always' | 'refresh' | 'buff' | 'heal' | 'execute' | 'finisher' | 'powerRich' | 'form' | 'taunt'
  | 'aoe' | 'strike' | 'chain' | 'defensive' | 'shield' | 'lifeTap' | 'evocation' | 'interrupt' | 'energize' | 'rez' | 'stone' | 'shed' | 'behind' | 'drain' | 'reactive' | 'manaGift' | 'cc' | 'fear' | 'petTap' | 'reset' | 'charged' | 'enrage'
  // The talent-data lines: a spell on a foe that has mana (Drain Mana, Mana Burn), a ward against the school a foe deals (Fire Ward, Frost Ward), Amplify and Dampen Magic, a Blessing of Protection, a Berserker Rage against a fear.
  | 'manaFoe' | 'ward' | 'magicBuff' | 'protect' | 'breakFree'
  // An active racial's: Blood Fury and Berserking, cast on cooldown against an elite (rotation.ts `pick`), never on a zone pack.
  | 'burst'
  // The demons' lines: the Voidwalker's Sacrifice (when its master is hurt and a monster is on them), the Felhunter's Devour Magic (a magic buff on its victim).
  | 'sacrifice' | 'devour';

/** A rotation entry: a line of the class at the highest known rank, with its built-in condition. */
export interface Resolved {
  line: string;
  spell: SpellDef;
  cond: ConditionKind;
  /** A direct heal's known ranks, lowest first, the top one `spell`'s (rotation.ts `healRank` casts the lowest that covers what is missing). */
  ranks?: readonly SpellDef[];
  /** Whom a buff of this entry is laid on, when not everyone (a raid's blessings and Fear Ward: sim/raid-roles.ts); absent: any ally. */
  only?: (u: Unit) => boolean;
}

export interface MeterSpell {
  n: number;
  amount: number;
  crits: number;
}

export interface Meter {
  dealt: number;
  healed: number;
  overheal: number;
  taken: number;
  absorbed: number;
  activeMs: number;
  bySpell: Map<number, MeterSpell>;
}

export type RecordKind =
  | 'cast' | 'hit' | 'crit' | 'miss' | 'dodge' | 'parry' | 'block' | 'glance' | 'crush' | 'resist' | 'periodic'
  /** A foe's blow, spell or aura that an immunity of `to` nullified (combat/immunity.ts); `spell` 0 is a white blow. */
  | 'immune'
  /** A spell turned back on its caster by the target's reflect (Fire Ward, Frost Ward): `by` the caster, `to` the one that reflected it, `spell` the spell. */
  | 'reflect'
  /** A charged immunity spent (Fear Ward's last charge): `by` the ward's caster, `to` its holder, `spell` the ward (fight.ts spendWard). */
  | 'ward'
  | 'heal' | 'absorb' | 'gain' | 'fade' | 'energize' | 'kill' | 'fall' | 'interrupt' | 'rez' | 'stone'
  /** A priest's Spirit of Redemption begins: `by` = `to` the priest, `spell` the talent's, `amount` its length in ms (fight.ts `fall`). */
  | 'spirit'
  /** A spirit's time is up: he dies (the fall's log line, a second time). */
  | 'spiritEnd'
  /** A person moved out of a creature's area spell: `by` the caster, `to` the unit, `spell` the spell (area.ts). */
  | 'avoid'
  /** A creature ran from the fight at its flee threshold (P3): `by` = `to` = the creature (fight.ts startFlee). */
  | 'flee'
  /** A unit breaking off slowed or rooted a foe: `by` the runner, `to` the foe, `spell` the spell. Kept whether the log is on or off (the zone says it). */
  | 'retreat'
  /** A unit that ran is out of the fight alive: `by` = `to` = the unit. Kept like 'retreat'. */
  | 'leave'
  /** A fleer came back from off screen with reinforcements: `by` = `to` = the fleer, `amount` the number of units (fight.ts onFleeEnd). */
  | 'reinforce';

export interface CombatRecord {
  t: number;
  kind: RecordKind;
  by: string;
  to: string;
  /** The spell's id; 0 = auto-attack. */
  spell: number;
  amount?: number;
  /** Overheal; a killing blow's overkill. */
  over?: number;
  school: School;
  /** A partial resist's share (0.25, 0.5, 0.75). */
  partial?: number;
}

export type Form = 'none' | ShapeshiftForm;

/** One cast of a creature's timed list (CreatureCast) as this fight plays it: ready when its timer has fired, until it is cast. */
export interface CastEntry {
  spell: SpellDef;
  cast: CreatureCast;
  ready: boolean;
  /** A `once` cast that has been made: no timer again. */
  spent: boolean;
}

/** One timed spell of the AI that is not a creature's cast: a totem's attack, on its own pulse. */
export interface AiEntry {
  spell: SpellDef;
  initial: [number, number];
  repeat: [number, number];
  target: 'victim';
}

export interface CreatureAi {
  list: AiEntry[] | null;
  /**
   * The creature's timed casts (its sheet's `casts`, an array, maybe empty: ai.ts setupAi). When present it is all the creature casts:
   * `list` is not played. A timer makes an entry ready, the creature casts a ready one when it can (fight.ts aiAct).
   */
  casts?: CastEntry[];
  /** When the creature last made a list cast (the gcd between two), and the earliest request to act pending (fight.ts askAt). */
  lastCast?: number;
  askAt?: number;
}

/** One totem a shaman drops: its element, the summon spell (its cost, its duration, the creature) and the spell the creature casts (the effect's `totemSpell`). */
export interface TotemDrop {
  element: TotemElement;
  spell: SpellDef;
  totemSpell: SpellDef | null;
  /** The spell the passive triggers every period (Magma's pulse, Windfury's enchant…), for the estimate; absent when it triggers none. */
  trigger?: SpellDef | null;
  /** A reserve totem (Mana Tide, `TotemsDef.reserve`): not planted at the pull but over its element's usual totem when the owner's mana runs low, the usual one back when it ends. */
  reserve?: true;
}

/** What a creature's spells come to in one stance (ranged or melee), per second of that stance, at the cadence its lists and its casts allow. */
export interface SpellPhase {
  /** Damage per second of the spells (spellK and the estimate's cut in), if its mana lasts. */
  dps: number;
  /** The share of the time they hold the victim stunned. */
  stun: number;
  /** The share of the time the creature holds itself immune to every school (a Divine Shield it casts on itself): the party's blows wait for it to end. */
  immune: number;
  /** Mana per second the casts pay (0: free, costless or not a mana spell). */
  manaRate: number;
  /** Mana per second it gets back at that cadence (the five-second rule: none for a creature that casts every 5 s or less). */
  regen: number;
  /** The share of the time spent casting: its white blows wait (fight.ts blocked). */
  castShare: number;
  /** The cast time (s) of the spells, weighted by the damage each deals: a cast lands this long after it starts, so a fight's last cast never lands (0: all instant). */
  lead: number;
  /**
   * The share of the time a spell it casts on its victim holds the victim's blows back (a Polymorph: a stun that carries a `morph`, or a cut of the damage done
   * weighted by the cut; a hold that breaks on damage runs to the creature's next damaging cast): the held unit deals no damage and lays no threat for it.
   */
  hold: number;
  /**
   * The part of `dps` that is not aimed at the victim, by the cast's target kind (`random`, `other`, `ranged`, `melee`): who it hits is
   * the fight's draw among the party, so the estimate gives the hero a share of it when something else holds the monster (estimate.ts fightCost).
   */
  off: OffTarget;
}

/** Damage per second of a creature's spells by the target kind that does not follow the victim. */
export interface OffTarget {
  random: number;
  other: number;
  ranged: number;
  melee: number;
}

/** A creature's spells for the estimate: its two stances, its mana pool, whether it stands back, its flee life percent. */
export interface SpellModel {
  ranged: SpellPhase;
  melee: SpellPhase;
  pool: number;
  standOff: boolean;
  flee?: number;
}

export interface Unit {
  id: string;
  name: string;
  side: 'party' | 'foe';
  /** Whether it holds a shield in the off hand; absent: not known (a unit made by hand), which never blocks a shield spell. */
  shield?: boolean;
  /** Whether its main hand is a dagger (Ambush and Backstab want one); absent: not known (a unit made by hand), which never blocks a dagger spell. */
  dagger?: boolean;
  /** The line of the last finisher it played this fight (rotation.ts): a long self-buff of a finisher takes turns with the others. */
  lastFinisher?: string;
  /** A `totem` is a shaman's, planted at the pull (fight.ts plantTotems): never in `party` or `foes`, so nothing targets or counts it. */
  kind: 'hero' | 'mate' | 'pet' | 'mob' | 'totem';
  cls?: ClassId;
  role?: Role;
  /** How well the person plays, 0..100 (sim/mastery.ts); undefined for creatures, pets and totems. */
  mastery?: number;
  /**
   * What a person adds to their chance to move out of a creature's area spell (combat/area.ts), set when the party is built
   * (combat-party.ts applySkill, applyCallers): points (a careful player +15, the callers of the group), a factor (a tunnel vision 0.5),
   * and a factor on the instant areas alone (a laggy one 0.5). Absent: none.
   */
  avoidPts?: number;
  avoidK?: number;
  instantAvoidK?: number;
  /** « Out of this cast »: the periodic casts (a channelled Inferno's pulses) this unit has moved out of, by `<caster>|<spell>`, until when. */
  out?: Map<string, number>;
  /** Diminishing returns (diminishing.ts), by category: landings so far, when the last one ends, and the landing last counted (its key and duration). Fight-scoped, never saved. */
  dr?: Partial<Record<'polymorph', { n: number; endAt: number; land?: string; ms?: number }>>;
  level: number;
  /** Stats without auras. */
  base: UnitStats;
  /** Stats with auras: recomputed when dirty. */
  stats: UnitStats;
  hp: number;
  /** The fight's power: the form's for a druid, else the class's. */
  power: PowerType;
  /** Rage or energy (a mana unit does not use it). */
  pow: number;
  powMax: number;
  mana: number;
  manaMax: number;
  /** The class's base mana at its level: what a spell's `costPct` is a share of. */
  baseMana: number;
  combo: number;
  /** The id of the foe the combo points are on (Classic keeps them on the target); null with none. */
  comboOn: string | null;
  /**
   * The windows a blow's outcome opens (CONFIG.combat.conditions.reactiveMs, from when it happened): `dodged`, a foe dodged one of this unit's
   * attacks (Overpower, aimed at that foe: `on`), `defended`, this unit dodged, parried or blocked one (Revenge). `from` is when the person
   * has noticed it (reactMs: their mastery); a cast of a reactive spell closes its window. No random number.
   */
  reactive?: { dodged?: { on: string; from: number; until: number }; defended?: { from: number; until: number } };
  form: Form;
  auras: Aura[];
  cds: Map<number, number>;
  catCds: Map<number, number>;
  gcdUntil: number;
  /** `back`: the beast form a druid left to cast a Rebirth, taken again when the cast ends or is lost. `full`: the cast's full time (after haste), or the channel's duration. */
  casting: { spell: SpellDef; target: string; until: number; channel?: boolean; start: number; full: number; ticksLeft?: number; back?: Form; pushbacks?: number } | null;
  swingAt: number;
  offSwingAt: number;
  rangedAt: number;
  queuedSwing: SpellDef | null;
  lastSpendAt: number;
  /** For foes: threat by party unit id. */
  threat: Map<string, number>;
  /** For an enemy player (a foe-side `mate`): the damage each party unit has dealt it, by unit id, a plain tally (threat.ts playerTarget). */
  dmgFrom?: Map<string, number>;
  /** In a versus fight, the unit both sides' players go for first (before the healer rule); set by a battleground's rules (a flag carrier), never elsewhere. */
  prey?: boolean;
  target: string | null;
  /** A creature with `ranged` (range.ts): the mode it fights in now (`undefined`: melee, the plain monster's) and since when. */
  mode?: 'ranged' | 'melee';
  modeSince?: number;
  /** The ranged mode's state: out of mana for its main spell (`oom`), kept in melee for good (`off`, P3), when the victim it is walking to will be reached (`reachAt`; null: none). */
  ranged?: { oom: boolean; off: boolean; reachAt: number | null };
  /** Schools an interrupt has locked, until when (lock.ts): the school of the cast it cut. A person's lock already holds their reaction time. */
  lockedUntil?: Partial<Record<School, number>>;
  /** Until when a silence keeps every spell but the physical school's from being cast (lock.ts), a person's reaction time included. */
  silencedUntil?: number;
  /** Flee: until when the creature runs (fleeMs after it starts), and whether it has run this fight (once). */
  fleeUntil?: number;
  /** When the current run started (a fear's or the life threshold's), read by the party's chase. */
  fleeFrom?: number;
  fled?: boolean;
  /** Flee: off screen (the escape window ran out, the reinforcement roll is made), and what it rolled (0 to 2). */
  escaped?: boolean;
  reinforce?: number;
  /** A raid's tank (Fight.shareTanks): the foe they hold (null: none of their own; rotation.ts foeOf); undefined for all others, who fight the focus. */
  holds?: string | null;
  /**
   * A warrior or druid in a damage seat of a raid or a ten-player group: what they play as an off-tank (the tank seat's bar, its stance or form),
   * taken up when a monster is loose on someone who is no tank and no tank holds it, and given back when none is (Fight.offTankStep). `was`:
   * what they played before the switch, null while they deal damage.
   */
  offTank?: { rotation: Resolved[]; form: Form; passives?: readonly SpellDef[]; posture?: SpellDef; was: { rotation: Resolved[]; form: Form; posture?: SpellDef; role: Unit['role'] } | null };
  /**
   * A boss kept out of the fight for the first `awayMs` of it (BossDef.awayMs: Kel'Thuzad's first phase, Gothik on his balcony): while `away` it is
   * immune to everything and acts on nobody (a stun that ends at `awayUntil`), the party fights what else stands and waits.
   */
  awayMs?: number;
  away?: boolean;
  awayUntil?: number;
  /** A raid's group of five this person stands in (combat/group.ts), set when the raid's fight is built; absent outside a raid. */
  group?: number;
  /** The passive spells of the forms the unit has shifted into (a shapeshift spell's `passives`), kept by form so a form it comes back to (a rebirth, a prowl ended) has them again. */
  formPassives?: Partial<Record<Form, readonly SpellDef[]>>;
  /** The auras of the passive spells of the form the unit is in: laid when it shifts, taken off when it leaves (stats.ts applyForm); `recompute` reads them as it reads `auras`, they are never shown nor ticked. */
  formAuras?: Aura[];
  /** The fight's clock when `target` last changed (a foe's): range.ts reads how long it has been after its victim. */
  targetSince: number;
  /** The fight's clock when the unit joined it (a foe's: threat.ts mindHold times a damage dealer's opening wait from it). */
  enteredAt?: number;
  rotation: Resolved[];
  /** The spells that help this person break off a fight (retreat.ts `retreatKit`), set only for a zone fight's party (combat-party.ts `buildParty` with `retreat`). */
  kit?: Resolved[];
  /** A party unit running away: the fight's clock when its run ends. */
  runUntil?: number;
  /** What a runner has done of its retreat kit (`Fight.retreat`): the roots and slows cast, whether one landed, whether the escape went. */
  breakingOff?: { tried: Set<number>; slowed: boolean; escaped: boolean };
  /** A threat drop (Feign Death) landed on this run: no foe's melee blow reaches the runner. */
  slipped?: boolean;
  /** Out of the fight alive: it ran away. */
  left?: boolean;
  /** What it plays first while in stealth, then `rotation`: the bar arranged in stealth (sim/trainer.ts heroStealthRotation). */
  stealthRotation?: Resolved[] | null;
  ai?: CreatureAi;
  meter: Meter;
  alive: boolean;
  /** AFK / disconnected: acts never. On a foe: a monster not fighting yet, while the opener is in the air (Fight.pulledAt). */
  idle: boolean;
  /** Waiting its turn (an encounter script's spare tank: the Four Horsemen's rotation): acts never, takes nobody's blow, looks again twice a second. */
  rests?: boolean;
  /** Fallen with a Soulstone: they stand by themselves in a moment (fight.ts onStoneRise). */
  rising?: boolean;
  /** Fallen with Spirit of Redemption: the fight clock (ms) the spirit ends at. He is still down (`alive` false) but heals his party until then (fight.ts `acts`). */
  spirit?: number;
  stunnedUntil: number;
  /** A blow has reached it this fight (any damage that got through): Polymorph is for a fresh foe (rotation.ts `cc`). */
  struck?: boolean;
  owner?: string;
  creature?: CreatureDef;
  /** How far from the monster its opener was cast, in yards (Fight.openPull; range.ts walkInMs): absent, the range of its class's weapon. */
  standYd?: number;
  /** A creature's spells as the estimate sees them: damage per second on its victim and the share of the time they hold it stunned. */
  spellEst?: { dps: number; stun: number; immune: number };
  /** The same spells by phase, with the mana that pays them, for the estimate over a fight's length (stats.ts spellEstimate, estimate.ts foeDamage). */
  spellModel?: SpellModel;
  rank?: MobRank;
  /** A dungeon's or a raid's boss (sim/run.ts `pullFoes`), not its adds nor a pack's elite: a racial's burst fires on it alone (CONFIG.racials). */
  boss?: boolean;
  /** Multiplier on a creature's melee swing (DamageMultiplier). */
  swingK: number;
  /** A melee chain is on (a hunter with a ranged weapon has none). */
  autoMelee: boolean;
  dirty: boolean;
  /** The earliest wake event pending (for the rotation to look again). */
  wakeAt: number;
  /** The holders of the immunity auras that made this unit hold or turn a spell of its bar last time (rotation.ts `refusal`): their end wakes it. Absent: none. */
  immuneHold?: Set<string>;
  /** Per target id: until when a Weakened Soul-like lock holds. */
  locks: Map<string, number>;
  /** A totem's element (the render orders the spots by it). */
  totemElement?: TotemElement;
  /** The totems this unit plants at the pull, in order (sim/totems.ts): the summon spell at the rank known, by element. */
  totemDrops?: TotemDrop[];
  /** What a totem casts (the summon effect's `totemSpell`): an Attack to throw at the focus foe, or area auras put on at the plant. */
  totemSpell?: SpellDef;
  /** The summon spell a totem came from: the re-drop pays and waits for it (its cooldown). */
  totemSummon?: SpellDef;
  /** A totem foes may go after (Stoneclaw Totem's taunt): the one exception to « untouchable ». It has its own life, and dies like a unit of the party. */
  bait?: boolean;
  /** The class's posture in effect (an aura, an aspect, an armor, an imbue, a stance, a form: sim/posture.ts): resolved before the pull when it is a buff. */
  posture?: SpellDef;
  /** A weapon imbue (Rockbiter, Windfury, Flametongue), or a totem's enchant (`by`: the totem's id) that replaces it while the totem stands. */
  enchant?: { ap: number; extraAttacks: number; chance: number; damagePct: number; school: School; spell: number; by?: string; proc?: ImbueProc } | null;
  /** The proc a Firestone held in the off hand gives the main-hand weapon (Item.heldProc: Firestone Attack on the weapon's blows); absent: none. */
  held?: ImbueProc | null;
  /** The poison on each hand's weapon (the rogue's: sim/poisons.ts): a landed blow of that hand casts the proc spell on the target at `chance` percent. A separate field from `enchant`: a totem's never takes it off. */
  poisons?: { main?: PoisonEnchant; off?: PoisonEnchant };
  /** The unit's own imbue while a totem's enchant holds the slot: it comes back when the totem ends. */
  imbue?: Unit['enchant'];
  /** The unit heals (its rotation holds a heal): poked when a friend is hurt. */
  healer: boolean;
  /**
   * What the unit's talents (and a charged modifier aura) change, set by `attachTalents` (mods.ts) and absent on a unit without any: a
   * talentless fight pays one undefined check per read. `passives` fold into `recompute`, `mods` are read per spell by `modsOf`, `procs`
   * are rolled by the fight's `fire`, `scripts` are the class scripts' hooks, `petTalents` what the owner's pet gets (stats.ts petUnit).
   */
  passives?: PassiveEntry[];
  mods?: UnitMods;
  procs?: ProcEntry[];
  scripts?: ScriptEntry[];
  petTalents?: TalentSet;
}

/**
 * A healing potion in the fight's pocket (sim/road.ts and Player.supplies.potion are where it lives between fights): the
 * unit `unit` drinks one when a blow leaves them alive under `below` percent of their life, as Classic's rules say: an
 * instant, off the global cooldown, not while stunned, the potion category's cooldown between two. The heal rolls in
 * `min`..`max` from the fight's Rng (no spell power: a potion is not a spell), goes through the engine's heal (meters,
 * overheal, the healer's threat) and leaves a 'heal' record whose spell id is `-id` (a negative id is a potion: the log and the
 * scene read its name from the world's potion tiers).
 */
export interface PotionOptions {
  /** The unit that drinks: the hero's (mates carry none). */
  unit: string;
  /** The tier's world item number (118 for `item:118`). */
  id: number;
  /** The least and the most the tier heals (a mana potion: gives back, in mana points). */
  min: number;
  max: number;
  /**
   * A mana potion (`FightOptions.manaPotion`): it gives the unit mana, not life, and is drunk when the unit's mana is under `below`
   * percent of its pool and, at the fight's pace so far, it would run dry before the foes fall (fight.ts drinkMana). Its record is an
   * 'energize' one whose spell id is `-id`. The two pockets share the potion category's cooldown.
   */
  mana?: true;
  /** Percent of the unit's life (a mana potion: mana) under which it drinks. */
  below: number;
  /** The cooldown a potion starts, in ms. */
  cooldownMs: number;
  /** The ms left of the cooldown when the fight begins (Player.potionCd; 0: ready). */
  readyIn: number;
  /** The potions carried. */
  count: number;
  /** A potion is drunk: what it healed, and how many are left (the caller keeps the player's count and cooldown). */
  onDrink?: (healed: number, left: number) => void;
}

/**
 * A conjured stone the hero carries in a fight (sim/stones.ts): a Healthstone (`heal`: used under `below` percent of life and losing, as the potion is, its own cooldown category)
 * or a Spellstone (`absorb`: used by a wounded holder who takes a magic blow). Single use (the dump's spellcharges −1): `onUse` takes the item out and starts the cooldown.
 */
export interface StoneOptions {
  /** The unit that uses it. */
  unit: string;
  kind: 'heal' | 'absorb';
  /** The item's spell (a spell of the world: Minor Healthstone 6262, Spellstone 128). */
  spell: number;
  /** Percent of the unit's life under which a Healthstone is used. */
  below: number;
  /** The cooldown the item's category carries, in ms, and what is left of it when the fight begins. */
  cooldownMs: number;
  readyIn: number;
  /** Percent more life (Improved Healthstone: the core makes the item that heals 10 or 20 % more). */
  pct?: number;
  /** The stone was used: what a Healthstone healed (0 for an absorb). */
  onUse: (healed: number) => void;
}

export interface FightOptions {
  content: Content;
  rng: Rng;
  party: Unit[];
  foes: Unit[];
  /** Keep the combat records (default false: meters only). */
  log?: boolean;
  logMax?: number;
  onFall?: (u: Unit, by?: Unit | null) => void;
  /** A creature's summon joined the fight (a Frost Spectre, a Shardling): the run registers the unit it did not build. */
  onAdd?: (u: Unit) => void;
  /** A fleer came back with `n` reinforcements: the caller makes `n` units of the fleer's kind and `addFoe`s them, as `joinPatrol` does. */
  onReinforce?: (fleer: Unit, n: number) => void;
  /**
   * A blow that did damage (at least 1 once rounded, after the victim's absorbs) and left its victim alive: Classic's durability
   * roll hangs on it (Unit::HandleDamageDealt; a killing blow rolls nothing). DoTs and damage shields count. A fight built for an
   * estimate passes none.
   */
  onBlow?: (by: Unit, to: Unit) => void;
  onKill?: (u: Unit, by: Unit | null) => void;
  /**
   * What the party carries into this pull, each being a new engine (sim/battle-rez.ts), by unit id: the time left on a caster's
   * battle rez, and the stones still held. A fight given none starts with everyone ready.
   */
  carried?: {
    cooldowns: ReadonlyMap<string, number>;
    stones: ReadonlyMap<string, { spell: number; by: string; left: number }>;
    /** Every other cooldown still running, by unit id: the time left on each spell and each category, from the pull (sim/battle-rez.ts). */
    spells?: ReadonlyMap<string, { cds: ReadonlyMap<number, number>; cats: ReadonlyMap<number, number> }>;
  };
  /** The engine is built: its units, whose cooldown maps the ledger of sim/battle-rez.ts reads back when the fight is over. */
  onStart?: (units: ReadonlyMap<string, Unit>) => void;
  /** A warlock's stone is on its holder. */
  onStone?: (holder: Unit, by: Unit, spell: SpellDef) => void;
  /** A fallen unit stands again: who brought it back (itself, for a Soulstone), and with what. */
  onRez?: (u: Unit, by: Unit, spell: SpellDef) => void;
  /** The hero's healing potion, drunk when a blow leaves them nearly dying (see PotionOptions). */
  potion?: PotionOptions;
  /** The hero's mana potion, drunk when their mana runs low and would not last the fight (see PotionOptions); shares the healing potion's cooldown. */
  manaPotion?: PotionOptions;
  /** A raid's members each drink this mana potion (a mate: free) under `below` percent of their mana, `cooldownMs` apart (fight.ts drinkMember); `heal`: the prepared ones (`units`) first drink this healing potion under `below` percent of their life, on the same cooldown. */
  memberMana?: { id: number; min: number; max: number; below: number; cooldownMs: number; heal?: { id: number; min: number; max: number; below: number; units: ReadonlySet<string> } };
  /** The hero's conjured stones (see StoneOptions). */
  stones?: StoneOptions[];
  /**
   * The hero's timed buffs (consumables: sim/buffs.ts, Player.buffs): the unit they are on, the aura spell and the game ms it has left. Each
   * aura effect of the spell is laid on the unit at the start with that end. None: nothing is added.
   */
  buffs?: ReadonlyArray<{ unit: string; spell: number; left: number }>;
  /**
   * The pull from range (issue #576, opener.ts): a ranged puller casts its opener on monsters that are not fighting yet. Ignored in a versus
   * fight, an encounter and a prebuff-only one. Default false.
   */
  opener?: boolean;
  /** Only the long buffs and postures are put on (the constructor skips its first rotation pass): the auras helper's standing set. */
  prebuffOnly?: boolean;
  /** The tanks that take the pull (Fight.shareTanks), shared before anyone first looks at the rotation; `hold` false: a five-man group's, which holds nothing apart. */
  tanks?: { units: readonly Unit[]; hold: boolean };
  /**
   * Whether the party's damage dealers mind their threat (threat.ts mindHold; default true). Off for the training dummy (nothing hits back)
   * and a fight against enemy players (no threat steers them).
   */
  minding?: boolean;
  /**
   * A fight between two groups of players with no favoured side (a battleground's, sim/bg): the party side's units pick their foe by the enemy
   * players' rule (rotation.ts versusFoe), the foes' damage on a party unit is tallied for it (threat.ts noteDamage), and neither side casts a
   * battle rez, lays a Soulstone or sheds threat. Default false: the road's PvP and every other fight are as they were.
   */
  versus?: boolean;
  /**
   * What picks, among the casts of a creature that share a `pick` group, the one a fight plays (ai.ts setupAi): a hash of the
   * creature's id, the group and this key, so a raid can keep one choice for a whole week. Default: the fight's Rng state at the
   * set-up, read without advancing it.
   */
  pickKey?: string;
  /**
   * A raid encounter's script (sim/combat/boss-scripts, CONFIG.raid.encounters): `script` its id, `bosses` the unit ids of its bosses among the foes,
   * in the encounter's order. None: no script runs.
   */
  encounter?: { script: string; bosses: readonly string[] };
}

/** What a cast by hand came to (Fight.castByHand). */
export type HandResult = 'ok' | 'dead' | 'stunned' | 'busy' | 'none' | 'cooldown' | 'blocked' | 'noTarget';

export interface Fight {
  now: number;
  /** When the monsters entered combat: 0 for a fight with no opener, null while the opener is in the air. */
  pulledAt: number | null;
  /** Whether the party's damage dealers mind their threat (FightOptions.minding). */
  minding: boolean;
  /** Whether the fight is a versus one (FightOptions.versus). */
  versus: boolean;
  /** 'fled': nobody of the party is left standing in the fight and at least one got away (`retreat`). */
  over: null | 'win' | 'wipe' | 'fled';
  units: Map<string, Unit>;
  party: Unit[];
  foes: Unit[];
  /**
   * The totems standing now (the dead ones leave the list; a re-drop puts a fresh unit in), in the order they were planted:
   * the render draws the `alive` ones. They are in `units` by id, never in `party` or `foes`, so no foe aims at them and no
   * area, heal or wipe check sees them; their damage and healing count on their owner's meter and threat.
   */
  totems: Unit[];
  rng: Rng;
  log: CombatRecord[];
  logOn: boolean;
  logMax: number;
  /** Every record pushed, kept or not. */
  seq: number;
  /** The active racials cast and not yet told: combat-log.ts `pullRecords` turns each into a chat line. */
  racialCasts: Array<{ unit: string; spell: number }>;
  /** The events handled. */
  events: number;
  content: Content;
  /** The enemies the party hits first. */
  focus: string | null;
  advance(toMs: number): void;
  run(maxMs?: number): 'win' | 'wipe' | 'fled' | 'timeout';
  addFoe(u: Unit): void;
  /**
   * The player drinks the hero's potion by hand (the `drinkPotion` command): the automatic drink's path, the healing potion
   * by default or the mana one (`'mana'`); the refusal says why (`full`: the life, or the mana, is already full).
   */
  drinkByHand(kind?: 'potion' | 'mana'): 'ok' | 'none' | 'dead' | 'cooldown' | 'stunned' | 'full';
  /**
   * The player casts the hero's interrupt, or the emergency line named, by hand (`interruptNow`, `emergency`): the rotation's own
   * cast without the reaction wait nor the life threshold; a refusal says why, draws no rng and queues nothing.
   */
  castByHand(what: { kind: 'interrupt' } | { kind: 'emergency'; line: string }): HandResult;
  /** A raid's tanks share the pull: each foe turns on one (a foe each and round again), and each tank fights the one they hold. */
  shareTanks(tanks: readonly Unit[], hold?: boolean): void;
  addParty(u: Unit): void;
  /** What the last blow of `strike` took from its victim, shields included (before the overkill is cut): a script told of the blow (`fire`, just after it) reflects a share of it (Eye for an Eye). 0 before any. */
  lastBlow: number;
  /** The life that same blow took off its victim, its shields apart: what Blessed Recovery heals a share of. */
  lastTaken: number;
  /** Cast a spell now as a unit (tests and scripts). */
  castNow(unit: Unit, spell: SpellDef, target: Unit | null): void;
  /**
   * The proc stream: a derived stream of the fight's (`Rng.branch`), so a proc never moves a draw of the fight's own. Drawn from only when a unit
   * has a matching proc (talents' `Unit.procs`) or a script rolls.
   */
  procRng: Rng;
  /**
   * Something happened to `by`, with `to` on the other side of it (mods.ts `ProcEvent`): its talents' procs and scripts react. `spell` is what
   * caused it (none for a white blow), `crit` whether it was a critical blow (a `meleeHit` that crits also counts as a `meleeCrit`, and so on),
   * `speedMs` the weapon's speed for a proc given in procs per minute (default: the main hand's, the ranged weapon's for a ranged event).
   */
  fire(by: Unit, to: Unit, ev: ProcEvent, spell?: SpellDef, crit?: boolean, speedMs?: number, dealt?: number): void;
  /**
   * Casts a spell for `by` as a proc does (no cost, no cooldown, no cast time; its own triggers are not played): for the class scripts.
   * `points`: the amount per tick of the spell's damage over time, in place of its own (a share of a crit: Ignite).
   */
  trigger(by: Unit, spell: SpellDef, target: Unit | null, points?: number): void;
  /** A blow of a class script's own (a reflected share of a hit, a bonus strike): `amount` is final (no armor, no resist), `spellId` the spell its record and meter row name; it goes through the victim's shields, life and threat like any blow. */
  scriptBlow(by: Unit, to: Unit, amount: number, school: School, spellId: number): void;
  /**
   * `amount` of damage of `school`, already worked out (no armor, resistance or modifier of the victim's applied again), taken by `to` from `by`
   * as a blow of spell `spellId`: what a script hands over from the blow its holder takes (`onTaken`: Soul Link's share, which the demon takes).
   */
  splitTo(to: Unit, by: Unit, amount: number, school: School, spellId: number): void;
  /**
   * Lays the first aura effect of `spell` on `to` for `by` with `points` as its value (before the caster's modifiers, as a roll of the effect would give it),
   * no hit roll, no cost, no cast: a script's own aura (Improved Scorpid Sting's stamina, Deep Wounds' bleed). It draws from no random stream.
   * `forMs`: its duration in place of the spell's.
   */
  layAura(by: Unit, spell: SpellDef, to: Unit, points: number, forMs?: number): void;
  /** What the blow a script is told of (`fire`'s hit events) took off its victim's life, after armor, shields and absorbs: for a script that copies it. */
  blow: number;
  /** An extra blow of a script (Blade Flurry's copy): `amount` of physical damage on `to`, through its armor and absorbs, recorded as the spell `spellId`'s. */
  extraBlow(by: Unit, to: Unit, amount: number, spellId: number): void;
  /** The raid encounter this fight plays (FightOptions.encounter), its script and state; null for any other fight. */
  encounter: EncounterState | null;
  /** An encounter script's timer: its `onTimer(fight, key, unit)` runs at fight ms `at` (a dead `unit` is still passed; the script decides). */
  encounterAt(at: number, key: number, unit: Unit): void;
  /** Every unit's threat on the foe `foe` goes to 0 (CMaNGOS DoResetThreat, modifyAllThreatPercent(-100)); the foe picks its victim again. */
  wipeThreat(foe: Unit): void;
  /** `unit`'s threat on `foe` changes by `pct` percent (CMaNGOS modifyThreatPercent; -100 clears it), the foe picks its victim again. */
  scaleThreat(foe: Unit, unit: Unit, pct: number): void;
  /**
   * Sets `u`'s life to `hp` (kept to its maximum) with no blow: a script's link between bosses (the Twins' shared life), a Full Heal.
   * At 0 or under the unit falls, `by` its killer (no record of a blow; the 'kill' record names `by`).
   */
  setLife(u: Unit, hp: number, by: Unit | null): void;
  /** `u` leaves the fight with no fall (no record, kill or death script): a script's swap of a unit for another, or an add that no longer counts once its boss is down. */
  dismiss(u: Unit): void;
  /**
   * A party unit breaks off (#573): it casts what its `kit` can to slow the foe and escape, runs for `runMs` (acting on nothing) and
   * leaves the fight alive. Nothing when it is down, already running, or the fight is over.
   */
  retreat(u: Unit, runMs: number): void;
  /** `u` acts on nobody until fight ms `until` (no swing, no cast, no rotation), as a stun holds it but with no aura: a boss's scripted pause (the Twins' teleport). */
  hold(u: Unit, until: number): void;
  /** `n` creatures `creature` (npc:<entry>) join `caster`'s side at its level, or at `level` (a script's summon: Yauj's Brood, the drakonids), registered like a spell's adds. */
  summon(caster: Unit, creature: string, n: number, level?: number): void;
  /** What the run keys the fight's random choices by (FightOptions.pickKey: a raid's week): a script picks what stays the same all week by it (Nefarian's two tunnels). */
  readonly pickKey?: string;
  /** A unit is kept out of the fight, as a boss with `awayMs` is, until a script brings it in (`bringIn`): immune to everything, acting on nobody, not what the party aims at. */
  keepAway(u: Unit): void;
  /** A unit kept away (`keepAway`) comes into the fight now: it can be hit, picks its victim, and its timed casts start over (as a landing or a spawn starts them). */
  bringIn(u: Unit): void;
  /**
   * Lays every aura effect of `spell` on `to` for `by`, each at its own points (their `min`: a script's spell has fixed ones), whoever the spell's
   * targets name, no hit roll, no cost, nothing drawn: a script's spell whose targets the fight cannot place (a crystal's weakness on Ossirian,
   * Vem's Vengeance on the other two of the trio).
   */
  layAuras(by: Unit, spell: SpellDef, to: Unit): void;
  /** A creature makes no white blow for the rest of the fight, its casts go on (a script's `m_meleeEnabled = false`: Vek'lor, boss_twinemperors.cpp 300). */
  meleeOff(u: Unit): void;
  /** Undoes `meleeOff`: the creature's white blows start again (Onyxia lands, boss_onyxia.cpp). Nothing when its melee was on. */
  meleeOn(u: Unit): void;
  /** Takes the auras of spell `spellId` off `u` (a 'fade' record each): Strength of Ossirian when a crystal is used. */
  removeAura(u: Unit, spellId: number): void;
}
