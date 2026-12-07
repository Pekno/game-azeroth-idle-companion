## Summary

Closes #283

The first of the four sub-issues of #24 (the hero moving over the zone's map): the quest log, with today's walk. The positions (#284), the real walks (#285) and the walkable grid (#286) follow.

- A log of up to `CONFIG.zone.quest.logMax` (20) quests (`ZoneState.log`, `src/sim/zone/log.ts`) that outlives outings, nights, dungeons, flights and reloads; quests of other zones stay in it and are worked only in their own zone.
- A giver step is a hub: it hands in the ready quests of its zone, then offers every open quest the log lacks. An objective step is unbound and works the easiest quest of the zone not met yet (lowest quest level, the log's order breaking a tie; a quest whose every target is a skull is passed over while another can be worked); kills and drops credit every quest of the log.
- Open-ness is judged per quest; grey quests are not taken by themselves.
- Two journaled commands, `skipQuest` and `takeQuestBack`, and one saved field, `Player.questChoice`. The autopilot and the absence send neither.
- Save: the outing keeps the whole log and the active quest; an old single `task` loads as a log of one. No version bump.
- The track is unchanged in its draws (`questEvery`, the fog horizon, `stretchOuting`); only what a giver step and an objective step do changed.
- A quest past `maxTurns` leaves the log (given up) at the next objective step; a giver with a quest to offer and a full log puts off the oldest quest of another zone; `suggestZone` no longer keeps a hero in a geared zone with nothing left to do while a zone of their band has quests.
- The climb reports the log's average and peak size, quests handed in per giver step, the share of kills paying two or more quests, and the hero's deaths an hour.

**The interface (the UI half of the same branch).** The windows as they read after, at 1152 wide (the screenshots are in `local/quest-log/screens/`):

```
Tracker (196 px, under the minimap; five quests at most, the one worked has a gold bar)
┌───────────────────────────────────┐
│ Quêtes                            │
│▌? [7] The Admiral's Orders        │  <- worked: gold bar, gold title
│▌  Porter [Admiral …] à Gar'Thok   │
│▌  Chaîne : étape 1/2              │
│ ⚔ [7] Vanquish the Betrayers      │  <- met: title green when compacted,
│   Objectif atteint : à rendre     │     this line when there is room
│ [7] Carry Your Weight             │
│   Canvas Scraps : 0/8             │
│ [7] Flawed Power Stone  (Barrens) │  <- another zone: its name, no lines
│ + 12 autres quêtes · Journal (L)  │  <- the rest of the log
│ ! Donneur de quête dans 2 étapes  │  <- a giver in view (no name: it offers all)
│ Durotar · 0/38 quêtes de la Horde │
│ Éloignement … / Provisions …      │
└───────────────────────────────────┘
(the box is measured against the outing bar under it: the quests not worked shrink to their titles, then drop out from the last, so it never overlaps)

Quest log (L)                    Journal de quêtes                  [x]
┌ Tout ───────────────────  Quêtes : 17/20 ┐   « n/20 » = the log, all zones
│ − Durotar                           2/38 │   hero's zone first, zone progress
│   Vanquish the Betrayers      (À rendre) │   met
│   The Admiral's Orders        (En cours) │   worked now
│   Carry Your Weight                      │
│   Report to Orgnil                (1/6)  │   place in a chain
│ − The Barrens                            │   other zones, in the order met
│   Flawed Power Stone                     │
│ − En attente (1)    − Terminées (3)      │   put off / handed in (as before)
│ − Passées (36)                           │   passed by hand: « Reprendre »
│ − Trop faciles (4)                       │   grey, not offered by itself: « Reprendre »
├──────────────────────────────────────────┤
│ The Admiral's Orders  (parchment: Classic's text, the counted lines, rewards)   │
├──────────────────────────────────────────┤
│ [Abandonner]  [Partager]   [Fermer]      │   Abandonner -> popup « Abandonner la quête « X » ? » Oui / Non
│ [Reprendre]   [Partager]   [Fermer]      │   (on a row of « Passées » or « Trop faciles »)
└──────────────────────────────────────────┘

Giver's frame (offer)            [ Accepter ]  [ bar ]  [ Refuser ]     « Refuser » -> skipQuest, the hub goes on
```

Before, for the record: the tracker showed the one quest in hand (title, objective sentence, lines, chain) or the next giver's preview name; the log listed this outing's two or three quests under the zone with « (À venir) » for the giver steps ahead, « Abandonner » greyed, « Refuser » greyed.

## Decisions

- UI (decided in the build, none was in the brief): a quest met is tagged « (À rendre) » in the list and « Objectif atteint : à rendre » in the tracker, not « (Terminée) », because « Terminées (N) » is the section of the quests handed in and the same word for two states would confuse; the one worked is « (En cours) » in the list and has a gold bar in the tracker (no new picture).
- UI: « Reprendre » is the first well's button when a row of « Passées » or « Trop faciles » is picked, not a button inside each row (a row is a button, and the client has no such list); « Abandonner » asks the client's confirm popup, « Refuser » on the giver's frame does not (the client asks none for a decline).
- UI: the track's preview plans are never listed in the log (they promise nothing now that a giver offers several quests and the objective works the log's easiest); the one exception is a group quest a group was called in for, whose giver is placed on the road: it shows « (Groupe) » until offered. The outing bar says « Donneur de quête, puis un objectif de ton journal » for steps ahead and names the quest only once the objective step is under way.
- UI: the tracker is capped at five quests (the client's own limit for watched quests) and fits the room above the outing bar by measure, not by a line budget, because titles wrap differently at every width.
- UI: « Trop faciles » lists the hero's zone only (the grey quests of the zones in the log are not scanned), and only quests nothing blocks (no prerequisite left undone), so that « Reprendre » always leads to an offer. A hand take of a grey quest in another zone, or of a quest whose prerequisite is not done, is accepted by the sim and does nothing until its giver can offer it (see the report; no UI offers it).

- The owner, 2026-12-06 (issue #24): « Abandon quest » is a real command (the 22 Oct 2026 rejection is lifted), each quest is judged on its own level (changes the 26 Oct 2026 cut), a grey quest is not taken by itself but can be taken by hand.
- A grey quest of another zone that was not met is dropped when a new outing starts or a giver is reached, so the log does not fill with outgrown quests.
- The objective order (easiest quest first) and the full-log and dry-zone rules were added after the first climb run (below); they follow from rule 3 (per-quest open-ness) and rule 9 (the zone logic counts the log), no number was tuned.

## Measured

**Which base.** The `before` is `origin/main` at `3337129` (Warsong Gulch), re-run in a throwaway worktree on 2026-12-06: it matches the stored `local/workflow/main-v0.196.1@3337129e7e-climb.json` to the digit (178.61 h). The branch's merge-base is `4595ce3`, one commit earlier: the only commit between them is Warsong Gulch, which touches `src/sim/bg/*`, the battleground UI, and two-line flags in `combat/rotation.ts` and `combat/threat.ts` that read `fight.versus` (a battleground's fight, never the zone's), plus `bgOrder` and events in `commands.ts` and `events.ts`. Nothing on the zone, quest or climb path, so the base is taken as the merge-base's too; there is no stored climb for `4595ce3` itself.

**The first run's data (3 seeds, every objective step logged; base against the log in order taken).** The hypothesis that the log's order sends the hero at quests above it was half right: with the log in the order taken, an easier quest was undone in 58 to 91 % of the objective steps (none in the base, which held one quest). But the quests worked were not much harder than the base's: the mean quest level against the hero's was 1.70 at 51-60 against 0.57, and 41-50 -0.40 against -0.25, and the monsters pulled are fair first as before. The quests given up (two deaths on one quest, « trop fort pour toi » every time) rose from 338 to 900 over the three seeds, with the same reason; the deaths did not rise at all (5,157 to 4,959). So the give-ups follow where the deaths fall, not how many there are: the hero now spends its time on objectives (3.5 quests an hour at 51-60 against 1.75), so more of its deaths fall on a quest, and the two-death rule fires on them. After the order fix (the 3-seed probe ran before the last two rules below) the quests worked are no easier on average (1.68 at 51-60), and the give-ups did not move (879 against 900 on the three seeds, all brackets): the order is a rule of order, not a cure. The give-ups are the same rule seen more often, and mostly loot quests (droppers: elites, casters); they stay open for the owner (`## Open`).

**The order fix alone found a stuck seed.** The climb with the order fix and nothing else had one seed (3, a night elf) stopped as stuck at level 24 after 67 h: every quest of its geared zone (Redridge) was done or put off, `suggestZone` kept it there as the only zone its gear reaches, it farmed with no quest, went poor, and died in a loop. `suggestZone` now takes the easier zone of the band that has a quest when the geared zones have none (when the gear reaches none, the easiest zone stays the pick, quests or not, as `zones.test.ts` pins). That seed reaches 60 in 143.1 h (base 210.9 h).

**The climb, 8 seeds, with three columns** (base `3337129`, the first run, the fix: easiest quest first, skull passed over, expiry, full-log room, dry geared zone):

| | Base | First run | Fix |
|---|---|---|---|
| 1 to 60, plain climb (h) | 178.6 | 153.7 | 144.9 |
| Per seed 1-8 (h) | 193.0 179.0 210.9 163.8 170.4 157.4 185.1 169.1 | 171.3 148.6 154.5 151.2 158.0 148.8 152.9 144.2 | 130.7 147.6 143.1 139.8 142.2 165.6 146.3 143.6 |
| 1 to 60, with dungeons (h) | 142.9 | 125.8 | 123.9 |
| Halfway level | 44.5 | 42.9 | 43.8 |
| Broke nights | 4.88 | 3.13 | 0.88 |
| Mount hours | 174.3 | 146.3 | 139.6 |
| Minutes per level 1-10 | 20.8 | 19.1 | 19.4 |
| 11-20 | 65.9 | 60.5 | 61.5 |
| 21-30 | 145.3 | 122.8 | 97.1 |
| 31-40 | 206.4 | 207.4 | 186.6 |
| 41-50 | 273.9 | 242.2 | 239.9 |
| 51-60 | 399.3 | 300.0 | 294.1 |

Per bracket (1-10 / 11-20 / 21-30 / 31-40 / 41-50 / 51-60), plain climb:

| | Base | First run | Fix |
|---|---|---|---|
| Quests an hour | 11.2 / 7.6 / 4.2 / 3.0 / 3.4 / 1.8 | 11.8 / 8.4 / 4.0 / 2.7 / 4.1 / 3.6 | 12.0 / 8.2 / 7.3 / 3.9 / 4.0 / 3.7 |
| Quest XP share | .45 / .46 / .36 / .27 / .39 / .28 | .48 / .51 / .36 / .26 / .44 / .44 | .47 / .50 / .48 / .33 / .44 / .45 |
| Given up (per seed, whole bracket) | 2.1 / 10.8 / 4.9 / 9.6 / 17.8 / 8.1 | 3.1 / 18.3 / 11.0 / 18.6 / 41.3 / 28.5 | 2.6 / 15.1 / 14.6 / 27.4 / 35.8 / 26.0 |
| Put off | 1.3 / 4.0 / 5.0 / 9.0 / 8.8 / 9.4 | 5.9 / 5.9 / 5.5 / 9.4 / 9.0 / 18.0 | 5.8 / 11.8 / 9.5 / 11.1 / 9.0 / 17.0 |
| Deaths an hour | 2.9 / 6.0 / 4.3 / 3.1 / 3.7 / 1.4 | 3.6 / 6.8 / 5.0 / 4.2 / 3.7 / 2.3 | 3.3 / 6.2 / 3.8 / 3.8 / 3.2 / 2.1 |
| Gold an hour (copper) | 2,394 / 7,929 / 18,637 / 41,070 / 59,393 / 77,728 | 2,525 / 8,658 / 18,995 / 42,496 / 61,759 / 90,805 | 2,385 / 8,284 / 21,945 / 40,831 / 63,032 / 94,093 |
| Log size, mean (peak) | none | 7.1 (13.8) / 10.6 (18.6) / 3.5 (14.0) / 5.9 (19.4) / 7.1 (16.0) / 5.3 (18.1) | 7.3 (13.8) / 11.6 (19.9) / 6.2 (16.6) / 7.5 (18.6) / 6.8 (15.3) / 6.7 (19.4) |

The move is the rules' (more quests held and handed in, the grey ones left out, a dry geared zone left), no number was tuned. The climb is 19 % shorter than the base (144.9 h against 178.6 h, every seed at 60), the broke nights are down, and the quests' share of the XP rose from .28 to .45 at 51-60. The dungeon climb is 123.9 h against 142.9 h.

## Open

- The quests given up rose 2 to 4 times in the 31-60 brackets, with the two-death rule unchanged (see above). Whether a quest that killed the hero once should wait for a level (as a given-up one does) is the owner's call (#281); not changed here.
