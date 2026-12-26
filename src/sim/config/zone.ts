import type { Quality } from './gear.ts';

export const zone = {
  /**
   * An outing's extras (sim/zone/stops.ts `extrasFor`): per `per` slots of walk (`route.slotYd` yards each), an adventurer at that chance. The chests are not rolled any more: the zone's real ones are walked to (#545, spawns.ts `chestsAlong`).
   */
  outing: { per: 10, adventurer: 0.8,
    /** The outings in a row, in one zone, that gain no experience at all after which the zone is lost to the planner like one he died out of (#339 step 3, danger.ts `startOuting`): a stall, three outings are about ten minutes of play. */
    dryMax: 3,
    /**
     * Resource nodes (Mining, Herbalism: sim/professions.ts) come from the zone's own numbers. For everyone, as scenery, a free
     * fight is a node at the zone's real share of nodes among what stands there (zone.ts nodeShare: no constant). A gatherer
     * also rolls, per profession and per `per` steps, one node for every `perRoll` of the zone's standing nodes they can
     * gather, at most `max` (`perRoll` turns the dump's count into road steps; the balance block `professions` measures it).
     */
    gatherer: { perRoll: 15, max: 2 } },
  /**
   * The route of an outing (#481): built from the quest log and a goal, fights met along the path.
   * `aggro`: how far from the walked path a monster pulls, CMaNGOS's `Unit::GetAttackDistance` (mangos-classic, `src/game/Entities/Unit.cpp`),
   * the owner's rule of #494: `max(min, detect + min(levels, mobLevel - heroLevel))` yards. `detect` is the dump's `creature_template.Detection`
   * (18 for 10,253 of its 10,384 creatures), and only the fallback: each creature's own (`MobDef.detect`) is read first; `levels` caps the level difference counted, not the yards: there is no cap in yards (43 at most).
   * `assistYd`: how far a monster's call for help carries unless its template says (`MobDef.call`), 10: CMaNGOS's `CreatureFamilyAssistanceRadius` (the default of `mangosd.conf`); the up points within it of its own faction that answer calls join the fight (`meetAlong`).
   * `avoid` (#499, step 6; every camp since #514): the cost a path pays to cross the aggro range of a monster that attacks the hero on sight, in the search's units (a land step is 100): `perCell` for each cell in range of such a monster, `perLevel` more for each level it is above him. The range is the monster's own `aggroYd`, which shrinks a yard for each level it is below him. 200 each (twice a land cell): a project lever, not Classic's (« Classic players keep to roads the game has no data for »); tuned only by the deaths measured.
   * `ahead`: stops the bar shows before the fog. `grindPulls`: fights of a grind stop.
   * `trackWaitMs`: how long « Traquer » waits at a rare's spot before the goal ends. `gatherCount`: the default count of « Récolter ». `gatherMs`: the game time one gathering takes, for the goal window's estimate (6 s).
   * `stuckMs`: game time without progress after which the route is dropped for a grind. `slotYd`: yards of walk worth one of the old rolled slots,
   * which scales the chests, rares and strangers' chances: 72, the mean yards of a step's walk (the fight, giver, objective and hand-in legs of the walk tally) over
   * 3 seeds × 5 h of `simulate` + `autopilot` from a level 5, 25 and 45 warrior (104, 56 and 56 yd: the first climbs to 11-12 within its hours), measured once for #481 step 4. `wornOptions`: the choices of « équipement < »; `wornBelow`: its default.
   */
  route: { aggro: { detect: 18, levels: 25, min: 5 }, avoid: { perCell: 200, perLevel: 200 }, assistYd: 10,
    /** How far from his walked path a gatherer meets the nodes he can gather: the minimap's own window, 28 picture pixels of the zone map's 300 round the hero, in yards across the 39 zones' extents a median of 392 (from 203 to 946; #499, the owner's Q1 (a)). */
    trackYd: 392,
    /**
     * How far from his walked path the hero sees a treasure chest and walks to it (#545). Classic has no tracking for chests: the player sees the model, so this is not `trackYd`. 90 yards is CMaNGOS's default `Visibility.Distance.Continents` (what the server shows a player on a continent: a game object farther away is not sent to the client). NOT verified: the dump holds no mangosd.conf, so the 90 is from memory of its default, and the client's own draw distance for a small model (it may cull sooner, with its object fade) was not looked at.
     */
    chestYd: 90,
    ahead: 3, grindPulls: 8, trackWaitMs: 300_000, gatherCount: 10, gatherMs: 6000, stuckMs: 1_200_000,
    slotYd: 72, wornOptions: [0, 0.1, 0.25, 0.4] as readonly number[], wornBelow: 0.25 },
  /**
   * Events on the track (things come to the group): quest giver, chest, stranger, gathering. `offer` and `turnin`: the
   * giver's frame and the reward frame wait for the player (« Accepter », « Terminer la quête »), or this long.
   * `deliver`: the ender of a quest with nothing to do but be seen walks onto the road (the same length as the giver's `quest`: the same
   * walk up to the group); `explore`: the walk into the place a quest asks to be discovered (a little longer than a gathering, which is
   * one cast per thing: the group crosses the area and the chat names it).
   */
  eventMs: { quest: 1500, offer: 3500, turnin: 3500, chest: 1300, adventurer: 1500, gather: 1800, deliver: 1500, explore: 2000 },
  /**
   * Road moments (sim/zone/moments.ts, issue #482): a timed « Sur la route » frame raised when the walk to a rare, a resource node, an elite met on the path or a band
   * of enemy players is planned; the cautious pick (skip, or go around) is taken when nobody answers. The non-default pick plays the node as before: no multiplier.
   * Budget: none in the first `leadMs`, then 1 per `everyMs` of outing (`max` at most), `gapMs` apart: moments stay events, not noise.
   * `timerMs`: game time before the default is taken (a rare or a node is a small choice, a camp or an elite pack a bigger one).
   * Wave 2 (issue #532): `help` a stranger under attack, `giver` a quest giver near the path, `hurt` a fight reached hurt or low on mana, each with its own timer.
   * `giverYd`: how far from the walk a giver's spot may lie to be offered (the reach of a quest hub, `walk.hubRadius`). `hurt`: the shares of the hero's max life
   * and mana below which he arrives hurt (starting values, no healer in the group).
   * Camp: `pvpAroundMs` the way around costs, `pvpWaitMs` « Attendre » waits, `pvpLeave` the chance the players left by then.
   * `risk`: the pips, as fractions of `objectives.maxCost` (up to `low` is 1 pip, up to `mid` is 2, above is 3).
   * `bot`: the balance bot that answers well takes a pick at `maxRisk` pips or less whose XP per second added (a node: its copper per second) is `ratio`
   * times the hero's own rate this outing, and no fight with enemy players (#562).
   */
  roadMoments: {
    leadMs: 60_000,
    everyMs: 360_000,
    max: 3,
    gapMs: 90_000,
    timerMs: { rare: 8000, node: 8000, camp: 10_000, pack: 10_000, help: 10_000, giver: 8000, hurt: 8000 },
    giverYd: 60,
    hurt: { life: 0.6, mana: 0.5 },
    pvpAroundMs: 40_000,
    pvpWaitMs: 30_000,
    pvpLeave: 0.5,
    risk: { low: 0.5, mid: 1 },
    bot: { ratio: 1.2, maxRisk: 2 },
  },
  /**
   * An objective is given up after `maxDeaths` deaths on it, or `maxTries` turns at a line whose targets are all away (a rare killed, not
   * back yet). A quest given up comes back once the hero has gained `backLevels` levels (quests.ts questBack). One death and two levels since issue #281
   * (the owner, 9 Dec 2026: « yes wait 1 level, if no improvment in the simulation test to wait 2 levels »; one level left a climb seed of eight stuck at 22, two gave fewer deaths an hour in every bracket): with the quest log most deaths fall on a quest, and the second try at the monster
   * that just killed the hero was fought no stronger. A quest's XP and money are the dump's (no per-objective factor since v121).
   */
  quest: {
    maxDeaths: 1,
    maxTries: 2,
    backLevels: 2,
    /** Pulls and events one quest may spend on its objective: a line that drags past it (a drop that never comes) is given up. */
    maxTurns: 400,
    /**
     * The quests the hero holds at once (the quest log, `ZoneState.log`): Classic's cap of 20. A quest of another zone stays in it and
     * counts; a giver offers the quests open to the hero until it is full.
     */
    logMax: 20,
  },
  /** How the quests' goals play (sim/zone.ts, `QuestGoal`). */
  objectives: {
    /**
     * A group pulls what it can kill: the most monsters (down to one) whose fight the estimate prices at this share of the
     * hero's life or less (combat/estimate.ts fightCost), and a quest to kill an elite is not taken when one costs more than
     * this (the genre: nobody pulls three at once on a mage, nobody takes an elite quest alone in greens).
     */
    maxCost: 0.8,
    /** A single monster is left alone from `maxCost × skull` (a fight the hero loses more often than not). */
    skull: 1.2,
    escort: { ambushes: 2 },
    /** A gathering (a `gather` goal's object) is ambushed by the owners of the place at this chance. */
    gather: { ambush: 0.35 },
  },
  /** The flight to another zone (world map): the flight itself, between the two Towns (zone.ts travelLeg, mount.ts travelMsOf). */
  travelMs: 6000,
  /**
   * Classic's group XP (CMaNGOS Group::RewardGroupAtKill, XP::xp_in_group_rate): each member standing at the kill earns
   * the kill's XP × `xpGroupRate[members standing]` × their level / the sum of the standing members' levels (two of a
   * level: half each; three: 39 %). Quest XP isn't shared.
   */
  xpGroupRate: [1, 1, 1, 1.166, 1.3, 1.4],
  /**
   * The rate of a group of more than five (a ten-player dungeon: Upper Blackrock Spire): CMaNGOS's XP::xp_in_group_rate(count,
   * isRaid) ignores `isRaid` and, past five, returns max(1 - count × 0.05, 0.01) (src/game/Tools/Formulas.h of cmangos/mangos-classic,
   * master, read 2026-11-24; its own comment calls the formula guesswork), 0.5 for ten; Group::RewardGroupAtKill then splits the
   * kill by level over every member in range. (Formulas.h and Group.cpp are not in the source copy of `local/cmangos/`.)
   */
  xpBigGroup: { perMember: 0.05, min: 0.01 },
  /**
   * Classic's Group Loot (the default of a group of strangers): the coins are split evenly among the group (the
   * remainder lost), an item of `rollFrom` or better is rolled for (Need by those who can use it, else Greed by all),
   * and the rest of each corpse goes to one member in turn (round robin, zone.ts corpseLoot).
   */
  groupLoot: { rollFrom: 'green' as Quality },
  /**
   * A meal when a life falls under `hpBelow` or a mana under `manaBelow`. The hero eats one food under `eatBelow` life
   * and drinks one drink under `eatBelow` mana (a second one when the first won't take them back over `eatBelow`, at
   * most `unitsPerMeal`), and recovers `natural` a second always, plus what the units eaten restore (their tier's
   * points, SupplyTier.heal) at the genre's rate × `mealK` (1 since issue #66, 2026-11-16: Classic's own eating time, the
   * tier's 18-30 s; it was 3 while the pauses were thought too long): heal / seconds / the hero's life (or mana, both as
   * the player frame reads them, talents in) × 100 % a second (road.ts supplyRate). Partners eat and drink the same way from a stock
   * of their own (Mate.stock, free, at the best tier of their level, measured against their class's pools; the inn fills it again), and a
   * partner out of stock recovers at `natural` alone. `perSecond` is the road's rate, the flight's and the pets'. Before an objective, the group eats if anyone is
   * under `prepBelow`.
   */
  rest: { hpBelow: 38, manaBelow: 22, margin: 1.3, perSecond: 16, natural: 4, eatBelow: 80, prepBelow: 100, mealK: 1, unitsPerMeal: 2 },
  /**
   * After the last step of an outing (or the hearthstone) the group casts its hearthstones to the
   * inn, walks in, meets the innkeeper (the shop waits `shopMs` without an action, at `shopAt` of
   * the stay), sleeps (full life and mana), and walks out again.
   */
  inn: { hearthMs: 2500, stayMs: 2500, walkMs: 2500, shopAt: 0.42, shopMs: 8000 },
  /**
   * The flight to another zone (zone.ts travelLeg): the hearthstone home (inn.hearthMs), the Town's street to the
   * flight master's perch (townMs), the flight itself (travelMs / mountK), the landing Town (landMs; the Town window
   * opens at shopAt of it, every time, and the sim waits while it is open), then the walk into the zone (inn.walkMs /
   * mountK). A trip pending at dawn skips the hearthstone: the Town leg starts at fromTownAt of it (the group is at
   * the inn's door, past the landing flash).
   */
  flight: {
    townMs: 3500, landMs: 3500, shopAt: 0.6, fromTownAt: 0.2,
    /*
     * The way between two zones (issue #339, step 2, docs/sim/flights.md): the flight itself is the route of sim/zone/route.ts, no longer one flat `travelMs`. `fare` is the share of the
     * real fare (the line's `TaxiPath.Cost`, copper) the hero pays at take-off: 1, the owner's answer on #326 (« the real fare is paid »). `discoverYd` (60; the owner, #494/#500: « only passing in the town »; Classic teaches a master when you talk to him, so 60 yards is already looser): a master within this many
     * yards of a walk's path (an outing's leg, the way home, the ground between zones) is learned when the walk is done; landing in a zone teaches none. `islands`: the zones with no way on foot to the rest of their continent, left only by a
     * transport (Teldrassil: the owner on #326, « Teldrassil is left by its ship »): the ground between zones is a straight line (the walk grids stop at a zone's border), and the world's boxes
     * overlap, so this one fact is not in the data. A world with no positions (the synthetic test dump) keeps the flat flight, `zone.travelMs`, which the quest errands' round trips also still use (#339 step 3 replaces them).
     */
    fare: 1, discoverYd: 60, islands: ['zone:141'] as readonly string[],
  },
  /**
   * The ghost runs the road walked out, at the walk's pace (zone.ts ghostRunMs, issue #68). A member who falls in a fight
   * the group wins is resurrected by a healer (a partner of role heal, or a heal-style hero) who stands: Classic's
   * Resurrection, Redemption and Ancestral Spirit are 10 s casts, one body a cast (it was 1.5 s for all the dead at once
   * until issue #6); the cast is flat (no mastery, no haste, no mana). rezAt 50 is kept from before that issue: one value
   * for the ghost run and the rez. Without a healer, the group waits for the ghost run.
   * `rebirthCastMs` (10 s, #618) is the owner's departure (docs/design/decisions/combat.md): the druid raises out of combat like the others, with a
   * Resurrection's cast in place of Rebirth's 2 s, and without the battle rez's cooldown.
   * `lieMs` is how long the hero lies dead before the « Libérer l'esprit » popup; `releaseMs` is its countdown in game time (Classic's
   * 6 min, shortened for an idle pace: a departure); `recapMax` is the number of hits the death recap keeps.
   * `outingMax` (#339 step 3): the deaths of one outing after which the group stops it (the hearthstone's trip home, as a player gives up a bad evening) and the zone is lost to the planner until the hero has gained
   * `quest.backLevels` levels (the same two as a quest given up, #281): a hero who dies again and again on the same ground has no fight a rule of the loop could price, and without this the loop itself would hold
   * him there for as long as the planner said « stay » (a trace of the first planner: 24 hours of fight, rest, dead in Silverpine).
   * `outingWindowMs` (#481): on a route the deaths that count are those of the last 15 minutes of game time. The cap was sized on a rolled outing, 10 to 20 minutes long; a route's outing lasts an hour
   * or more, and three deaths spread over it closed a zone after the other until the hero had none left of his level (four climb seeds of eight stuck in a gray zone).
   */
  death: { rezAt: 50, rezCastMs: 10000, rebirthCastMs: 10000, lieMs: 2000, releaseMs: 15000, recapMax: 10, outingMax: 3, outingWindowMs: 900_000 },
  /**
   * The retreat from a lost zone fight (#573, sim/combat/retreat.ts). `life` (0.25) and `cost` (1.5) are the spec's thresholds: under a quarter of his life a
   * member leaves a fight the estimate says costs more than the life he has left, and at any life one it says costs more than 1.5 times his pool.
   * `runMs` (6 s) is the leash: at Classic's run speed (`pace.runYps`, 7 yards a second) it is about 42 yards, close to the spec's 40; the engine has no yards,
   * so a foe that cannot keep up for this long gives up. `deathWeight` (1/3): what a retreat counts toward `death.outingMax`; a project choice with no Classic
   * source, as Classic has no cap. `checkMs` (500): how often the estimate is read during a fight, a throttle of its cost, also a project choice.
   */
  retreat: { life: 0.25, cost: 1.5, runMs: 6000, deathWeight: 1 / 3, checkMs: 500 },
  /**
   * The walk between two pulls (#105, 2026-11-15): `walkYards` at Classic's run speed `runYps` (7 yards a second on foot; the mounts' +60 % /
   * +100 % and the road spells divide it: mount.ts stepWaitMs). 40 yards is measured on the dump: over the 39 zones, the median distance from a
   * spawn of a zone's monster to the nearest spawn of the same creature (the next pull of a kill line; 53 yards on average, 26.5 to any of the
   * zone's monsters). `waitMs` (≈ 5.7 s on foot) follows from them; it was 0.7 s until v141.
   * mobStartX and mobStopX are x on the fight's 384-px stage (render/stage.ts): the start just past its right edge, 92 px of approach.
   */
  pace: { walkYards: 40, runYps: 7, waitMs: Math.round((40 / 7) * 1000), mobStartX: 396, mobStopX: 304, mobSpeed: 0.07, dieMs: 400 },
  /**
   * The real walks (issue #285, the third sub-issue of #24): the hero has a place in its zone (`ZoneState.at`, yards, the world's own) and a walk costs the
   * straight-line distance to where the step happens, at `pace.runYps` (on foot, mounted or on a road spell: mount.ts roadK), in place of the flat `walkYards`.
   * There is no switch: a step with no spot (a world or a zone with no positions, a quest the dump gives none for, a place in another zone) is played where the
   * hero stands, for `pace.walkYards` (docs/sim/outing.md, « The real walks »).
   * - `pullRadius` (150 yd): an ordinary fight is drawn among the monsters with a spot within this many yards of the hero (the edge of a cluster counts: `Spot`
   *   `r`), the nearest ones when none is. It is the spike's value (2026-12-06), not Classic's: three camps (`CAMP_RADIUS` 50 (content/camps.ts), a pack standing within
   *   about 40) is as far as a player's eye goes to pick the next pull; it moves where the hero grinds, not how long a walk costs.
   * - `hubRadius` (60 yd): the quest givers and enders within this many yards of the hero's spot are one hub (the importer measures a quest hub within about 60 yards,
   *   docs/content/quest-places.md): a giver's step hands in and offers what stands within it, the rest waits for the next hub or the outing's end.
   * - `swimYps` (4.72): the swimming speed of Classic's player (a yard a second: 4.722, the unmounted swim speed), for the walk across water; a mounted hero dismounts to swim, so the mount's factor never applies to it.
   * - `path` (issue #286, the walk grids of docs/content/walk-grids.md): `snapYd` (25) is how far from a spot the path looks for the nearest passable cell before it widens the search (the stub to a place the terrain does not hold: a cave, a mine, an upper floor, is walked straight); `cacheMax` bounds the per-game cache of the paths between two cells, which is emptied when full (a cached and an uncached path are the same).
   * - `trip` (#298): a quest step in another zone or a capital is a round trip. a trip to another continent rides Classic's own boat or zeppelin (#306: `world.transports`, the shortest way each direction, the real `rideMs`, boarding instant until #307 adds the wait; no number here); `dockReachYd` (30): how far from a ship's stop (`TransportDock.at`, a point in the water) the hero's boarding point is looked for, the nearest cell of ground or of a pier's deck that a dry route from the zone's flight master reaches (the owner, 2026-12-09: a ship is boarded from its pier, the walk to it never swims); `capitalYd` (250): the walk from a capital's flight master to the NPC, each way (a capital has no grid).
   * - `ghostK` (1.25): the ghost's run speed (Classic's Ghost aura, spell 8326: +25 % run speed); the mount's own factor still serves a hero who has one
   *   (mount.ts: the older rule, the ghost on a mount), the faster of the two is used, not both.
   * - `home`: what sends the hero to restock (the owner's answer to #282, 2026-12-07: « go with your recommendation », options 2 and 3 together, so `vendor+hearth` is the default; the other two are kept to measure what the choice costs). `inn`: the zone's inn (a flight master
   *   when none serves the hero's side), by hearthstone when it is off cooldown, else on foot; `vendor`: when the provisions run out, on foot to the nearest vendor of
   *   food or drink the hero's side can use, who restocks them there (the night's repairs, sales, potions and trainer still wait for the inn: the end of the outing,
   *   a full bag, worn gear); `vendor+hearth`: the same, but the hearthstone takes the hero to its inn when it is off cooldown and the trip would be to the vendor.
   */
  walk: { pullRadius: 150, hubRadius: 60, ghostK: 1.25, home: 'vendor+hearth' as 'inn' | 'vendor' | 'vendor+hearth', swimYps: 4.72, trip: { capitalYd: 250, dockReachYd: 30 }, path: { snapYd: 25, cacheMax: 4096 } },
  /**
   * The planner (#339 steps 3 and 5a, `sim/zone/plan.ts`): where the hero's work is. Plans are compared over one span, the horizon `horizonMs` (30 minutes: about two outings of play. Step 5b (2026-12-12) tried the span the choice is really about, on the hypothesis that over 30 minutes a far zone's 10 to 23 minute trip eats the span and nothing is worth going to:
   * the traced choices of a level-42 hero (`node tools/zone-trace.ts --horizons 30,60,120,240`) do go to another zone at 13 of 117 decisions over 30 minutes, 77 over 60, 91 over 120 and 94 over 240. But a longer span did not play better:
   * levels at 150 h on eight seeds, 15 minutes 42.8, 30 minutes 45.4, a span following the trip (three times the trip to the richest other zone, 30 to 120 minutes) 44.3, and a climb of the last at 284.6 h against 275.3 for 30 minutes
   * with more zone changes (47.5 and 61.5 a seed at 41-50 and 51-60, for 40 and 53.5). So 30 stays): going is nothing earned for the trip, then the zone's work at its pace, then the base pace
   * for the rest; staying is the same with no trip. The work is estimated, not played: `killMs` the time of a kill or of one drop's chance in a fight that pays a quest, `gatherMs`, `useMs`, `exploreMs` and
   * `escortMs` the other lines'; `questMs` the quest's own frames and `turnMs` a hand-in at a giver already there; `workK` (level, factor) brings the lines' time to what a quest takes all in (the walks between
   * pulls, the meals, the loot, the supplies), measured on the climb's traces by bracket (`docs/sim/plan.md`, a seed's own ratio within ±30 % of its bracket's). `grindMs` (100 s): a kill of the zone's level every
   * 100 s of play with no quest, the base pace (measured on the traces: 32 to 39 kills an hour of outing time at levels 11 to 50, the fight, its rest, the walk between pulls and the loot). `margin` (0.1): he leaves
   * for a zone that earns 10 % more over the horizon, the least that keeps two equal zones from trading him (the trip is already time at nothing). `minWorth` (share of a level's XP, 0.5 %): a zone whose whole work is
   * under this is no work. Only the zones he can fight in count (`fightable`, danger.ts: his level has reached the band and he has not died out of it, `death.outingMax`); a zone he cannot fight in counts for the
   * hand-ins that stand in its Town, within `walk.trip.capitalYd` of the flight master he lands at.
   * `skullLevels` (10, the owner's number, #499): a trip whose walk meets a monster this many levels above the hero or more is not a candidate (the planner refuses a way through a skull; an order of the player's is not refused); the packs a trip meets add their kill time to its price.
   * `followAhead` (2, issue #469): the levels past his own within which the zone's own list counts what it holds ahead (the chain its offers open): a starting valley's chain is worth its length, as Classic keeps a new hero there; further would price the next band's quests.
   */
  plan: { killMs: 60_000, gatherMs: 45_000, useMs: 30_000, exploreMs: 60_000, escortMs: 240_000, questMs: 60_000, turnMs: 20_000, margin: 0.1, followAhead: 2, minWorth: 0.005, horizonMs: 30 * 60_000, grindMs: 100_000, skullLevels: 10,
    workK: [[1, 1.4], [11, 2.5], [21, 2.1]] as ReadonlyArray<readonly [from: number, k: number]> },
  /** A road fight's incident, per fight, when the group has the tag: a leeroy pulls one more, an afk healer is away, an under-geared tank (gear) is short of armor and life (the dungeon weighs gear and afk the same). One at most. */
  incidents: { leeroy: 0.25, afk: 0.3, gear: 0.3 },
  /**
   * The adventurer met on the track: role, time to answer, how many of their own quests they stay for. One is done
   * with each quest the hero turns in (alongside), else on its own after `questSteps` steps together: a zone whose
   * quests are all done keeps no one. twice the old quest giver every 5 steps: the hero's turn-ins come every ≈ 8 steps at most, so
   * where quests are left they always come first.
   */
  encounter: {
    /** The client leaves 60 s on a party invite; 15 s were 7 s at ×2, too short to read and click (playtest, 2026-12-20). */
    answerMs: 60000,
    roles: ['dps', 'dps', 'heal', 'tank'],
    quests: { min: 2, spread: 2 },
    questSteps: 10,
  },
  affinity: { start: 40, perQuest: 10, perItem: 5, ninja: -10, leeroy: -5 },
  /** The zone group: the hero and two partners at most (road invitations, the companion, a quest group). */
  party: { max: 3 },
  /**
   * « Chercher un groupe » on a group quest (Classic's Type 1, sim/quest-group.ts): the guild members available, then the contacts (at the
   * guild invitation's contactChance), fill the group for that quest; those more than `levelBelow` levels under the hero aren't asked.
   */
  questGroup: { levelBelow: 3 },
} as const;
