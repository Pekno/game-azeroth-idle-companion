# Dungeons and the finder

Part of the design docs (docs/design.md).

## Decided

- A dungeon's or raid's packs come from the steps of a route drawn by hand, not from an automatic grouping: an instance starts as its entrance, its bosses in order (the order changeable) and its end chest, the owner adds steps between them on the map, and each step pulls the wing's trash elites within a radius of its point (on its floor), from the dump's real spawns; a step that reaches none is a bend, a monster two steps reach belongs to the earlier one, the radius is per instance with an optional per-step override, a click on a monster's dot adds it to the selected step or takes it out, and the trash no step reaches is not fought (the group walks past it, as players skip trash). The route drawn is the route played (straight lines between the points). A pack is pulled whole in a dungeon, never cut by the fight estimate (the owner, 2026-11-24: « real packs pulled whole »; a step too hard for its groups is trimmed in the route, which the workshop's simulation measures), a raid's pack nodes keep `CONFIG.raid.pull`. Every instance is authored (all 32 on 2026-11-23), and the import refuses one without a route. The owner: « I think the best way for the maps to be done, would be for me to have just the boss being draw and linked in order (changeable through the side menu if I want to) then I can add step in between them as I can do currently, and based on the radius set it will "group" mobs from around the step point. This way the real route will be drawn and used », « a way to click to add or remove other mobs visible on the map this way you can exclude them specificaly », « I will author them before this is merged so every dungeon is complete ». Supersedes the automatic real-pack radius (`pulls: real`, `assist`, `creature_linking`) tried on Ragefire Chasm: « the "packs" created are too big, we have to use the real location of the mobs to create realistic packs for the group to pull. Currently we have "ragefire trogg x24" when they are packed 3 or 5 at most ».
  A step pulls every monster of the wing fit to fight, elite or not (the owner, 2026-11-22: « in Dead mines why can't I select Defias Miners npc 598 »): the importer's `trash` flag, so no critter, no creature with NPC flags, no boss; the automatic pass keeps its elites only, so unauthored instances do not move.
  22 Nov 2026 (issue #231, built; every instance to be authored before the merge).
- The dungeon finder is the heart of V1: random teammates with a personality and hidden traits (Leeroy, under-geared, AFK, ninja looter, disconnect, ragequit, patrol puller), roughly one incident every 2-3 runs.
  Recruiting the good ones is the equivalent of Poke'Catch's capture.
  20 Oct 2026.
- The finder opens with the first dungeon: a dungeon unlocks at its minimum level less a margin (`queue.lockMargin`, 3), and a random queue needs one unlocked, so a level-1 hero levels in the zones first.
  Why: the random queue would otherwise have sent a level-1 hero into a 13-18 dungeon.
  22 Oct 2026 (v11); listed in the journal's closing « Décisions actées ».
- Looting has a social cost: Need / Greed / Pass, a group patience during the run, a persistent reputation (5 tiers), a kick vote in both directions and a deserter debuff.
  Why: passing must have a point; the ninja must be punishable, and asking too much gets you kicked.
  20 Oct 2026.
  « Le ninja doit être punissable, et on se fait kick si on demande trop ».
- The finder's window takes WoW's layout without copying its art: categories on the left, role medallions, a "Type" menu, a dungeon list coloured by level with a wishlist star, a rewards panel, a big red button.
  20 Oct 2026.
  « juste le même agencement ».
- While searching, the player sees a discreet indicator (the eye and the role counter), not a screen of its own.
  20 Oct 2026.
- The dungeon is followed on a map with fog, packs, boss, wipes and the ghost run, from the real creature positions, played as a seeded timeline.
  The map's decorative patrol loop (a dot walking a small rectangle, the importer's `patrol` of each layout) is removed, 22 Nov 2026 (the owner: « it's useless and ugly »); the patrol incident of a fight is now a real patrol (below, issue #37).
  20 Oct 2026.
- **Real patrols** (issue #37, the owner, 2026-11-30, every recommendation accepted): the invented patrol incident (2 creatures of the pack's first kind) is replaced by the instance's real patrollers, walking their real paths.
  (Q1) A slot is placed only on a fight with a fitting kind, and when none fits at play time another fitting kind is drawn, else nothing; (Q2) no step pulls a patroller, no patrol is a step of its own; (Q3) the import ships with the feature; (Q4) the balance A/B is a gate, and only `patrol.reach` (5 to 30 yd) may be tuned, recorded; (Q5) the walker and every spawn the dump links to it join, with no cap and no invented follower.
  A patrol joins once, 6 s into the fight, and is gone for the run.
  30 Nov 2026.
- Real dungeons and raids come from the import: 25 dungeons (wings of 19 instances) and 7 raids with their bosses (rank 3 for raids; a dungeon's bosses are its encounters in the client, below), packs, loot tables, an entrance and a graveyard per wing, and a map projected from the real positions.
  23 Oct 2026 (v19).
- An instance is split into wings only where Classic's own dungeon list (the client's `LFGDungeons`) splits it: Maraudon (Orange, Purple and Inner until then) and Stratholme (Main Gate and Service Entrance) are one dungeon each, entered by any of their doors, with every boss of their wings; Scarlet Monastery keeps its four wings (four doors and four runs in Classic), Dire Maul its three and Blackrock Spire its two, as the client lists them. The owner (2026-11-23): « Why is marauson split like this, wans't this a single dungeon in classic ? », then « Yes merge Maraudon and Stratholme ».
- A dungeon's bosses are Classic's own list, the client's encounters of its map (`DungeonEncounter`), all of them and in their order, not a rule on levels: each encounter is the creature the dump credits for it (`instance_encounters`) or of its name, and the import's config names the creatures of the others (The Seven: the seven dwarves, one after the other; Sneed: his Shredder, then Sneed; Warchief Rend Blackhand: Gyth, then Rend; High Inquisitor Whitemane: Mograine, then Whitemane; Ring of Law: its six, one drawn per run (below); Ezra Grimm, whom the 1.12 dump lacks, left out). A boss no spawn holds stands where the Encounter Journal prints it, else where the dump's or CMaNGOS's script summons it. Blackrock Depths went from 10 bosses to 27 (Bael'Gar among them), Stratholme to 18, Scholomance to 14; a creature the client doesn't list is no boss any more (Zul'Farrak's Sandfury Executioner, Sergeant Bly and Ruuzlu, Upper Blackrock Spire's Goraluk Anvilcrack and Solakar Flamewreath). Blackfathom Deeps, Gnomeregan and the Sunken Temple, which the Classic Era client lists no encounter of, keep the level rule. The owner (2026-11-23): « Why can't I find Bael'Gar in Blackrock Depths ? », then « Yes do full switch ».
- The raids' bosses are the client's encounters too (Molten Core gains Majordomo Executus, fought alone, his loot the Cache of the Firelord's), and an encounter Classic's script draws is drawn here: of the Ring of Law's six one per run, of Zul'Gurub's Edge of Madness's four one per raid week (a lockout keeps it, as Classic's raid id does); the others are not fought that time, and the counts of bosses count the group once. The owner (2026-11-23, issue #233): « should the Ring of Law draw one of its six bosses each run? » and « switch the raids to the client's list too? »: « Yes and Yes ».
- Each run has an incident budget (one incident per run at 45 %, one more for a bad rank) instead of an incident per fight; a group bonus at the end when patience is 80 or more and nobody abused Need.
  23 Oct 2026 (v20).
- Loot policy for the player: « Je décide / Honnête / Agressif »; aggressive Needs on everything the class can wear (+26 to 42 % items) but becomes Douteux after about 5 runs, 5-6 kicks an hour and loses the bonus.
  23 Oct 2026 (v20).
- Cohesion: patience of 80 or more gives -3 % wipe, fights -5 % and counts guild members double.
  23 Oct 2026.
- Strangers in a low dungeon are of the dungeon's level: the hero's level when inside the bracket, a draw inside the bracket when above, the bracket's floor when below.
  A guild member does not come to a dungeon under his level (all monsters grey for him, Classic's rule that removes his XP); at the proposal the dungeon is drawn among those that suit every registered member, otherwise the member passes (« Plus rien à y gagner à mon niveau, je passe. ») and a stranger replaces him.
  30 Oct 2026.
  « they might not be interested in doing the dungeon if it's under their level and won't give them experience ».
  No chance involved: a grey dungeon never brings a member, a non-grey one always does.
  Lower strangers do not lengthen fights.
- A dungeon pack is a fight of at most `pull.max` (3) monsters; the node is cleared pull after pull since issue #44 (12 Nov 2026), one table roll per monster fought (it settled the whole cluster in one fight before; the idea « a pack played as several pulls … », rejected on 2 Nov 2026 for its much longer runs, was taken up on purpose: the owner wants Classic's length); the pack carries only its creature's name and the combat line says what is drawn (« Combat : 3 x Ragefire Trogg »).
  2 Nov 2026.
  The owner chose option 1 (one fight per pack).
- Finder reputation and honest rolls: first check whether honest rolls lower it.
  The aim is that computer-run characters, guildmates included, ninja-loot less often, since it slows progress.
  10 Nov 2026 (issue #4, built).
  The check found a bug: a Need on a piece that only fills an empty slot (the roll policy's `wanted`) was charged as a Need on an item the class cannot use (−8 reputation, −40 patience), so rolling honestly lowered the reputation (60 → 55.0 in an hour at level 18, 12 seeds; 64.9 after).
  The ninja loot of computer-run characters came from their Needs on pieces that were no upgrade for them (298 of 571 rolls an hour went that way) and from greedy ones: they now Need only upgrades, a greedy one on a non-upgrade as often as its mastery lets it.
  « the goal is to maybe tighten the ninja loot from non-player, as even guildmates tend to do it now and then, which slow progression ».
- The group eats between packs in dungeons and raids, and a member who comes without food loses reputation for being unprepared.
  11 Nov 2026 (issue #29, built).
  A break between two pulls, the hero eating from their bag; a bag with nothing to eat or drink at a break costs `dungeon.unprepared.rep` (−2) of finder reputation, once a run. The other members eat from a stock of their own, free (issue #63, built in #16: « a non player should act as a player, with same costs and no non player specific rules »; « unmetered » is superseded).
  « if you don't have food while doing a dungeon or raid, you'd have you reputation lowered as you were not prepared enough ».
- Dungeon give-ups, difficulty and the finder's band are kept: the 3-wipe rule with no target rate (no predefined pace), re-measured after v129's Classic-length dungeons and investigated only for an outlier (one class causing most give-ups); no difficulty knob; the band stays (unlock at `minLevel − lockMargin` 3, random pick while `maxLevel + randomMaxMargin` 2 ≥ the hero's level), close to the dump's own range per dungeon.
  13 Nov 2026 (issue #17; re-measured 30 Nov 2026: 26.4 % given up at 18 as the mean of the 12 seeds' shares, 7 of 18 ended runs pooled, no outlier: no tank, healer or dungeon on 20 runs or more).
- The off-spec inspection: each stranger's chance to notice an off-spec hero follows their mastery (a skilled player notices sooner, a weak one hardly ever, as `reactMs` does) and grows with the level, following the talent points spent (none before 10, 51 at 60); at 60 a group of average strangers calls it out in about 30 % of runs, proportionally less below.
  It is rolled once a run, at a pack or boss drawn among the route's, not at each pack: a route drawn with many small packs must not make it likelier. 23 Nov 2026 (the owner, « Once per run », built).
  13 Nov 2026 (issue #114, built).
  « early on without a lot of talent points, a dps healer vs pure healer is barely noticeable whereas at level 60 it's really important ».
  It ties in with #1's talent trees once they land.
- The hero can kick someone from the group, from the client's unit menu on a party frame or a raid seat (« Exclure du groupe »): in the zone's group at will, the partner leaving at once; in a finder dungeon by a vote, free of reputation and patience, followed by a replacement from the queue (the ninja vote's path, which becomes one case of it), but the other members vote by their own judgment and may refuse, which keeps the person; in a raid the seat is filled from the guild (an online member, else a stranger).
  14 Nov 2026 (issue #145, built).
  « free but people on group might not agree (but if it's only a group outside dungeon, you can kick like you want) ».
  How each member votes (proposed in the plan, « OK » 14 Nov 2026): the caller votes yes; each other member present yes at 0.9 with a reason (a tag of `guild.kick.freeTags` seen on the target: ninja, greedy, toxic, ragequit, quitter, afk, leeroy) or 0.35 without, plus their own tags (toxic +0.25, mentor −0.2, generous −0.15), +0.3 on the caller's side (the hero's guild and friends follow the hero), −0.5 on the target's side (a guildmate defends), (patience − 50) / 200 toward the hero, (voter's mastery − target's) / 200, within 0.05-0.98, drawn on the run's stream; it passes with 3 votes of 4, or every member present when fewer are; a failed vote of the hero's blocks another on the same person for 60 s of game time.
  The group's own vote on the hero is counted the same way, member by member (« switch to the same per-member votes now », 14 Nov 2026): its reason is a Need on what the hero's class can't use.
  A guild member (or a friend) the hero puts out of a dungeon run or a raid loses 5 loyalty (« -5 as it could be abused »), not the 10 of a vote on the hero under their eyes; out of the zone's group, nothing.
  Nobody leaves in the middle of a fight: the person put out leaves at its end.
- Upper Blackrock Spire is played with ten, its Classic size (the world's `size` 10): the finder fills ten seats (its composition: the next decision), the run plays every seat as a raid's seats are played, and it keeps a dungeon's reset, no weekly lockout.
  Until then every run was five (« said, not played »), and The Beast and General Drakkisath, level 62 with 81k life each, stopped every run (0 of 20 cleared).
  24 Nov 2026 (the boss walls investigation, in session).
  « Played with 10 ».
- Upper Blackrock Spire's ten seat 3 tanks, 3 healers and 4 damage dealers (reverses the 2 tanks and 5 damage dealers of the same day): Drakkisath fights beside his 2 Chromatic Elite Guards, a tank each.
  24 Nov 2026 (the raid walls, second round, in session).
  « More tank seats ».
- Dire Maul East's Alzzin the Wildshaper stays as Classic has him: the par group clears ≈ 80 % of runs (16 of 20 measured on 2026-11-28), and a five-man boss a group sometimes gives up on is part of the genre; trimming him would be an invented departure.
  27 Nov 2026 (issue #241, approved spec).
  « Keep it ».
- Upper Blackrock Spire's wall is not handled by leaving it (option 2 of #241) nor by raising the level-60 strangers' gear curve (option 3): the ten seats already lift it (0 of 20 before, 17 of 20 measured on 2026-11-28).
  27 Nov 2026 (issue #241, approved spec).

- **The break's healers heal before they drink** (issue #52, the owner, 2026-11-29: « in dungeon and raid the party drink and eat on the game screen not the map […] have the healer heal the people with low HP before drinking so "regen" is going faster »; the two recommendations confirmed 2026-11-30).
  A break is drawn on the scene (the arena without monsters, everyone seated eating or drinking). 1. Healers heal only up to the break's floor (`restTo`), lowest first. 2. The heals cost real mana; the healer's drink is part of the break. 3. The heals add to the regen and replace nothing (partners keep `perSecond`). 4. A casting healer neither eats nor drinks. 5. The amount is the expected value, no roll, no rng draw. 6. No monster is drawn during a break.
  `dungeon.restHeal` is removed.

## Rejected

- Premade groups ("Groupes constitués") in the finder.
  Why: « rajoute presque rien et complexifie l'idle ». 20 Oct 2026.
- A full-screen « En recherche… » view.
  Why: it duplicated the proposal popup. 20 Oct 2026.
- A difficulty knob making dungeons harder, or a target rate of give-ups.
  Why: the creatures are the dump's, a knob would be invented, and the game has no predefined pace. 13 Nov 2026 (issue #65).
- The heals replace the healed partners' food.
  Why: a gate, which no genre rule gives (the healer's targets would lose their regen): the heals add to it. 29 Nov 2026 (issue #52).
