# Raids and the endgame

Part of the design docs (docs/design.md).

## Decided

- The endgame is: the dungeon set at 60, zone reputations, the weekly raid with the guild, mounts, rares and their collections.
  23 Oct 2026.
- Mounts: the first at level 40 (90 gold), the epic at 60 (1,000 gold), x1.6 and x2 on walks, trips, the inn return and ghost runs.
  23 Oct 2026 (v23).
- The weekly raid: preparation from the online roster (4 / 10 / 26 places per role for 40, best equipped first, strangers in empty places); the raid plays the hero's party of five on the real map and counts the others; wipe risk comes from preparation, gear above the recommended and strangers; 3 wipes on a boss end the week; a weekly lockout (the ISO week is passed by the UI in the `startRaid` command, the sim never reads the clock); loot by DKP or by master looter (keeping what a member wanted costs loyalty and raid patience).
  23 Oct 2026 (v24).
- Rares: a rare counts fully while it stands; once killed it is absent for its respawn time (in game time, saved as `rareDown`); at 60 the rare step gives a blue at least; each zone has a rare collection completed once for a purse of 10 quests and +1,000 reputation.
  24 Oct 2026 (v25).
  The sure blue at 60 was removed on 27 Oct 2026 (v42), when loot tables were drawn as CMaNGOS draws them (see `loot-and-gear.md`).
  The owner on #31 (11 Nov 2026): « since we want to make the world act as there is other player playing, we should introduce a respawn timer for rare, and act as if other people in the world killed the rare before you came sometime ».
  The respawn timer is the one above; the other-players half is built since issue #31 (see the entry on the world's other players below).
