/**
 * The weekly raid (the endgame's third pillar, sim/raid.ts): the guild's roster is the resource, live only, one
 * attempt a week. Its readiness (raidReadiness): the online roster (the hero and the companion included) seated by
 * role, best gear score first (`roles` by size; a tank or a healer over the count takes a DPS seat), strangers in the
 * empty seats; at least `minGuild` of the seats from the guild to open it; a score 0..1, the share of the seats held by
 * guild members at the raid's recommended gear (`gearK` × recommendedGs(60), a full blue doll: the real score of a level-60
 * member in the dungeons' blues, 1.42-1.48 of a full green doll's, measured 2026-11-04 with the members' gear at the curve's k of 1.5;
 * 0.88 at k 1, 1.7 in raid purples at k 2), each seat weighted by
 * its role (`roleWeight`). A raid is run like a dungeon (run.ts, `run.raid`), the hero's group of five drawn, the
 * other seats in the fight too, as units of the engine (the members at their gear score, the strangers at
 * `strangerGs` × a full green doll's): the forty against the boss's real stats. The readiness is what the guild panel
 * and the finder show (`over`: how far the raid's average gear is over the recommended, at most `overMax`). A pack is
 * retried like a dungeon's (`dungeon.tries`), a boss isn't: after `tries` wipes on it the raid stops for the week, its
 * bosses down kept. Incidents: the run's budget, one slot more per `incidentsPer` strangers.
 *
 * The trash is the real raid's (`pull`; the owner, 2026-11-03: one monster a pull, 40 seats oneshot it): every monster of a
 * pack node is fought, pull after pull (`gapMs` apart), each of the most monsters, up to `max` by the raid's size, whose life is
 * within `life` per seat (at least one), the kinds in proportion; the raid's tanks take a monster each (Fight.shareTanks) and a pull's
 * monsters count and drop as they fall. A wipe keeps the fallen down, and the next try pulls smaller (× `wipeK` a wipe).
 *
 * A raid pulls a boss rested (`bossRestTo`, percent of the life and mana with the buffs on; the owner, 2026-11-03, Bloodlord
 * Mandokir wiped a raid at the recommended gear: it pulled at 69 % life and 74 % mana, the healers dry by 100 s of a 215 s fight).
 *
 * Loot (raid.ts raidItem): each boss rolls its table once (a CMaNGOS raid table already holds
 * the boss's 2-3 epics; twice gave that raid 46 a clear), a pack one table per monster; an item with a slot goes by the
 * guild's rule (Guild.lootRule): DKP, `dkp.perBoss` to each member present (and the hero) per boss down, the item to
 * the bidder who needs it with the most (no points, no bid), who pays `dkp.share` of them (at least `dkp.min`, never below 0); or the master
 * looter (the hero): keep it, or give it to the member it upgrades the most; keeping one a member needed costs that
 * member loot.loyalty.tookNeeded and the raid `master.keepPatience`, giving raises their loyalty by `master.giveLoyalty`.
 * A member who wins one wears it when it is an upgrade (the raid is where the epics come from). The week is the UI's (an ISO week, `startRaid { weekId }`); headless, the game time over `weekMs`.
 */
import { tr } from '../../i18n/index.ts';

