/**
 * The fight engine (sim/combat): Classic's formulas. Chances are 0..1 unless a name says percent (the stats `crit`, `dodge`,
 * `hit`… of a unit are percent points, like the items' and the auras'); times are game ms.
 */
export const combat = {
  /** Polymorph's mechanic id in the dump (SpellMechanic 17): a creature's MechanicImmuneMask holds bit id - 1 (rotation.ts `cc`). */
  polymorphMechanic: 17,
  /**
   * Diminishing returns (combat/diminishing.ts), against a player's unit by another player's: the same category's next landing lasts
   * `steps[n]` of its duration (full, half, a quarter, then immune), `n` back to 0 after `resetMs` with none of the category on the target;
   * `pvpCapMs` caps a category's duration against a player (Polymorph: 15 s, Classic). Only Polymorph is registered: stuns, fears and roots keep theirs.
   */
  diminishing: { resetMs: 15000, steps: [1, 0.5, 0.25], pvpCapMs: { polymorph: 15000 } },
  /**
   * The areas (the effects' `area`, in yards): `rangedYd`, from what radius an area around its caster reaches the ranged (they stand at
   * their spells' range, 30 yd: below it only the melee clump and the victim), the `spacingYd` between two units standing in a clump
   * and the `neighboursMax` units a unit has around it. Starting points, to be tuned.
   */
  area: { rangedYd: 30, spacingYd: 5, neighboursMax: 6, coneBehind: 3 },
  /**
   * A player's avoidance of an area (the ground's fire, a cast's blast), a chance 0..1: the base of an `instant` damage, of a `cast`
   * one (a cast of `castMs` or more), of a `tick`, plus `perPoint` per point of mastery, clamped to `min`..`max`; they move up to
   * `maxYd` yards, taking `moveMs` to do it. Starting points, to be tuned.
   */
  avoid: { instant: 0.45, cast: 0.65, castMs: 1500, tick: 0.6, perPoint: 0.012, min: 0.02, max: 0.95, maxYd: 20, moveMs: 1500 },
  /**
   * How fast a person reacts, from their Maitrise (lock.ts reactMs): `ms` at mastery 50 (a creature, a pet and a totem have none: they
   * react at 50), less `perPoint` of it per point above, kept to `min`..`max`. It is the time a tank takes to run at a caster that stands
   * back, a kicker to answer a cast that began, and a caster to start again once a lock or a silence is over. These numbers are Claude's
   * choice (2026-11-07), to confirm with the owner and the balance report.
   */
  react: { ms: 600, perPoint: 0.012, min: 250, max: 1200 },
  /**
   * The Imp's rough share in the estimate (estimate.ts `petLeadShares`): `firstThreat`, a crumb of threat does not take the monster off the hero, so a
   * first threat counts only from that much threat; `leadMinSec`, a lead of this many seconds or less is noise and gives the pet no window.
   * The plain rule (`threatBy > 0`, no floor) measured 64 / 108 at level 8 and 0.91 at level 17: both of the plan's tests fail. Kept by the owner (issue #15, « okey do (a) », 2026-11-29).
   */
  petLead: { firstThreat: 5, leadMinSec: 1 },
  /**
   * How a healer reads the frames (rotation.ts `healView`, `healRank`), by its Maitrise (lerped over 0..100, 50 for a unit with none):
   * `seenAt` is the share of the heals on the way to a patient (the direct heals being cast at it and the ticks its heals over time have left)
   * the healer counts before it heals; `rankSlack` is how many times the missing life the rank it casts must cover (the lowest rank that does:
   * a high Maitrise fits it closely, a low one casts a rank or so above need and overheals). Under `conditions.bigHealBelow` the top rank goes.
   * No random number. Claude's choice (2026-11-24, the owner: « count heals on the way, downrank to the missing life… a pro is more efficient »), to tune with the balance report.
   */
  heal: { seenAt: [0.3, 1], rankSlack: [2, 1] },
  /** Whether the long buffs of the rotations are on at the pull, paid for out of combat (fight.ts prebuff). */
  prebuff: true,
  /** The global cooldown a spell starts when it gives none of its own (the dump's `gcdMs` wins; 0 = off the GCD). */
  gcdMs: 1500,
  /** Where a unit's first swing lands after the pull, drawn per unit so the party doesn't swing as one. */
  firstSwingMs: [0, 500],
  /**
   * Spell pushback (CMaNGOS `Spell::GetNextDelayAtDamageMsTime`, `Spell.h:826`; `Spell::Delayed` / `Spell::DelayedChannel`,
   * `Spell.cpp:6807-6880`): the first pushback of a cast or channel takes `firstMs`, each one after it `stepMs` less, never under `floorMs`.
   * The unit's pushback resist is a chance to ignore a hit, not a cut of these.
   */
  pushback: { firstMs: 1000, stepMs: 200, floorMs: 200 },
  /** The crit multipliers: melee and ranged blows, spells, heals. */
  critMult: { melee: 2, spell: 1.5, heal: 1.5 },
  /** The white ranged blow of a hunter is the dump's Auto Shot (spell 75: SpellFamilyName 9, SpellFamilyFlags 1): the talents' modifiers (Mortal Shots) meet it by these. */
  autoShot: { family: 9, flags: '1' },
  /** Armor: DR = armor / (armor + base + perLevel × attacker level), capped. */
  armor: { base: 400, perLevel: 85, cap: 0.75 },
  /**
   * Magic resistance as CMaNGOS plays it (Unit::CalculateEffectiveMagicResistancePercent): the percent is resistance over the attacker's skill (`perLevel` × its level,
   * at least `minSkill`) × `factor` (pre-3.0: 0.75), plus, for a creature's resistance to a spell that is not binary, `levelBonus` percent for each point of
   * skill its level has over the attacker's (0.4 × 5 = 2 % a level), capped at `cap` percent. Holy is never resisted (the resistance is ignored; the level bonus stays), nor is physical.
   * The percent picks a row of the partial table (combat/resist-table.ts: none, a quarter, a half, three quarters, all); a creature's spell cannot be resisted whole (the fifth
   * outcome cuts at `creatureMax` of the blow); a binary spell (a non-damage effect on its target: Frostbolt's slow, a fear, a root) is resisted whole or not at all, by that
   * percent (no level bonus), its damage never in parts.
   */
  resist: { perLevel: 5, minSkill: 100, factor: 0.75, levelBonus: 0.4, cap: 75, creatureMax: 0.75 },
  /** A spell's chance to land: base at an even level, less per level of the target's, farGap from +3 levels, plus the gear's, capped. */
  spellHit: { base: 0.96, perLevel: 0.01, farGap: 0.83, cap: 0.99 },
  /**
   * The melee table: a miss is `missBase + skillMiss × (defense − skill)`, a dodge or parry `+ skillDodge` per point, a glance
   * (white hits of a player) `glanceBase + glancePerSkill × gap` capped, taking `glanceDamage` of the blow at a gap of 10 or
   * more (less below), a crushing blow (a creature `crushAt` levels over) `crushChance` for ×`crushMult`, a crit (a creature has
   * `creature.crit`) shrinking by `critSuppress` percent per point of gap.
   */
  melee: {
    missBase: 0.05, skillMiss: 0.002, skillDodge: 0.1, dualWieldMiss: 0.19,
    glanceBase: 0.1, glancePerSkill: 0.02, glanceCap: 0.4, glanceDamage: 0.7,
    crushAt: 3, crushChance: 0.15, crushMult: 1.5, critSuppress: 0.04,
  },
  /** The speed (s) a normalized blow is computed at. */
  normalized: { oneHand: 2.4, twoHand: 3.3, dagger: 1.7, ranged: 2.8 },
  /** A bare hand: damage and speed (s) of a hero with no weapon. */
  unarmed: { min: 1, max: 3, speed: 2 },
  offHandDamage: 0.5,
  /** Rage: dealt = 7.5 × damage / RC(level), taken = 2.5 × damage / RC(level). */
  rage: { dealt: 7.5, taken: 2.5, max: 100 },
  energy: { tick: 20, max: 100 },
  /** The regen event (energy, mana) every 2 s; mana's spirit part stops 5 s after a spend. */
  regenMs: 2000,
  fiveSecondMs: 5000,
  /** Anger Management's period: CMaNGOS's aura 85 (rage over time) pays its rage every 3 s; the dump keeps the amount, not the period (talent-scripts/warrior.ts). */
  angerMs: 3000,
  /**
   * How long two units that run at each other take to meet: a pulled monster and the pet or the melee it goes for, a tank and the caster
   * that stands back. A monster that walks to a victim who stands at range takes `walkIn`'s time instead.
   */
  closeMs: 2000,
  /**
   * The monster's walk to a victim who stands at range (range.ts walkInMs, the one distance the sim reads), in yards: Classic's ranges
   * (SpellRange: a bow's 8 to 35, most casters' bolts 30) at the monster's own run (`CreatureDef.run` times the core's base run, 7 yd/s).
   * `melee`: where its blows land. Under `deadZone` a hunter fights with his melee weapon and Raptor Strike, not his shots.
   */
  walkIn: { bow: 35, spell: 30, melee: 5, deadZone: 8, runYdS: 7 },
  /**
   * The battle rez, as Classic has it (the owner, 2026-11-04, in place of his « one a fight » of the 3rd): no limit in a dungeon, a
   * raid or on the road but each caster's cooldown, this long of game time (30 min: the dump's, on Rebirth and on the Soulstones):
   * it carries from a fight to the next, and a stranger comes ready, as a Classic pick-up player's (the owner, 2026-11-13, #64; sim/battle-rez.ts). A living druid of any role who knows Rebirth casts it on a fallen tank,
   * else a healer, else the DPS who dealt the most (combat/rotation.ts rezTarget).
   */
  rezCooldownMs: 1_800_000,
  /**
   * A warlock who knows Soulstone, is off cooldown and has none out (one per warlock) lays one before the pull (a long buff, CONFIG.combat.prebuff), on a tank with
   * none, else a healer, else a DPS (combat/rotation.ts stoneTarget); it stays on them, from a fight to the next, for its 30 min or
   * until they fall. They then stand by themselves this long after (a player pressing the client's « Use Soulstone »), its warlock
   * dead or not. Nobody stands from a wipe.
   */
  soulstoneMs: 3000,
  /**
   * A priest with Spirit of Redemption who falls stays this long as a spirit, healing for no mana, then dies: spell 27827's aura in the dump lasts 15 s
   * (the talent's own rank spell, 20711, is a passive with no duration).
   */
  spiritOfRedemptionMs: 15000,
  /**
   * Threat (combat/threat.ts): a foe turns on a unit whose threat passes its victim's by `switchAt` (110 %) in melee reach,
   * `switchAtRange` (130 %) from range (CMaNGOS's ThreatContainer::SelectNextVictim; range.ts says who stands at range).
   */
  threat: {
    tankMult: 1.3, healMult: 0.5, switchAt: 1.1, switchAtRange: 1.3,
    /**
     * A damage dealer minds its threat as Classic's players did with a threat meter (Omen, KTM), by its Maitrise (0..100; a damage pet
     * takes its owner's). Claude's numbers (2026-11-24, decided with the owner in docs/design/decisions/combat.md), to read on the bosses block:
     * - `openMs`: the wait after a foe joins the fight before the first blow, [at Maitrise 0, at 100], linear. A raid leader asks for a few
     *   seconds of Sunder and Taunt before the DPS opens; a poor player hardly waits, a good one gives the tank three seconds.
     * - `cap`: the share of the tank's threat on that foe a unit keeps under, [at 0, at 100], linear, in two bands as Classic has two thresholds
     *   (`switchAt` 110 % in melee, `switchAtRange` 130 % at range: the same proportions of each, 1.045 and 0.73 of it; one band held a raid's warlocks
     *   back 31 % of their time, 25 Nov 2026). A poor player stays above the
     *   110 % (melee) and 130 % (ranged) a foe turns at (threat.ts retarget), so it pulls the boss now and then; a good one stays under.
     * - `tankPetsVs`: the ranks of foe against which a tank pet (the hunter's beast, the Voidwalker) counts as the tank a damage dealer minds, its
     *   owner too. Against a normal monster it does not: held for their own pet's threat, a lone hunter or warlock killed 25-45 % slower
     *   (estimate-pet and real-combat-rules tests, 2026-11-24). The owner, 2026-11-24: "tankPets off, or maybe just enabled on solo vs Elites/Rares
     *   since they pack more punch".
     * - `pollMs`: how often a held unit looks again (no rng: a held blow draws nothing).
     */
    mind: { openMs: [1000, 3000], cap: { melee: [1.15, 0.8], ranged: [1.36, 0.95] }, tankPetsVs: ['elite', 'rareElite', 'rare'] as readonly string[], pollMs: 250 },
  },
  /** The default spell power coefficients: a direct spell's cast time over `per`, a dot's duration over `dotMs`, an AoE's share, the sub-20 penalty. */
  coef: { directMs: [1500, 7000], per: 3500, dotMs: 15000, aoe: 1 / 3, lowLevel: 0.0375, lowLevelAt: 20, split: 0.5 },
  /** Each jump of a chain: Chain Lightning's damage and Chain Heal's heal keep this much of the one before. */
  chain: { damage: 0.7, heal: 0.5 },
  /** What a seal's proc and the Judgement are worth: a seal hit = (pct + perLevel × levels) × weapon speed (s) × `sealK` / 100. */
  sealK: 1,
  /** The lines whose blow also hits a second enemy. */
  cleaveLines: ['Cleave'],
  /**
   * A line whose own effect is a blow but whose point is a debuff its caster's talent lays (Scorch: Improved Scorch's Fire Vulnerability, 22959, five stacks):
   * the unit that holds the talent's proc casts it while that debuff is under its cap or about to end, any other keeps it a plain filler (rotation.ts `refresh`).
   */
  debuffLines: { Scorch: 22959 } as Readonly<Record<string, number>>,
  /** The lines that need a heal over time of the druid's on their target (Swiftmend eats a Rejuvenation or a Regrowth): they are cast on one that has it (rotation.ts, spells.ts feedsSwiftmend). */
  needsHotLines: ['Swiftmend'],
  /** The lines Classic casts from behind the target alone: the engine has no facing, a foe faces whom it fights (rotation.ts). */
  behindLines: ['Shred', 'Backstab'],
  /** The lines kept for the rage a warrior cannot spend elsewhere (Hamstring, 10 rage): cast when the pool holds twice its cost, as a next-swing blow is (rotation.ts `powerRich`). */
  dumpLines: ['Hamstring'],
  /** Interrupts that the class and role also cast for their damage when no foe is casting, as Classic's leveling shaman does with Earth Shock (the owner, 2026-11-13). Keyed `<class>:<role>`. */
  damageShocks: { 'Chaman:dps': ['Earth Shock'] } as Record<string, readonly string[]>,
  /**
   * The bolt a melee fighter pulls with, as Classic's leveling shaman does with Lightning Bolt: cast at a foe no blow has reached yet, never once the
   * melee has begun (there a cast costs him his swings and the mana of his shocks; rotation.ts `always`). Keyed `<class>:<role>`.
   */
  pullLines: { 'Chaman:dps': ['Lightning Bolt'] } as Record<string, readonly string[]>,
  /**
   * The spell a ranged class pulls with, cast on a monster that is not yet fighting (issue #576; combat/opener.ts), in preference order: the first
   * one the unit holds and can cast. Keyed `<class>:<role>`. Not `pullLines`, the rotation's « only at a fresh foe » rule: a mage's Frostbolt there
   * would be forbidden once the melee began, and it is the mage's filler.
   */
  openers: {
    'Mage:dps': ['Frostbolt', 'Fireball'],
    'Démoniste:dps': ['Shadow Bolt'],
    'Prêtre:dps': ['Smite'],
    'Prêtre:heal': ['Smite'],
    'Druide:dps': ['Wrath'],
    'Druide:heal': ['Wrath'],
    'Chasseur:dps': ['Aimed Shot', 'Arcane Shot'],
    'Chaman:dps': ['Lightning Bolt'],
  } as Record<string, readonly string[]>,
  /**
   * The built-in rotation conditions (rotation.ts). A healer (role heal) with an ally to heal casts its damage filler only
   * while its mana is over `healerFillerMana` of the pool (a healer keeps its mana for the heals; the genre's: a priest
   * healing a dungeon never wands its mana away), heals the unit the foes are hitting (or the tank role) from
   * `tankHealBelow` of its life and the others from `healBelow`, the biggest heal under `bigHealBelow`.
   */
  conditions: {
    dotRefreshMs: 1000, buffRefreshMs: 10000, buffMinMs: 60000, dotMainMs: 10000,
    healBelow: 0.6, tankHealBelow: 0.75, bigHealBelow: 0.35, healerFillerMana: 0.6, shieldBelow: 0.8, defensiveBelow: 0.3, executeBelow: 0.2,
    finisherAt: 4, bossFinisherAt: 5, finishBelow: 0.3, shedAt: 0.8, aoeAt: 3, chainAt: 2,
    // drainBelow: a channelled drain that heals its caster (Drain Life) only while its caster's life is under this share
    // (2026-11-07, the owner: « use in case of needing of heal »); the pair of lifeTapHpAbove: tap when healthy, drain when hurt.
    lifeTapBelow: 0.3, lifeTapHpAbove: 0.5, drainBelow: 0.5, evocationBelow: 0.2, energizeBelow: 0.5,
    weakenedSoulMs: 15000,
    // resetMs: Preparation (the rogue's cooldowns reset) is cast while a cooldown of the class still has this long to run.
    resetMs: 60000,
    // reactiveMs: how long Overpower (after a dodge of the target's) and Revenge (after a dodge, a parry or a block of ours) stay usable.
    // Classic's stated 5 s: the core's own timer (Unit.cpp / Player.cpp) is not in the dump, so the number is the genre's, not read from it.
    reactiveMs: 5000,
  },
  /**
   * Creatures: a lever on their spells' damage (`spellK`) and the global cooldown between two casts (`gcdMs`). Who an area reaches is `area` (a radius,
   * area.ts), not a cap. `spellK` is 1 (2026-11-07, the owner: « as the cardinal rule we try to align with WOW CLASSIC as much as possible »): Classic's own spell damage, no multiplier. It was 1.6 from the phase 6 tuning (2026-11-06; Molten Core's average guild moved by half a boss, the dungeons' wipes by 0.1-0.2) and the knob stays, at 1, for the dashboard's CONFIG diff and for any later tuning. */
  creature: {
    gcdMs: 1000, spellK: 1, defense: 5, skill: 5, dodge: 5, crit: 5,
    /**
     * A creature pays its casts' mana (2026-11-07) and gets it back as CMaNGOS's Creature::RegeneratePower does (Creature.cpp:792-835):
     * in combat, once 5 s have passed since its last mana use, a non-pet creature with Intellect 0 (the dump gives creatures none)
     * gains `maxMana / 20` per `regenTickMs` (REGEN_TIME_FULL_UNIT, 5000 ms): `manaRegen` is that 1/20. combat/power.ts manaTick
     * spreads it on the engine's own regen tick.
     */
    manaRegen: 1 / 20,
    /** REGEN_TIME_FULL_UNIT: the core's creature regen tick, the period `manaRegen` is per. */
    regenTickMs: 5000,
    /** The core's list AI tick (GENERIC_ACTION_SPELL_LIST, 1200 ms): how often a creature's spell list is looked at (used from P2). */
    listTickMs: 1200,
    /** CreatureFamilyFleeDelay: how long a fleeing creature runs before it comes back (10 s; used from P3). */
    fleeMs: 10000,
    /**
     * How long the party has to kill a fleeing creature before it is off screen (3 s, from the start of its run). The owner's abstraction of
     * Classic's flee-for-assistance, made for lack of positions (issue #10, 2026-11-12): not a number from the dump.
     */
    escapeMs: 3000,
    /**
     * The weights of 0, 1 and 2 reinforcements of its own kind a fleer brings back at the end of its run (a rare brings none). The owner's
     * abstraction of Classic's flee-for-assistance, made for lack of positions (issue #10, 2026-11-12): not a number from the dump.
     */
    reinforce: [50, 35, 15],
    /** IsEligibleForDistancing: a creature goes back to ranged mode when its mana is over `distanceK` times its main spell's cost (used from P2). */
    distanceK: 2,
  },
  /** The hunter's pet: its swing. (It has no taunt of its own: its Growl is the dump's, a THREAT effect only, cast from its rotation like Bite and Claw; the built-in taunt of v57 went with issue #54.) */
  pet: {
    swingMs: 2000, fallback: 'npc:2958', apPerStr: 2,
    /**
     * A beast's focus: 100 at most (mangos-classic Unit.h `POWER_FOCUS_DEFAULT`), +24 every 4 s (`Creature::RegeneratePower`: `case POWER_FOCUS:
     * addValue = 24 × rate`, called by `Pet::RegenerateAll` on a 4000 ms timer), so 12 on the engine's 2 s regen tick. Growl costs 15.
     */
    focus: { max: 100, perTick: 12 },
    /**
     * A pet's mana per 2 s tick, `base + spirit × perSpirit`, nothing under the five-second rule: Classic's `Spirit / 5 + 17` for a
     * controlled creature in combat (the older mangos `Creature::RegenerateMana`). mangos-classic's master has since moved to a
     * GameTable-based formula (`sqrt(intellect) × OCTRegenMPPerSpirit / 5`, tables not on disk here), so the Classic numbers stand.
     */
    regen: { base: 17, perSpirit: 0.2 },
  },
  /**
   * The spells played out of fights (sim/uses.ts UTILITIES): Life Tap only while the life is over `lifeTapHpFloor` of its
   * pool, and no more than `maxPerRest` of them in a row at one rest (a guard: every utility's condition ends by itself).
   */
  utility: { lifeTapHpFloor: 0.5, maxPerRest: 12 },
  /**
   * What the group's traits change in a zone fight, in percent points of damage done by the whole party (combat-party.ts
   * applyMods): a carry (they made the old fights ×0.8 as long: 1 / 0.8). A pro no longer lifts the party: they are a better player
   * (CONFIG.tags.rules.pro.mastery, CONFIG.mastery.play).
   */
  mods: { carry: { damageDone: 25 }, cohesion: { damageDone: 5 } },
  /** The estimate's assumptions: the Judgement's worth in seals' damage (a seal is not spent as often as it procs), the share of the spirit regen that reaches a casting mage (the five-second rule), the mana share Evocation gives back, the seconds it takes. */
  estimate: { judgement: 1.2, regenShare: 0.1, evocation: 0.6, evocationS: 8 },
  /**
   * Monsters to an ordinary zone fight when a tank (a partner, or a tank-style hero) is in front: `tank` without a healer in
   * the group (Classic: a protection warrior alone solos one mob at a time), `tankWithHealer` when a healer stands behind.
   */
  pull: { tank: 1, tankWithHealer: 2 },
  /**
   * Regeneration out of combat, Classic 1.12's: life per 2 s tick = `a × spirit + b` by class (the vanilla health-regen
   * table, the "OCT" regen of CMaNGOS Player::Regenerate; the client's gtOCTRegenHP / gtRegenHPPerSpt are GameTables text files,
   * not on disk, so these are the known coefficients), mana per 2 s tick = the class's spirit regen in `classes[cls].regen`
   * (no five-second rule out of combat). A pet heals at its owner's rate. It is applied for the game time the group spends
   * out of combat: the walk between two steps (regen.ts walkRegen) and every timed pause, tick by tick (the loot window, a quest
   * giver, a cast or a gathering, a road moment, the night's legs, the Town's window, a trip to another zone but not a fight met on it: zone/step.ts; issues #31 and #571).
   * The dungeons rest to `dungeon.restTo` between pulls (run.ts).
   */
  regen: {
    life: { Guerrier: [0.8, 6], Paladin: [0.25, 6], Chasseur: [0.25, 6], Voleur: [0.5, 2], 'Prêtre': [0.1, 1], Chaman: [0.11, 7], Mage: [0.1, 1], 'Démoniste': [0.11, 1], Druide: [0.09, 6.5] } as Record<string, readonly [number, number]>,
  },
  /** Event ring of the log. */
  logMax: 500,
  /** Longest fight `run` plays (ms). */
  maxMs: 600000,
  /**
   * The charges an immunity aura holds that the world doesn't carry, spell id → count: Fear Ward (6346) absorbs the next fear (1.12), then fades
   * (combat/immunity.ts `chargedWard`, fight.ts `spendWard`). The finding on CMaNGOS is in docs/sim/combat-engine.md « Immunities ».
   */
  immuneCharges: { 6346: 1 } as Readonly<Record<number, number>>,
  /**
   * The melee-taken triggers played generically (`Fight.meleeTaken`): an armor whose `procTrigger` effect carries one of these proc flags casts
   * its spell (Chilled, 6136 / 7321) on the attacker of a landed melee blow, at the effect's chance. `procMask`: CMaNGOS SpellMgr.h,
   * PROC_FLAG_TAKEN_MELEE_HIT 0x8 | PROC_FLAG_TAKEN_MELEE_SPELL_HIT 0x20. Why only these lines: Nature's Grasp keeps its talent script.
   */
  meleeTakenTriggers: { lines: ['Frost Armor', 'Ice Armor'], procMask: 0x28 } as { readonly lines: readonly string[]; readonly procMask: number },
  /**
   * The classes' constants, Classic's: attack power `apPerLevel × L + apPerStr × str + apPerAgi × agi + apBase`, ranged
   * AP, the agility for 1 % crit at level 60, the intellect for 1 % spell crit at 60 and the base spell crit, the base dodge
   * and agility for 1 % dodge at 60, the parry (percent), mana per 2 s `base + spirit × perSpirit`.
   */
  classes: {
    Guerrier: { apPerLevel: 3, apPerStr: 2, apPerAgi: 0, apBase: -20, rapPerLevel: 1, rapPerAgi: 1, agiPerCrit: 20, intPerSpellCrit: 0, spellCritBase: 0, dodgeBase: 0, agiPerDodge: 20, parry: 5, regen: { base: 0, perSpirit: 0 } },
    Paladin: { apPerLevel: 3, apPerStr: 2, apPerAgi: 0, apBase: -20, rapPerLevel: 0, rapPerAgi: 0, agiPerCrit: 20, intPerSpellCrit: 54, spellCritBase: 3.3, dodgeBase: 0.7, agiPerDodge: 20, parry: 5, regen: { base: 15, perSpirit: 0.2 } },
    Chasseur: { apPerLevel: 2, apPerStr: 1, apPerAgi: 1, apBase: -20, rapPerLevel: 2, rapPerAgi: 1, agiPerCrit: 53, intPerSpellCrit: 0, spellCritBase: 0, dodgeBase: -5.45, agiPerDodge: 26.5, parry: 5, regen: { base: 15, perSpirit: 0.2 } },
    Voleur: { apPerLevel: 2, apPerStr: 1, apPerAgi: 1, apBase: -20, rapPerLevel: 1, rapPerAgi: 1, agiPerCrit: 29, intPerSpellCrit: 0, spellCritBase: 0, dodgeBase: 0, agiPerDodge: 14.5, parry: 5, regen: { base: 0, perSpirit: 0 } },
    'Prêtre': { apPerLevel: 0, apPerStr: 1, apPerAgi: 0, apBase: -10, rapPerLevel: 0, rapPerAgi: 0, agiPerCrit: 20, intPerSpellCrit: 59.2, spellCritBase: 0.8, dodgeBase: 3, agiPerDodge: 20, parry: 0, regen: { base: 13, perSpirit: 0.25 } },
    Chaman: { apPerLevel: 2, apPerStr: 2, apPerAgi: 0, apBase: -20, rapPerLevel: 0, rapPerAgi: 0, agiPerCrit: 20, intPerSpellCrit: 59.2, spellCritBase: 2.3, dodgeBase: 1.75, agiPerDodge: 20, parry: 0, regen: { base: 15, perSpirit: 0.2 } },
    Mage: { apPerLevel: 0, apPerStr: 1, apPerAgi: 0, apBase: -10, rapPerLevel: 0, rapPerAgi: 0, agiPerCrit: 20, intPerSpellCrit: 59.5, spellCritBase: 0.2, dodgeBase: 3.2, agiPerDodge: 20, parry: 0, regen: { base: 13, perSpirit: 0.25 } },
    'Démoniste': { apPerLevel: 0, apPerStr: 1, apPerAgi: 0, apBase: -10, rapPerLevel: 0, rapPerAgi: 0, agiPerCrit: 20, intPerSpellCrit: 60.6, spellCritBase: 1.7, dodgeBase: 2, agiPerDodge: 20, parry: 0, regen: { base: 8, perSpirit: 0.25 } },
    Druide: { apPerLevel: 3, apPerStr: 2, apPerAgi: 0, apBase: -20, rapPerLevel: 0, rapPerAgi: 0, agiPerCrit: 20, intPerSpellCrit: 60, spellCritBase: 1.85, dodgeBase: -1.87, agiPerDodge: 20, parry: 0, regen: { base: 15, perSpirit: 0.2 } },
  },
} as const;