- Optional raid bosses (#189, the owner: « yes skip optional bosses if multiple wipes on it, wipes on these optional boss aren't counting towards failing the raid/dungeon »): the raid walks past an optional boss after `raid.optionalTries` wipes, and those wipes never end the week. The owner's list (2026-11-22): AQ40 the bug trio, Viscidus, Ouro; AQ20 Moam, Buru, Ayamiss; ZG Mandokir, Jin'do, Gahz'ranka, the Edge of Madness; nothing in MC, BWL or Naxx; 2 wipes kept. The dungeons' (24 Nov 2026, built, his answer covering « the raid/dungeon »): the Classic quest summons the world holds, Lord Hel'nurath, Kormok and Lord Valthalak, after 2 wipes too.
- In a raid all the monsters of a pack are fought, pull after pull (reversing v56's one monster per pull); the pull's size comes from the raid's size and the monsters' life (8,000 per place), and shrinks after a wipe; the tanks share the pull.
  3 Nov 2026.
  « we need to rely on the real raid and add more trashmobs to balance it ».
  Measured: 10,000 life gave 6 deaths a pull and 2.4 pack wipes per Molten Core evening; 8,000 gives 0.5 and none; an evening goes from 10.8 to 22 min.
- A raid pulls a boss only when everybody is rested, as in Classic (`raid.bossRestTo` 100).
  3 Nov 2026 (v82).
  Why: the raid pulled at 69 % life and 74 % mana, the healers ran dry by 100 s and the first tank fell by 115-155 s.
  Bloodlord Mandokir now falls 10 weeks out of 10 at the recommended gear.
- After every wipe, in dungeons and raids, the group rests: everybody rises at 50 % life and mana and nobody pulls until all are full; the hero eats and drinks from his real bag by the rules of a meal; without food a group healer heals him (5 %/s over the natural 4 %/s), a lone healer heals himself, without a healer the natural rate alone.
  3 Nov 2026 (v84).
  « it will consume their food. If no food is available you should rely on people healing you ».
  The floor of 90 % between ordinary pulls stays free; the "go home when out of provisions" option does not apply in a dungeon.
- Raid loot by DKP follows live points: the bid follows the points live, no points no bid (the hero included), and one bids only for an upgrade (what was won for the slot, then average gear); the master looter follows the same rule.
  4 Nov 2026 (v87).
  « people are looting things they don't need and are spamming DKP ».
- Raids stay as measured, bosses cast: Molten Core is easier (7.8 bosses a week for an average guild, a wall at Majordomo and Ragnaros; a gifted guild clears in 2.3 weeks); the walls are Blackwing Lair, Ahn'Qiraj and Naxxramas; level-60 dungeons stay harder (about 1 wipe a run against 0.7) because their bosses cast.
  7 Nov 2026 (v104).
  (Its Molten Core numbers are superseded: 27 Nov 2026, #149, below.)
  « Keep it as measured ».
- Raid doors follow Classic (R5): a door at Molten Core, « reach the bridge », by killing Ambassador Flamelash (the Blackrock Depths boss nearest the Core Fragment); Onyxia asks for each side's real bosses (not Drakkisath alone); only the hero is attuned, as at Naxxramas.
  9 Nov 2026 (v114).
  Not done: key items absent from the world or carried by a creature outside any instance, and what the game does not play (escorts, scripts, Test of Skulls).
  Measured: Molten Core opens fast (median 0.4 h, 12 of 12); Blackwing Lair and Onyxia do not (Drakkisath was never killed in about 944 Upper Spire runs by a hero in greens with strangers; in blues 4 of 6 in under 6 h; in purples 2 of 6).
- Naxxramas already had its door since v110 (the hero alone is attuned); R5 covered the three others (Molten Core, Onyxia, Blackwing Lair).
  9 Nov 2026 (v110, v114).
  The audit was corrected on the way: quest 7848 only keeps the Molten Core windows (triggers 3528 and 3529), and the bridge (2886) asks only for level 50, which is why the Molten Core door is a choice (Ambassador Flamelash) and not the dump's letter.
- Drakkisath stays the key to Blackwing Lair and Onyxia: as in Classic, a guild that runs content regularly gets there, not random groups.
  10 Nov 2026 (issue #12, closed).
  « as classic, you don't access it through PUG, but rather with a guild that does content on a regular basis ».
- The raid walls are passed by playing: groups of guildmates run specific dungeons for their best-in-slot pieces, so the guild gets further into the raids.
  10 Nov 2026 (issue #14, to build).
  (Its order settled on 13 Nov 2026: the walls' diagnosis first, see below.)
  « have a group of guildmates go into specific dungeon to have them loot their Best in slot and improve so you can go further into raids ».
- The automatic raid composition follows Classic's balanced rosters by class, as the owner listed them on the issue (at 40, 3-4 tanks, 10-12 healers, melee and 10-14 ranged; at 20, 2 tanks, 4-5 healers, 6-8 melee, 6-8 ranged), with the ranges of `CONFIG.raid.comp` below: where his list and the raids' clear rates disagreed, the measure won (the owner, 28 Nov 2026: « Keep the best composition that allows to move forward on the raids »), so the 20's melee is 4-6 and the damage druid is a seat.
  The raid screen shows the raid frames and every raider on screen.
  11 Nov 2026 (issue #21), built 28 Nov 2026.
  « Visualy you should see the Raid UI, and all the player on screen. »
  - The screen was already there (3 Nov 2026, « see all participants », « the proper raid UI from WoW »): the raid frames in every seat by groups of five and the 35 other raiders on the arena behind the hero's five.
  - The class ranges are laid on the 24 Nov seats (6 / 10 / 24 at 40, 3 / 5 / 12 at 20: « More tank seats » reversed the issue's 3-4 and 2) in `CONFIG.raid.comp`.
    At 40: tanks Warrior 5-6, Druid 0-1; healers Priest 4-5, Paladin 4-5, Shaman 4-5, Druid 1-2; damage Warrior 4-6, Rogue 4-5, Mage 4-6, Warlock 3-4, Hunter 2-3, Druid 2-3 (feral or balance), Priest 0-1.
    At 20: tanks Warrior 2-3, Druid 0-1; healers Priest 1-2, Paladin 1-2, Shaman 1-2, Druid 1; damage Warrior 2-3, Rogue 2-3, Mage 2-3, Warlock 2-3, Hunter 2-4, Druid 1-2, Priest 0-1. The damage druids were added after the batch gate found Molten Core, Blackwing Lair and the Ruins of Ahn'Qiraj worse with a druid-less roster (Garr and Nefarian wipes), the measure in the fragment's notes.
    Paladin and Shaman carry the same range: the hero's faction keeps the one it can play.
  - A guild member is never benched for a stranger: the caps only choose between guild members when a role has more of them than seats, the seats left go to the remaining members of any class (the priority of DKP's, #79).
  - No stranger shadow priest: the world has no damage build for a priest; the « 0-1 shadow priest » is a spare guild priest taking a damage seat.
  - The strangers who fill the empty seats come in the classes the roster lacks, no random class per role; the balance report's raid guild is built the same way.
  - The raid card says it in one line, « Classes : … », and « Inconnus : … » when strangers are to come.
- Rares keep their respawn timer, and the world acts as if other players were there: sometimes a rare was killed by someone else before the hero came, and it is not met again before its respawn.
  The timer exists since v25 (`rareDown`) but only the hero's own kills set it.
  Measured in the v124 reference: about 11.6 h for a zone's collection (Eastern Plaguelands, 9 rares), 0 of 12 seeds within 6 h.
  11 Nov 2026 (issue #31, built).
  « act as if other people in the world killed the rare before you came sometime ».
  Built as a hazard: every game minute each rare of the world that is up may be killed by someone else (`stepOthers`, its own stream `rng.world`), which sets its `rareDown` to its full respawn as if killed then.
  The one judgment call is how much of its time a rare is dead because of them (`CONFIG.rare.others.down`): 35 % in a zone of level 1, 15 % at the cap, linear on the zone's top level, because Classic's open world is busiest where the levelling players pass and thin at 60; the kill rate follows (`down / ((1 - down) × respawn)`), so a long timer is hunted as often as a short one and is down longer.
  Marked as a judgment call for the owner to change (issue #31's notes).
  (Settled on 13 Nov 2026, issue #112: kept, see below.)
- A guild calendar replaces the guild window's raid tab: the player clicks a date to plan a raid or a dungeon night, and the guildmates are online at the event's time.
  How many events fit depends on the members' number and skill: a casual guild has few people at once, a hardcore one can raid twice a week.
  The client's calendar frame, listed among the Wrath-era frames with no use (`ui-and-windows.md`), now has one.
  11 Nov 2026 (issue #32, to plan).
  « you'd use the calendar to plan guild event ».
  **Decided for the build, 30 Nov 2026 (issue #7, the Game Designer on the owner's behalf), a departure from Classic's client (Classic Era has no calendar), asked by the owner on 11 Nov 2026:** real dates (the player's local time), the minimap's clock left on game time (it only opens the calendar), a 3 h window with 10 min of lead, sign-ups by weekly budget (by tag) and loyalty from the name's hash (no stream, no mastery), an event gives no reward of its own, the raid is launched by hand as before (the prompt only offers it), the lockout is unchanged, one event a day, up to 4 weeks ahead. The dungeon night is deferred (with issue #4).
  **Battleground nights, 4 Dec 2026 (issue #245, to build):** the calendar gets a battleground night, whose signed-up guildmates are online and queue with the hero; PvP-minded members sign up for these and PvE-minded ones for raids, each on their weekly budget.
  A planned night whose time falls in an absence is played by the simulation, with a report: « resolved by the simulation alone with the report on how your guild performed for the event ».
  **Decided (the owner, 2026-12-04, issue #245; recorded 2026-12-06):** the night is played in absence « resolved by the simulation alone with the report ». Five choices followed from the spec: (1) a night past the 8 h cap is played all the same, alone, in date order, at most 3 an absence, the others « Manqué »; (2) real matches, never numbers, and no cap on matches (#240 measured a match at 0.4 to 1 ms of CPU a game second, so a 3 h night fits the 10 s bar); (3) the minds lean the sign-ups continuously: a battleground night × min(1, 0.5 + s), a raid night × min(1, 1.5 − s); (4) the present night starts by itself, with « Pas ce soir »; (5) the proposal during a night is accepted by itself, « Arrêter la soirée » being the way out. A stopped night stays stopped across a reload; the report's two names are picked among the guild.
  **Confirmed (the owner, 2026-12-12, issue #273):** three of those choices were put to him and stay as built: the nights past the 8 h cap are played (raid nights in absence, #235, take the same rule), the proposal during a night is accepted with no click whatever the finder's auto-accept, and the guild's lean scales the sign-ups of both kinds of night.
  **Rejected (#245):** a night's result by numbers (a formula in place of played matches); a flat bonus for a night's honor (a night pays what the same matches pay by hand).
  Raid nights in absence (issue #235) are decided below.
- Raid nights in absence (issue #235): a planned raid night whose hour falls in an absence is played by the simulation, with the guildmates who signed up, and the player reads a report.
  **Decided (the owner, 2026-12-04, refining #1; approved 2026-12-12):** « I think since it's a idle game, we can have it resolved by the simulation alone with the report on how your guild performed for the event. » No flat presence bonus. He chose « a real run, if the measure fits ».
  **Decided (the owner, 2026-12-13, issue #235):** the measure came in at 24.1 s on the runner (12 seeds in parallel; 4.6 to 9.4 s for one raid alone on his PC, up to 3 nights caught up) against the 10 s `awayBarMs`; he chose « Keep the real run »: the same raid as a live one, its cost shown in the catch-up's progress bar. The 10 s bar is a reported measure, not a condition of the feature: `calendar.raidNight.cpuMs` stays in the balance report as information, never a gate, and `awayBarMs` stays the report's reference line.
  Six choices of the build: (1) a real run on the live code, its CPU measured by the `calendar` block (`calendar.raidNight.cpuMs` against `awayBarMs`); (2) the lock, the wipes and the wear as live, the absent night is the week's attempt; (3) the guild's loot rule and the player's roll policy as live, with « Je décide » the frame's timer runs out and the report counts the pieces let go; (4) any raid `raidBlock` lets start at the hour, no « cleared once » gate; (5) a block a night in the absence summary and the same lines on the calendar's past day, no per-piece list of winners, plus the repair bill the night added and a pane line stating the stakes; (6) measure, don't tune: a gap against a present night is a follow-up issue.
  It reverses « never a raid in absence » for planned raid nights only; a raid still starts by hand for a present player.
- DKP: a guild member has priority over a stranger, even at 0 DKP.
  12 Nov 2026 (issue #79, built).
  « Give the guild member priority. »
  « Give the guild member priority. »
- The raid walls (Blackwing Lair, Ahn'Qiraj, Naxxramas): first the diagnosis, what really makes them walls in the bosses' casts, scripts and mechanics as the sim plays them (gear and resistances were measured not to move them, v93, v110), fixed Classic's way with no boss-only lever (#73); then the guild's dungeon farming of 10 Nov on top, so the gear they farm moves the guild forward.
  13 Nov 2026 (issue #14, to build).
- The rares' share of time dead because of other players stays as built (`CONFIG.rare.others.down`: 35 % in a zone of level 1, 15 % at the cap, linear): the open world is busiest where players level, thin at 60.
  13 Nov 2026 (issue #112, closed).
- The raid walls' diagnosis (issue #14, first part): the walls are what the fight plays wrong (the forms' passives, creature melee counting attack power twice, cones and areas, tanks taunting each other, periodic triggers cast from the wrong unit, mana drains not imported, the 5-minute cut, no Tranquilizing Shot, party effects reaching the whole raid: `combat.md`), plus casts the importer flattened, each fixed as its script says: Ragnaros's Magma Blast only with nobody in melee reach, Ouro's Boulder only in his berserk and out of melee, Buru's Creeping Plague below 20 %, Patchwerk's Hateful Strike on the highest life among the top four on threat in melee, Rajaxx's Thundercrash taking half of each target's life, Kel'Thuzad and Gothik immune in their first phase, Vaelastrasz starting at 30 % life, a charm the game does not play dropping its companion auras.
  Not in it, each an issue: whole-encounter mechanics (Ossirian's crystals, the Twin Emperors' shared life, Viscidus, C'Thun, mind controls, Onyxia's air phase, Nefarian's class calls), the missing Four Horsemen, and Naxxramas's own gear walls (Thaddius and Patchwerk ask more damage than a guild in blues deals, Sapphiron and Kel'Thuzad frost resistance), kept as Classic had them.
  15 Nov 2026 (issue #14, the diagnosis built in the raid walls feature; the guild's dungeon farming stays on #14).
- The guild farms its gear at 60 (#4, the owner 13 Nov and 30 Nov 2026, built in the batch `raid-dungeon`): the members pick the dungeon on their own (the 5-player one with the most upgrades for the group), up to five go together, each piece goes by a Need roll among the members it upgrades (not « biggest gain »: Classic's Need is a roll), and a run never fails (a timer and the boss tables; a headless fight per run is too heavy for the catch-up). Purples and Upper Blackrock Spire are out by the game's choice (« the epics are the raid's »), not by Classic's rule. Measured, not tuned: the farm lifts the members' gear score and the share at the raid's recommended score, and Naxxramas stays walled.
  « OK with the recommendations ».
- The Four Horsemen are four bosses of Naxxramas in a row, as the bug trio and the Twin Emperors are, each with its own spells from classic-db's lists and `boss_four_horsemen.cpp` (Meteor, Void Zone, Righteous Fire, Holy Wrath, Shield Wall), the Four Horsemen Chest's table on the last of them.
  Fighting them together and their Marks are encounter scripts (#158).
  16 Nov 2026 (issue #157, to build).
  « OK with all recommendations ».
- The raid encounters' scripts, first wave (#158): the Twin Emperors, the bug trio (Silithid Royalty) and the Four Horsemen are fought together, each with its script (the Twins' shared life by percent and their teleport every 35 s wiping both threat tables; the trio's Consume, death abilities and loot from the last one alone; the Horsemen's Marks and their 20-minute list), and Ossirian's crystals are used.
  The Marks reach those engaged with their horseman: its tank, its attackers, the healers of the tank's group; no rotation (Classic's 8-tank rotation is #194).
  Ossirian's Strength is on from the pull; the raid uses the first crystal at 10 s, then the next as each weakness ends, the kite costing nothing.
  Heal Brother is never cast (the raid keeps the Twins apart, as Classic's tanks did) and the room's bugs are left out.
  DKP, renown and mastery are paid once per encounter; the lockout still counts each boss.
  The trio is killed in the route's order.
  Every other encounter of the checklist stays on #158 for later waves.
  16 Nov 2026 (issue #158, to build; every recommendation of the plan approved).
- Majordomo Executus plays as CMaNGOS's `boss_majordomo_executus.cpp`: he comes with his 4 Flamewaker Elites and 4 Flamewaker Healers, the fight is won when the eight are down (each death casts Encouragement on the others, the last one gets Champion, the healers turn immune to polymorph once four are dead), he surrenders and is never killed, and his loot is the Cache of the Firelord's.
  His own casts stay (Aegis of Ragnaros, Magic and Damage Reflection, the teleports and their threat reset).
  Until then he was a lone 666,200-life boss with no adds and no script: 0 of 5 in the bosses block, 551 s fights on the route.
  24 Nov 2026 (the boss walls investigation, in session).
  « Classic script ».
- Garr plays as CMaNGOS's `boss_garr.cpp`: a Firesworn's death casts Eruption on the raid around it and stacks Enrage on Garr, Garr casts Antimagic Pulse (a dispel on the raid) and Magma Shackles, and Separation Anxiety on the Firesworn led away from him.
  Until then he had only Magma Shackles and the 6-minute trigger; his eight Firesworn died for nothing.
  24 Nov 2026 (the raid walls, second round, in session).
  « Add them now ».
- A raid seats more tanks than the 11 Nov roster: at 40, 6 tanks, 10 healers and 24 damage dealers; at 20, 3 tanks, 5 healers and 12 damage dealers (reverses the 3-4 tanks at 40 and the 2 at 20). Classic's raids brought several warriors to hold the adds of Garr, Majordomo and Anub'Rekhan.
  24 Nov 2026 (the raid walls, second round, in session).
  « More tank seats ».
- After this round, the raid's low damage (about 4,000 a second for 40, the tanks 50 to 90 each) is probed: Anub'Rekhan and Huhuran still wiped with unlimited mana.
  24 Nov 2026 (the raid walls, second round, in session).
  « Probe raid damage ».
- A raid's members come prepared by their archetype, after the gear valuation is built and measured: their role's elixir, food buff and mana potions before a boss, a member's tags (tryhard, nolife, careful, pro…) and mastery deciding how complete (a casual or a slacker brings less); free like their mana potions, the hero keeping their own bags.
  24 Nov 2026 (the raid walls, second round, in session).
  « Yes, but gear first, then based on the archtype of non-player have them be "prepared" by having elixirs, mana, ect... ».
- The balance report measures each raid at the gear of a guild progressing through them, as Classic's guilds did: Molten Core, Onyxia and Zul'Gurub in dungeon blues, Blackwing Lair in what Molten Core drops, Ahn'Qiraj in what Blackwing Lair adds, Naxxramas in what Ahn'Qiraj adds, built from the raids' real loot tables; the block then says whether a guild that cleared the tier before passes.
  Why: every raid was measured in blues (a warrior about 1,300 attack power, a mage about 140 spell power), so Blackwing Lair, Ahn'Qiraj and Naxxramas were walls by construction.
  25 Nov 2026 (the raid walls, third round, in session).
  « By tier progression ».
- Emperor Vek'lor (immune to physical damage) is held by a warlock's threat at range (Searing Pain), the warlock with the most shadow resistance, then the most life (#196's option 2),, as Classic's raids held him, and his Arcane Burst (10 yd) reaches only those in melee of him; Majordomo's Magic Reflection is played on his adds (casters hold their spells on a reflecting add); Nefarian's Tail Lash reaches the melee spread at his back as Classic's raids stood (about three a cast), and Nefarian plays his phases, the drakonids before he lands, the bone constructs under 20 %, and his class calls, from CMaNGOS's `boss_nefarian.cpp` and `boss_victor_nefarius.cpp`.
  Why: the physical tanks could not hold Vek'lor and his Shadow Bolts killed the healers; Tail Lash hit and disarmed every melee every 10 s.
  25 Nov 2026 (the raid walls, third round, in session).
  « Vek'lor held by a warlock, Magic Reflection, Nefarian's Tail Lash cone, Nefarian's phases ».
- Grand Widow Faerlina is scripted like Majordomo: when she enrages, a priest sacrifices one of her Naxxramas Worshippers on her (Widow's Embrace, CMaNGOS's `boss_faerlina.cpp` spell script: the Worshipper dies, her Enrage drops and stays down for the dump's 28797), one Worshipper an Enrage, the raid's priests in turn; Mind Control itself is not added to the engine.
  Why: she enraged every 60 s (+150 % damage, +75 % haste) with nothing to remove it, and wiped every guild in its tier gear.
  25 Nov 2026 (the raid walls, fourth round, in session).
  « Script it ».
- Viscidus plays CMaNGOS's `boss_viscidus.cpp`: the raid's frost hits slow him at 100 and 150 and freeze him at 200, 150 melee blows on the frozen boss shatter him into Globs of Viscidus (one per 5 % of his life), each glob killed is 5 % of his life gone, the survivors rejoin him and heal him 5 % each, under 10 % the shatter kills him; the globs walk back 30 s after the shatter (the fight has no distances).
  Why: his Poison Bolt Volley was 85 % of the damage taken in a damage race on 2 million life, the freeze and shatter that make him a fight not played.
  25 Nov 2026 (the raid walls, fourth round, in session).
  « Script, 30 s walk ».
- On Viscidus, a raid freezes him on purpose, as Classic's raids did: the casters with a frost spell cast it at him (mages a low rank of Frostbolt, shamans Frost Shock, a frost wand's shot), until he is frozen.
  Why: with their usual spells the raid landed 0 to 74 of the 100 frost hits of his first slow before his volley wiped it, so the freeze never came.
  25 Nov 2026 (the raid walls, fourth round, in session).
  « Frost on Viscidus ».
- The balance report also measures each raid with a skilled guild (Maîtrise 80) beside the average one (50), in the same tier gear: Naxxramas is judged by whether a good guild in Ahn'Qiraj's gear passes, an average guild staying walled as Classic's did.
  Why: most of Naxxramas is a damage race (3 to 6.7 million life, enrage timers) that a raid dealing 4,000 to 8,000 a second at Maîtrise 50 loses.
  25 Nov 2026 (the raid walls, fifth round, in session).
  « Add a skilled guild measure ».
- Naxxramas's mechanics are scripted from CMaNGOS: Instructor Razuvious is tanked by his Deathknight Understudies, which the raid's priests take turns controlling (as Faerlina's Worshippers: no Mind Control in the engine), with their Taunt and Bone Barrier; Thaddius comes after Stalagg and Feugen, killed together, and plays Polarity Shift, a share of the raid taking the wrong side by Maîtrise (the fight has no positions); Loatheb's spores give the five nearest +50 % critical strike; Sapphiron plays his air phase (Ice Bolts, Frost Breath, the raid hiding behind the ice blocks) and his frost aura; Patchwerk's Hateful Strike goes to the off-tanks with the most life, the damage dealers in melee kept out of his top four (Classic's soakers).
  Why: Razuvious's blows killed a tank in one, Patchwerk's Hateful Strike reached the damage dealers, and the other three were plain damage races without their mechanics.
  25 Nov 2026 (the raid walls, fifth round, in session).
  « Razuvious's Understudies, Thaddius's phase 1 and polarity, Loatheb's spores and Sapphiron's air phase, Patchwerk's soakers ».
  Built (25 Nov 2026, `thaddius.ts`, `loatheb.ts`, `sapphiron.ts`): where a mechanic asks for a position the fight has none of, a roll by Maitrise, from a number at mastery 0 to nothing at 100 (`CONFIG.raid.naxx`): crossing to the platform of a new charge (0.25, 12 s on the wrong one), hiding behind an ice block (0.2), leaving a Blizzard (0.5); Loatheb's five are the next five who are no tank; Magnetic Pull holds both adds 3 s; the Frost Aura and Doom are unavoidable.
- Resistances are played as Classic's: the items' resistances (the dump's item rows) enter the wearer's stats, a spell's damage is resisted by Classic's average curve from resistance against the caster's level, a raid wears its resistance pieces for the boss whose school calls for them (the upgrade rule weighing that resistance on that boss), its members drink that school's Protection Potion by their archetype, and the class auras and totems (the paladins' resistance auras, the shamans' resistance totems, the priests' Shadow Protection) are assigned like the blessings.
  Why: items carried their resistances only as tooltip text and the engine read none, so Classic's answers did nothing (frost for Sapphiron, nature for Huhuran and Viscidus, fire for Ragnaros) and Sapphiron's Frost Aura wiped every raid in 30 s.
  25 Nov 2026 (the raid walls, fifth round, in session).
  « Play them all ».
  Sapphiron stays a wall for now (issue #41, the owner, 27 Nov 2026, kept parked on 21 Dec 2026 with the guild's crafters built): the raid's crafted frost resistance pieces will come from the guild's real crafters, never from a flat owned share, when Naxxramas is next worked on.
- Loatheb stays as CMaNGOS plays him: Corrupted Mind lets each healer cast one heal a minute, and a raid keeps its 6 / 10 / 24 seats for him (Classic raids brought 15 or more healers).
  25 Nov 2026 (the raid walls, fifth round, in session).
  « Keep it faithful ».
- The Four Horsemen are fought with Classic's 8-tank rotation: the raid seats 8 tanks for this encounter (two more than its usual 6, from the damage seats), and a tank at 3 stacks of its horseman's Mark hands it over to the next by taunt and moves to the next corner.
  25 Nov 2026 (the raid walls, sixth round, in session). (issue #194)
  « Classic's 8-tank rotation ».
- Only Sir Zeliek's Holy Wrath (28883, `DmgMultiplier` 2) grows by it on each jump; the other damage chains above 1 (23979, 24819, 26134, 27286) stay clamped at 1 pending measurement. It grows up to a number of hits drawn once per cast from its primary target's Maitrise: 3 at 0 down to 1 at 100, primary included (`chain.ts chainHits`, `CONFIG.raid.naxx.chain`), standing for the raid spreading out as Classic's raids did. The Horsemen's retune, if the Marks now ask one, is left to #194.
  Why: the fight has no positions, so the clamp at 1 made every jump land at the same damage; CMaNGOS doubles each one, which raids answered by spreading out.
  28 Nov 2026 (Game Designer, autopilot, on #258: option 1, narrowed to 28883 after the review).
  « Play the growth with a cap ».
- Tier 3 is the dump's own class quests (#259): the quests of Naxxramas's zone (3456) that ask a Desecrated token, Wartorn scraps, crafted materials and gold at Honored with the Argent Dawn, and give the set's piece, are the world's `exchanges` (72: eight pieces for each of the nine classes), taken at the Argent Dawn's emissary in the Town, once each, paying no reputation, not repeatable; the sets' bonuses are not played (the game has none for any set), and the tier 3 sets are not in `sets` (that list is the Dungeon Sets the finder wishes). A material no source of the world gives, Cured Rugged Hide (its Refined Deeprock Salt comes from Engineering, which the game has not), is paid in gold at the dump's BuyPrice until the auction house of #10, no item invented.
  Why: the pieces and the token quests were in the dump all along: the importer plans quests by zone and Naxxramas is no zone of the world, so they were left out; the token turn-in the sim has (`turnIns`) pays reputation for items and has no reward.
  25 Nov 2026 (#259, in session).
  « Tier 3 armor is missing ».
- Kel'Thuzad's first phase and Gothik the Harvester's waves are played as `boss_kelthuzad.cpp` and `boss_gothik.cpp` summon them (Soldiers of the Frozen Wastes, Unstoppable Abominations and Soul Weavers; the trainees, death knights and riders, then the dead side), the creatures imported and their sheets baked.
  Why: the raid stood idle for 5 minutes at Kel'Thuzad and 4.5 at Gothik, the boss out of reach and nothing else in the fight.
  25 Nov 2026 (the raid walls, sixth round, in session). (issue #193)
  « Play them ».
- Gothik the Harvester's waves bring 3 Unrelenting Trainees, 2 Death Knights and 1 Rider each (living side), read from the data and no longer remembered: the later classic-db update `Updates/Instances/533_naxxramas.sql` (3377-3384) gives the three periodic auras 28007, 28009 and 28011 `spell_script_target` rows of type 3 naming the Gothik Triggers (16137) that summon (3, 2 and 1 triggers, one add each), the base dump the world is built from having no row for them and `boss_gothik.cpp` (173-178, 243-256) no literal count. The counts are transcribed as an `n` on the boss list's `scripted` 27884, 28008 and 28010, imported as the summon effects' `n`, and `gothik.ts` plays the spell's `n`. Had nothing been found, 3 / 2 / 1 would have stayed, labelled as Classic's remembered composition and not data.
  Rejected: 1 / 1 / 1 (the smallest reading of the script-target fallback, one summoner a side): it reads the fallback the easiest way and nothing in Classic gives it.
  27 Nov 2026 (issue #257), the issue's recommendation, taken with the batch's approval (`/batch raids`).
- The balance report measures Naxxramas wing by wing, as Classic's guilds geared through it: the Arachnid, Plague and Military quarters' first bosses in Ahn'Qiraj's gear, each later boss in that gear plus the loot of the bosses before it in its wing and of the wings already cleared, the Construct quarter and the Frostwyrm Lair last, Kel'Thuzad in everything Naxxramas drops before him (the tier 3 pieces included).
  Why: dressed in Ahn'Qiraj's loot alone, seven of Naxxramas's bosses (Patchwerk, Thaddius, Loatheb, Razuvious, the Four Horsemen, Sapphiron, Kel'Thuzad) won nothing even for a skilled guild, the mechanics all played as CMaNGOS writes them.
  25 Nov 2026 (the raid walls, seventh round, in session).
  « Naxx wing progression ».
- **Superseded for Onyxia (2026-11-30, #32):** the line below no longer holds for her, nor for Ragnaros's coming mechanics: they get harder as Classic's scripts are played, and nothing is tuned for it (the rest of the line stands).
- Molten Core and Onyxia stay as the fights now play them, after the creatures' immunities and the raid walls' fixes, as Classic's own wall: nothing is tuned.
  A guild of average skill clears Molten Core (10 of 10 bosses a week, first clear in week 1.0, 12 of 12 seeds) and Onyxia (week 1); a half guild gets 7.3 of 10 (first clear in 3.1 weeks, 10 seeds of 12); a weak guild (mastery 30) stops early, at Garr and Majordomo Executus (6.1 of 10 a week, first clear in 4.8 weeks on 9 seeds of 12).
  The noob guild's number is recorded, not a target with a floor: the balance references measure, they don't gate. The wall the issue measured after the immunities (7.1 of 9, Onyxia and Ragnaros out of reach) is gone after the rounds of 24-25 Nov; the numbers are in `docs/design/balance.md`.
  27 Nov 2026 (issue #149, closed).
  « do recommendation ».
- The balance report's tier raids (Blackwing Lair, Temple of Ahn'Qiraj, Naxxramas) dress a guild's members with a share of tier loot that rises from 70 % entering the tier to 100 % at its last boss (a guild farming the raid), and members at 60 carry the best plain enchant per slot from the world's Enchanting recipes (option 1 of #260, the spec's recommendation taken as approved through the batch (the owner: « /batch raids »), with its other recommendations: a linear ramp, enchants read from the recipes, the old measure kept as `--raidGear flat`). The routes wear each tier raid's last stage. The enchants live in a hidden-id copy of the content in `tools/balance/`, the sim is untouched.
  Why: at a flat 0.7 a mage at Kel'Thuzad had 384 gear spell power against 567 at 1.0, and Classic raiders enchanted their gear (about +30-40 Stamina on a tank).
  28 Nov 2026 (#260, the spec's recommendation taken through the batch).
  « Keep both, or change them? »
- **Onyxia's air phase and Ragnaros's rules (#32, the owner accepted every recommendation, 2026-11-30; the Game Designer on autopilot at the plan).**
  - Onyxia lifts off at 65 % of her life and lands at 40 %; in the air she makes no melee blow, and only the party's units at range (healers, casters, hunters) can act on her. This is a stand-in for the raid's positioning, not a rule of `boss_onyxia.cpp`.
  - The Breath chains the world has (18351, 18564) land on each player who fails a roll of `CONFIG.raid.onyxia.breathFail` (0.2 at Maitrise 0, linear to 0 at 100, on `procRng`), a stand-in for the line the fight has no positions for.
  - Nothing is tuned for the harder fight; a wall is measured and becomes a follow-up issue, never a softened `breathFail` or reach rule. The whelps (not in the world) come in the next wave.
  - Ragnaros, built in the next wave once the import brings the Sons of Flame and his spells: the whole raid kills the eight Sons; he returns after 90 s, or 1 s after the last Son dies; Might of Ragnaros hits the player with the most mana and is played as a threat drop.
  - Built in #200: Might's target is kept as decided (the most mana, which differs from the script's random mana user); the whelps follow the `left` note's waves (20, then 4-10 every 90 s less 3 s per whelp); the Sons and the whelps are script summons (`scriptSummons`), not adds at the pull; a wall is a follow-up issue, nothing is softened.
  26-30 Nov 2026 (#32), 3 Dec 2026 (#200).
  « Which wave of the raid encounters? »
- Firemaw: the raid's tanks swap against Flame Buffet's stacks (issue #76, the owner, 2026-12-03: « For 76 do A as recommended »): a boss script hands him over by taunt at `raid.firemaw.swapAt` stacks. Line of sight (options B and C) is not built.
  Why: the smaller change, and the sim has no notion of sight in a boss room. 3 Dec 2026 (#76).

## Rejected

- A raid night's result by a formula in place of a played raid, and a flat bonus for being present (issue #235): a night pays what the same raid pays by hand.
- Playing a growing chain in full (every jump doubles), and keeping the clamp at 1 (issue #258).
  Why: in full, a clumped raid takes ×16 and more with no way to spread out, on top of the 8-tank rotation (#194); the clamp leaves every jump at the first's damage, which Classic's Holy Wrath never did. 28 Nov 2026.
- No door at Molten Core (taking the dump's bridge to the letter), Drakkisath alone as Onyxia's key for both camps, and every guild member attuned (which would need a register of each member's kills).
  Why: the owner chose « reach the bridge » through Flamelash, each side's real bosses for Onyxia, and the hero alone attuned, as at Naxxramas. 9 Nov 2026 (v114).
- Fixing the bosses' spell weight for one boss only, or keeping bosses without spells.
  Why: the weight read as a percentage left most bosses silent; fixing it for Bloodlord Mandokir alone made him unbeatable (0 weeks in 10 up to 2.4 x the gear), so the owner had every boss cast for real. 3-6 Nov 2026 (v82, v104).
- Re-tuning the raids after the bosses cast (to keep Molten Core hard, or to open the walls).
  Why: « Keep it as measured »: Molten Core easier, the walls at Blackwing Lair, Ahn'Qiraj and Naxxramas, the 60 dungeons harder. 7 Nov 2026 (v104).
- Re-measuring Molten Core's and Onyxia's recommended gear against the fights after the immunities (#149, option 2), and a floor on the noob guild's Molten Core clear.
  Why: the report already dresses them in dungeon blues, by tier progression (25 Nov); the references measure, they don't gate. 27 Nov 2026 (#149).
- The flat 70 % of slots at every stage with no enchants as the report's raid measure (options 2 and 3 of #260: keep both, or only the enchants).
  Why: too conservative at a tier's late bosses; kept only as `--raidGear flat`. 28 Nov 2026 (#260).
- Line of sight in a boss room (options B and C of #76), and a general taunt rotation in the raid's AI.
  Why: the sim has no sight, and the repo's swap scripts are each written for their boss; not built for #76. 3 Dec 2026 (#76).