export const raid = {
  roles: { 40: { tank: 6, heal: 10, dps: 24 }, 20: { tank: 3, heal: 5, dps: 12 } },
  /**
   * The class template of a raid's roster (issue #21, the owner, 2026-11-11: Classic's balanced raid by class), by raid size and role, laid on the
   * seats of `roles` (the 24 Nov 2026 seats: 6 / 10 / 24 at 40, « More tank seats »). Each line: the class's `min` and `max` seats in that role
   * (class ids are the base's). raid-comp.ts seats the guild under the maxes and brings the strangers up to the mins. Paladin and Chaman both carry
   * the side healer's range: the hero's faction keeps the one it can play. A Priest is no stranger's damage class (the world has no shadow build).
   */
  comp: {
    40: {
      tank: [{ cls: 'Guerrier', min: 5, max: 6 }, { cls: 'Druide', min: 0, max: 1 }],
      heal: [{ cls: 'Prêtre', min: 4, max: 5 }, { cls: 'Paladin', min: 4, max: 5 }, { cls: 'Chaman', min: 4, max: 5 }, { cls: 'Druide', min: 1, max: 2 }],
      dps: [
        { cls: 'Guerrier', min: 4, max: 6 }, { cls: 'Voleur', min: 4, max: 5 }, { cls: 'Mage', min: 4, max: 6 },
        { cls: 'Démoniste', min: 3, max: 4 }, { cls: 'Chasseur', min: 2, max: 3 }, { cls: 'Druide', min: 2, max: 3 }, { cls: 'Prêtre', min: 0, max: 1 },
      ],
    },
    20: {
      tank: [{ cls: 'Guerrier', min: 2, max: 3 }, { cls: 'Druide', min: 0, max: 1 }],
      heal: [{ cls: 'Prêtre', min: 1, max: 2 }, { cls: 'Paladin', min: 1, max: 2 }, { cls: 'Chaman', min: 1, max: 2 }, { cls: 'Druide', min: 1, max: 1 }],
      dps: [
        { cls: 'Guerrier', min: 2, max: 3 }, { cls: 'Voleur', min: 2, max: 3 }, { cls: 'Mage', min: 2, max: 3 },
        { cls: 'Démoniste', min: 2, max: 3 }, { cls: 'Chasseur', min: 2, max: 4 }, { cls: 'Druide', min: 1, max: 2 }, { cls: 'Prêtre', min: 0, max: 1 },
      ],
    },
  } as Record<number, Record<'tank' | 'heal' | 'dps', ReadonlyArray<{ cls: string; min: number; max: number }>>>,
  roleWeight: { tank: 3, heal: 2, dps: 1 },
  gearK: 1.45,
  minGuild: 0.5,
  strangerGs: 0.8,
  tries: 3,
  overMax: 0.6,
  dkp: { perBoss: 5, share: 0.5, min: 10 },
  master: { keepPatience: -6, giveLoyalty: 3 },
  incidentsPer: 10,
  pull: { max: { 40: 5, 20: 3 }, life: 8000, wipeK: 0.6, gapMs: 4000 },
  bossRestTo: 100,
  weekMs: 7 * 24 * 3_600_000,
  /**
   * The safety cut of a raid's fight (a boss or a pull), game ms: a fight the raid and the boss can neither end is a wipe at this. A raid fight ends on
   * deaths or on the boss's own berserk, as Classic's (the dungeons' `dungeon.maxFightMs` of 5 minutes cut a real boss fight: Ragnaros, C'Thun and
   * Kel'Thuzad take longer); this is no tuning, only the guard against a fight that never ends. The longest fights of Classic's raids are ≈ 10-15 min.
   */
  maxFightMs: 1_200_000,
  /**
   * The optional bosses (issue #189, the owner: « yes skip optional bosses if multiple wipes on it, wipes on these optional boss aren't counting
   * towards failing the raid/dungeon »): after `optionalTries` wipes on one the raid walks past it (its whole encounter: the bug trio together),
   * its wipes never stop the week, and it stays up (not in the lock's bosses down). Which bosses they are is the owner's list (2026-11-22, checked
   * against warcraft.wiki.gg and the CMaNGOS instance scripts): AQ40 the bug trio, Viscidus, Ouro; AQ20 Moam, Buru, Ayamiss; ZG Mandokir, Jin'do,
   * Gahz'ranka, the Edge of Madness. Nothing in MC, BWL or Naxx. DungeonEncounter.csv has no flag for it.
   */
  optional: [
    // AQ40: the bug trio, Viscidus, Ouro
    'npc:15543', 'npc:15511', 'npc:15544', 'npc:15299', 'npc:15517',
    // AQ20: Moam, Buru, Ayamiss
    'npc:15340', 'npc:15370', 'npc:15369',
    // Zul'Gurub: Mandokir, Jin'do, Gahz'ranka (the Edge of Madness' four are not bosses of the imported world)
    'npc:11382', 'npc:11380', 'npc:15114',
  ] as readonly string[],
  optionalTries: 2,
  /**
   * The encounters whose script the fight plays (issue #158, sim/combat/boss-scripts): `name` the client's (DungeonEncounter.csv), `bosses` the
   * creatures fought together (each keeps its route node, its lock and its table; the first one the route reaches pulls the others not yet down),
   * `script` the boss script's id, `loot` whose tables roll at the win: `each` boss's, or only the `last` to fall's (the bug trio: the first two are
   * consumed, SetNoLoot, boss_bug_trio.cpp 136). DKP, renown and mastery are paid once per encounter (the owner, 2026-11-16); the lock counts each boss.
   * `tanks`: the encounter's own seats override (issue #194, the owner, 2026-11-25: the Four Horsemen are fought with Classic's 8 tanks): the raid seats this many
   * tanks for it, the missing ones taken from the damage seats (raid.ts `encounterTanks`); the raid's other seats are as the roster has them.
   */
  encounters: [
    { name: tr('Empereurs jumeaux'), bosses: ['npc:15276', 'npc:15275'], script: 'twins', loot: 'each' },
    { name: tr('Famille royale silithide'), bosses: ['npc:15543', 'npc:15511', 'npc:15544'], script: 'trio', loot: 'last' },
    { name: tr('Les quatre cavaliers'), bosses: ['npc:16065', 'npc:16064', 'npc:16062', 'npc:16063'], script: 'horsemen', loot: 'each', tanks: 8 },
    { name: 'Garr', bosses: ['npc:12057'], script: 'garr', loot: 'each' },
    { name: 'Majordomo Executus', bosses: ['npc:12018'], script: 'majordomo', loot: 'each' },
    { name: 'Onyxia', bosses: ['npc:10184'], script: 'onyxia', loot: 'each' },
    { name: 'Ragnaros', bosses: ['npc:11502'], script: 'ragnaros', loot: 'each' },
    { name: 'Nefarian', bosses: ['npc:11583'], script: 'nefarian', loot: 'each' },
    { name: 'Firemaw', bosses: ['npc:11983'], script: 'firemaw', loot: 'each' },
    { name: 'Grand Widow Faerlina', bosses: ['npc:15953'], script: 'faerlina', loot: 'each' },
    { name: 'Instructor Razuvious', bosses: ['npc:16061'], script: 'razuvious', loot: 'each' },
    { name: 'Patchwerk', bosses: ['npc:16028'], script: 'patchwerk', loot: 'each' },
    { name: 'Viscidus', bosses: ['npc:15299'], script: 'viscidus', loot: 'each' },
    { name: 'Ossirian the Unscarred', bosses: ['npc:15339'], script: 'ossirian', loot: 'each' },
    { name: 'Thaddius', bosses: ['npc:15928'], script: 'thaddius', loot: 'each' },
    { name: 'Loatheb', bosses: ['npc:16011'], script: 'loatheb', loot: 'each' },
    { name: 'Sapphiron', bosses: ['npc:15989'], script: 'sapphiron', loot: 'each' },
    { name: "Kel'Thuzad", bosses: ['npc:15990'], script: 'kelthuzad', loot: 'each' },
    { name: 'Noth the Plaguebringer', bosses: ['npc:15954'], script: 'noth', loot: 'each' },
    { name: 'Gothik the Harvester', bosses: ['npc:16060'], script: 'gothik', loot: 'each' },
  ] as ReadonlyArray<{ name: string; bosses: readonly string[]; script: string; loot: 'each' | 'last'; tanks?: number }>,
  /**
   * Onyxia's air phase (2026-11-30, issue #32, boss-scripts/onyxia.ts); the breath's chance is a stand-in for the positions the fight lacks, not a rule of the script:
   * - `breathFail`: the chance, at mastery 0, that a player is in the line of the Breath (falling linearly to 0 at mastery 100, as sapphiron.hideFail).
   */
  onyxia: { breathFail: 0.2 },
  /**
   * Ragnaros (issue #200, boss-scripts/ragnaros.ts): Might of Ragnaros is played as a threat drop (#32, the owner, 2026-11-30), on the player with the most mana
   * (the owner's rule: the script's own pick is a random mana user).
   * - `mightThreatPct`: the change of that player's threat on him, in percent (CMaNGOS modifyThreatPercent; -100 clears it).
   */
  ragnaros: { mightThreatPct: -100 },
  /**
   * Firemaw (issue #76, the owner, 2026-12-03, option A: the tanks swap; line of sight is not built, boss-scripts/firemaw.ts):
   * - `swapAt`: the holder's Flame Buffet stacks at which it hands Firemaw over (Classic's raids swapped at a few stacks);
   * - `tanks`: how many of the raid's tanks take turns, the holder and the spares.
   * Kept at 5 / 3 after the `bosses` block measured 5/3, 3/3, 3/4 and 4/4 (2026-12-04): none moved Firemaw's wins (0/5 at mastery 50, skilled 1/5 against 0/5 for
   * 3/3), and the smaller thresholds only lengthened the fights (+10 to +25 %); the wall left is probably the raid's own stacks, which a tank swap does not answer (no fight log was read: unverified).
   */
  firemaw: { swapAt: 5, tanks: 3 },
  /**
   * Naxxramas's three scripted encounters (2026-11-25, « Naxxramas's mechanics are scripted from CMaNGOS », boss-scripts/thaddius.ts, loatheb.ts, sapphiron.ts):
   * the numbers the fight has no position to read, each one a share that a person's `mastery` (0..100, 50 for a unit with none) lowers, linearly to nothing at 100.
   * - `thaddius.wrongSide`: the chance, at mastery 0, that a player whose charge changed with Polarity Shift stays on the platform of the other charge (the fight
   *   has no positions); `wrongMs`: how long such a player stays there before crossing; `pullHoldMs`: how long an add acts on nobody when Magnetic Pull takes
   *   each tank across to the other add.
   * - `sapphiron.hideFail`: the chance, at mastery 0, that a player is behind no ice block when Frost Breath lands.
   * - `sapphiron.blizzardFail`: the chance, at mastery 0, that the player a Blizzard falls on stays in it (the reaction time of the person is the time it takes to leave).
   * - `chain`: a damage chain whose multiplier is above 1 (Sir Zeliek's Holy Wrath, issue #258) makes at most `jumpsMax` hits (primary included) at mastery 0, down to `jumpsMin` at 100,
   *   linear (50 for a unit with none), drawn once per cast (sim/combat/chain.ts); it stands for the raid spreading out.
   *   Only the spells listed in `spells` ([28883]) grow; any other multiplier above 1 stays clamped at 1 until it is measured (issue #258).
   */
  naxx: {
    thaddius: { wrongSide: 0.25, wrongMs: 12_000, pullHoldMs: 3_000 },
    sapphiron: { hideFail: 0.2, blizzardFail: 0.5 },
    chain: { jumpsMin: 1, jumpsMax: 3, spells: [28883] as readonly number[] },
  },
  /**
   * A big raid seats one Shadow priest among its damage dealers, so Shadow Weaving (+15 % shadow damage taken, five stacks) reaches the boss and the
   * warlocks' damage rises (the owner's roster on #21: « 0-1 shadow priest » at 40; issue #247; sim/raid.ts `shadowSeatWanted`).
   * `sizes` are the raid sizes that seat one (`[]` turns it off, the A/B of the measure); `cls` and `talent` name the class and the talent
   * the build of that stranger must hold.
   */
  shadowPriest: { sizes: [40] as readonly number[], cls: 'Prêtre', talent: 'Shadow Weaving' },
  /**
   * A raid brings Classic's raid utility, assigned one per raid as a raid leader did (the owner, 2026-11-25; sim/raid-roles.ts, a pure table walk by the
   * party's order, no stream), on a raid's partners and strangers (the hero keeps their own bar):
   * - `curses`: the warlocks present each lay one on the boss in place of Curse of Agony, in this order (the first warlock the first line); the others keep Agony.
   * - `blessings`: the paladins present take one each, in this order, from those who can cast it (Kings needs its talent), each to the seat its `roles` prefer first;
   *   `suits` says whom a blessing is laid on (Might on melee and hunters, Wisdom on mana users that are no tank, Sanctuary on tanks, Kings on all).
   * - `fearWard`: a priest of a race that has the line (the line's `races`), when a foe of the fight casts a fear, wards the tanks (one priest a tank in turn).
   * - `tremor`: the first shaman of each group of five (its aura reaches the caster's group), when a foe casts a fear, plants Tremor Totem as their earth totem (a raid's other shamans plant their grouped defaults, one per element).
   */
  utility: {
    /** Off, a raid brings none of it (the A/B of the measure). */
    on: true,
    curses: ['Curse of the Elements', 'Curse of Recklessness', 'Curse of Shadow'] as readonly string[],
    agony: 'Curse of Agony',
    blessings: ['Blessing of Kings', 'Blessing of Might', 'Blessing of Wisdom', 'Blessing of Sanctuary'] as readonly string[],
    blessingRoles: {
      'Blessing of Kings': ['tank', 'dps', 'heal'],
      'Blessing of Might': ['dps', 'tank', 'heal'],
      'Blessing of Wisdom': ['heal', 'dps', 'tank'],
      'Blessing of Sanctuary': ['tank', 'dps', 'heal'],
    } as Readonly<Record<string, readonly string[]>>,
    suits: { 'Blessing of Kings': 'all', 'Blessing of Might': 'melee', 'Blessing of Wisdom': 'mana', 'Blessing of Sanctuary': 'tank' } as Readonly<Record<string, 'all' | 'melee' | 'mana' | 'tank'>>,
    fearWard: 'Fear Ward',
    tremor: { line: 'Tremor Totem', element: 'earth' as const },
    /**
     * The resistance answers (the owner, 2026-11-25, « Resistances are played as Classic's »), for a boss whose school is in `resist.bosses`: the paladins' Resistance Auras
     * (`auras`: the school's line (no Shadow Resistance Aura: its icon is not in client.json, and no boss of shadow is in `resist.bosses` yet), the first paladin of every group of five, laid in place of their own aura), the shamans' totems (`totems`: the line and its element,
     * the first shaman of every group, in place of that element's usual totem) and the priests' Shadow Protection (`wards`: one priest a group lays it on their group's five).
     */
    resistLines: {
      auras: { fire: 'Fire Resistance Aura', frost: 'Frost Resistance Aura' } as Readonly<Partial<Record<string, string>>>,
      totems: { fire: { line: 'Fire Resistance Totem', element: 'water' }, frost: { line: 'Frost Resistance Totem', element: 'fire' }, nature: { line: 'Nature Resistance Totem', element: 'air' } } as Readonly<Partial<Record<string, { line: string; element: 'earth' | 'fire' | 'water' | 'air' }>>>,
      wards: { shadow: 'Shadow Protection' } as Readonly<Partial<Record<string, string>>>,
    },
  },
  /**
   * Resistance gear for the boss that calls for it (sim/resist-gear.ts, the owner 2026-11-25). `bosses`: the raid bosses whose damage is mostly of one school (the casts' lists
   * and scripts: Ragnaros, Magmadar and Baron Geddon's fire, Onyxia's fire breath, Sapphiron's and Kel'Thuzad's frost, Huhuran's and Viscidus's nature), the creature's id → the school.
   * A member wears, for that boss, the resistance pieces they own in place of what the upgrade rule (items.ts bestSlot, Pawn's sum) rates under them once a point of
   * the school's resistance is worth `weight` points of the spec's main stat: a point of resistance takes 0.75 / 5 / 63 = 0.24 % off every blow of the school (CONFIG.combat.resist),
   * a point of the main stat adds about as much to a damage dealer's output, so 1:1 would be an even trade; a raid that prepared for a fight gives up more for it, hence
   * `weight`. What they own (`owns`): the pieces of the loot tables of the raids a guild came through before this one (raid id → raids; the balance report's tier gear, tools/balance/tier-gear.ts,
   * is the same table), each owned with the chance `share` drawn from the member's name and the piece (a deterministic hash, no stream: the loot is shared among forty).
   */
  resist: {
    on: true,
    weight: 1.5,
    share: 0.5,
    bosses: {
      'npc:11502': 'fire', 'npc:11982': 'fire', 'npc:12056': 'fire', 'npc:10184': 'fire',
      'npc:15989': 'frost', 'npc:15990': 'frost',
      'npc:15509': 'nature', 'npc:15299': 'nature',
    } as Readonly<Record<string, 'fire' | 'frost' | 'nature' | 'shadow' | 'arcane'>>,
    owns: {
      'raid:409': ['raid:249'],
      'raid:469': ['raid:409', 'raid:249'],
      'raid:531': ['raid:469', 'raid:409', 'raid:249', 'raid:309', 'raid:509'],
      'raid:533': ['raid:531', 'raid:469', 'raid:409', 'raid:249', 'raid:309', 'raid:509'],
    } as Readonly<Record<string, readonly string[]>>,
  },
} as const;
