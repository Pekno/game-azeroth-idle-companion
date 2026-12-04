# Zones and what a fight is

Part of the simulation's docs (docs/sim.md).

- **`zone.ts` and its parts** (issue #21): `src/sim/zone.ts` is only an index: a header and `export { … } from './zone/<part>.ts'` blocks by name, so its importers are unchanged and a pinned test (`zone-index.test.ts`) holds its surface. The parts, which import each other directly and never the index:
  `types.ts` (the types, `NODE_KINDS`, `TOWN_PAGES`, `noRewards`), `quests.ts` (the plan and goals, the rewards, taking and turning in), `trip.ts` (the inn and travel legs, the hearthstone, the ghost), `mobs.ts` (who is met: levels, weights, rares, the quest hunt, the skull block), `track.ts` (the zone's creation, the outing's track and nodes), `fight.ts` (PvE and PvP fights, falling and death), `loot.ts` (drops, rolls, corpse loot, coin), `cast.ts` (postures, gathering, meals), `events.ts` (strangers and events), `invite.ts` (offers and invitations), `inn.ts` (the Town's errands and shops), `travel.ts` (flights, the purse, auto travel, the way home), `step.ts` (`zoneStep` and the step's bookkeeping).
  The split moved code only: no number, no draw (`game.rng.*`, `Rng.branch`, `run.rng`) and no module state changed place but `poorSaid`, which lives in `travel.ts`; the same seeds give the same results. A part's top-level code never reads a value of another part (the parts form import cycles).
- **Zones** (`zone.ts`, `levels.ts`, `loot-table.ts`):
- **Random suffixes:** `instantiate(content, id, rng?)` (`loot-table.ts`) copies a template;
  given an Rng, one with a `suffixPool` (« of the Monkey ») picks one of `content.suffixPools[pool]` by weight (one draw), resolves it in `content.suffixes`, names the item `<name> <suffix>`, adds the suffix's stats (summed per stat) and effect lines.
  A rolled instance never carries `suffixPool`; without an Rng (a quest reward's preview) the template stays unrolled and the tooltip says « <Enchantement aléatoire> ».
  Every call that gives an item rolls on its stream: the zone's `rng.loot` (corpses, quest rewards), a run's `run.rng` (tableDrops, and primeItem and questPick, which pick among unrolled templates; only the chosen one rolls: questReward).
  `effects` lines are display only.
- **Who you meet:** each fight picks a non-elite monster by `encounterWeight` (its `weight` × `CONFIG.levels.near` per level between the hero and the levels it is met at, their mean: a wide zone's middle meets its own level more than its bottom; quest targets and chest drops too), among those whose level range meets the hero's window (`CONFIG.levels.window`, else the closest levels), then rolls its level in that range.
  A zone gray to the hero (its `maxLevel` at their `grayLevel` or under: come back down to farm) is met whole, every ordinary monster up to the window's top by its spawn weight alone (`encounterWeight` weighs a monster out of the window that way), not the zone's odd high-level creature alone;
  its road chests are at the zone's top level at most.
- **The level gap** (`levels.ts`: gray level, `conOf`, `xpFactor`) scales XP (0 for gray).
  It no longer scales the fights: a monster of another level has the dump's numbers for that level (`creatureUnit` lerps its life between its lowest and highest level), and the engine's hit table does the rest (`weaponSkill` / `defense` by level, the crushing blows of a +3).
- **Foreseeing the pack and the stranger** (#252): the render places what comes to the group out of sight before its walk, so the sim can say it early without drawing.
  `fightStart`'s pick, level roll and pull cut are `packRoll(g, r)`, with no side effect; `fightStart` calls it on `g.rng.zone` (the same draws in the same order), `foreseePack(g)` on a copy, `new Rng(g.rng.zone.state)`, for the step `nextStep` would start (a fight, a rare, a pvp step, an objective with a kill, loot or escort line left), and null for anything else and for an ambush.
  `foreseeStranger(g)` does the same for `strangerRoll` (the adventurer's role, member and quests left) when the step is an `adventurer`.
  Neither moves the zone stream, so the climb is the same with or without them (`tests/unit/zone-foresee.test.ts`); the forecast is wrong only when the group changes during the walk, and the render then falls back to the fade.
- **What a fight is** (Phase 3A, 2026-10-31: the zone's fights run on the engine, `sim/combat`): `fightStart` keeps the pick (the quest's target, a rare step's rare, else a monster by `encounterWeight`), the level roll, the quest / rare / waves logic, the incidents and every chat line, then builds the fight: `buildParty(g, afk)` (`sim/combat-party.ts`) makes a `heroUnit` (`heroRotation(g)`, the Mate's percent life and mana), a `mateUnit` per partner (their class, race, role and `m.level ?? player.level`, `gs` from `gsOf`: the saved gear score of a friend or a member, `null` = the par doll of a stranger;
  their role's default rotation at every rank their level allows) and a `petUnit` per standing hunter's pet (its race's beast found by name in `content.creatures`, at its owner's level, the Mate's percent life);
  the foes are `mobs` × `creatureUnitOf(content, mob.id, level, { id: 'foe<i>', name })` (a leeroy pull is one more foe, as before) with `CONFIG.zone.far.damage` as `damageDone.all` on each (the distance makes them hit harder);
  the AFK healer's unit is `idle`.
  `newFight` takes `rng: g.rng.zone.fork()` (one outer draw per fight, so the track's draws don't move), `log: g.combat.logOn` and `onFall` → `fall`.
  The `ZoneFight` keeps `t` (the fight's clock, game ms), `mobs`, `elite`, `obj`, `rareNode`, `label`, `inc`, `who`, `mob`, `level`, `rank`, `shape`, `name`, `color`, and gains `combat` (the engine's `Fight`), `units: Map<string, Mate>` (unit id → the Mate it stands for: `hero`, `m:<name>`, `pet:<owner's Mate name>`, a warlock's demon among them), `foeIds` (`foe0`…), `target` (the Mate the front monster hits now, mirrored: `frontTarget`), `ttkMs` (the party's `estimate.ttk`, ms: what a screen with no engine clock takes the fight to last) and `seq`.
  `zoneStep`'s `fight` case is `f.t += dt; f.combat.advance(f.t)`, then `pullRecords`, `syncMates` (each unit's life and mana written back onto its Mate as percents, so rest, meals, the save, the HUD and the party frame keep reading Mates; a unit down is at 0; `Mate.power = { kind: 'rage' | 'energy', v }`, 0..100, the form's power, deleted for a mana class and out of a fight), `f.target = frontTarget(f)`;
  the engine's `over === 'win'` is phase `die`.
  A hero's Mate hp is the unit's, not the other way round: poking `Mate.hp` in the middle of a fight does nothing (tests use `tests/unit/helpers/fight.ts` `hurt` and `fell`).
  - **The traits and the race** are unit modifiers (`applyMods`, `CONFIG.combat.mods`): a carry adds `mods.carry.damageDone` (25 %) to `damageDone.all` of every unit of the party;
    a pro lifts nobody since 2026-11-06 (they are a better player: their own mastery, next bullet);
    the racials ride the same unit as the talents (`withRacials`), no multiplier of their own (the old `applyPerks` is gone).
  - **The skill, « Maîtrise »** (`mastery.ts`, `CONFIG.mastery`; 2026-11-06, the owner: fake players have a « skill » that weighs on their rotation and on dodging the monsters' spells; the hero has one like everyone): every person has `mastery` 0..100.
    A stranger's, an enemy player's and a contact's comes from the name alone (`baseMastery`: three hashed uniforms, a bell of mean `base.mean` 50 and `base.sd` 12, clamped 5..95; `masteryOf(name, traits)` adds the tags' `mastery` offsets, clamped 1..99), no stream drawn, so the same person every time;
    the hero's is saved (`Player.mastery`, `start` 50), a member's too (`MemberSave.mastery`: hydration derives a missing one).
    `mateMastery(g, m)` is the one reader.
    On the unit (`combat-party.ts applySkill`, `playPercents`): `(mastery − 50) × play.damage` (0.8) percent points on `damageDone.all`, the same on `healDone`, and for a tank `play.tankTaken` (0.2) off `damageTaken.all` and `play.tankThreat` (0.4) on the threat, plus the tags' `play`;
    nothing is written at 50 without a `play` tag, so the middle plays exactly as before.
    The estimate reads `damageDone.all` as before (it never estimated healing).
    **Growth** (`learnFromBoss`, from `run.ts win` and a boss `wipe`): the hero and the members in the fight gain `growth.dungeonBoss` 0.15 / `raidBoss` 0.4 × (100 − mastery) / 50, × `firstKill` 3 on the hero's first kill of that boss, × `wipe` 0.5 on a wipe, × the tags' `growth`, × `mentor`'s `groupGrowth` 1.5 when someone else in the fight is one;
    the hero caps at 100 (« Ta maîtrise passe à 51. » at each whole number), a member at 99;
    strangers never learn.
  - **The second Maîtrise, « JcJ »** (2026-12-04, #238, the owner: « each non-player both mastery, so both in PvP and PvE, … the two can grow on their own »): the value above is the **Maîtrise JcE** (every PvE reader is untouched: dungeons, raids, monster fights, gear, finds, reactivity), and everyone has a second one, `pvpMastery` (`Player.pvpMastery`, start 50; `MemberSave.pvpMastery`).
    `pvpMasteryOf(name)` is the same bell as `baseMastery` on the salts `a:pvp:`, `b:pvp:`, `c:pvp:` (the JcE's strings stay `a:mastery:`… byte for byte), clamped 5..95, no tag offset (the tags move the JcE one only), so the two are drawn independently: good at both is rare.
    `matePvpMastery(g, m)` is its reader, the twin of `mateMastery` (a stranger's is never `m.mastery`).
    **Who reads which:** only a PvP step of the road reads the JcJ one (`combat-party.ts`: `buildParty(g, null, { pvp: true })` for the hero and the partner, `enemyUnits` for the enemy players; their gear and the tags' `play` percents are as before); everything else stays JcE.
    **Growth** (`learnFromPvp`, from `pvpEnd` and a PvP death, once per fight, only when an enemy is not gray): `growth.pvpFight` 0.1 × (100 − JcJ) / 50, × `wipe` 0.5 on a loss, × the tags' `growth` and a mentor's `groupGrowth`; the hero caps at 100 (« Ta maîtrise JcJ passe à 51. »), a member at 99, strangers learn nothing; no stream is drawn.
    `masteryMind(pve, pvp)`: « hybride » when both reach the band « bon » (65), else the higher, a tie reading JcE: no flat penalty, no orientation field.
    `masteryKnown(m, kind)`, `masteryRange(name, value, kind)` (salt `pvprange:`) and `gainInsight(g, m, pts, kind)` take the kind.
    **The gear follows it** (`mate-gear.ts generateGear`: the per-person factor blends the name's own draw with the mastery at `CONFIG.mastery.gear.weight` 0.6 over `span` 35 points, then the tags' `gear`; a member's find rate × `(1 + find.rate 0.3 × (mastery − 50) / 50)` and their item-level target × `(1 + find.target 0.08 × …)`, `guild.ts findChance`, `mate-gear.ts standing`).
    **Reactivity** (2026-11-07): mastery also sets *when* a person reacts, `lock.ts reactMs` (600 ms at 50, −1.2 % per point, 250..1200): the run at a caster that stands back, the answer to a cast with an interrupt, the restart after a lock or a silence, all in the same bullet « Lockouts, silence and reactivity, for everyone » above.
  - **The tags** (`CONFIG.tags`, `mastery.ts hashTags`; 2026-11-06, the owner's archetypes « of player you can encounter in real world »): 26 `Trait`s, the 9 old ones rolled as before on the stream that makes a stranger, 17 new ones from the name's hash (`hashTags(name, have)`: the lines of `tags.lines`, one tag of a line at most, each tag at its `share` of the people whose line is free, `tags.max` 3 in all, none for a carry or a `clean` replacement; enemy players get them too, `pvp.ts enemyTraits`).
    One row per tag in `tags.rules` (`TagRule`: `tone` good / bad / mixed for the UI and the recruit policy, `share`, `mastery`, `play`, `avoid`, `avoidK`, `instantAvoidK`, `gear`, `find`, `growth`, `trainTime`, `trainGain`, `leaveOnWipe`, `leaveOnLostNeed`, `wipePatience`, `wipeLoyalty`, `groupAvoid`, `groupGrowth`, `noDrift`, `neverLeaves`, `joinK`, `failLoyalty`, `leaveBelow`, `online`, `staysOnWipe`, `dcFirst`, `needAll`): noob −20 and pro +20 mastery;
    tunnel +8 play and half the avoid chance, careful −6 and +15 points;
    boosted −15 mastery and 1.2 gear, reroll +15, 0.8 gear and 1.5 finds;
    caller +8 avoid points to the others (`applyCallers`, `callersMax` 2), mentor 1.5 growth to the others;
    tryhard 1.5 growth, 0.7 training time, 1.3 training gain, leaves on a wipe at 0.35 (`run.ts restStep`, after the quitter tank, one leaving a wipe at most);
    slacker 0.6 growth, 1.5 training time;
    ragequit leaves a dungeon at 0.4 when they lose a roll on an item they had Needed and wanted (`loot.ts resolve`, never in a raid);
    toxic −5 patience and −2 loyalty to the members present on each wipe (`run.ts wipe toxicWipe`);
    loyal never drifts down nor leaves a run;
    hopper 1.5 × the recruit chance, −8 loyalty at each failed run (`guild.ts runFailed`: a dungeon given up, a raid night stopped on its tries), leaves the guild under 25 (`leaveFloor`);
    casual 0.5 × online and 0.6 × finds, stays on a wipe;
    nolife 1.6 × online, 1.4 × finds, 1.3 growth;
    laggy is picked first by the disconnection incident and avoids instant areas half as well;
    greedy Needs every upgrade, and anything else they can wear as often as their mastery lets them (`1 − mastery / 100`; `loot.ts planChoice`, exempt from the ninja's scorn);
    quitter's 0.55 (a tank) moved here from `dungeon.quitter`.
    **On the road** (2026-11-15, #76, the owner: the road partners' tags act wherever they make sense, same rules for everyone): afk, leeroy and ninja always did (`fightStart`'s incidents at `zone.incidents.leeroy` / `afk`, `groupRoll`'s ninja), and the others read the same levers (`stays`, `leaveChance` in `guild.ts`, shared with `run.ts`, a guild member's chance × `memberLeaveK`):
    in `groupRoll` (`rng.loot`) a greedy partner Needs whatever their class can wear at their level (`canWear`), the tag learned when it is no use to their role, and a generous partner passes when the hero Needs too (« Prends-le, X te va mieux. »);
    a ragequitter who Needed and lost leaves the group at `ragequit.leaveOnLostNeed` once the corpse is done (`corpseLoot`), with the dungeon's bark and no recruit offer (`zoneLeave(…, false)`);
    when the group falls (`groupFell`, `rng.zone`, the end of the `dead` phase after a wipe; a won fight with someone down, `fallen`, is no wipe, as in a dungeon): a toxic partner's line (`barks.toxicWipe`) and each non-toxic guild member walking along loses `toxic.wipeLoyalty` for each toxic one, a quitter tank (`temp`) leaves at `quitter.leaveOnWipe` (dead or alive: the old « a dead quitter always leaves » is gone), then at most one tryharder at `tryhard.leaveOnWipe`, the first whose roll succeeds;
    a loyal or a casual one stays;
    a `gear` tank is an incident of the fight (`zone.incidents.gear` 0.3, the afk's rate: the dungeon weighs both the same; one incident per fight, after leeroy and afk): his armor × `dungeon.incidents.gear.armorK` and life × `hpK` for that fight, `barks.gearShame`, learned.
    A road partner (`temp`) leaves, and so does the companion (issue #33): tryhard, quitter (a tank) and ragequit at `memberLeaveK` of the lever, through the same `stays` / `leaveChance`. The companion loses `guild.leaveRunLoyalty` and no renown (`memberLeftRoad`), then sulks `guild.roadSulkMs` (15 min of game time, `MemberSave.sulk`, a design number): out of the road group only, still online for the queue's guild places, their own dungeons and the raid.
    A guild member leaves at `memberLeaveK` 0.5 of the chance, loses `guild.leaveRunLoyalty` −5 and costs the renown (`memberLeftRun`); in a raid nobody is replaced, the seat stays empty for the night.
    **Kept:** a member keeps every tag but `carry` (`KEPT_TRAITS`);
    `known` (saved) is what the hero has seen: joining reveals the good ones and `casual`/`nolife`, a boss killed together reveals the play tags of the hero's five (`seeBossTags`), a tag that acts is learned when it acts (`learnTag`, `knowMember`, one `barks.tagFound` line each with `{who}`), the growth tags when a member learns (`seeGrowth`).
    The recruit policy `good` asks a teammate who showed a good tag (`isGoodTrait`: tone good, not a carry) and no bad one (`isBadTrait`); a mixed one counts for neither.
  - **Prowl** (2026-11-05, the owner: a feral DPS « should also be able to start invisible to deal more damage as the rogues »; the lines `Prowl`, `Ravage`, `Pounce`, from the dump): a third line of the druid's posture and the feral DPS's automatic pick once Ravage is learned too (`defaults.dps`: Prowl, then Cat Form; `posture.waits`: `{ Prowl: Ravage }`, the owner: nothing to open with before; it can be picked by hand from 20).
    Its form `prowl` (the importer reads MOD_STEALTH on a Cat Form spell as `shapeshift prowl`: Classic's Prowl has no form of its own) is a cat no foe sees: `isHidden` (`combat/spells.ts`) treats it as stealth (no swings, no target, the first spell ends it, the slower walk-up: `approachK`), `afterHiding` leaves the unit in `cat`, and the stats, the weapon, the power and the drawing are the cat's.
    Ravage and Pounce are `onlyStealthed` (SPELL_ATTR_ONLY_STEALTHED, their `stances` being only Cat Form's), the default bar in Prowl is the class's `hero.formRotations.prowl`, the fight plays it as `stealthRotation`, then the cat's bar.
    It pays Cat Form's mana (`castCostPct`), so it costs a drink like the cat.
  - **Partners hide too** (2026-11-05, the owner): a partner rogue or feral druid whose role's automatic posture is hidden starts every fight in it, a raid's other seats too (`buildParty`, `inPosture(u, spell, hides)`), with the same engine rules as the hero: no swings, no target, the first spell ends it.
    A rogue's openers are in their role's rotation, a druid's come from `formRotations.prowl` at their level (`mateOpeners`, as `stealthRotation`).
    They slow the walk-up as the hero does (`approachK`, below).
    A partner away from the keyboard or disconnected never hides: they never act, so no monster could ever see them and a fight with them alone left standing could not end.
  - **Enemy players hide too** (2026-11-05, the owner: « as like a normal player, same behaviour »; `enemyUnits`, the same `mateInPosture`): a rogue or a feral druid of a PvP step starts hidden.
    A hidden foe is no target for the party (`focusFoe`), so a side's unstealth wakes the other side's players (`unstealth`), who may have had nobody to act on.
    When the whole party is hidden too, a hidden enemy with nobody in sight steps out (`decide`), or neither side would ever open.
    A druid is drawn in their beast, as a partner is (`beastOfRole`, `docs/ui.md`).
  - **The same rules for everyone** (2026-11-06, the owner: « Align all of them », after his « the rule for non-player/player enemy or friend have the same behaviour »).
    What the hero has, the partners and the enemy players have:
    - **An enemy player's pet** (`pet.ts strangerPet`, `combat-party.ts enemyPets`, `enemyUnits`): a hunter's beast from the taming level, a warlock's demon of their posture, as a partner's, a `petUnit` on the foe side with its rotation.
      The foes are the players (healer first), then the pets (`foeId`s in that order, `ZoneFight.mobs` counts both, `ZoneFight.pvpPets` holds each pet's owner, name and display for the screen).
      `isPlayerFoe` holds for them: no threat, no taunt; a pet goes for whom its owner is after, on its own once they are down (`retarget`).
      A side's pets do not hold it up: the party wins with every player down, as a wipe ignores the party's pets.
      A pet killed is no honorable kill (`pvpFightStart`).
    - **An enemy shaman's totems** (`enemyUnits`: `totemDrops` of their role at their level, grouped): `plantTotems` walks both sides and pays each.
      A totem's auras reach its own side (`alliesOf`, and `underTotems` for someone standing again); Searing and the area pulses strike the party (`pickEnemy`: whom the owner would hit, `playerTarget`); `grounded` works for any two sides.
      A foe-side Stoneclaw, Grounding or the like is on no default, so no enemy plants one today.
    - **Enemy players at range** (issue #14, the owner, 2026-11-13: « a caster stays back and casts, as the hero's partners do »): `range.ts standsOff(fight, f)` is a monster that stands back (`mode` 'ranged') or a foe-side player who is `atRange`, the party's own rule with the sides swapped (a pet is never one).
      `closed`, `closesAt` (the party hunter's dead zone), `meleeReach` (a rooted fighter cannot hit it) and `area.ts standsBack` read it, so an enemy mage or priest after a party hunter never pushes him into melee; a foe warrior still does.
      The test `f.target === u.id` comes before `standsOff`, or two enemy hunters recurse.
      **Not symmetric yet:** an *enemy* hunter is never dead-zoned in the sim (`closed()` only reads `fight.foes`, his own side), while the render puts him in melee once a melee party member is after him (`pvpMode`); fixing it needs a « since when » for a party unit's focus, which the sim does not keep.
    - **The walk-up** (`posture.ts approachK`): in the phase `come`, the pace of the slowest who hides among every unit of the fight, the hero, a partner or an enemy player (their spell's self slow, −50 at Stealth's first rank); otherwise the hero's posture alone.
      So a rogue in the group slows the group's start to each fight.
    - **A druid's form** (`posture.ts beastFormSpell`: Prowl pays for the cat): an enemy druid comes with it paid (`enemyUnits`: `cost` off their mana);
      a partner who drinks at a rest (`m.mana < below` at `startMeal`, `Mate.drank`, not saved) leaves it and pays it when the rest ends (`combat-party.ts reshiftMate`, in percent of their pool), as the hero's re-shift does.
      After paying they are at 45 % or more, over `rest.manaBelow`, so it never starts another rest.
      **Left out:** a partner's first taking of the form (they joined in it).
    - **A partner's fallen demon** (2026-11-06, the owner: « Same rule as real player, if it mean the group needs to wait then it needs to wait »; `pet.ts revivePet`, `queueMateDemon`, `zone.ts beginCast` / `finishCast`): on the road it is summoned anew as the hero's is.
      It falls: `Mate.demonGone` (not saved, as the zone's `demonGone` is not), no demon stands; when the group would next walk (`case 'wait'`, after any cast of the hero's) `queueMateDemon` queues the spell of their posture on `z.cast` with `who` the partner and `line` null, one partner at a time.
      Short of its mana (`mateCostPct`) the group rests first (`startMeal`, ending with everyone full).
      The phase `cast` holds the group for the spell's cast time, the partner in the cast pose (no bar, no `cast` event: both are the hero's); it ends with their mana paid and the demon at full life.
      A night or `zoneReset` brings it back with no cast (`petFull`), a dungeon or a raid revives it at `pet.reviveHp`, as the hero's.
      The balance report's grouped block has no warlock: probed apart (a warrior and a partner warlock, 6 seeds, 30 min, levels 20, 40, 55) it falls 0.07 times per 30 min on average, under 2 s of 1,800 s at level 40, the only one where it fell.
    - **A ganker** (2026-11-06, the owner: « No damage bonus, but rather just like friendly non-players, some are generated with better gear and better level »): `ganker.damage` (×3.5) is gone, a ganker is only a better level and a better gear share (below, « PvP on the road »).
      Measured, a hero in a full green doll dies at 20 / 30 / 40 / 50 / 55 / 60: 100 / 97 / 94 / 92 / 78 / 49 % (it was 100 % to 55, 96 % at 60).
    - **On the road**: `mount.ts roadByLevel` gives a partner or an enemy player the mount of their level (`CONFIG.mount.level`: they had the gold) or a druid's Travel Form while no mount of theirs is faster, for the eye only (`docs/ui.md`): the group walks at the hero's pace (`roadK`).
  - **Shred** (2026-11-05, the owner; the line `Shred`, « Lambeau », from the dump, taught at 22): the cat's strike from behind the target.
    The engine has no facing, so `CONFIG.combat.behindLines` gives the line the condition `behind`: the foe fights someone else (`pickTarget`).
    While it could land, `decide` stops at it when the energy is short, so nothing cheaper below it spends what it waits for: without that, Claw at 45 energy would always go before Shred at 60.
    Tiger's Fury, above it on the bar, then has to leave Shred its 60 (`pickTarget`'s `buff` case: its own cost plus Shred's while Shred could land, else twice its own), or it would take the energy each time it reached 60.
    Alone, a feral druid plays Claw; behind a tank, Shred.
    The estimate leaves it out (`plays`), Claw being the sure rate, so it never raises a pull.
    Backstab is under the same rule (`behindLines`, 2026-11-06), for a bar that holds it: it is on no default bar.
    A hidden unit has no foe facing them, so either can open with it from the shadows.
    Shred sits on the cat's own default bar, `formRotations.cat` (the caster lines being uncastable in it, a cat loses none, and the role's list stays at ten for a druid before Cat Form), which partners and an off-spec seat read too (`defaultLines`, `combat-party.ts`).
  - **A weapon spell is one blow** (2026-11-05): a flat part and a percent part are one `weapon` effect (`weaponPart` in the importer), Classic's (weapon + flat) × percent: Ravage, Ambush, Backstab, which used to strike twice.
  - **The druid's form (v1):** a feral druid's rotation casts its form at each fight's start (the engine's `form` condition) and pays its mana per fight; no out-of-fight form state in 3A (the plan's « stays shifted between fights » comes with the render).
  - **The warlock's demon** (2026-11-01; it replaced the minion the rotation's Summon lines made each fight): the warlock's posture is a demon (`posture.ts`, below), and the demon is a pet like the hunter's.
    `petsOf` (`pet.ts`) generalizes over `petDefOf(g, m)`: a hunter at `pet.level` has their race's beast (« Familier de X », role tank), a warlock the creature of their posture's summon (`demonOf(postureSpell(g, activePosture(g)))` for the hero, `resolvePosture(content, cls, role, null, level)` for a partner at their level), a `Mate` with `pet: true`, `owner`, `creature` (`npc:<entry>`; the beast has none) and the name `${minionNames[creature]} ${ofOwner(owner)}` (« Diablotin de X »);
    the role is `tank` for the creatures of `CONFIG.pet.demonTanks` (the Voidwalker) and `dps` for the others.
    The Mate is replaced, at full life, when its `creature` or name differ (a new posture).
    `creatureOf(g, pet)` answers `{ name, family, display }` for either (a demon: its French name, « Démon », the creature's display).
    `buildParty` makes the `petUnit` from `pet.creature ?? beastId(content, race)` (`beastId` lives in `pet.ts`) and gives it the Mate's role: `ai.ts` makes only a tank pet growl (the Voidwalker taunts, the Imp does not), and `rotation.ts tanked` counts no pet as a tank for the heals.
    (The `summoned` condition and `Unit.summoned` are gone since the totems, 2026-11-03: no rotation line summons any more.)
    **The demons have their own rotation** (2026-11-01): `world.petSpells[creature].lines` (the importer: the real LEARN_PET_SPELL teaches, by name;
    Imp: Blood Pact, Fire Shield, Firebolt;
    Voidwalker: Torment, Suffering;
    Succubus: Lash of Pain;
    Felhunter: Tainted Blood, Spell Lock), `rotation.ts petRotation(content, creature, level)` = each line at the highest rank whose `level` is the owner's (pets learn at the owner's level), `cond: conditionOf(spell)` (the damage and threat lines `always`, the auras `buff`, Spell Lock `interrupt`), passed by `buildParty` to `petUnit(…, rotation)`.
    A pet with lines **decides like a member** (`fight.ts decide` and `prebuff` skip only mobs and a pet with an empty rotation): Blood Pact (permanent, on the party) is on at the pull free of charge, Fire Shield (180 s) and Tainted Blood (60 s) too (they pass `buffMinMs`), and the casts in the fight pay mana through `startCast → spend`;
    `ai.ts setupAi` returns nothing for it (no creature timers, `creature.spells` is never read) and gives a **tank beast** (focus pet, role tank) an empty AI whose only part is the built-in growl timer (below).
    The caster is read from the dump: `isCasterPet(content, creature)` = `CreatureDef.cls === 'mage'` (the Imp's UnitClass 8, `pet.ts` re-exports it from `stats.ts`): with a rotation `autoMelee` is false, it throws Firebolt from beside the warlock and never swings; the other demons keep swinging.
    A pet's `spellCrit` is the creature's (`combat.creature.crit`).
    The Voidwalker no longer taunts: Torment's `spell_threat` holds the monster (measured: it keeps its foe 100 % of the fight time at 12 and at 30 over 20 seeds, so no `growl` fallback; `pet-range.test.ts`).
    Mana: a pet regenerates `CONFIG.combat.pet.regen` (`17 + spirit / 5` per 2 s tick, Classic's controlled-creature rule; nothing for five seconds after a spend) through `power.ts regenOf(u)` (the class's `regen`, or the pet's), also in the estimate and in `regen.ts`;
    between fights `petHeal` adds the same points to its `mana` as to its life (Feed Pet restores both: a simplification), `petFull` fills it, `petsFull` requires it, and the walk's regen runs while a pet's mana is under 100.
    A demon down after a zone fight is not revived: `revivePet` drops its Mate (`ZoneState.demonGone`) and queues `queuePostureCast(g, active, 'resummon')`, the real ten-second cast of the cast phase (the mana paid, the Mate back at 100 % when it ends);
    in a dungeon the run's `standUp` revives it at `CONFIG.pet.reviveHp` like a hunter's pet (a documented simplification);
    `petFull` (the dawn, a return from a dungeon) stands it at full life and drops a pending re-summon (the night did it).
    A partner's demon is revived plainly.
    Flag: `petUnit` scales a demon's template damage by `level / template level`, so the level-60 Felhunter template is weak before 60 (the existing formula).
  - **The shaman's totems** (2026-11-03, the owner: « their passive, like the warlock's pet: set up before each fight »).
    The picks (`totems.ts`, like `posture.ts`): base.json `hero.totems` gives each totem line its element (Classic's SUMMON_TOTEM_SLOT1-4: `elements.earth` Strength of Earth, Stoneskin; `fire` Searing; `water` Healing Stream, Mana Spring; no air line is imported yet) and the role's defaults per element (`defaults`, `grouped`: the first learned line wins, so a shaman under 10 drops Stoneskin);
    the hero's `Player.totems` pins a line per element or sets it to `'none'` (the `setTotem` command, the spellbook's Totems tab), an element left out is automatic.
    The totem lines left the bar (`uses.ts`: the `totem` use, `onBar` refuses them) and the default rotations.
    `heroTotemDrops(g, seat?, grouped)` / `totemDrops(content, cls, role, known, level, grouped, picks?)` give a `TotemDrop[]` (`element`, the summon `spell` at the highest rank known, its creature's `totemSpell`);
    `buildParty` sets `Unit.totemDrops` on the hero (their picks; an off-spec seat its defaults) and on each shaman partner (their role's grouped defaults at their level);
    a raid's extra seats drop none, an AFK healer none.
    **The engine** (`fight.ts plantTotems`, after `prebuff`, never in a `prebuffOnly` fight): each drop in order, if its owner is alive and can pay, costs its mana through `spend` (the five-second rule starts), writes a `cast` record (owner → owner, the summon spell), makes a `totemUnit` (`kind: 'totem'`, id `totem:<owner unit id>:<element>`, the creature of the summon effect, the owner's level, spell power, healing, spell hit and crit: Classic's totems use their owner's bonuses;
    named « <line's French name> de X » with `ofOwner`, now in `text.ts`), puts it in `Fight.totems` and `fight.units` but **never in `party` or `foes`**, and resolves its `totemSpell` on the party (permanent area auras: Strength of Earth's `stat`, Stoneskin's `damageTakenFlat`, Healing Stream's `hot` and Mana Spring's `manaRegen` every 2 s).
    A `totemEnd` event at the summon's `durationMs` (30-120 s) takes its auras off (`fade` records), drops the totem from `Fight.totems` and drops it again at once, paid again, while its owner stands and can pay.
    Searing has no aura: its AI casts its Attack at the focus foe every `castMs` of the spell (2.2 s, CMaNGOS's TotemAI casting it back to back), resolved at once.
    **Untouchable** (all but Stoneclaw, next bullet): out of `party`, a totem is no foe's target, no area's victim, no healer's patient and no part of the wipe check; its damage and healing count on its owner's meter and threat (`credit`), so no foe's threat map holds a totem; `onKill` gets the owner.
    The estimate (`profile`) takes the drops' mana off the pool, adds Searing's expected damage (mean points + owner's fire spell power × coef, × spell hit, crit and resist, every 2.2 s) and subtracts Mana Spring's mana per second from the burn;
    since the second pass it also counts Stoneskin, Healing Stream and the other totems (next bullet).
    The road's estimate keys carry `Player.totems`.
    **Flat damage taken**: `damageTakenFlat` now works for a reduction (a negative amount: the Stoneskin totems, Stone Skin, Shadow Barrier), per school (`UnitStats.damageTakenFlat`), before the percents and the armor in `strike` (CMaNGOS's MeleeDamageBonusTaken);
    a vulnerability (Mark of Flames, Flame Buffet, Judgement of the Crusader) is played too (2026-11-29, issue #13): its flat points go on the melee blows of its school and, scaled by the spell's coefficient, on the spells of its school (`spellTakenFlat`, CMaNGOS's SpellBaseDamageBonusTaken); a reduction stays on the melee blows only (known gap, `docs/sim/combat-engine.md`).
  - **Every Classic totem** (2026-11-03, second pass; the owner: « all should and need to be modelized since we use real simulation »).
    The 22 trainable lines are imported (`docs/content/content-model.md` « Totems »: earth Earthbind, Stoneclaw, Strength of Earth, Stoneskin, Tremor; fire Searing, Fire Nova, Magma, Flametongue, Frost Resistance; water Healing Stream, Mana Spring, Poison Cleansing, Disease Cleansing, Fire Resistance; air Grounding, Nature Resistance, Windfury, Windwall, Grace of Air, Tranquil Air, Sentry).
    `TotemDrop` carries `trigger` (`totemTriggerOf`: the spell a totem's `periodicTrigger` passive casts).
    What each does in the engine: a **steady party aura** (Strength of Earth, Stoneskin, Grace of Air's agility, the three resistances, Tranquil Air's −20 % threat, Windwall's `rangedTakenFlat`: a flat cut off ranged white swings and `dmgClass: 'ranged'` spells, before the percents and the armor, a new `UnitStats` field like `damageTakenFlat`);
    a **periodic trigger** from the totem: Magma's area fire every 2 s (its last pulse at the very end: `totemEnd` now sorts after the events of its instant, `Ev.late`), Fire Nova's blast at 4 s (the totem ends at 5 s), Earthbind's slow on the foes every 3 s (shown, no effect: the fight has no positions), Tremor's `dispel` of a fear every 4 s (a removed fear or stun frees the unit at once: its lock, its held swings, its rotation), Poison and Disease Cleansing's `dispel` of one harmful spell of that type per member every 5 s (a `fade` record by the totem);
    a **party weapon enchant** (`weaponEnchant` with `target: 'party'`): Windfury (20 % for an extra main-hand attack carrying its AP) and Flametongue (fire on every landed main-hand blow, the imbue's formula), on at the plant, refreshed every 5 s, off at `totemEnd`;
    a totem's enchant takes the unit's one slot while it stands (its own imbue kept in `Unit.imbue` and put back), and **an enchant's AP now applies to the extra attacks only** (Windfury Weapon too; it was on every blow) and never to ranged blows;
    **Grounding** (`spellMagnet` with `charges`): the first harmful single-target spell a foe casts at a member goes to the totem (an `absorb` record to it) and destroys it;
    **Stoneclaw** (`Unit.bait`, the one totem that can be hit): its summon's `absorb` is a shield on the owner while it stands, its pulse every 2 s puts it on top of every foe's threat so they hit it, it has the creature's life and dies (a `fall` record to its id, no `onFall`, its threat cleared), out of `party` all the same (no heal, no wipe check);
    **Sentry**: planted and paid, nothing else.
    **A re-drop waits for the summon's cooldown** (`cds`/`catCds` on the owner at each drop: Fire Nova's 15 s category, Stoneclaw's 30 s, Grounding's 15 s; a `totemDrop` event when it isn't over).
    The estimate: `withTotems` pushes the steady party auras on the units while it prices (`ttk`, `fightCost`, `fightMana`), `totemPerSecond` adds Healing Stream's life and another shaman's Mana Spring;
    The owner's profile counts Searing, Magma and Fire Nova (one blast per cooldown), Windfury's extra attacks and Flametongue's fire per landed blow;
    `whiteDps` takes the flat cuts off each landed blow (melee and ranged).
    Not counted: Earthbind, Tremor, the cleansings, Grounding, Stoneclaw.
    Fire Nova follows the dump's one explosion and its threat (a test checks that the totem writes no other record and that no foe's threat map holds it).
    **Two shamans' same-totem auras do not stack** (Classic's rule): the stronger copy applies (`applyAura` blocks the weaker); when the stronger totem retires, the blocked weaker one is resolved again at once (`retire`), on living members only.
    The defaults are unchanged (60-seed comparisons: Searing is the best solo fire totem, Windfury then Grace of Air grouped, no air totem solo).
  - **A hero with nothing to strike with** (`heroRotation`): a default bar (`Player.bar === null`) that resolves to no damaging or healing line yet (a mage's Fireball is not in his spec's rotation until he learns Frostbolt at 4; a feral druid learns his forms at 10) also plays the class's start lines, so a first-level hero is never left to his fists.
    A bar the player arranged has no fallback.

- **A fleer's reinforcements** (issue #10): `fightStart` gives the fight an `onReinforce(fleer, n)` that makes `n` creatures of the fleer's kind at its level (the pack's `farK` damage too), `addFoe`s them, pushes their ids to `ZoneFight.foeIds` and names to `combat.names`, adds `n` to `mobs` (so XP, coins, loot and quest kills count them in `fightEnd`), lengthens `ttkMs` by their share (capped at `maxMs`) and says « {name} revient avec du renfort (n). » in the faint colour. The PvP fight has none: enemy players never flee.
