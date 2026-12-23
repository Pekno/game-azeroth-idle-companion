# XP and pace

Part of the design docs (docs/design.md).

## Decided

- XP and difficulty depend on the level gap with the genre's colours; at equal level nothing changes; grey gives 0 XP; only monsters within [level - 3, level + 3] are met.
  21 Oct 2026.
- Numbers are WoW's: health, hits, XP, items and money at Classic's scale, fights long enough (about 6 s solo) for hits to be the right size, the game's XP curve instead of a constant pace, and a new hero without money.
  Why: « Je veux que ce soit comme WoW, pour que le joueur sache ce qui est beaucoup et ce qui est peu ».
  23 Oct 2026 (v14).
  Fights still run on the gear score at that date; the real stat-driven engine came on 31 Oct 2026.
- Quest rewards pay what a quest of their level pays, and a new hero starts without money.
  23 Oct 2026.
  (Since 13 Nov 2026, issue #43, a quest the dump does not pay pays nothing, see below.)
- The game is meant to be played "a few days in the background", like Poke'Catch: the first target was about 55-60 h at x1 from 1 to 60, back-loaded.
  23 Oct 2026.
  (Reversed on 11 Nov 2026: no predefined pace, Classic's time is the reference, see below.)
- The maximum game speed is x2 (x4 removed).
  23 Oct 2026.
  (Check: CLAUDE.md says the e2e plays at x4 and x8 and `setSpeed` takes any speed: the later code allows more.)
- Phase A reworked the pace on the audit: fights grow longer with level (x1 at 1 to x4 at 60), and beyond level 20 monsters, quests and the random dungeon bonus gave a share of WoW's XP (100 % to 20, 70 % at 30, 48 % at 40, 40 % at 50, 25 % at 60).
  23 Oct 2026 (v16).
  (The shares were removed on 11 Nov 2026.)
- Group XP is Classic's (`Group::RewardGroupAtKill`): the group rate (1 for two, 1.166 for three) x the hero's level / the sum of the standing members' levels, replacing the earlier 62 % / 46 %.
  The +25 % quest XP per partner (an invention) is removed.
  30 Oct 2026 (v48).
- Classic's XP and money, with no share or multiplier: the XP share (`scale.xp.share`), the coin share (`coins.share`, x1.8 to 4.3 from 30 to 60) and the gear share (`loot.gearShare`) are removed entirely; no predefined pace: Classic's time is the reference (the report compares the climb to Classic's `/played`: 4-5 days for the most efficient, 6-8 on average, 10-14 for a beginner), and a multiplier may be added later if needed.
  11 Nov 2026 (v121).
  « No predefined pace currently, we'll add multiplier in the future if needed, but the current pace needs to be similar to Classic time ».
  Replaces the 23 Oct target of 55-60 h, the XP shares of phase A and the shares above 1 of 31 Oct.
  Measured at the end: the solo climb in 120.0 h (107-138), with dungeons 115.5 h, level 45.3 at half-time (Classic: 100-120 h for the most efficient, 42-44 at half-time); provisions and repairs 57-68 % of gold.
- A dungeon pays the XP of each monster killed (x2.5 for an elite in a 5-man dungeon, the core's rule), no random-dungeon bonus; a dungeon node is fought with at most 3 monsters, and XP counts only those actually killed (loot and reputation still count the whole node).
  11-12 Nov 2026.
  Why: dungeon XP paid monsters never fought (25 fought for 132 paid at Ragefire Chasm) and the climb with dungeons reached 60 in 19.5 h.
- A dungeon run fights every monster it counts and loots what it fought (no longer 3 fought per node with the whole node's loot).
  12 Nov 2026 (issue #44, built).
  A node is cleared pull after pull (`pull.max` monsters at once, a breath between two pulls, as a raid's packs are): XP, loot, skins and reputation count the monsters fought.
  This is the idea set aside on 2 Nov 2026 (« a pack played as several pulls », rejected in `dungeons-and-finder.md` for its long runs and the balance to redo); the owner chose it on purpose for Classic's length: a Deadmines run is now ≈ 50 min (Classic's clear took 30-90).
  « Is the way to go, we need to realy feel WoW Classic ».
- The balance report's dungeon pilot mixes quests and dungeons as players did: it queues a dungeon once the hero is in its level range, or when the hero falls behind in item level.
  12 Nov 2026 (issue #45, built).
  The pilot (`climbSeed` in `tools/balance/lib.ts`) owes a run each time the hero reaches a dungeon's minimum level and queues whenever the gear score is under what the level recommends (`underRecommended`, the character window's red); else it quests.
  « Usualy people do at least a dongeon once they are at range of the dungeon's level or if they fall behind on their equipment's iLvl ».
- A quest the dump does not pay (`RewOrReqMoney` 0) pays no gold: `questGold` no longer falls back to the genre's `questMoney` table.
  Measure the climb per seed (supplies and repairs' share of gold per bracket, broke seeds) together with #27's potions and bags, which move the same margin; adjust only if a seed goes broke.
  13 Nov 2026 (issue #43, to build).
- The slower high end after the real talent trees is Classic's and is not compensated. A hybrid's default solo role is its damage role, with that tree's suggested build, as Classic players level (tank or heal stays a free choice at the trainer, and levels slower alone); the balance report's climb levels on a damage build so its hours read against Classic's /played; `offSpec.statK` goes to 1, since the real talents and the per-spec gear weights already make an off-spec hero weaker.
  The level-60 dungeons and the 50s' economy do not move now: they are re-measured on the current version first, with the level-60 plateau run (6 seeds × 60 h, from #13), and only Classic's own numbers may move anything after; the full ref is pinned only when the owner says so.
  14 Nov 2026 (issue #129, built as #26).
  Built 30 Nov 2026 (issue #26): the climb on the damage build takes 173.5 h solo (200.2 h before, on the healing build; -13 %, a change of hero and not a sim gain) and 134.6 h with dungeons (148.9 h); levels 51-60 take 428 min a level (467). `statK` 1 against 0.85: Ombre healing off-spec 0.25 wipes a run (0.33), within noise. The plateau and the level-60 dungeons are in `audits.md`.

- A real walk between two pulls, so the mount is worth buying, measured and not invented (issue #105, the owner 13 Nov 2026: « there should be more running, more time between the steps of an outing, so the mount is really worth buying »).
  The walk is 40 yards at Classic's run speed, 7 yards a second: ≈ 5.7 s on foot (it was 0.7 s), 3.6 s on the first mount, 2.9 s on the epic one.
  40 yards is the dump's own: over the 39 zones, the median distance from a spawn of a zone's monster to the nearest spawn of the same creature (the next pull of a kill line; 53 yards on average, 26.5 to any of the zone's monsters).
  One number for every zone, not per zone: a per-zone spacing needs a world import, and #119 will price the walks by the quests' real spots.
  The loot window still stands within the walk to the next step (`walkSkipped`): the climb's pilot always waits it out, where a player clicks it shut.
- Out of combat on the road, regeneration is the real seconds walked, plus the time stood at a loot window once; `walkS` (15 s a walk, set when a walk lasted 0.7 s) is removed, and a mount, a shorter walk, regenerates less per walk, as in Classic (issue #31, the owner 2026-11-30, accepting the planner's recommendations). The dungeons' rest to `dungeon.restTo` between pulls is unchanged.
  The climb lengthens on purpose and nothing else is shortened to make up for it.
  During the walk a right click on the food or the drink makes the hero sit and eat one now (the `eat` command, journaled), the walk going on from where it stopped; the automatic meal stays.
  15 Nov 2026 (issue #105, built). At the plan's review the owner took the recommendations: 40 yards, the walk home on the whole road walked out (#42), the loot window kept within the walk.
- Regeneration runs on every out-of-combat tick in a zone, trips included: every timed pause of the hero keeps it running (the loot window, a quest giver and turn-in, road moments, gathering, the night's legs, the Town's window, a trip to another zone, though not a fight met on the way): the pause is for the player to read and act, not an action of the hero. Trips included, and the dungeons and raids keeping their rest to `dungeon.restTo` between pulls on purpose: (Game Designer, autopilot, #571).
  22 Dec 2026 (#571, the owner: « the regeneration / Healing shouldn't be stopped as a real action in Wow Classic, the game doesn't realy stop, it's mainly for the user to read, act… »).

## Rejected

- Faster hits at the same pace (only rendering, but frantic), and a fight driven entirely by stats at that date.
  Why: the owner chose longer fights first; the stat-driven engine was kept for later and done on 31 Oct. 23 Oct 2026.
- The XP bonus of going farther (`farXp`, +2.5 % per step, v13): « losing time by having to walk back is the new "malus" vs the xp bonus of going further ».
  Removed 11 Nov 2026: the hearthstone has Classic's 1 h cooldown and the group walks back when it is not ready (faster on a mount).
- Keeping the coin share beyond the XP (x1.8 to 4.3 from 30 to 60) as an economy lever.
  Removed with the rest, 11 Nov 2026.
- A pace target of the climb (`scale.climb`) set on the measure.
  Why: no predefined pace. 11 Nov 2026.
