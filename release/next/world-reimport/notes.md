## Summary

- The world is re-imported for the first time since v0.187.0: `world.json` now holds what the importer's code of #139, #37, #28, #19, #9 and #32 produces, and the pictures follow (3,814 creature looks, 2,407 of them holding weapons; 43 new item icons, Fear's icon). The hand steps those issues were parked for are done.
- Four importer bugs fixed, all in code that had never run on the real dump (a runner has none):
  - a quest goal's summoner (an object, an item, a creature) was not registered in the world, so the world did not validate (10 quests of #9);
  - the waypoint tables were read under `position_x/y/z` where the dump has `PositionX/Y/Z`; a missing column reads as 0, so every patrol stood on one spot with no fight near it. A column the table lacks now stops the import;
  - a creature whose waypoints are all one spot (it stands and plays a script) was a patrol: 10 of them, back in their packs;
  - the follow link was `0x40` (`FLAG_RESPAWN_ON_DEATH`) where `CreatureLinkingMgr.h` has `FLAG_FOLLOW = 0x200`.
- #139: Fear is the warlock's class line (ranks 5782, 6213, 6215 at levels 8, 32, 56, picked by the importer with no pin) and takes Death Coil's slot in the rotations.
- #28: Tactical Mastery and Spirit of Redemption are wired to their scripts in the hand tables.
- #32: Elemental Fire (20563, 20564) and Onyxia's eight directional breaths (the ids of `boss_onyxia.cpp`) are scripted spells.
- Closes #139
- Closes #37
- Closes #28
- Closes #19
- Closes #9
- Refs #32

## Decisions

- **The level is a fix:** every player line was announced by v0.196.0, v0.189.0 or v0.187.0 and did not play, because the world was never re-imported.
- **The default warlock rotation drops Death Coil** where #139's plan re-inserted it after Shadow Bolt: the validator holds a rotation to ten lines. The suggested builds keep it as their eleventh line, which the bar cuts. Recorded in `docs/design/decisions/combat.md`.
- **A stand-still path is no patrol** (`docs/content/importer.md`): the creature never walks to a fight, and leaving it a patrol took it out of its pack.
- **About 35 pinned tests were re-recorded,** each traced to the feature that moved it. Two were judgement calls, commented in the test: `member-loot`'s catch-up test moved from seed 7 to 9, as its own comment records for earlier worlds; Soul Tap (24619, the Zul'Gurub Soulflayer's shadow channel, cast by nothing in the world) is accepted beside Mind Flay as a shadow flay.

## Open

- #32: the importer refuses Summon Sons of Flame (21108) and Might of Ragnaros (21154): « the spell parses to no effect the fight plays ». They stay in `left`, so the Son of Flame (`npc:12143`) is not in the world. The Onyxian Whelp (`npc:11262`) has no import route but `summonedAdds`, which would put whelps in the fight from its start. The issue stays open for both.
- #193: the wishlist's chance per run leaves out what a patrol drops.
- 134 of the 541 patrols pass within scan of no fight of their route (all 9 of Dire Maul West); Temple of Atal'Hakkar has none.

## Measured

- Quests: 1,650 before, 1,677 after.
- Patrols: 541 in the world, 407 with at least one fight near their path. Ragefire Chasm has 7 walkers, each alone, all near a fight; the Deadmines 25 patrols and 44 packs (47 before).
- Sheets: 3,814 looks over 3,445 displays (×1.11, under #19's 4,500 stop); 2,508 baked, 1,257 pruned; the store went from 3,825 files (139 MB) to 5,074 (148 MB).
- Climb (10 seeds, against `main-v0.196.0@8be0c52b3f-climb`): 249 metrics compared, 1 beyond the noise (`climb.mount.gain` -0.03 → -0.04 share). The 1→60 pace does not move.
- Routes (against `main-v0.196.0@8be0c52b3f-routes`): 32 of 331 metrics beyond the noise, all shorter runs, as the patrollers left their packs and join a fight only when their path passes it: Dire Maul West 24.8 → 19.9 min, Deadmines 35.5 → 29.2, Razorfen Kraul 25.2 → 22.2, Maraudon 26.0 → 23.0, Shadowfang Keep 23.0 → 20.5; Ruins of Ahn'Qiraj 41.9 → 35.2, Onyxia's Lair 6.63 → 5.67, Naxxramas 28.9 → 25.3.
- The gate: check, 5,726 unit tests, the full e2e (95 specs), the light balance blocks. The other blocks were compared with the 124 ref only, which predates too much to read.
